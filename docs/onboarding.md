# BrowserQuiz teacher onboarding

BrowserQuiz runs quizzes and CS exams in the browser. Students join with a 6-letter code and answer on their own laptops. Code questions run against hidden tests.

1. Sign in and save your recovery code.
2. Make a class.
3. Make a quiz.
4. Give it.
5. Watch it live, then grade.

**What students need.** A laptop with Chrome or Edge (or Safe Exam Browser), the join code and their PIN.

## First sign-in

The admin adds you as a teacher and gives you a temporary password.

1. Sign in with the temporary password, then pick your own.
2. Copy your recovery code somewhere safe because it is shown only once.
3. Optional: add a passkey in **Settings** so that you can sign in with a fingerprint or Windows Hello instead of a password.

**Recovery code.** Your quizzes and your students' data are encrypted with your own key. If you forget your password, this code is the only way back in. If you lose the code, make a new one in **Settings** while you still know your password and the old one stops working.

## Settings

Open **Settings** from the menu under your name. Each section has its own save button.

- **You.** Your name, your time zone and light or dark. The time zone sets the times on your quizzes, results and downloaded grades and light or dark is for this computer only.
- **Password, recovery code and passkeys.** Changing your password signs you out everywhere else.
- **Other devices.** How many other browsers are signed in as you, with a button to sign them all out.
- **Quiz defaults.** What **Give a quiz** starts with: the mode, your own `.seb` file's Config Key, muting the sound and the network lock. You can still change them each time.
- **Grading.** Hide names when grading. This is on unless you turn it off and while it's on, **Grade by question** shows Student 1, Student 2 and so on.
- **AI grading key.** Your own key for **Grade with AI**.

## Setting up a class

Students sign in by picking their name and typing their PIN, which is hidden as they type it. The class holds both.

1. Go to **Classes** and click **New class**.
2. Paste one student per line as `name, PIN` or paste only the name and BrowserQuiz makes a random 6-digit PIN. You can paste straight from a spreadsheet.
3. Click **Save**.

To use a spreadsheet saved as CSV instead, click **Upload class** and pick it. The class is named after the file so rename it if you need to and click **Save**.

**Which PIN to use.** The PIN is what stops someone from signing in as someone else so use something classmates don't know. Classmates often know each other's school IDs and a class number or computer number is easy to guess so the made-up PINs are the safest. **Print PINs** on a class prints a slip for each student to hand out. If a student forgets theirs, the eye next to their name shows only that one and so does **Show PIN** in their **⋯** menu on a quiz's live page. If PINs got around, **New PINs for everyone** in the class's **⋯** menu replaces them all but a quiz already started goes on.

**Extra time.** For a student with an accommodation, pick 1.25×, 1.5× or 2× next to their name or add it as a third column (`Ava Martinez, 204511, 1.5x`). Extra time applies to every timed quiz from then on.

## Making a quiz

Go to **Quizzes** and click **New quiz**. There are 10 question types: multiple choice, select-all, short answer, math, graphing, predict the output, trace tables, fill in the blanks, written answers and code. The quiz is one list, each question with its answer. Click a question to edit it in place and click **Done** when you're finished. Drag a question's grip to move it. Each part of the quiz is a section and you can drag its grip to move the whole section or hold Shift to move only its header.

**Writing it with AI.**

1. Click **Copy AI prompt**.
2. Paste it into ChatGPT or Claude and fill in the blanks at the top.
3. Click **Upload quiz** and pick the `.quiz` or `quiz.json` it gives back. You can also drop the files on the Quizzes page or paste it under **Paste a quiz.json**.

If the chat won't take a prompt that long, download it with the button next to **Copy AI prompt** and attach the file.

To add one question to a quiz you're making, open the arrow beside the **Add** button at the end of its questions and pick **From an AI**. That option has its own prompt and what the AI writes back goes straight into the quiz.

**Preview.** Check the quiz in **Preview** before you give it because it shows exactly what students see, runs code and gives you a score.

**Other options.** A quiz can also have a time limit, timed parts, a question pool, a calculator and more.

## Giving a quiz

1. Go to **Give a quiz** and pick the quiz, the class and a mode.
2. Click **Start quiz**.
3. Students join with the code on your screen. Click the code to make it bigger for a projector.

| Mode | Security | What students get | Good for |
| --- | --- | --- | --- |
| Full screen | Medium | Leaving the quiz window gets flagged but the student isn't notified | Most tests |
| Lockdown | High | They open a `.seb` file and Safe Exam Browser locks the whole computer | Big exams |
| Practice | None | No lockdown, plus answers and explanations once they turn it in | Homework and review |

**On the day.**

1. If everyone, you included, is on the school wifi, turn on **Only students on my current network**.
   In an exam, each student's quiz screen carries faint marks. If a photo of a quiz screen gets around, **Tools > Trace a photo** shows whose screen it was. Students are told their screen is marked.
   To give them until the bell, turn on **End at a set time** and pick it. Timers run until then in place of the quiz's time limit and timed parts keep their own clocks but get cut short by the bell. Extra time still counts so a student with 1.5× time gets 1.5× whatever the others get. No one can start after the end time.
2. Students go to the address on your screen, type the code, pick their name and type their PIN. You can also post
   the join link in your class's page (**Copy join link**, beside the address) so that students skip typing the code.
3. They read the rules and click **I agree**, which puts them in lockdown to wait.
4. Walk around the room. Check that each student is at the right computer and signed in as themselves.
5. Click **Start quiz**. Everyone starts together on one clock.

**Late students** start as soon as they agree to the rules. If their sign-in needs a look, for example on a new network or in a browser another student used, their row gets a **Start** button instead.

## Proctoring the quiz

