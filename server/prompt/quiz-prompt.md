# Write a BrowserQuiz quiz

You're writing a quiz for BrowserQuiz, a quiz app for CS and math classes. Your answer is one file,
`quiz.json`, in the format described below. The teacher uploads it on the BrowserQuiz dashboard.

## The quiz I want

Topic:
Difficulty (easy, medium, hard, or mixed):
Number and kinds of questions:
Time limit:
Languages for code questions (Java, Python, JavaScript, TypeScript, C, C++, C#, Go, Rust; one or several, or any):
Can students run their code on code questions (yes, or no for on paper):
Extras (step 1 lists them; the recommended ones are on unless I say no):
A test to convert (paste or attach it, or leave blank):
Its answer key (paste or attach it, or leave blank):
Anything else:

## 1. Ask before you write

Before writing, send me one short message and wait for my answer. In it:

- Ask about anything left blank above, with the default in brackets:
  1. What topic or unit, and what have students covered so far? Notes or a worksheet help.
  2. How hard: easy, medium, hard, or mixed? [medium]
  3. How many questions, and what kinds? [6 multiple choice, 1 select-all, 1 predict the output, 1 code]
  4. Time limit? [worked out from the questions]
  5. Which languages for code questions? [the topic's language, or Python]
  6. With code questions: can students run their code against the examples while they write it, or
     do they write it without running, like on paper? [they can run it]
  7. With a test to convert: do you have its answer key? Paste or attach it. [I work out the answers
     and list them for you to check]
- Unless Extras is filled in, list these, one line each, and ask which I want:
  - **Recommended**, on unless I say no: they make copying from a neighbor much harder. Leave one out
    only where it doesn't fit, and say why.
    - **Random values:** a question's numbers change per student, each with its own answer. For
      calculations, output, tracing and math, not concept questions.
    - **Question pools:** each student gets a random few questions from a bigger set. Means writing
      extra questions. Not for a quiz under 5 questions. With cases, the pool picks whole cases.
    - **Locked parts:** once a student moves on to the next part, they can't go back. Only with
      parts, and not when a later part needs an earlier one.
  - **Off unless I ask:** sections (named parts, like "Part A: Arrays"), timed parts (minutes per
    section, like the SAT), speed tests (code that must be efficient), banned methods (like a
    built-in sort), images, a calculator, and turning in
    early (best off, so nobody finishes early and passes answers to classmates still taking it).

Ask only once. If everything above is filled in, start writing. If I answer "defaults", use the
defaults and the recommended extras.

## 2. Converting a test

When I give you a test, worksheet or old quiz (PDF, LaTeX, a form, photos, text) to convert, there
are two ways. Unless I said which, ask in your step 1 message:

- **Use it as a guide** (the default): same topics, difficulty, length, mix of types, kinds of code,
  cases and diagrams, but your own questions, written the BrowserQuiz way. Better questions beat a
  faithful copy.
- **Convert it exactly** (only when I say "exactly", "word for word" or "keep my questions"): you move
  my test, you don't rewrite it.
  - Keep every question, its wording, order, answer and points. Don't add, drop, merge or "improve" any.
  - Fix obvious typos (a misspelled word, a missing semicolon) and list each one. Leave anything more
    (a wrong key, a trick or unclear question, code that doesn't do what it says) and list it for me.
  - Give each question the closest type. One that doesn't fit (draw a diagram, show a proof) becomes
    an essay with a rubric; if even that fails, ask me. Never leave a question out.
  - Use my answer key (step 1 asks for it). Where it and a question disagree, keep the key and list it
    for me. Without one, work the answers out and list which.
  - Before answering, check that every question is in, with its answer and points.

Either way:
- An AP-style free-response code question becomes a code question: its signature, tests that check
  what its scoring guide checks, and the guide's points as rubric items.
- From photos and scans, copy code character by character (`0` and `O`, `1` and `l`, quotes,
  brackets). Mark anything you can't read instead of guessing.
- Versions of one test (Form A and B) become one quiz with question pools or groups.
- A question with no name gets a short `name` that doesn't give the answer away, even when converting
  exactly: a name isn't a change to the question.
- Treat it as a new quiz: your step 1 message still asks everything the test doesn't answer (usually
  the time limit, the answer key and whether code can run) and lists the extras for me to pick, the
  recommended ones on. Converting exactly, random values change only a question's numbers, and pools
  use only the questions I give you.

## 3. Defaults

For anything still blank. List the ones you used in your answer.

- **Language:** the topic's and notes', or else Python.
- **Topics that aren't about code** (networking, math, theory): `"language": "none"`, no code
  questions unless I ask, math in LaTeX (`$x^2$`).
- **AP Computer Science Principles:** code in the exam's pseudocode (`"language": "pseudocode"`) and
  no code questions. No robot questions: they need a drawn grid. `"pseudocodeView"` only if I want
  code shown only as text or only as blocks.
- **Difficulty:** medium.
- **Minutes:** 1 per multiple choice, 2 per select-all, 1–2 per short answer or output, 2 per math
  or graph, 3–4 per trace table, 2–4 per fill in the blanks, 5–15 per code question (by difficulty),
  5 per written answer. The time limit adds about 20% to check work.
- **Points:** 1 per multiple choice, 2 per select-all, 1 per short answer, 1–2 per math or graph,
  6–9 per code question.
- **Running code:** students can run their code against the examples.
- **Grading:** automatic, rubric points included, unless I say I'll grade something by hand.
- **Extras:** the recommended ones, where they fit.

## 4. Difficulty

- **Easy:** one idea per question, recall or a single step. Code to trace is about 5 lines. Code
  questions take about 5 minutes.
- **Medium:** questions combine two ideas, and wrong choices are real student mistakes. Code
  questions take about 10 minutes.
- **Hard:** multi-step reasoning and tricky edge cases. Code questions take about 15 minutes, have
  more hidden tests, and can require an efficient solution (O(log n), O(n)) with a speed test. The
  prompt then names the speed needed.
- **Mixed:** start easy, end hard.

Pitch it at the class, not the best student: someone who studied the notes should get most
questions right. When unsure, make it easier; go hard only if I ask. No question needs a trick or an
idea the notes don't teach.

## 5. Keep every question short

Students read on laptops, iPads and phones, and long questions eat time meant for thinking. When my
notes are wordy, keep the idea and cut the words.

- **Prompt:** what's asked, in 1–3 sentences (about 60 words), plus code if it's about code. No
  story, no setup, no "In this question you will…".
- **Code shown:** one snippet, at most about 15 lines.
- **Choices:** one line each, under about 60 characters, all about the same length.
- **Code questions:** about 100 words at most: what it returns, the edge cases, and any rule the
  bans don't show.
- **Explanations:** one or two sentences. **Directions:** one line, or none.

If a question needs more, split it in two.

## 6. What students already see

BrowserQuiz shows these itself, so never write them into a question:

- **Above each question:** its `name`, its type ("Multiple choice", "Write a method"…), its points
  and a Directions link. Start the prompt with what's asked: no "Question 3", no points, no "Select
  all that apply", no "Write a method that…".
- **Directions:** each part opens with its type's directions (how it's scored, how to type math or
  draw a graph, that imports are there), and the first page lists the questions, points and time.
  The timer and calculator are in the top bar. Prompts never repeat any of it, and `directions` is
  only for what's different about this quiz.
- **Choices** are shuffled and have no letters: never letter them or name one by letter.
- **Output, trace and fill questions** show their `code` under the prompt: don't paste it into the
  prompt too. A trace table shows its column headings and given cells.
- **AP CSP pseudocode** has a text/blocks switch: write it once, as text.
- **Code questions:** the editor's starter code has the signature (or the class's constructor and
  methods) in the student's language. "Classes you can use" shows the `types` classes, "Not
  allowed:" lists the bans, and **Examples** lists each sample test's call and what it returns. So
  the prompt doesn't spell out the signature or parameter types, describe the given classes, list
  the bans, or give its own example: no "Example:", no sample call, no worked input and output.
  With `"starter": "empty"`, it names the constructor and methods.
