'use strict';
// How long student data is kept: two windows the admin sets (Settings, Keeping student data), in days, or
// null to keep it for good.
// - results: a quiz given (a run) and everything in it (the attempts with their answers, scores and grades)
//   goes this long after the run ended: when it closed, or for one left open, its last activity. An exam and
//   its corrections go together, at the later of the two, since corrections change the exam's grades.
//   Quizzes and classes stay: they're the teacher's. A deleted (archived) quiz or class that was only kept
//   for those results goes with them, as when the teacher deletes the run.
// - monitoring: what shows how a student took the quiz rather than what they scored: their network address
//   and browser, the activity log (events), mouse trails, typing replays, the device cookie's hash, the screen
//   mark, time per question, and a closed run's network lock (it lists the students' networks). Their
//   integrity status and its counts (strikes, warnings, time away) stay with the results: an invalidated
//   attempt counts as 0.
// Teachers see each run's date on Recent, and a notice on the dashboard a month ahead (WARN_MS). Shortening
// a window, or the first start with this, never deletes anything sooner than a month later, so the notice
// always comes first. Backups go once older than the shorter window: a backup mustn't keep what the database
// may not.
//
// It runs before every nightly backup (backups.js nightly) and at every start, so a restored backup loses
// what's past its time before anyone sees it. Deleting needs no teacher's key: rows and fields go whole,
// sealed or not. node:sqlite is synchronous, so it works in small batches, each its own transaction, with
// other requests let in between; secure_delete zeroes what was freed, and the write-ahead log is emptied
// after. The file itself only shrinks on a VACUUM: freed pages are reused.
const { db, q, tx } = require('./db');
const store = require('./store');
const B = require('./backups');

const DAY = 86400e3;
const WARN_MS = 30 * DAY;
const KEY = 'retention';
const LAST = 'retention_last';
const DEFAULTS = { results: 365, monitoring: 90 };
const LIMITS = { results: [30, 3650], monitoring: [7, 3650] };
const BATCH = 500; // rows a statement deletes at once
const ATTEMPTS = 100; // attempts a batch works on

