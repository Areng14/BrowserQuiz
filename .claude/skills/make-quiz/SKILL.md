---
name: make-quiz
description: Write BrowserQuiz quizzes (a quiz.json packed into a .quiz) with multiple choice, select-all, short answer, math, graphing, and code questions (Java, Python, JavaScript, TypeScript, C, C++, C#, Go, Rust) with hidden tests and reference solutions. Use when asked to make, write, generate, convert, fix or check a quiz, test or exam for BrowserQuiz.
---

# Make a BrowserQuiz quiz

The format spec is `docs/quiz-format.md`. Read it first, and look at `examples/sample-exam/quiz.json`
for a working example of every question type.

## 1. Pin down what's wanted

Use what the user gave you: topic or unit, source material (notes, a worksheet, a PDF), number and
mix of questions, time limit, languages, and difficulty. Fill gaps with these defaults and say which
ones you used. Don't stop to ask, except when converting a test (below).
- Match the style, level and language of the topic and notes, or else Python. If only a unit number
  is given, say which course outline you assumed (courses renumber their units, as AP CSA did in 2025).
- Topics that aren't about code (networking, math, theory): `"language": "none"` and no code
  questions unless asked.
- Minutes per question: 1 for multiple choice, 2 for select-all, 1–2 for short answer or output, 2
  for math or graph, 3–4 for a trace table, 2–4 for fill in the blanks, 5–15 for code (by
  difficulty), 5 for a written answer. The time limit is about 20% more than that.
- Points per question: 1 for multiple choice, 2 for select-all, 1 for short answer, 1–2 for math or
  graph, 6–9 for code. Points match the work.
- "A few" questions means 3–5.
- Medium difficulty.
  - Easy: one idea per question, recall or a single step, code to trace about 5 lines, code
    questions about 5 minutes.
  - Medium: questions combine two ideas, and wrong choices are real student mistakes. Code
    questions take about 10 minutes.
  - Hard: multi-step reasoning and tricky edge cases, code questions about 15 minutes with more
    hidden tests, and speed tests that require an efficient solution (say the big-O in the prompt).
  - Mixed: start easy, end hard.
  - Pitch it at the class, not the best student: someone who studied should get most questions
    right. When unsure, make it easier; only go hard when asked. Nothing needs a trick or an idea the
    notes don't teach.
- Rubric items on code questions grade themselves (`require`/`forbid`) unless the user wants to
  grade them by hand or wants no rubric.
- **Converting an existing test** (PDF, LaTeX, worksheet, form, photos, pasted text). Two ways; unless
  the user said which, use it as a guide:
  - **As a guide** (default): same topics, difficulty, length, type mix, kinds of code, cases and
    diagrams, but your own questions written the BrowserQuiz way. Better questions beat a faithful copy.
  - **Exactly** (only when asked: "exactly", "word for word", "keep my questions"): keep every
    question, its wording, order, answer and points. Fix obvious typos and list them; anything more
    (a wrong key, a trick or unclear question, code that doesn't do what it says) stays and is listed
    for the teacher. Closest type per question, never leave one out. Use the teacher's key, or work
    it out and say which. Check at the end that every question made it in.
  - Either way: AP FRQs become code questions (signature, tests from the scoring guide, its points as
    rubric items); copy code from photos character by character (`0`/`O`, `1`/`l`, quotes,
    brackets); Form A/B become pools. A question with no name gets one (see Names), even converting
    exactly: a name isn't a change to the question.
  - Treat it as a new quiz and ask before writing, in one message (AskUserQuestion where you have it):
    guide or exactly, the answer key (or you work it out), the time limit and whether code can run if
    the test doesn't say, and which extras they want (random values, pools, locked parts on by
    default; sections, timed parts, calculator, banned methods, turning in early off). Converting
    exactly, random values change only a question's numbers, and pools use only the test's own
    questions or versions.

## 2. Write it

Create `quizzes/<short-name>/quiz.json` (`quizzes/` is gitignored: quiz files hold answer keys).
Images go in `quizzes/<short-name>/assets/`.

**Use what BrowserQuiz can do**, wherever it makes a question better (never just for show): code
students write is a runnable `code` question; code students read is `output` or `trace`; missing-piece
code is `fill`; anything with a shape (tree, list, array, memory, network, circuit, state machine,
flowchart) is an SVG diagram; a scenario, log, table or listing with several questions is a case in
`shared`; numbers that can change get `vars`; enough multiple choice gets a pool, 3+ cases a pool of
groups; worked-out math is `math` and drawn graphs `graph`.

**Keep every question short**: long ones overflow the screen on laptops, iPads and phones.
- Prompt: what's asked in 1–3 sentences (about 60 words), plus code if it's about code. No story,
  no setup, no hints, nothing that gives away the answer. Edge cases included ("return 0 for an
  empty array").
- Code shown: one snippet, at most about 15 lines. Choices: one line, under about 60 characters,
  about the same length. Code question prompts: about 100 words at most.
- Explanations one or two sentences, directions one line or none. If a question needs more, split it.

**What students already see** (`public/student/app/`): never write it into a question.
- Above each question: its name, its type ("Multiple choice", "Write a method"…), its points (and
  "partial credit") and a Directions link. Prompts don't start with "Question 3", the points,
  "Select all that apply" or "Write a method that…".
- Each part opens with built-in directions for its type (scoring, how to type math or draw a graph,
  that imports are there); the first page lists the questions, points and time; the timer and
  calculator are in the top bar. Prompts never repeat these; `directions` only for what's different.
- Choices are shuffled and unlettered: never letter them or name one by letter.
- Output, trace and fill questions show their `code` under the prompt: don't paste it into the prompt.
- AP CSP pseudocode has a text/blocks switch: write it once, as text.
- Code questions: the starter code has the signature (or class with constructor and methods);
  "Classes you can use" shows `types`; "Not allowed:" lists `ban`; **Examples** lists each sample
  test's call and what it returns. So the prompt doesn't spell out the signature or types, describe
  the given classes, list bans, or give its own example ("Example:", a sample call, worked input and
  output). With `"starter": "empty"`, it names the constructor and methods.
- Values show as their type: a `double` has a decimal point (`1` shows as `1.0`), except in JS and TS.
- Students never see the rubric, hidden tests, or (until a practice review) the explanation. If a
  rubric item asks for something (use recursion), the prompt says so.

**Questions**
- **Types:** single, multi, text, code, plus output (predict what code prints), trace (trace table),
  fill (fill in the blanks), essay (teacher-graded), math (a typed math answer, matched by value) and
  graph (drawn on a grid).
- **Order** single → multi → text → math → graph → output → trace → fill → code → essay.
  Consecutive questions of one type form a part, with its own directions page, and shuffling stays
  inside parts.
- **AP CSP:** code in the exam's pseudocode, `"language": "pseudocode"` (format: "AP CSP pseudocode").
  `"pseudocodeView": "text"` or `"blocks"` shows it one way only. Students only read it, so no code
  questions. Output and trace questions fill in their own `answer` and `rows` on check and upload;
  check-quiz prints what they worked out, so read it over.
- **Names:** every question gets a short `name` ("BankAccount class", "Trace the sum loop").
  Students see names before they start, so a name never hints at the answer.
- **Explanations:** every question gets an `explanation`: why the right answer is right (for
  multiple choice, the mistake behind the likeliest wrong choice).
- **Standalone:** students see one question at a time, shuffled, and with pools some never see the
  others. Everything a question refers to is in its prompt or its `shared` material: never "the code
  above" or "in question 3".
- **Math:** LaTeX, `$x^2$` in a line and `$$...$$` on its own line.

**The whole quiz**
- **Recommended extras** (random values, question pools, locked parts) are on unless the teacher
  says no: they make copying from a neighbor much harder. Leave one out where it doesn't fit (no
  numbers to change, a quiz under 5 questions, a later part that needs an earlier one) and say so.
- **Random values:** `"vars"`, 3 to 6 rows like `{ "x": 7, "y": 2, "out": 1 }`, on every single,
  multi, text, math, graph, output or trace question with numbers to change, with `{{x}}` where each
  value goes, answers included. Work out every row's answer and check it: a wrong row is a wrong
  answer key for some students.
- **Question pools** (not under 5 questions): the multiple choice questions in one pool with about
  half again as many as each student gets (write 9 for 6 each), or the teacher's own split. Same
  `"pool"`, `"pools": { "<name>": 6 }`, all worth the same, one type, next to each other, about as hard.
- **Cases:** a scenario with 2 to 4 questions goes once in top-level `shared`, each question with
  `"shared": "<id>"`, next to each other. With pools on and 3+ cases, give each case's questions the
  same `"group"` and `"pool"`, write one more case than each student gets, every case with the same
  number of questions and points, in a section of its own (format: "Groups in a pool";
  `examples/case-study-exam`).
- **Sections** only when asked ("Part A: Arrays"), then `"lockParts": true` unless the teacher says
  no or a later part needs an earlier one.
- **Timed parts** only when asked: every section gets a `timeLimitMin`, the first starts at the first
  question, and the quiz's `timeLimitMin` is left out.
- **Off unless asked:** `"turnInEarly": true` (otherwise nobody finishes early and passes answers on),
  `"calculator"`, and `"noRun": true` (code written without running, like on paper).

**Multiple choice**
- One clearly correct answer, no "all/none of the above". Wrong choices are real mistakes in the
  quiz's language or topic: Java integer division, off-by-one, `==` vs `.equals`, aliasing,
  short-circuiting, precedence; Python mutable default arguments, `is` vs `==`, `range` off-by-one;
  AP CSP lists starting at 0, `REMOVE` shifting items, `REPEAT UNTIL` one pass too many; networking
  off-by-one subnet sizes, mixed-up layers; the equivalents elsewhere.
- The right one doesn't stand out: across the quiz it's the longest (or most detailed, most hedged)
  choice no more often than the wrong ones, and its position varies. `answer` counts from 0:
  recount it against `choices`.
- Long code reads better in the prompt as labeled segments (Segment I, II, …) that the choices name.
  For "I only / I and II" answers, set `"shuffleChoices": false`.
- **Select all** only when 2+ choices are correct; 3+ correct gets `"partialCredit": true`.
- **Short answer** only when there are few ways to say it. List every accepted form in `answer`
  (`"O(log n)"`, `"O(logn)"`), or a pattern. Blanks likewise.

**Images and diagrams**
- Draw trees, lists, memory and circuits as SVG in a ```` ```svg ```` block, in the format's palette
  colors (each has an exact dark-mode partner; TikZ `blue!20` is light blue), with a `<title>`.
- A diagram copied from notes or a picture is reproduced exactly: every node, label, value and
  arrow, in place. Questions ask only about what it shows.
- `![alt](assets/name.png)` anywhere in the text (no spaces in the file name); `image` is the one big
  picture under the prompt.

**Code questions**
- Only the spec's types: scalars (including `char`), arrays and 2D arrays, `list<...>`,
  `map<string|int, ...>`, and classes declared in `types` (students are given those, so don't write
  them in the starter or reference). Overloads only when the languages are only Java, C++ and C#.
- Return types fit the data: an id paired with a decimal is never `double[][]` (the id shows as
  `1.0`); use `map<int, double>` or return only the decimals.
- A server's runner is often the standard one (Java, Python, JavaScript, TypeScript). C, C++, C#, Go
  and Rust need the full one, and a quiz using them won't save on a standard server: only when asked.
- Keep to the spec's "Languages" limits for languages other than Java and Python. `"languages":
  "any"` lets students pick any language that can run the question.
- 2 simple `sample` tests and 5–10 `hidden` tests. Only hidden tests are graded, so repeat the
  samples there. Cover empty input, one element, negatives, duplicates, boundaries and a larger
  case; give the tests that matter most `"weight": 2`. Every hidden test checks something the prompt
  says (empty input, negatives, ties); a speed test means the prompt names the speed needed.
- A `reference` in every allowed language (with `"any"`, the ones you know best): the simple,
  expected solution. Write `expected` for samples; the reference fills in hidden ones on upload.
- `ban` (a banned method scores 0): plain names (`["sort"]`) work in every language; `Class.method`
  entries go per language. List other routes to the same answer (`"TreeSet"`, `"PriorityQueue"`,
  `"BinaryHeap"` for sorting). For a point off instead, a rubric `forbid` regex.
- `rubric` only for what tests can't check (private fields, recursion), 1–2 points, each item with a
  `require`/`forbid` regex when a pattern can decide it. Keep patterns simple: the checker refuses
  ones the reference fails.
- `"compare": "unordered"` for list or array answers where order doesn't matter.

**Fair to students**: they lose points for not knowing the material, never for guessing what was meant.
- Only the language features and library methods the notes cover; with no notes, an intro course's.
  No trivia, trick questions, misleading names or planted typos. "NOT" questions say **NOT** in bold.
- Code students read compiles; output questions print a few short lines. Trace tables: about 8
  rows, starting values given.

**Code format**: all code (prompts, choices, starters, references) is clean, the way students should
write it and the way the maker's Format button lays it out:
- Spaces, never tabs: 4 per level in every language (Go too), 3 in AP CSP pseudocode.
- The language's usual style: camelCase in Java, JS, TS and C#, snake_case in Python and Rust;
  braces on the same line except C# (own line); braces on every `if` and loop in Java and the C
  family; PEP 8 in Python. One statement per line, clear names, no unused variables, dead code or
  clever one-liners, comments only where they help.
- Lines of at most 80 characters in prompts and choices, 100 in solutions. Code in fenced blocks
  with its language; names in a sentence in backticks.
- Never code on one line: real `\n` line breaks and indents in prompts, starter code and solutions.
  An FRQ prompt is short blocks split by blank lines: what it's for, then what to write, each rule
  and part (a), (b) on its own line. The signature is in the editor, not the prompt.
- Code choices all written the same way: the right one is never the only tidy or commented one.
- AP courses use the exam's language: the AP Java subset for CSA, the reference sheet's pseudocode
  for CSP.

## 3. Check it, and fix until it's clean

```bash
node scripts/check-quiz.mjs quizzes/<short-name> --run
```

This runs the server's validation, warns about likely typos in keys, and runs every reference
solution against every test. Fix every error and warning, then run it again, until it ends
with `VALID`. If there's no JDK (or no gcc/g++, go or rustc; C# always), those references get skipped and are
checked on upload instead; say so. Bans in C, C++, Go, C# and Rust are also only checked on upload.

Then reread each question as a student: does it stand on its own, does it repeat anything the screen
already shows, and would someone who studied get it?

## 4. Pack it

```bash
node scripts/pack-quiz.mjs quizzes/<short-name> quizzes/<short-name>.quiz
```

Report:
- the `.quiz` path
- number of questions and total points
- the time limit
- the defaults you picked, including shuffling
- anything you couldn't verify

`VALID` means the server accepts the quiz and the references pass. It doesn't show what the
quiz looks like: tell the teacher to open it with Preview on the dashboard before using it.

The teacher uploads it on the dashboard under Quizzes.
