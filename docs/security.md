# Security and privacy

## What reaches the student's browser

- **What students get.** Only the questions, the sample tests and the starter code. Answers, explanations, hidden tests, reference solutions and rubrics never reach their browser.
- **Locked and timed parts.** A part's questions, images and directions reach the browser only when that part opens. Until then the browser has each question's type and points. It uses them to lay out the parts.
- **Practice review.** In practice mode, the review after turning in shows answers, explanations and reference solutions. It still shows no hidden tests or rubrics. If you already gave a quiz as practice, the dashboard asks before you give it as a graded quiz.
- **Images.** A quiz's images only load once the student has started. Only the images their quiz shows will load. An image that is only in an answer key stays on the server.
- **Hidden tests.** The sandbox only gets the student's code and the inputs. The expected outputs stay on the server and are compared there. Saved results don't keep them either.

## How student code is run

Student code runs in its own container. With Docker Compose, that container is on a network with no way out to the internet. Wherever it runs, each job:

- runs as its own user (picked at random when the runner starts). Everything it started is stopped and cleaned up before the next job gets its slot
- can only write to its own job folder, so it can't touch other jobs or the system (Landlock). When grading, each hidden test runs in its own process with a fresh copy of that folder. That way one test can't leave anything behind for the next. Only a compiled C, C++, Go or Rust answer can run as a program from that folder. Everything else can only run the language's own tools
- cannot open any network connections, so it cannot reach anything (seccomp, plus Landlock on newer kernels)
- has limits on CPU time, memory, processes, file size, disk use and run time. CPU time and memory count all of a job's processes together. Starting more processes gets it no more. Each slot writes to its own space (its own tmpfs with Docker Compose). So one job filling up its disk can't stop the others

The runner checks its own sandbox when it starts. If anything is missing, it refuses to run code.

**Fake results.** A result can only say what the code returned. The expected values aren't in the sandbox. Each run's results come back tagged with a random marker that only the test harness knows. The harness deletes its own files before student code runs. A job can't read its own memory (`/proc/self/mem`).

- **Speed tests** are timed twice: by the harness and by the runner. The runner's clock goes from when the harness's "clock starts" line comes in to when the result does. Code can't make its result come in before it's worked out. Writing out what came back is timed too. So a list that does its work only when it's read does it on the clock.
- **Java.** The harness writes through the real output stream it saved before student code ran. It stops the program if that stream was closed. `sun.misc.Unsafe` is not in the runner's Java.
- **Python.** Code that reaches into the harness (frames, closures, tracebacks, attributes by computed name, swapping `time.perf_counter` or `sys.stdout`) fails its speed tests.
- **JavaScript and TypeScript.** Node runs with its permission model. That means no inspector, child processes, worker threads or addons, and files only in the job's folder. The harness keeps its own copies of everything it uses before student code loads. It writes values out itself. So patching `JSON`, `Array.prototype` or `process.stdout` doesn't change what it reports.
- **C, C++, C#, Go and Rust.** There are no speed tests.
- **What is left.** The marker is in the same process as the student's code. Code can still find it (in Java, by loading native code of its own). If it then ends the program right after printing its own result, it can pass a speed test with `calls` above 1 by doing one call's work. The runner's clock still holds it to that one call.

## Encryption of quizzes and student data

Your quizzes and your students' data are encrypted with your key. Whoever hosts the server cannot read them.

- **How.** Quizzes and images are encrypted (AES-256-GCM) with your key. Only your password, recovery code or passkeys can unlock it. The person running the server cannot read them from the database or a backup.
- **Student data.** The same key encrypts students' names, their answers and scores, their network addresses and browsers, the details of what the quiz noticed, and typing replays. A leaked database only shows ids, times and counts. It doesn't show who anyone is or what they wrote. Anything saved before this was added gets encrypted the next time its teacher signs in.
- **Recovery code.** You see it once, when you first set your password. You can make a new one in Settings with your password. The old one stops working. Your key, quizzes and passkeys stay. If you forget your password, an admin reset plus that code (or one of your passkeys) gets your quizzes back. The temporary password alone isn't enough, even while the server has your key in memory. Without either one nobody can open them. You start over, and that also removes your passkeys.
- **After a restart.** The key stays in the server's memory from sign-in until the server restarts. Until you sign in again, your quizzes are locked. Students see "your teacher needs to sign in". Their app keeps their answers and keeps retrying. They also can't look up their names until then.
- **What is not covered.**
    - Quiz titles, class names, and counts like strikes and time away stay readable. They're tied to an id, not a name.
    - The server has to read a quiz to grade it. So a host who changes the server's code can get to a quiz while it's unlocked.
    - Admin's first password can come from `.env` (`ADMIN_PASSWORD`), which the host has anyway. Once admin signs in with it, they pick their own password and get their own key. From then on `.env` opens nothing.

## How long data is kept

The admin sets two times on the **Server** page (**Keeping student data**). A check runs every night before the backup. It also runs each time the server starts.