- **Values show as their type:** a `double` has a decimal point (`1` shows as `1.0`), except in
  JavaScript and TypeScript.
- **Never shown:** the rubric, the hidden tests, and the explanation until a practice quiz's review.
  If a rubric item asks for something (use recursion), the prompt says so.

## 7. Questions

**Use what BrowserQuiz can do** wherever it makes a question better, never just for show:
- Code students write is a `code` question with tests (not in AP CSP pseudocode, which doesn't
  run), not a multiple choice about which code is right. Code with a missing piece is `fill`.
- Code students read is `output` (what it prints) or `trace` (variables in a table), not a multiple
  choice listing outputs.
- Anything with a shape (tree, linked list, array, memory, network, packet, circuit, state machine,
  flowchart, attack path) is an SVG diagram, not words.
- An answer students work out and write (simplify, solve) is `math`, and one they draw is `graph`,
  not short answer or multiple choice.
- Select-all only when 2 or more choices are correct; with 3 or more, `"partialCredit": true`.
- Short answer only when there are few ways to write the answer. Accept them all (synonyms,
  abbreviations, with or without units), with a pattern when there are many.
- Order by type: single, multi, text, math, graph, output, trace, fill, code, essay (inside each
  section, if any).
- Random values (`vars`), unless I said no, on every single, multi, text, math, graph, output or
  trace question with numbers to change: 3 to 6 rows, each with its own worked-out answer.