const readSetting = (k) => { const r = q('SELECT v FROM settings WHERE k = ?').get(k); try { return r ? JSON.parse(r.v) : null; } catch (e) { return null; } };
const writeSetting = (k, v) => q('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, JSON.stringify(v));

// { results, monitoring, resultsSince, monitoringSince }: the windows, and when each last became stricter
// (nothing newly due is deleted until a month after that). The first read stores the defaults, from now.
function policy() {
  let s = readSetting(KEY);
  if (!s || typeof s !== 'object') {
    const now = Date.now();
    s = { ...DEFAULTS, resultsSince: now, monitoringSince: now };
    writeSetting(KEY, s);
  }
  return s;
}
const okDays = (v, [lo, hi]) => v === null || (Number.isInteger(v) && v >= lo && v <= hi);
// The admin's change. A window that gets stricter (shorter, or from never) starts its month's notice now.
function setPolicy(next) {
  const s = policy();
  const out = Object.assign({}, s);
  for (const k of ['results', 'monitoring']) {
    const v = next[k] === null || next[k] === 'never' ? null : Number(next[k]);
    if (!okDays(v, LIMITS[k])) throw new Error(`bad ${k}`);
    if (v !== null && (s[k] === null || v < s[k])) out[k + 'Since'] = Date.now();
    out[k] = v;
  }
  writeSetting(KEY, out);
  return out;
}

// When something whose clock ended at `end` is deleted under window `days` (null: never)
const dueAt = (end, days, since) => (days == null ? null : Math.max(end + days * DAY, (since || 0) + WARN_MS));

// Every run (or one teacher's): when it ended, and when its results are deleted (deletesAt, null: never).
// A run's group is the exam it corrects, or itself; the group's runs share the latest end.
function runDates(ownerId) {
  const s = policy();
  const rows = q(`SELECT r.id, r.owner_id, r.quiz_id, r.roster_id, r.code, r.status, COALESCE(r.corrects, r.id) AS grp,
      CASE WHEN r.status = 'closed' AND r.closed_at IS NOT NULL THEN r.closed_at
        ELSE MAX(r.created_at, COALESCE((SELECT MAX(MAX(a.created_at, COALESCE(a.started_at, 0), COALESCE(a.submitted_at, 0), COALESCE(a.last_beat, 0)))
          FROM attempts a WHERE a.run_id = r.id), 0)) END AS ended
    FROM runs r WHERE ? IS NULL OR r.owner_id = ?`).all(ownerId || null, ownerId || null);
  const groupEnd = new Map();
  for (const r of rows) groupEnd.set(r.grp, Math.max(groupEnd.get(r.grp) || 0, r.ended));
  for (const r of rows) r.deletesAt = dueAt(groupEnd.get(r.grp), s.results, s.resultsSince);
  return rows;
}
// A teacher's runs whose results go within the month, soonest first (the dashboard's notice). rows: their
// runDates, when the caller has them already.
function expiring(ownerId, rows) {
  const soon = Date.now() + WARN_MS;
  return (rows || runDates(ownerId)).filter((r) => r.deletesAt != null && r.deletesAt <= soon).sort((a, b) => a.deletesAt - b.deletesAt);
}

const yieldNow = () => new Promise((resolve) => setImmediate(resolve));
// Runs a DELETE that removes at most BATCH rows a time until there are none left, letting requests in between
async function drain(sql, ...args) {
  let n = 0;
  for (;;) {
    const changes = tx(() => q(sql).run(...args).changes);
    n += changes;
    if (changes < BATCH) return n;
    await yieldNow();
  }
}
// ids as one argument, for IN (SELECT value FROM json_each(?))
const idList = (ids) => JSON.stringify(ids);
const IN = 'IN (SELECT value FROM json_each(?))';

async function dropMonitoringRows(ids) {
  const list = idList(ids);
  await drain(`DELETE FROM events WHERE id IN (SELECT id FROM events WHERE attempt_id ${IN} LIMIT ${BATCH})`, list);
  await drain(`DELETE FROM mouse WHERE rowid IN (SELECT rowid FROM mouse WHERE attempt_id ${IN} LIMIT ${BATCH})`, list);
  await drain(`DELETE FROM code_edits WHERE rowid IN (SELECT rowid FROM code_edits WHERE attempt_id ${IN} LIMIT ${BATCH})`, list);
}

// A run and everything in it, as the teacher's Delete does (teacher/runs.js), in batches
async function deleteRun(run) {
  const ids = q('SELECT id FROM attempts WHERE run_id = ?').all(run.id).map((x) => x.id);
  for (const id of ids) store.forget(id);
  store.notices.delete(run.id);
  for (let i = 0; i < ids.length; i += ATTEMPTS) {
    await dropMonitoringRows(ids.slice(i, i + ATTEMPTS));
    await yieldNow();
  }
  await drain(`DELETE FROM attempts WHERE id IN (SELECT id FROM attempts WHERE run_id = ? LIMIT ${BATCH})`, run.id);
  tx(() => {
    q('DELETE FROM failed_ids WHERE run_id = ?').run(run.id);
    // the log's entries about it: a message to the class or a student is in its note
    q(`DELETE FROM audit WHERE attempt_id ${IN}`).run(idList([run.id, ...ids]));
    q('DELETE FROM runs WHERE id = ?').run(run.id);
    if (!q('SELECT 1 FROM runs WHERE quiz_id = ? LIMIT 1').get(run.quiz_id)) q('DELETE FROM quizzes WHERE id = ? AND archived = 1').run(run.quiz_id);
    if (!q('SELECT 1 FROM runs WHERE roster_id = ? LIMIT 1').get(run.roster_id)) q('DELETE FROM rosters WHERE id = ? AND archived = 1').run(run.roster_id);
    // students taken off the class, kept only for these results
    q(`DELETE FROM roster_students WHERE roster_id = ? AND removed = 1 AND NOT EXISTS (SELECT 1 FROM attempts WHERE student_id = roster_students.id)`).run(run.roster_id);
  });
  store.quizCache.delete(run.quiz_id);
  for (const id of ids) store.forget(id); // loaded again meanwhile (a teacher looking at it)
  return ids.length;
}

// Attempts whose monitoring data is due: finished (or in a closed run), last used before the cutoff, and
// not cleared since. Last used: the latest of its own times and its run's closing.
function monitoringDue(cutoff) {
  return q(`SELECT id FROM (SELECT a.id, a.watch_cleared,
      MAX(a.created_at, COALESCE(a.started_at, 0), COALESCE(a.submitted_at, 0), COALESCE(a.last_beat, 0),
        CASE WHEN r.status = 'closed' THEN COALESCE(r.closed_at, 0) ELSE 0 END) AS used
      FROM attempts a JOIN runs r ON r.id = a.run_id
      WHERE NOT (r.status = 'open' AND a.status IN ('waiting', 'admitted', 'active')))
    WHERE used <= ? AND (watch_cleared IS NULL OR watch_cleared < used)`).all(cutoff).map((x) => x.id);
}
async function clearMonitoring(ids) {
  for (let i = 0; i < ids.length; i += ATTEMPTS) {
    const part = ids.slice(i, i + ATTEMPTS);
    await dropMonitoringRows(part);
    const now = Date.now();
    tx(() => q(`UPDATE attempts SET ip = NULL, user_agent = NULL, pin_ip = NULL, device = NULL, mark = NULL, q_time = NULL, watch_cleared = ?
      WHERE id ${IN}`).run(now, idList(part)));
    // one in memory (a report open) would write some of it back on its next save
    for (const id of part) {
      const a = store.attempts.get(id);
      if (a) Object.assign(a, { ip: null, userAgent: null, pinIp: null, device: null, mark: null, qTime: {}, eventCount: null });
    }
    await yieldNow();
  }
}

// What's past its time goes. -> { at, runs, attempts, monitored, networkLocks, backups }
async function run() {
  const s = policy();
  const now = Date.now();
  const done = { at: now, runs: 0, attempts: 0, monitored: 0, networkLocks: 0, backups: 0 };
  if (s.results != null) {
    for (const r of runDates(null).filter((x) => x.deletesAt != null && x.deletesAt <= now)) {
      // still due: the deletes before it let requests in, and its teacher may have reopened it meanwhile
      const still = runDates(r.owner_id).find((x) => x.id === r.id);
      if (!still || still.deletesAt == null || still.deletesAt > Date.now()) continue;
      done.attempts += await deleteRun(r);
      done.runs++;
    }
  }
  if (s.monitoring != null && now >= (s.monitoringSince || 0) + WARN_MS) {
    const cutoff = now - s.monitoring * DAY;
    const ids = monitoringDue(cutoff);
    await clearMonitoring(ids);
    done.monitored = ids.length;
    done.networkLocks = q("UPDATE runs SET ip_lock = NULL, lock_host = NULL WHERE status = 'closed' AND ip_lock IS NOT NULL AND closed_at <= ?").run(cutoff).changes;
  }
  // backups: no older than the shorter window (one still in its month's notice doesn't count yet)
  const ages = ['results', 'monitoring'].filter((k) => s[k] != null && now >= (s[k + 'Since'] || 0) + WARN_MS).map((k) => s[k] * DAY);
  if (ages.length) done.backups = B.expire(Math.min(...ages));
  const any = done.runs || done.monitored || done.networkLocks;
  if (any) db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); // the deleted rows' copies leave the log too
  writeSetting(LAST, done);
  if (any || done.backups) {
    const note = `results of ${done.runs} runs (${done.attempts} attempts), monitoring of ${done.monitored} attempts, ${done.backups} backups`;
    q('INSERT INTO audit (t, action, attempt_id, note, teacher_id) VALUES (?, ?, NULL, ?, NULL)').run(now, 'retention', note);
    console.log(`Retention: deleted ${note}.`);
  }
  return done;
}
let running = null;
// One at a time: a second call while one runs waits for it.
function sweep() {
  if (!running) running = run().finally(() => { running = null; });
  return running;
}
const lastSweep = () => readSetting(LAST);

module.exports = { DAY, WARN_MS, LIMITS, policy, setPolicy, runDates, expiring, sweep, lastSweep };