The live page has one row per student, updated every couple of seconds. To get back to it, click **Open quiz** in the sidebar, which says **Open quizzes** when more than one is open.

- **The table.** Status, integrity, strikes, progress and time left. Scores show once you close an exam or once someone turns in a practice quiz. The progress bar's color shows whether a student is working, reading or idle. Click a column title to sort by it (name, progress and so on).
- **Watch.** Shows any student's quiz page, not their whole screen. **Message** there sends them a message.
- **Announce.** Pops up a message on everyone's screen. To message one student, use their row's ⋯.
- **Add time.** For one student, use their row. For everyone, use the quiz's ⋯ menu. By default students can still turn in once the original time is up. Untick **Can turn in when the original time is up** to keep everyone in until the new end.
- **Pause quiz** (the ‖ button beside **Announce**). Hides the questions and freezes the timer. Use it for breaks or emergencies.
- **Close quiz.** Ends the quiz and turns in every student's work.

**Integrity.** If a student leaves the quiz window during an exam, the attempt gets flagged but students never find out. You see when they left and for how long. If they had a good reason, click **Un-invalidate** to undo it.

A student who sat still for 2 minutes or more before leaving isn't flagged, because the screen may have locked, the computer may have gone to sleep or they may have fallen asleep. You get a notification instead (**Left after sitting idle**) and another if they're still gone after 10 seconds and you decide. If they change an answer within 5 seconds of coming back, the leave counts after all (**Answered right after coming back from idle**).

## Grading the quiz

Most questions grade themselves as soon as a student turns in. Only written answers and some rubric items wait for you.

Once you close it, the quiz's page shows three steps along the top: **Quiz**, **Grade** and **Scores**. The main button is always the next step.

- **Auto grading.** Multiple choice, select-all, short answer, predict the output, trace tables, fill in the blanks and code against the hidden tests.
- **Grade with AI.** Grades one question's written answers or all of them, on the **Grade** page and gives a reason for every grade. Each one counts once you save it, as is or changed.
- **Grade by question.** Grade it yourself: one question across the whole class, with feedback for each student. On code questions, **Run tests** runs their code against every test and **Edit a copy** shows what a fix would do. Code that doesn't compile, crashes on every test or fails an example (a sample test) comes here so that you can give partial credit. Once there are corrections, ⋯ has **Grade the quiz by question** and **Grade corrections by question**.
- **Release scores.** Once everything is graded, click **Release scores** or use **Release scores now** under ⋯ before that. Students type the same join code and their PIN and see their points and which questions they got right but never the answers. Tick **Let them do corrections** in the same dialog to start corrections too and students then see their score with **Start corrections** under it. The dialog remembers your choice. **Hide scores** takes them back. If you released them without corrections, **Start corrections** is under ⋯.
- **Corrections.** Students redo what they missed and earn back points. The page then shows each student's quiz score, what they fixed, the points earned back and their total. Corrections don't lock their computer so they can search online or ask friends. If you ask what went wrong, a fix earns points back only when they say. An answer left as it was in the quiz isn't a fix so it keeps the quiz's points and doesn't come to you to grade. An answer with no reason given when you asked for one doesn't come to you either. Quiz answers still to grade come before fixes. If someone missed the quiz, use **Reopen quiz** under ⋯. Only students who didn't take it can join and their score lands in the same table. If corrections are still open the quiz gets a new code until you close it, so give that code to whoever missed it. When they turn in, students see their new score, what corrections added and the questions they fixed in green.
- **Reports.** A class report (averages, the hardest questions, copied code, same wrong answers), a printable report per student and **Download grades**, a spreadsheet for your gradebook.
- **Regrade everyone** (under ⋯) grades every answer again with the version of the quiz they took. Points you gave by hand stay unless you untick **Keep points you gave by hand**. The exception is code whose tests now come out different, which goes back to the tests or to you if it still fails an example. A fixed answer key counts when you save it in **Edit quiz** and choose **Update scores**.
- **Grades.** Every quiz a class took, side by side: each student's percent, their average and the class's. Practice and open quizzes aren't in it and corrections are counted in the exam's score. **Download grades** there gives the whole table as a spreadsheet. Every quiz you've given, practice and open ones too, is on **Recent**.
- **Old results are deleted.** Your server keeps a quiz's results for a set time after it closes, which is 1 year unless your admin changed it. **Recent** shows the date for each quiz. A month before, your dashboard says which ones are going so that you can download their grades first. Network addresses, activity logs and typing replays go sooner, after 90 days. Scores stay.

## Troubleshooting

| What happened | What to do |
| --- | --- |
| The wifi drops | Nothing. Students keep working and answers save automatically once it's back. If time ran out meanwhile, what they typed before then still counts if the wifi is back within 15 minutes. |
| A laptop dies | Row's ⋯, then **Let back in** and they sign in on another computer and keep going. |
| Closed the quiz by mistake | ⋯, then **Reopen quiz**. **Let everyone back in** is then under ⋯ too, and everyone who was turned in continues with the time they had left. |
| Fire drill | Click **Pause quiz** (‖ beside **Announce**). Everyone gets their exact time back when you click **Resume quiz**. |
| The quiz started late | ⋯, then **Add time for everyone**. With an end time, it moves too. |
| The bell moved | ⋯, then **Change end time** or **Remove end time**. Everyone still working gets their clock again from it and a note on their screen. |
| One student needs more time | Row's ⋯, then **Add time** or set extra time on the class for every quiz. |
| A student got flagged for a good reason | Open them and click **Un-invalidate**. |
| The answer key was wrong | Fix it in the quiz maker, save, then click **Update scores**. |
| Stuck on the rules screen | Their window has to fill the screen, on one display, in Chrome or Edge. |
| A student got kicked out of the quiz | Row's ⋯, then **Let back in** and they sign in on their computer and keep going. |