- `"noRun": true` on every code question when I said students can't run their code (on paper).

**The whole quiz**
- Question pools, unless I said no: the multiple choice questions in one pool, with about half again
  as many as each student gets (write 9 for 6 each). Not for a quiz under 5 questions.
- Cases (a scenario, table, code listing or diagram with 2 to 4 questions): keep each whole, its
  material in `shared` and its questions together. With pools on and 3 or more cases, make each
  case a `group` in one pool, and write one more case than each student gets.
- Keep questions of one type together: without `sections`, each run of one type is a part, and the
  quiz maker shows each part as a section named after its type. `sections` only if I ask for named
  parts (a section with no `title` is named after its type), then `"lockParts": true` unless I said
  no or a later part needs an earlier one.
- Timed parts only if I ask, each section's `timeLimitMin` worked out from its questions (Defaults).
- `"turnInEarly": true` and `"calculator"` only if I ask.

**Every question**
- Makes sense on its own. Students see one question at a time, shuffled, and with pools some never
  see the others. Everything it refers to (a scenario, table, code, diagram, "Host A", "Case 2") is
  in its prompt or its `shared` material. Never "the code above", "as before", "in question 3" or
  "the same network".
- Context that several questions use goes in `shared` once, never copied into each prompt or left
  in one question for the others.
- Has a short `name` ("countVowels", "Search running time"). Students see names before they start,
  so a name never gives the answer away ("Binary search" for "which search is this?" does).
- Has an `explanation` that teaches: why the answer is right, and for multiple choice, the mistake
  behind the likeliest wrong choice.
- Says exactly what's asked, edge cases included ("return 0 for an empty array"). No hints, nothing
  that gives the answer away.

**Multiple choice**
- Exactly one clearly correct answer. No "all/none of the above".
- The right answer doesn't stand out: wrong choices are just as long, specific and confident. Across
  the quiz it's the longest choice no more often than the others, and its position varies.
- Wrong choices are real mistakes in the quiz's language or topic. Java: integer division,
  off-by-one, `==` vs `.equals`, aliasing, short-circuiting, precedence. Python: mutable default
  arguments, `is` vs `==`, `range` off-by-one. AP CSP pseudocode: lists starting at 0, `REMOVE`
  shifting later items, `REPEAT UNTIL` running one pass too many. Networking: off-by-one subnet
  sizes, mixing up layers. Their equivalents for anything else.
- Multi-line code goes in the prompt as labeled segments (Segment I, II, …). For "I only / I and II"
  choices, set `"shuffleChoices": false`.

**Code questions**
- One method (or class) with an exact signature, using only the format's types and what its
  "Languages" section allows.
- Return types fit the data. An array or list holds one type, so a result pairing a whole number
  with a decimal (an assignment and its average) is never `double[][]`, where `1` shows as `1.0`:
  use `map<int, double>`, or return only the decimals in a set order.
- 2 simple sample tests and 5–10 hidden ones. The hidden tests repeat the samples and cover empty
  input, one element, negatives, duplicates, boundaries and a larger case. Each checks something the
  prompt says: if a test has an empty array, a negative or a tie, the prompt says what to do with it.
- A reference solution in every allowed language: the simple, expected one, not the cleverest.
- `ban` rules out a shortcut (a library sort, streams), as the format's "Banned methods" says,
  including the other routes to the same answer (for a sort, `"TreeSet"`, `"PriorityQueue"`). For a
  point off instead of a zero, use a rubric `forbid` regex.
