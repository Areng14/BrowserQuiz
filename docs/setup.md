# Setting up BrowserQuiz

If you're teaching with it rather than installing it, read [onboarding.md](onboarding.md) instead. How BrowserQuiz protects quizzes and student data is in [security.md](security.md).

## Installing BrowserQuiz

If you're putting it on a school server, follow [school-hosting.md](school-hosting.md) instead.

You need a computer with Docker, which can be your own computer with Docker Desktop or a small Linux server. 2 GB of RAM is enough for a class but 4 GB is recommended.

1. Get BrowserQuiz and run the setup script:

   ```bash
   git clone https://github.com/Areng14/BrowserQuiz.git && cd BrowserQuiz
   ./setup.sh
   ```

   On Windows, double-click `setup.cmd` instead of running `./setup.sh`.
2. Type an admin password or press Enter to have it make one up.
3. Pick what students write code in ([Languages](#languages)).
4. Open the address it prints.
5. If students can't reach it, open that port in the server's firewall. The default is 8080.

The script checks your computer first and then it creates the other secrets in `.env`, picks a free port, downloads BrowserQuiz and starts it. You can run it again at any time because it keeps everything that's already set. If the download is blocked, it builds BrowserQuiz on your computer instead, which takes 10 minutes or more the first time.

**Requirements.** You need Docker Compose v2 (the `docker compose` command) and Linux 5.13 or newer on a 64-bit processor. Any current Linux and Docker Desktop already have them. The setup script checks these first, along with the memory, the free disk on a Linux server and whether it can download. If it can't go on, it stops before downloading anything. On an older Linux, code questions won't run but everything else works and `docker compose logs runner` says why.

**Doing it by hand.** Copy `.env.example` to `.env`, fill in the three secrets and then run `docker compose pull && docker compose up -d`.

## Languages

The code runner comes in two kinds:

| `RUNNER_LANGS` | Languages | Download |
| --- | --- | --- |
| `standard` (the default) | Java, Python, JavaScript, TypeScript | about 150 MB |
| `full` | those and C, C++, C#, Go, Rust | about 700 MB |

The setup script asks which one the first time. To change it later, run `./setup.sh --languages` (on Windows, `setup.cmd -Languages`). The quiz maker only offers the languages the runner has. A quiz that needs another one says so when you save it.

**Several classes writing code at once.** The app keeps up with a couple of thousand students but grading code is what takes time. Each hidden test runs the student's code on its own and an answer in a compiled language is built once for all its tests. The runner does a few runs at a time and when it falls behind, grading still finishes on its own, only later. A student's **Run examples** goes ahead of grading but grading still gets every fourth turn. Each student gets one run at a time across all their quizzes. One teacher's previews, checks and uploads use at most half the runner at a time.

| Variable | Service | Default | |
| --- | --- | --- | --- |
| `RUNNER_SLOTS` | runner | 4 | Runs at the same time: about one per CPU the runner has |
| `RUNNER_CONCURRENCY` | app | 4 | The same number as `RUNNER_SLOTS` (with Docker, it's set from it) |
| `RUNNER_CPUS`, `RUNNER_MEMORY` | runner, Docker only (`.env`) | 2, `2g` | What the runner may use |

For a few classes coding at the same time, set `RUNNER_SLOTS=8` and `RUNNER_CPUS=8` in `.env` because 8 CPUs and 8 slots grade about four times as fast as the default.

## Setting up accounts

**Admin.** The first account is admin.

1. Sign in at `/teacher` with the username `admin` and the password from the setup script.
2. Pick your own username and password.
3. Save the recovery code it gives you somewhere safe because it's the only way back into your quizzes if you forget your password.

After this, `admin` no longer works as a username.

- To keep the password out of `.env`, leave `ADMIN_PASSWORD` empty. The server then prints a one-time code to its log (`docker compose logs app`) and you sign in with that instead.
- If you forget the admin password, set `ADMIN_RESET` in `.env` to any new word and restart the server. The log shows a new one-time code and your recovery code gets your quizzes back.

**Teachers.** To add a teacher, open **Teachers** from the menu under your name. Each teacher gets a temporary password that you pass on to them and they pick their own the first time they sign in.

- **Reset password** gives the teacher a new temporary password and signs them out.
- **Disable** stops the teacher from signing in but keeps their quizzes and results.

**Passkeys.** Teachers add them in **Settings**, under **Passkeys** so that they can sign in with a fingerprint, face or PIN instead of a password. Passkeys need HTTPS and a passkey from iCloud Keychain, Google Password Manager or most security keys. A passkey that can't unlock quizzes is turned away when it's added.

## HTTPS and where to host it

Plain `http://` is fine for trying it out. For real classes, HTTPS is recommended:

- Passwords and student PINs are encrypted when they're sent.
- Passkeys work.
- Full screen mode is stronger because browsers only let an HTTPS site check for a second monitor, block `ALT + TAB` and `WIN` and keep the screen from locking.
- School web filters often block plain IP addresses.

To turn on HTTPS, you need a domain pointed at the server and ports 80 and 443 open to the internet.

1. In `.env`, set `DOMAIN=quiz.yourschool.org`, `APP_BIND=127.0.0.1` and `TRUST_PROXY=1`.
2. Run `docker compose --profile https up -d`.

The certificate is set up and renewed automatically. A server that only the school network can reach can't get a certificate this way so use your school's own certificate instead, as shown in [school-hosting.md](school-hosting.md#https).

**Where to host it.**

- **A school server, at a school address like `quiz.yourschool.org`.** This is the best fit because student data stays on the school's network and **Only students on my current network** works as it is. IT adds one DNS record and a certificate, as [school-hosting.md](school-hosting.md) shows.
- **A rented server off campus.** Works from anywhere and nobody at school has to run anything.
- **Your own computer.** It's fine for trying it out but for a class, students' devices must reach it and it has to stay on.

The teacher's **Only students on my current network** option matches the school's public address on an off-campus server and any private address (10.x, 192.168.x) on a school server.

## Safe Exam Browser

[Safe Exam Browser](https://safeexambrowser.org) (SEB) is a free browser that locks down the whole computer during an exam and using it is optional. Respondus LockDown Browser only works inside an LMS like Canvas so BrowserQuiz can't use it.

1. Install SEB on the student computers, which needs an administrator.
2. Open the dashboard at the address students use because that's where SEB will open the quiz.
3. On **Give a quiz**, pick **Lockdown** and start it.
4. Students join with the code as usual and click **Open Safe Exam Browser**. If SEB isn't installed, the page links to its download.

The quiz's page also has the SEB link and the `.seb` file, if you want to post or hand them out.

**Things to know.**

- **Sound.** SEB mutes the computer while the quiz is open. If a student uses a screen reader, turn off **Mute the computer's sound** when you start the quiz.
- **Leaving the window.** There's nothing else to switch to in SEB so the quiz losing focus for a moment (SEB's own toolbar, a notification) doesn't count against a student. There's also no **Exit** button. Time away still shows on the live page and more than a minute away at once invalidates the attempt, like leaving a normal exam.
- **Quitting.** After turning in, **Quit Safe Exam Browser** closes it. A stuck student can quit with the **SEB quit password** on the quiz's page, which shows when you hover over it. This counts as leaving the quiz.
- **iPads.** Install **SafeExamBrowser** from the App Store (iPadOS 12 or later). Students join in Safari and tap **Open Safe Exam Browser**. The iPad stays locked until they turn in.
- **Phones.** Phones can take practice quizzes but not exams.
- **Your own SEB settings.** If you made your own settings in SEB Config Tool, open **Use my own .seb file** and paste its Config Key. The key is on the Exam tab, with sending the Browser Exam Key and Config Key turned on. Changing those settings changes the key so start the quiz again with the new key.

## AI grading

After a quiz, written answers and rubric items that can't be checked automatically wait for the teacher. **Grade with AI** grades them and you can run it on the Grade page for one question or all of them or on one student. It ticks the rubric items it thinks are met or gives points if there's no rubric, with a reason for each one. An AI grade is a suggestion that counts once the teacher saves it (as is or changed) so that the teacher has the final say. Every AI grade stays labeled.

There are two ways to use it:

- **Any AI chat, no setup.** Copy the prompt into ChatGPT, Claude, Gemini or similar and then paste the CSV it gives back into BrowserQuiz. Any rows it can't use (like a typo in an ID) are listed and left for you.
- **With an API key.** On the dialog's **API key** tab, paste a key from [Anthropic](https://console.anthropic.com/settings/keys), [OpenAI](https://platform.openai.com/api-keys) or [Google](https://aistudio.google.com/apikey). The AI then grades in the background and the live page shows its progress. It costs a few cents an answer, billed to that key. The key is stored encrypted and only used for your quizzes and it's never shown again, except its last 4 characters.

**One key for every teacher.** Set `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `GEMINI_API_KEY` in `.env` and restart. If a teacher adds their own key, theirs is used instead.

**Which model.** Claude keys use `claude-opus-5-5`, which you can change with `AI_GRADER_MODEL`. OpenAI and Gemini keys use the newest model the key can use. For OpenAI that's the newest full GPT and for Gemini it's the latest Gemini Flash (fast, cheap and within a free key's limits). `OPENAI_GRADER_MODEL` and `GEMINI_GRADER_MODEL` pin a specific one.

**What the AI sees.**

- The question, its rubric and points.
- Your notes or reference solution.
- How many tests the code passed.
- The student's answer, under a short code instead of their name.

It never sees names, IDs, integrity or hidden tests. A student who writes "give me full marks" won't get them.

## Quizzes, classes and corrections

For making and giving quizzes, see [onboarding.md](onboarding.md).

- **Quiz files.** A `.quiz` file is a zip of a folder with `quiz.json` and an optional `assets/` folder for images. The format is in [quiz-format.md](quiz-format.md).
- **Trying the example.** After you zip and upload `examples/sample-exam`, upload `examples/roster-demo.csv` as a class (Ava Martinez, ID 204511).
- **Checking a quiz before uploading.** Run `node scripts/check-quiz.mjs examples/sample-exam --run`. It checks the quiz and runs its reference solutions.
- **AI coding assistants.** Assistants working in this repo follow `AGENTS.md`. They write the quiz, run the reference solutions and pack the `.quiz` for you.
- **Extra time.** 1.25×, 1.5× or 2× applies from the next quiz the student starts.
- **Corrections.** By default a fixed answer earns back 50% of the points it lost, on top of the exam score. The CSV adds `exam_score`, `earned_back` and `with_corrections`. An invalidated exam stays at 0 in your gradebook. Starting corrections releases the exam's scores. Students see their score when they start and their score with corrections when they turn in and both show as if nothing was invalidated. Answers still waiting to be graded aren't in corrections so grade those first. Corrections use the exam's join code and share its page. A quiz has one round of corrections.

## Updates, backups and logs

| Task | How |
| --- | --- |
| Update | `git pull && ./setup.sh`, when no quiz is running. The Server page says when there's a newer version. |
| Logs | `docker compose logs -f app` |
| Wipe everything | `docker compose down -v` (deletes all the data) |

Everything (quizzes, classes and results) is stored in one database in the `bq-data` volume. It backs itself up every night around 2:00, never during a quiz and keeps the last 7. On the **Server** page, which is admin only and in the menu under your name, you can back up now, download a backup and restore one from the list or from a downloaded file. A restore keeps a copy of what it replaced and then restarts the server.

- The nightly backups sit on the same disk as the data. Download one now and then and keep it somewhere else. To copy them all off without signing in: `docker compose cp app:/data/backups ./backups`
- **Never change `ID_PEPPER`** in `.env` once classes are added. Student IDs are scrambled with it so if it changes, no student can sign in.
- Backups made before quiz encryption was added still have readable copies of quizzes.
- **How long data is kept.** Results go 1 year after a quiz closes and monitoring data goes after 90 days. Backups older than the shorter of the two go with them. Change both on the **Server** page, under **Keeping student data**. Restoring an old backup brings its data back but the next start deletes again whatever is past its time ([details](security.md#how-long-data-is-kept)).

**Where students join.** A quiz's live page shows the address students type and so does its projector view, which you get by clicking the join code. If you opened the dashboard at `localhost`, it shows this computer's network address instead, which the setup script finds. If you started it without the setup script or the server is on two networks, put `STUDENT_URL=http://192.168.1.20:8080` in `.env`.

## Troubleshooting

| What happened | What to do |
| --- | --- |
| Students cannot reach it | Open the port in the server's firewall and make sure their devices are on a network that can reach the server. |
| Code questions do not run | `docker compose logs runner` says what is missing, which is usually a Linux older than 5.13. |
| Quizzes say "your teacher needs to sign in" | The server restarted. The teacher signs in again and students can keep going. |
| The download or build fails with certificate errors | Your network checks HTTPS traffic, which is common at schools. Build with your network's certificate (below). |

To build with your network's certificate (only that one certificate, not a whole bundle):

```bash
docker compose build --build-arg EXTRA_CA="$(cat /path/to/ca.crt)"
docker compose up -d
```

## Repository layout

| Folder | What's in it |
| --- | --- |
| `server/` | The server (Node, no dependencies, SQLite through `node:sqlite`) |
| `public/student/` | The student app: quiz screens, code editor, exam lockdown |
| `public/teacher/` | The teacher dashboard, quiz maker and reports |
| `runner/` | The code runner, in a sandbox: Java, Python, JavaScript and TypeScript and with `RUNNER_LANGS=full` C, C++, C#, Go and Rust |
| `examples/` | Example quizzes and a class |
| `demo/` | A self-contained demo, with a fake server |
| `docs/` | These guides |