| What | Kept | What goes |
| --- | --- | --- |
| **Results** | 1 year after the quiz closes (6 months to 5 years, or never) | The quiz given and everything in it: each student's attempt, answers, scores and grades, integrity status, and the log's entries about it (such as a message to the class). An exam and its corrections go together, at the later date. A quiz left open counts from when it was last used. |
| **Monitoring** | 90 days after the quiz closes (30 days to 1 year, or never) | Network addresses and browsers, the activity log (what the quiz noticed), mouse trails, typing replays, the browser's device mark, the screen mark, time on each question, and a closed quiz's network lock. Scores and invalidations stay with the results. |
| **Backups** | No longer than the shorter of the two | Older backups of every kind are deleted. |

- **Not deleted:** quizzes and classes (they're the teacher's), teacher accounts, and the admin's log of what teachers did. A deleted quiz or class that was kept only for old results goes with those results. So does a student taken off a class.
- **Teachers are told first.** **Recent** shows when each quiz's results go. A month before, the dashboard says so, with **Download grades**. Making a time shorter never deletes anything sooner than a month later. Neither does the first start of a server that has this.
- **Restoring a backup** brings back what was in it. As soon as the server starts with it, it deletes again whatever is past its time. A backup downloaded and kept somewhere else is out of the server's reach. Delete it on the same schedule.
- **How it's deleted.** Rows and fields are deleted, sealed or not. No teacher's key is needed. Freed space is overwritten with zeros (`secure_delete`). The write-ahead log is emptied after. The database file only shrinks on a `VACUUM`. Until then the space is reused.
- **What it did** is on **Settings** (**Last checked**), in the server log, and in the admin's log as counts, never names.

## Privacy and signing in

- **Where data is stored.** Everything is stored in one SQLite database on your server. The pages don't load anything from other sites. Nothing is sent anywhere else, unless a teacher uses AI grading with an API key. Then answers go to that AI provider under a short code, never with names or IDs.
- **Student IDs** are stored scrambled with a secret from `.env` (HMAC) for signing in. They're also sealed with the teacher's key, so only that teacher can see them (**Show PINs** on a class, or one student's). They're never stored as plain text.
- **Other teachers' data.** A teacher asking for another teacher's quiz, class, run or student gets "not found".
- **Signing in.**
    - Passwords are hashed (scrypt), and wrong guesses are slowed down.
    - Passkeys (on HTTPS) sign in without a password and still unlock the teacher's quizzes. Each passkey keeps the teacher's key sealed with a secret only that passkey can give. It gives that secret after a fingerprint, face or PIN (the WebAuthn PRF extension). A passkey that can't do this isn't accepted. The one exception is admin while the password comes from `.env`. Every sign-in is checked against this site and a one-time challenge.
    - Adding a passkey asks for the password first, so nobody at an unlocked computer can add their own.
    - Session cookies can't be read by scripts or sent by other sites (HttpOnly, SameSite=Strict). Requests from other sites are refused.
    - Pages only run the app's own scripts (CSP).
    - Over plain HTTP, the teacher password and student IDs are sent unencrypted. Use HTTPS for a real class ([HTTPS](setup.md#https-and-where-to-host-it)).
- **Wrong PINs** lock a name for a moment, but only in the browser that typed them. So a classmate typing wrong PINs on purpose can't lock someone out. The live page shows how many wrong PINs were typed for a name. **Clear wrong PINs** resets it. Give PINs of at least 5 digits. Guessing is slowed down, not impossible.
- **Class list.** The name box only finds a name from its first letters. Each browser is only shown a handful of names. So someone with the join code can't list the whole class.

## Exam lockdown

- **Lockdown.** Exams run in full screen and catch students leaving the quiz. You can lock a quiz to your network. Each attempt stays on the network it started on. For big exams, use [Safe Exam Browser](setup.md#safe-exam-browser).
- **One tab.** A quiz open in two tabs only saves from the newest one. The older tab stops and offers to take the quiz back. That way an old copy can't overwrite newer answers. The student's activity shows **Opened in another tab**. That isn't a strike.
- **Offline when time runs out.** Say a student's connection is down when time runs out (or a timed part ends, or you end the quiz). If it comes back within 15 minutes, the answers they changed before then are taken. That happens once, from the tab that had the quiz. Answers changed after are dropped. So is everything once a practice review has shown the answers. The times come from their computer, checked against the last time the server heard from it. Their activity shows **Answers sent late** with how long they were offline. It isn't a strike.
- **The live page** shows who is where and anything that looks off, with the details. Students never find out whether they were flagged. Their screens look the same either way.
- **While an exam is open,** answers and scores stay hidden, even from you. Reports, replays, CSV and AI grading open once it's closed. **Watch** still shows a student's screen as they see it.
- **Limits.** No lockdown can stop everything, like a phone under the desk. It blocks the common ways out and records the rest. You still need to walk around the room.
