"""A job's processes, for the runner (runner.py): finding them, counting what they use together, killing them, and
reading their output; and the slots jobs run in, each handed out only once nothing of its last job is left."""
import os
import queue
import re
import shutil
import signal
import time


def uid_procs(uid):
    """{pid: parent pid} of the processes the uid has now (the real uid: a job can't change it)."""
    found = {}
    for name in os.listdir("/proc"):
        if not name.isdigit():
            continue
        try:
            with open(f"/proc/{name}/status") as f:
                st = f.read()
        except OSError:
            continue
        fields = dict(line.split(":", 1) for line in st.splitlines() if ":" in line)
        if fields.get("Uid", "").split()[:1] == [str(uid)]:
            try:
                found[int(name)] = int(fields.get("PPid", "0").strip())
            except ValueError:
                found[int(name)] = 0
    return found


def kill_uid(uid):
    """Kill every process owned by the slot's uid, including ones that escaped the process group. True when
    none is left. Never raises: a job that used up the container's processes can make fork() fail, and the
    cleanup after it has to go on regardless, so then each one is killed from here by its pid."""
    for _ in range(3):
        try:
            pid = os.fork()
        except OSError:
            break
        if pid == 0:
            try:
                os.setgid(uid)
                os.setuid(uid)
                os.kill(-1, signal.SIGKILL)
            except Exception:
                pass
            os._exit(0)
        try:
            os.waitpid(pid, 0)
        except ChildProcessError:
            pass
        time.sleep(0.02)
    for _ in range(50):
        try:
            left = uid_procs(uid)
        except OSError:  # (/proc unreadable for a moment: look again)
            time.sleep(0.02)
            continue
        if not left:
            return True
        for p in left:
            try:
                if p > 1:
                    os.kill(p, signal.SIGKILL)
            except (OSError, ValueError):
                pass
        reap_uid(uid)
        time.sleep(0.02)
    return False


def reap_uid(uid):
    """Collect the slot's orphans. A job's processes whose parent died come to this process (PID 1 in the
    container), and as zombies they'd count against the slot's process limit for good. Only this slot's
    thread uses its uid, and its own child was already waited for, so any child left with that uid is one."""
    me = os.getpid()
    for _ in range(50):
        left = 0
        try:
            procs = uid_procs(uid)
        except OSError:
            return
        for pid, parent in procs.items():
            if parent != me:
                continue
            try:
                if os.waitpid(pid, os.WNOHANG)[0] == 0:
                    left += 1
            except ChildProcessError:
                pass
        if not left:
            return
        time.sleep(0.02)


STAMPS = 8192  # the most lines of a step's output that get the time they came in


def drain(fd, keep, limit, box, t0=None):
    """Reads a step's output pipe to its end: box["data"] is the first keep bytes, and box["over"] is set once
    more than limit came in all. It reads on past that (and drops it), so the program never blocks on a write.
    With t0 (time.monotonic()), box["stamps"][k] is when the k-th line of the data came in, in ms since t0: a
    clock the program can't reach. The app times a speed test by it (server/src/jobs/results.js)."""
    data = bytearray()
    total = 0
    stamps = box["stamps"] = [] if t0 is not None else None
    try:
        while True:
            b = os.read(fd, 65536)
            if not b:
                break
            total += len(b)
            if len(data) < keep:
                part = b[:keep - len(data)]
                if stamps is not None and len(stamps) < STAMPS:
                    at = round((time.monotonic() - t0) * 1000, 2)
                    stamps.extend([at] * min(part.count(b"\n"), STAMPS - len(stamps)))
                data += part
            if total > limit:
                box["over"] = True
    except OSError:
        pass
    box["data"] = bytes(data)


SIGCHLD_BIT = 1 << (signal.SIGCHLD - 1)
CLK_TCK = os.sysconf("SC_CLK_TCK")
PAGE = os.sysconf("SC_PAGE_SIZE")


class Usage:
    """What all of a step's processes use together: CPU seconds and resident memory. The rlimits count each
    process on its own, so a job that starts several would get its budget several times over, and keep other
    slots' jobs from the CPU while it did. Sampled as the step runs: a process that has gone counts with what
    it had used when last seen, unless one of the step's processes collected it (its parent, whose own count
    then has it: unless that parent ignores SIGCHLD, which collects children without counting them)."""

    def __init__(self, uid):
        self.uid = uid
        self.live = {}  # (pid, start time) -> (CPU ticks, its own and collected children's; parent pid; SigIgn)
        self.gone = 0
        self.cpu = 0.0
        self.rss = 0

    def sample(self):
        seen = {}
        rss = 0
        want = f"\nUid:\t{self.uid}\t"
        for name in os.listdir("/proc"):
            if not name.isdigit():
                continue
            try:
                with open(f"/proc/{name}/status") as f:
                    st = f.read()
                if want not in st:
                    continue
                ign = int(re.search(r"^SigIgn:\s*([0-9a-fA-F]+)", st, re.M).group(1), 16)
                with open(f"/proc/{name}/stat") as f:
                    s = f.read()
                rest = s[s.rindex(")") + 2:].split()  # rest[k - 3] is field k of proc(5)
                ticks = int(rest[11]) + int(rest[12]) + int(rest[13]) + int(rest[14])
                seen[(int(name), int(rest[19]))] = (ticks, int(rest[1]), ign)
                rss += int(rest[21]) * PAGE
            except (OSError, ValueError, AttributeError, IndexError):
                continue
        alive = {pid: v for (pid, _), v in seen.items()}
        for key, (ticks, parent, _) in self.live.items():
            if key in seen:
                continue
            p = alive.get(parent)
            if p is None or p[2] & SIGCHLD_BIT:
                self.gone += ticks
        self.live = seen
        self.cpu = (self.gone + sum(v[0] for v in seen.values())) / CLK_TCK
        self.rss = rss


