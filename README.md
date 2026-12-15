# BrowserQuiz

A self-hosted quiz and exam app for CS and math classes.

## Features

- **Code questions.** Students write code in a code editor, with hints and snippets off.
- **10 question types.** Pick from multiple choice, select-all, short answer, math, graphing, predict the
  output, trace tables, fill in the blanks, written answers and code.
- **Quiz maker.** Write the quiz in the built-in editor or copy a prompt and have an AI write it.
  **Format** tidies pasted code without changing what it does.
- **Random values.** The numbers in a question can change for each student so each one gets their own
  answer.
- **Question pools.** Each student gets a random few questions from a pool.
- **Timed parts.** Each part has its own clock and the next one opens when time's up.
- **Live dashboard.** You can start everyone at once, pause, give extra time, see who left and for how
  long and watch any student's screen live.
- **Exam lockdown.** In fullscreen mode, leaving the window gets flagged but the student isn't notified.
  Safe Exam Browser works too.
- **Auto grading.** Every answer shows next to the right one, with a diff for code and you can export it
  all as a CSV. If a key was wrong, fix it and everyone gets regraded.
- **AI grading.** Paste a prompt into ChatGPT, Claude or Gemini or add your own API key. Every grade
  comes with its reasons and counts only once you save it.
- **Copied code detection.** Students whose code is near-identical get flagged, even with renamed
  variables or different formatting.
- **Corrections.** After an exam, students redo what they missed and earn back points.
- **Calculator.** Turn on a scientific or graphing calculator for a quiz.
- **Student tools.** Students get a scratchpad, highlighting, mark for review, cross out choices and dark
  mode. The student app works with a keyboard and screen readers and it's made to feel like Bluebook.
- **Multiple teachers.** Each teacher only sees their own quizzes, classes and results.

## Question types

- **Multiple choice.** There's one correct choice.
- **Select-all.** There are several correct choices, graded all or nothing or with partial credit.
- **Short answer.** Answers are checked against a list of accepted answers or a pattern like
  `/^(binary|bin) search$/` and numbers match by value (3.5, 3.50, 7/2).
- **Math.** The answer is typed in a math box and matched as math (3 + 2x for 2x + 3). You can also
  require a set form, like expanded or factored.
- **Graphing.** Students draw points, lines, parabolas, absolute values, exponentials, circles and
  inequalities on a grid.
- **Predict the output.** Students write what a piece of code prints.
- **Trace tables.** Students fill in each variable's value, step by step.
- **Fill in the blanks.** Students fill in blanks inside code.
- **Written answers.** Free responses have a rubric and are graded by hand or with AI.
- **Code.** Students write a method or a class in Java, Python, JavaScript, TypeScript, C, C++, C#, Go or
  Rust ([which runner](#which-runner)) and hidden tests grade it. A question can also have sample tests,
  speed tests, custom classes, banned methods and a no-run mode.

Any question can share material, a code block or an image with other questions and every question gets
its own points. Prompts can show diagrams and graphs in the student's light or dark colors.

## Security and privacy

- Answers and hidden tests never reach students' browsers.
- Students never find out they got flagged, because their screens look the same either way.
- Student code runs in its own sandbox on the server, with no internet.
- Each teacher's quizzes and students' data are encrypted with their own key so whoever hosts it can't
  read them.
- BrowserQuiz was audited by Claude Security and patched.

The details are in [docs/security.md](docs/security.md).

## Quick start

1. Get the code:

   ```bash
   git clone https://github.com/Areng14/BrowserQuiz.git && cd BrowserQuiz
   ```
2. Run the setup script. On Windows, double-click `setup.cmd`. On Mac and Linux:

   ```bash
   ./setup.sh
   ```
3. Open the address it prints and sign in at `/teacher` as `admin`, with the password it gave you.

On a school server, also follow [docs/school-hosting.md](docs/school-hosting.md), which covers a fixed
address, a DNS name, the firewall and HTTPS.

### Which runner

Code questions run in one of two code runners:

| Runner | Languages | Download |
| --- | --- | --- |
| Standard (the default) | Java, Python, JavaScript, TypeScript | about 150 MB |
| Full | those and C, C++, C#, Go, Rust | about 700 MB |

The setup script asks which one the first time. To change it later, run `./setup.sh --languages`.

## Docs

- [Teacher onboarding](docs/onboarding.md): a walkthrough from first sign-in to grading
- [Hosting it at school](docs/school-hosting.md): running it free on a school server
- [Setup](docs/setup.md): hosting, HTTPS, Safe Exam Browser, AI grading keys, accounts, backups
- [Security](docs/security.md): how it works and what it can't do
- [Quiz format](docs/quiz-format.md): writing quizzes by hand or with AI

## License

[MIT](LICENSE). Icons are from [Lucide](https://lucide.dev) (ISC) and the other libraries it uses are in [NOTICE](NOTICE.md).