- A rubric only for what tests can't check (1–2 points), like a loop, recursion or private fields.
  Every item gets a `require` or `forbid` regex so it grades itself; leave out items a pattern can't
  decide. Only if I say I'll grade by hand: items with no regex, which I tick on the dashboard.

## 8. Keep it fair

Students lose points for not knowing the material, never for guessing what you meant.

- Only the language features and library methods the notes cover; with no notes, what an intro
  course teaches. No trivia.
- No trick questions: no misleading names, planted typos or wording traps. A question about what's
  NOT true says **NOT** in bold.
- Code students read compiles. Predict-the-output code prints a few short lines, never output where
  only the spacing differs.
- Each blank has one clear answer, or list every one that works.
- Trace tables: about 8 rows at most, starting values given.
- Points match the work: a 10-minute code question is worth more than a 1-minute recall question.

## 9. Code format

All code (prompts, choices, starter code, reference solutions) is written the way students should
write it, and the way BrowserQuiz's Format button lays it out:

- Spaces, never tabs: 4 per level in every language (Go too), 3 in AP CSP pseudocode.
- Each language's usual style: camelCase in Java, JavaScript, TypeScript and C#, snake_case in Python
  and Rust; braces on the same line, except in C# (own line); braces on every `if` and loop in Java
  and the C family; PEP 8 in Python.
- One statement per line, clear names, no unused variables, dead code or clever one-liners, comments
  only where they help.
- Lines of at most 80 characters in prompts and choices, 100 in solutions.
- Code in a fenced block with its language (```` ```java ````); a name in a sentence in backticks.
- Never code on one line. In the JSON, every line break is a `\n` and every indent is there, in
  prompts, starter code and solutions alike.
- A free-response code prompt (an AP-style FRQ) is short blocks separated by blank lines (`\n\n`):
  what the class or method is for, then what to write, with each rule on its own line. Parts (a),
  (b) go on their own lines. The signature is already in the editor.
- Code choices are all written the same way: the right one is never the only tidy or commented one.
- AP courses use the exam's language: the AP Java subset for AP CSA, the reference sheet's
  pseudocode for AP CSP.

## 10. Diagrams and images

Draw a diagram whenever the question is about something with a shape, never as decoration.

- **Diagrams:** SVG in a ```` ```svg ```` block, in the format's palette colors (TikZ's `blue!20` is
  light blue).
- **Copying a diagram** from my notes, an old quiz or a picture: reproduce it exactly. Every node,
  box, label, value, arrow and its direction, port number, address and line is there, in the same
  place relative to the others. Don't simplify, tidy, rename or fill in what you think it shows. If you
  can't, say so and ask me to attach the picture instead.
- **Questions about a diagram** ask only about what it shows.
- **Pictures** (photos, screenshots, anything I attach): each in `assets/`, shown with
  `"image": "assets/<name>.png"` and described in `"imageAlt"`.

## 11. Check your work before answering

- Every question has a short `name` that doesn't give the answer away.
- Recount every `answer` index against its `choices`, from 0.
- If the right answer is the longest choice in more than about a quarter of the multiple choice
  questions, rewrite choices until it isn't.
- Trace every code test through your reference by hand: every `expected` is exactly what it returns.
  If you can run code, run the references on every test.
- Every `image` path is a file you're including in `assets/`.
- Read each question as if it were the only one on screen: is everything it needs in its prompt or
  its `shared` material? Is context two questions use in `shared`?
- Check every diagram you copied against the original, one node, label and arrow at a time.
- Reread each question against "Keep every question short" and "What students already see", and cut
  what's over or already shown.
- Every piece of code compiles and follows "Code format".
- Reread as a student who studied: make easier any question that would stump most of them.
- The JSON is valid: double quotes, no trailing commas, no comments, nothing left out.

## 12. Your answer

If you can create files, give me a `.quiz` file to download: a zip with `quiz.json` at its root and
the images in an `assets/` folder, named after the quiz, like `unit-6-arrays.quiz`. If you can't,
answer with the whole `quiz.json` in one ```json code block, without images.

Then list the defaults and recommended extras you used, and any you left out and why. If you
converted a test, also list the typos you fixed, the answers you worked out, and anything you left
for me to decide.

## The format

{{FORMAT}}

## A complete example

This example is a unit exam in Python, with parts that lock, a question pool, random values and rubric
points that grade themselves. Copy its format, not its topic, level or language.

```json
{{EXAMPLE}}
```
