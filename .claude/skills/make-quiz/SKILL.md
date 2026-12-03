---
name: make-quiz
description: Write BrowserQuiz quizzes (a quiz.json packed into a .quiz) with multiple choice, select-all, short answer, math, graphing, and code questions (Java, Python, JavaScript, TypeScript, C, C++, C#, Go, Rust) with hidden tests and reference solutions. Use when asked to make, write, generate, convert, fix or check a quiz, test or exam for BrowserQuiz.
---

# Make a BrowserQuiz quiz

The format spec is `docs/quiz-format.md`. Read it first, and look at `examples/sample-exam/quiz.json`
for a working example of every question type.

## 1. Pin down what's wanted

Use what the user gave you: topic or unit, source material (notes, a worksheet, a PDF),
number of questions and mix of types, time limit, languages, and difficulty.
Fill gaps with these defaults and say which ones you used. Don't stop to ask.
- Match the style, level and language of the topic and notes. If nothing says otherwise, use
  Python. If only a unit number is given, say which course outline you assumed (courses renumber
  their units, as AP CSA did in 2025).
- Topics that aren't about code (networking, math, theory): `"language": "none"` and no code
  questions unless asked.
- Minutes per question: 1 for multiple choice, 2 for select-all, 1–2 for short answer or output,
  2 for math or graph, 3–4 for a trace table, 2–4 for fill in the blanks, 5–15 for code (by difficulty), 5 for a
  written answer
- Points per question: 1 for multiple choice, 2 for select-all, 1 for short answer, 6–9 for code
- "A few" questions means 3–5
- Medium difficulty.
  - Easy: one idea per question, recall or a single direct step, code to trace about 5 lines,
    code questions about 5 minutes.
  - Medium: questions combine two ideas, and wrong choices are real student mistakes. Code
    questions take about 10 minutes.
  - Hard: multi-step reasoning and tricky edge cases, code questions about 15 minutes with more
    hidden tests, and speed tests that require an efficient solution (see "Speed tests" in the
    format spec; say the required big-O in the prompt).
  - Mixed: start easy, end hard.
  - Pitch it at the class, not the best student: someone who studied should get most questions
    right. When unsure, make it easier; only go hard when asked. Nothing needs a trick or an idea the
    notes don't teach.
- Rubric items on code questions grade themselves (`require`/`forbid`) unless the user wants
  to grade them by hand or wants no rubric
- **Converting an existing test** (PDF, LaTeX, worksheet, form, photos, pasted text, or asked to
  convert/port one). Two ways; unless the user said which, use it as a guide:
  - **As a guide** (default): same topics, difficulty, length, type mix, kinds of code, cases and
    diagrams, but your own questions written the BrowserQuiz way (clean SVG diagrams, cases in
    `shared`, runnable code questions, every question named). Better questions beat a faithful copy.
  - **Exactly** (only when asked: "exactly", "word for word", "keep my questions"): keep every
    question, its wording, order, answer and points. Fix obvious typos and list them; anything more
    (a wrong key, a trick or unclear question, code that doesn't do what it says) stays and is listed
    for the teacher. Closest type per question, never leave one out. Use the teacher's key, or work
    it out and say which. Check at the end that every question made it in.
  - Either way: shared context in `shared` once, never pasted into each question; AP FRQs become
    code questions (signature, tests from the scoring guide, its points as rubric items); copy code
    from photos character by character (`0`/`O`, `1`/`l`, quotes, brackets); Form A/B become pools.

## 2. Write it

**Use what BrowserQuiz can do**, wherever it makes a question better (never just for show): code
students write is a runnable `code` question; code students read is `output` or `trace`; anything
with a shape (tree, list, array, memory, network, circuit, state machine, flowchart) is an SVG
diagram; a scenario, log, table or listing with several questions is a case in `shared`; numbers
that can change get `vars`; enough multiple choice gets a pool, 3+ cases a pool that picks whole groups; math uses
`math`/`graph`; select-all gets partial credit; missing-piece code is `fill`. A quiz that could have
been printed on paper is a missed chance.

Keep every question short: long ones overflow the screen on laptops, iPads and phones.
- Prompt: what's asked in 1–3 sentences (about 60 words), plus code if it's about code. No story,
  no setup, no restating the rules.
- Code shown to students: at most about 15 lines, each under about 70 characters, one snippet per
  question.
- Choices: one line, under about 60 characters, about the same length.
- Code questions: one method with an exact signature; the prompt is about 100 words at most and
  has no example of its own ("Example:", a sample call, worked input and output): the sample tests
  show as Examples under it. Return types fit the data: an id paired with a decimal is never
  `double[][]` (the id shows as `1.0`); use `map<int, double>` or return only the decimals.
- Explanations one or two sentences, directions one line or none. If a question needs more,
  split it into two.

Create `quizzes/<short-name>/quiz.json`. `quizzes/` is gitignored, because quiz files hold
answer keys. Images go in `quizzes/<short-name>/assets/`.

- **Question types:** single, multi, text, code, plus output (predict what code prints), trace (trace
  table), fill (fill in the blanks), essay (teacher-graded), math (a typed math answer, matched by
  value) and graph (drawn on a grid). Prefer output and trace for "what is printed" and tracing
  questions, and math and graph for work students write out or draw.
- **AP CSP:** code in the exam's pseudocode, `"language": "pseudocode"` (format: "AP CSP pseudocode").
  `"pseudocodeView": "text"` or `"blocks"` shows it one way only, with no switch.
  Students only read it, so no code questions. Output and trace questions fill in their own `answer`
  and `rows` on check and upload; check-quiz prints what they worked out, so read it over.
- **Order** questions single → multi → text → math → graph → output → trace → fill → code → essay. Consecutive questions of one type form a part,
  with its own directions page, and shuffling stays inside parts.
- **Sections:** only when asked for them ("Part A: Arrays, Part B: Strings"), add top-level `sections`,
  each starting at a question id with a title and optional directions.
- **Names:** give every question a short `name` (never leave one out) ("BankAccount class", "Trace the sum loop").
  Students see names, types and points before they start, so a name never hints at the answer.
- **Explanations:** give every question an `explanation`, one or two sentences on why the right
  answer is right (for multiple choice, the mistake behind the likeliest wrong choice). Students see it
  after a practice quiz.
- **Prompts** say exactly what's asked, including edge cases ("return 0 for an empty array").
  No flavor text, no hints, nothing that gives away the answer. Put code in backticks or
  fenced blocks.
- **Recommended extras** (random values, question pools, locked parts) are on unless the teacher
  says no, because they make copying from a neighbor much harder. Leave one out where it doesn't fit
  (no numbers to change, a quiz under 5 questions, a later part that needs an earlier one) and say so.
- **Random values** (recommended): on every question with numbers to change. Put `"vars"`, 3 to 6
  rows like `{ "x": 7, "y": 2, "out": 1 }`, on a `single`, `multi`, `text`, `output` or `trace`
  question and write `{{x}}` where each value goes, answers included. Work out every row's answer
  yourself and check each one: a wrong row is a wrong answer key for some students.
- **Locked parts** (recommended): `"lockParts": true` whenever the quiz has sections, unless the
  teacher says no or a later part needs an earlier one.
- **Code without running:** `"noRun": true` on a code question only when asked that students write it
  without running it, like on paper.
- **Turning in early:** off unless asked. `"turnInEarly": true` only when the teacher asks that students
  can turn in before time is up; otherwise nobody finishes early and passes answers to classmates.
- **Math:** write it in LaTeX, `$x^2$` in a line and `$$...$$` on its own line.
- **Timed parts:** only when asked for a time per part ("15 minutes for multiple choice, then 20 for
  code"). Give every section a `timeLimitMin`, start the first one at the first question, and leave the
  quiz's `timeLimitMin` out: it's the sections added up. Parts lock on their own.
- **Question pools** (recommended, not for a quiz under 5 questions): put the multiple choice
  questions in one pool with about half again as many as each student gets (write 9 for 6 each), or
  the teacher's own split ("each student gets 2 of these 5"). Give those questions the same `"pool"`,
  set `"pools": { "<name>": 6 }`, and make them worth the same, of one type, next to each other and
  about as hard as each other. `pools` counts picks: a pick is a question on its own, or a whole group.
  Every pick in a pool has the same number of questions and the same points.
- **Shared material:** when several questions use the same case, passage or code, write it
  once in top-level `shared` and give each question `"shared": "<id>"`. Keep the set's
  questions next to each other.
- **Groups in a pool (cases):** when the source has cases (a scenario with 2 to 4 questions about it)
  and pools are on, give each case's questions the same `"group"` and `"pool"`, and `"pools": { "cases": 2 }`
  picks 2 whole cases per student (write one more case than each gets). A group needs no shared
  material, though a case usually has some. Every case in the pool needs the same number of questions
  and the same total points. Put the pool in a section of its own. See "Groups in a pool" in
  `docs/quiz-format.md` and `examples/case-study-exam`.
- **Multiple choice:** one clearly correct answer. Wrong choices come from real mistakes in the
  quiz's language or topic:
  - Java: integer division, off-by-one errors, `==` vs `.equals`, aliasing, short-circuiting,
    precedence
  - Python: mutable default arguments, `is` vs `==`, off-by-one in `range`
  - networking: off-by-one subnet sizes, mixing up layers
  - or the equivalent mistakes for any other language or topic

  Keep choices about the same length, and make sure the right one doesn't stand out: across the quiz
  it's the longest (or most detailed, most hedged) choice no more often than the wrong ones are, and
  its position varies. No "all/none of the above". `answer` counts from 0:
  recount it against the `choices` list.
- **Choices:** one line takes `inline code`, **bold**, *italic* and images. A choice with a
  `\n` in it is full Markdown, so four short code blocks as the choices work. Long code still
  reads better in the prompt as labeled segments (Segment I, II, …) that the choices name. For
  "I only / I and II" style answers, set `"shuffleChoices": false` on that question.
- **More than one image:** `![alt](assets/name.png)` anywhere in the text (no spaces in the file
  name). `image` is still the one big picture under the prompt.
- **Diagrams:** draw trees, lists, memory and circuits as SVG in a ```` ```svg ```` block in the text.
  Use the palette colors in `docs/quiz-format.md` (Diagrams): each has an exact dark-mode partner,
  while other colors are only adjusted automatically. When converting TikZ, map its colors to the
  nearest one (`blue!20` to light blue). Give each a `<title>`, and keep them to shapes and text (no
  scripts or outside links).
- **Select all:** use only when 2+ choices are correct. Scoring is all or nothing unless the question
  has `"partialCredit": true` (right picks earn, wrong picks take back).
- **Short answer:** use only when there are few ways to say the answer. List every accepted
  form in `answer` (`"O(log n)"`, `"O(logn)"`).
- **Code:**
  - Use only the types in the spec's table: scalars (including `char`), arrays and 2D arrays,
    `list<...>` and `map<string|int, ...>`, plus classes the question declares in `types`
    (`"types": { "Node": { "val": "int", "next": "Node" } }`, objects in tests as
    `{ "val": 1, "next": { "val": 2 } }`). Don't write those classes in the starter or reference:
    they're given. Overloads only work when the languages are only Java, C++ and C#.
  - A server's code runner is often the standard one: Java, Python, JavaScript and TypeScript. C, C++,
    C#, Go and Rust need the full one, and a quiz that uses them won't save on a standard server, so
    use them only when asked.
  - Other languages than Java and Python have limits (spec, "Languages"): speed tests only in
    Java, Python, JavaScript and TypeScript, no maps or
    class questions in C, ASCII chars in C, C++ and Go, no null strings or arrays in C++ and Rust
    (no null strings in Go). Write a reference in every language the question offers.
    `"languages": "any"` lets students pick any language that can run the question; write
    references in the languages you know best.
  - Bans (a banned method scores 0 on the question): a plain name (`["sort"]`) works for every
    language and covers its relatives there (`sorted`, `toSorted`, `qsort`, `sort_unstable`,
    `OrderBy`). `Class.method` entries are one language's, so with several languages give those
    per language (`{ "java": ["Arrays.sort"], "javascript": ["Math.max"], "rust": ["sort"] }`).
    Other routes to the same answer aren't caught unless listed (`"TreeSet"`, `"PriorityQueue"`,
    `"BinaryHeap"` for sorting). For a point off instead of a zero, use a rubric `forbid` regex.
  - Write 2 simple `sample` tests that students can run, and 5–10 `hidden` tests. Only hidden
    tests are graded, so repeat the sample cases in `hidden` too. Cover:
    - empty input
    - a single element
    - negatives
    - duplicates
    - boundaries
    - a larger case

    Give the tests that matter most `"weight": 2`.
  - Always write a `reference` solution in every allowed language. Write `expected` for
    samples. Hidden tests can omit it, and the reference fills it in on upload.
  - Use `rubric` only for what tests can't check, like private fields or recursion.
    Keep it to 1–2 points. Add a `require`/`forbid` regex when a pattern can decide the
    item, so it grades itself (see "Rubric checks" in the format spec). Keep the patterns
    simple, and check them against the reference: the checker refuses ones it fails.
  - For `list`/array answers where order doesn't matter, set `"compare": "unordered"`.
- **Fair to students:** they lose points for not knowing the material, never for guessing what
  was meant.
  - Only the language features and library methods the notes cover. With no notes, stick to what
    an intro course in that language teaches. No trivia,
    trick questions, misleading names or planted typos. "NOT" questions say **NOT** in bold.
  - Every hidden test checks something the prompt says (empty input, negatives, ties); a speed
    test means the prompt names the speed needed.
  - All code is clean, the way students should write it (prompts, choices, starters, references),
    and the way the maker's Format button lays it out:
    - Spaces, never tabs: 4 per level in every language (Go too), 3 in AP CSP pseudocode.
    - The language's usual style: camelCase in Java, JS, TS and C#, snake_case in Python and Rust;
      braces on the same line except C# (own line); braces on every `if` and loop in Java and the C
      family; PEP 8 in Python. One statement per line, clear names, no unused variables, dead code
      or clever one-liners, comments only where they help.
    - Lines of at most 80 characters in prompts and choices, 100 in solutions. Code in fenced blocks
      with its language; names in a sentence in backticks.
    - Never code on one line: real `\n` line breaks and indents in prompts, starter code and
      solutions. An FRQ prompt is short blocks split by blank lines: what it's for, the class or
      signature in its own fenced block, what to write, parts (a), (b) on their own lines; examples come
      from the sample tests only.
    - Code choices all written the same way: the right one is never the only tidy or commented one.
    - AP courses use the exam's language: the AP Java subset for CSA, the reference sheet's
      pseudocode for CSP.
    References are the simple, expected solution. Code students read compiles; output questions
    print a few short lines.
  - Short answers and blanks accept every reasonable form. Trace tables: about 8 rows, starting
    values given. Select-all with 3+ correct choices gets `"partialCredit": true`.
  - Points match the work, and the time limit is about 20% more than the questions need.

## 3. Check it, and fix until it's clean

```bash
node scripts/check-quiz.mjs quizzes/<short-name> --run
```

This runs the server's validation, warns about likely typos in keys, and runs every reference
solution against every test. Fix every error and warning, then run it again, until it ends
with `VALID`. If there's no JDK (or no gcc/g++, go or rustc; C# always), those references get skipped and are
checked on upload instead; say so. Bans in C, C++, Go, C# and Rust are also only checked on upload.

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