def _read(path):
    try:
        with open(path) as f:
            return f.read().split()
    except OSError:
        return None


def container_cpus():
    """The CPUs the container may use: its CPU quota (cgroup v2 or v1) where it has one, else the ones it sees."""
    n = len(os.sched_getaffinity(0))
    try:
        v2 = _read("/sys/fs/cgroup/cpu.max")  # "200000 100000", or "max 100000"
        if v2 and v2[0] != "max":
            return max(0.5, min(n, int(v2[0]) / int(v2[1])))
        quota, period = _read("/sys/fs/cgroup/cpu/cpu.cfs_quota_us"), _read("/sys/fs/cgroup/cpu/cpu.cfs_period_us")
        if quota and period and int(quota[0]) > 0:
            return max(0.5, min(n, int(quota[0]) / int(period[0])))
    except (ValueError, ZeroDivisionError):
        pass
    return n


def container_pids():
    """The container's process limit (pids_limit), or None when it has none or it can't be read."""
    for path in ("/sys/fs/cgroup/pids.max", "/sys/fs/cgroup/pids/pids.max"):
        v = _read(path)
        if v and v[0].isdigit():
            return int(v[0])
    return None


class Throttle:
    """Holds a job to its share of the CPU while it runs. The kernel shares the CPU out by thread, so a job running
    eight busy processes would get eight times what a classmate's one gets, and their runs, speed tests among
    them, would crawl. A job may keep share() CPUs busy on average, at most cores (its language's runtime's own
    threads), and a short burst more: past that, all its processes are stopped until it's back within its
    share. check(cpu) is given its CPU seconds so far (Usage)."""

    BURST = 0.3  # CPU seconds over its share a job may use before it waits

    def __init__(self, uid, cores, share):
        self.uid, self.cores, self.share = uid, cores, share
        self.tokens = self.BURST
        self.cpu, self.t = 0.0, time.monotonic()
        self.stopped_s = 0.0

    def check(self, cpu):
        now = time.monotonic()
        rate = max(0.2, min(self.cores, self.share()))
        self.tokens = min(self.BURST, self.tokens + rate * (now - self.t) - max(0.0, cpu - self.cpu))
        self.cpu, self.t = cpu, now
        if self.tokens >= 0:
            return
        pause = min(0.25, -self.tokens / rate)
        signal_uid(self.uid, signal.SIGSTOP)
        try:
            time.sleep(pause)
        finally:
            signal_uid(self.uid, signal.SIGCONT)
        self.stopped_s += pause


def signal_uid(uid, sig):
    """sig to each of the uid's processes, from here (no fork: the job may have used up the container's)."""
    for _ in range(2):  # (one it started just then: once more)
        try:
            pids = uid_procs(uid)
        except OSError:
            return
        for p in pids:
            try:
                if p > 1:
                    os.kill(p, sig)
            except OSError:
                pass


class Pool:
    """The runner's slots: slot k runs its jobs as uid uid_base + k, in jobs/k."""

    def __init__(self, n, uid_base, jobs):
        self.uid_base, self.jobs = uid_base, jobs
        self.busy = 0  # slots with a job
        self.q = queue.Queue()
        for k in range(n):
            self.q.put(k)
        self.dirty = set()  # slots whose last job couldn't be cleaned up after: tried again before the next one

    def clean(self, slot):
        """The slot as a job finds it: none of its uid's processes left, nothing left in its job area. False
        when that couldn't be done."""
        ok = kill_uid(self.uid_base + slot)
        area = os.path.join(self.jobs, str(slot))
        try:
            names = os.listdir(area)
        except OSError:
            return ok
        for name in names:
            path = os.path.join(area, name)
            try:
                if os.path.isdir(path) and not os.path.islink(path):
                    shutil.rmtree(path)
                else:
                    os.unlink(path)
            except OSError:
                ok = False
        return ok

    def give(self, slot):
        """A slot back once its job is done: only clean, so nothing of one job's (a process, a thread, a file) is
        there for the next."""
        self.busy -= 1
        try:
            if not self.clean(slot):
                self.dirty.add(slot)
                print(f"runner: slot {slot} not clean after its job; it waits until it is", flush=True)
        except Exception as e:
            self.dirty.add(slot)
            print("runner: cleaning up a slot failed:", repr(e), flush=True)
        self.q.put(slot)

    def take(self, wait_s):
        """A free, clean slot, or queue.Empty after wait_s."""
        deadline = time.monotonic() + wait_s
        while True:
            slot = self.q.get(timeout=max(0.01, deadline - time.monotonic()))
            if slot not in self.dirty:
                self.busy += 1
                return slot
            try:
                clean = self.clean(slot)
            except Exception:
                clean = False
            if clean:
                self.dirty.discard(slot)
                print(f"runner: slot {slot} clean again", flush=True)
                self.busy += 1
                return slot
            self.q.put(slot)
            if time.monotonic() >= deadline:
                raise queue.Empty()
            time.sleep(0.5)
