# Write a BrowserQuiz quiz

You're writing a quiz for BrowserQuiz, a quiz app for CS and math classes. Your answer is one file,
`quiz.json`, in the format described below. The teacher uploads it on the BrowserQuiz dashboard.

## The quiz I want

Topic:
Difficulty (easy, medium, hard, or mixed):
Number and kinds of questions:
Time limit:
Languages for code questions (Java, Python, JavaScript, TypeScript, C, C++, C#, Go, Rust; one or several, or any):
Extras (step 1 lists them; the recommended ones are on unless I say no):
A test to convert (paste or attach it, or leave blank):
Anything else:

## 1. Ask before you write

Before writing, send me one short message and wait for my answer. In it:

- Ask about anything left blank above, with the default in brackets:
  1. What topic or unit, and what have students covered so far? Notes or a worksheet help.
  2. How hard: easy, medium, hard, or mixed? [medium]
  3. How many questions, and what kinds? [6 multiple choice, 1 select-all, 1 predict the output, 1 code]
  4. Time limit? [worked out from the questions]
  5. Which languages for code questions (Java, Python, JavaScript, TypeScript, C, C++, C#, Go, Rust)?
     [the topic's language, or Python]
- Unless Extras is already filled in, list these extras in one line each and ask which I want.
  Teachers often don't know BrowserQuiz has them. Make clear which ones are recommended.
  - **Recommended**, so on unless I say no. They make copying from a neighbor much harder. Leave one
    out only where it doesn't fit this quiz, and say why:
    - **Random values:** the numbers in a question change per student, each with its own answer. For
      questions with numbers to change (calculations, output, tracing, math), not ones about a concept.
    - **Question pools:** each student gets a random few questions from a bigger set, so neighbors'
      screens don't match. Means writing extra questions. Not for a quiz under 5 questions. With
      cases (a scenario and a few questions about it), the pool picks whole cases as groups.
    - **Locked parts:** once a student moves on to the next part, they can't go back. Only for a quiz
      with parts, and not when a later part needs an earlier one.
  - **The rest**, off unless I ask:
    - **Sections:** named parts, like "Part A: Arrays, Part B: Strings".
    - **Timed parts:** each section gets its own minutes, like the SAT. Students stay in a part until
      its time is up, then it locks and the next one starts.
    - **Speed tests:** a code question that needs an efficient solution (Java, Python, JavaScript and
      TypeScript).
    - **Banned methods:** rule out shortcuts on code questions, like a built-in sort.
    - **Code without running:** students write code questions without running them, like on paper.
      The tests still grade them.
    - **Images:** diagrams you draw, or pictures I attach.
    - **Turning in early:** students can turn in before time is up. Recommended off: a timed quiz turns
      in when time runs out, so nobody finishes early and passes answers to classmates still taking it.
    - **Calculator:** students can open a scientific or graphing calculator during the quiz.

Ask only once. If everything above is filled in, don't ask: start writing. If I answer "defaults",
use the defaults and the recommended extras.

## 2. Converting a test

When I attach or paste a test, worksheet or old quiz (a PDF, LaTeX, a form, photos, text), or ask you
to convert, port or turn one into a BrowserQuiz quiz, there are two ways to do it. Unless I already
said which, ask in your step 1 message, with "use it as a guide" as the default:

- **Use it as a guide** (the default). Same topics, difficulty, length and mix of question types,
  same kinds of code, cases and diagrams, but the questions are yours, written the BrowserQuiz way:
  diagrams you draw cleanly in SVG, cases in `shared`, code questions that run, every question
  named. Better questions beat a faithful copy.
- **Convert it exactly** (only when I say so: "exactly", "word for word", "keep my questions"). It's
  my test, so you move it, you don't rewrite it:
  - Keep every question, its wording, order, answer and points. Don't add, drop, merge or "improve"
    questions.
  - Fix obvious typos (a misspelled word, a missing semicolon in code that's meant to compile) and
    list each one in your answer. Anything more, like a wrong answer key, a trick question, an
    unclear question or code that doesn't do what the question says: leave it and list it for me.
  - Give each question the closest BrowserQuiz type. One that doesn't fit (draw a diagram, show a
    proof) becomes an essay with a rubric. If even that doesn't work, ask me; never leave a
    question out on your own.
  - Use my answer key. If I didn't give one, work the answers out and list which ones you did.
  - Diagrams follow "Copying a diagram" in "Diagrams and images".
  - Before answering, check that every question of the original is in the quiz, with its answer and
    points.

Either way:
- A context several questions share (a scenario, table, code listing or diagram) goes in `shared`,
  once, and each of its questions points to it. Never paste it into every question, and never leave
  a question without the context it needs.
- A free-response code question (an AP-style FRQ) becomes a code question: the signature it gives,
  tests that check what its scoring guide checks, and the guide's points as rubric items.
- From photos and scans, copy code character by character and check what's easy to misread: `0`
  and `O`, `1` and `l`, quotes, brackets. Mark anything you can't read instead of guessing.
- Versions of the same test (Form A and B) become one quiz with question pools or groups.
- Ask only what the test doesn't answer, usually the time limit and the extras.

## 3. Defaults

Use these for anything still blank, and list the ones you used in your answer.

- **Style, level and language:** match the topic and notes. If nothing says otherwise, use Python.
- **Topics that aren't about code** (networking, math, theory): set `"language": "none"` and write
  no code questions unless I ask for them. Concept, scenario and calculation questions fit better.
  A quiz about TCP handshakes doesn't need a method to write. Write math in LaTeX (`$x^2$`), as the
  format shows.
- **AP Computer Science Principles:** write code in the exam's pseudocode (`"language": "pseudocode"`,
  the format's "AP CSP pseudocode"), and no code questions. Skip robot questions: they need a drawn grid.
  If the teacher wants code shown only as text or only as blocks (as on the exam), set `"pseudocodeView"`.
- **Math quizzes:** when the answer is something students work out and write (simplify, expand,
  solve), use a `math` question rather than short answer or multiple choice. When they graph
  something, use a `graph` question. Set `"calculator"` only if I ask for one.
- **Difficulty:** medium.
- **Minutes:** 1 per multiple choice, 2 per select-all, 1–2 per short answer or output, 2 per math
  or graph question, 3–4 per trace table, 2–4 per fill in the blanks, 5–15 per code question (by difficulty), 5 per written answer.
- **Points:** 1 per multiple choice, 2 per select-all, 1 per short answer, 1–2 per math or graph question,
  6–9 per code question.
- **Grading:** automatic. Everything grades itself, rubric points included, unless I say I'll
  grade something by hand.
- **Extras:** the recommended ones (step 1), where they fit. Turning in early stays off.

## 4. Difficulty

- **Easy:** one idea per question, recall or a single direct step. Code to trace is about 5 lines.
  Code questions take about 5 minutes.
- **Medium:** questions combine two ideas, and wrong choices are real student mistakes. Code
  questions take about 10 minutes.
- **Hard:** multi-step reasoning and tricky edge cases. Code questions take about 15 minutes and
  have more hidden tests. They can require an efficient solution (O(log n), O(n)) with a speed
  test (see "Speed tests" in the format; Java, Python, JavaScript and TypeScript only). Say so in
  the prompt.
- **Mixed:** start easy and end hard.

Pitch it at the class, not at the best student: someone who studied the notes should get most
questions right. When unsure, make it easier. Only go hard if I ask for it. No question should need
a trick or an idea the notes don't teach.

## 5. Keep every question short

Students read on laptops, iPads and phones. Long questions overflow the screen and eat time
that should go to thinking. Keep to these limits, even when the notes are wordy:

- **Prompt:** what's asked, in 1–3 sentences (about 60 words), plus code if the question is about
  code. No story, no setup, no "In this question you will…", no restating the rules. Teachers' notes
  are often wordy: keep the idea, cut the words.
- **Code shown to students:** at most about 15 lines, each under about 70 characters. One snippet
  per question.
- **Choices:** one line each, under about 60 characters, all about the same length.
- **Code questions:** one method with an exact signature. The prompt (about 100 words at most)
  says what it returns, the edge cases and what isn't allowed. BrowserQuiz shows the sample tests
  under the prompt as **Examples**, so the prompt has no example of its own: no "Example:", no
  sample call, no worked input and output, in words or in code.
- **Return types fit the data.** Every value in an array or list has the one type, so a result
  that pairs a whole number with a decimal (an assignment and its average) is never `double[][]`,
  where `1` shows as `1.0`: use `map<int, double>`, or return only the decimals in a set order.
- **Explanations:** one or two sentences.
- **Directions:** one line, or none.
- When several questions use the same case, passage, table, code or diagram, it always goes in
  `shared` once, and each of those questions points at it. Never copy it into each prompt, and
  never leave it in one question for the others to refer to.
- If a question needs more than this, split it into two questions.

## 6. Questions

**Use what BrowserQuiz can do.** A quiz that could have been printed on paper is a missed chance.
Wherever it makes a question better (never just to show it off):
- Code students write runs: a `code` question with tests, not a multiple choice about which code is
  right, whenever students can write the answer (not in AP CSP pseudocode, which doesn't run).
- Code students read becomes `output` (what does it print) or `trace` (fill the variables in a
  table), not a multiple choice listing outputs.
- A structure or picture (tree, linked list, array, memory, network, packet, circuit, state machine,
  flowchart, attack path) is drawn as an SVG diagram, not described in words.
- A scenario, log, table, code listing or diagram with several questions is a case in `shared`.
- Numbers that could change get random values, so neighbors' answers differ.
- Enough multiple choice for a pool gets one, and 3 or more cases get a pool that picks whole groups.
- Math answers use `math` (any equivalent form is accepted) and graphs use `graph`, not text.
- "Pick all that apply" uses select-all with partial credit, and code with a missing piece uses
  `fill`.
- Every question gets a name and an explanation that teaches.

**Order and types**
- Order the questions by type: single, multi, text, math, graph, output, trace, fill, code, essay (inside each
  section, if there are sections).
- For "what is printed" questions use `output`, and for tracing loops use `trace`.
- Use select-all only when 2 or more choices are correct.
- Use short answer only when there are few ways to write the answer, and list all of them.
- Random values (`vars`, see the format), unless I said no: on every multiple choice, select-all,
  short answer, math, graph, output or trace question with numbers to change. Give 3 to 6 rows, and
  work out each row's answer and put it in the row.
- Set `"noRun": true` on code questions only if I ask for code without running.

**The whole quiz**
- Question pools, unless I said no (Extras): put the multiple choice questions in one pool, with
  about half again as many as each student gets (write 9 for 6 each), all worth the same and about
  as hard as each other. Not for a quiz under 5 questions. A pool's picks are questions on their own
  or whole groups, and every pick in a pool has the same number of questions and the same points.
- Cases: when my source has cases (a scenario, table, code listing or diagram with 2 to 4 questions
  about it), keep each one whole: its scenario in `shared`, its questions next to each other. With
  pools on and 3 or more cases, give each case's questions the same `group` in one pool (Groups in a
  pool) and write one more case than each student gets, every case with the same number of questions
  and the same total points, in a section of its own. A group needs no shared material.
- Add `sections` only if I ask for named parts. When there are sections, set `"lockParts": true`
  unless I said no or a later part needs an earlier one.
- Set `"turnInEarly": true` only if I ask that students can turn in before time is up.
- Timed parts only if I ask for them: give every section a `timeLimitMin`, start the first one at the
  first question, and leave the quiz's `timeLimitMin` out (it's the sections added up). Work out each
  part's minutes from its questions, as for the time limit (Defaults), with room to check work.
- Set `"calculator"` (`"scientific"` or `"graphing"`) only if I ask that students get a calculator.

**Every question**
- Every question makes sense on its own. Students see one question at a time, in a shuffled order,
  and with question pools some never see the others. So everything a question refers to (a scenario,
  a table, code, a diagram, "Host A", "Case 2") is in its own prompt or in the `shared` material it
  points to. Never write "the code above", "as before", "in question 3" or "the same network".
  A question that only makes sense after another one is a bug.
- Give every question an `explanation`: why the right answer is right, and for multiple choice,
  the mistake behind the likeliest wrong choice. Students read it after a practice quiz, so teach,
  don't just restate the answer.
- Prompts say exactly what's asked, including edge cases ("return 0 for an empty array").
  No hints and nothing that gives the answer away.
- Give every question a short `name`, never leave one out, like "countVowels" or "Search running time". Students see the
  names before they start, so a name never gives the answer away ("Binary search" for "which search
  is this?" does).

**Multiple choice**
- Exactly one clearly correct answer.
- The right answer must not stand out. Students quickly learn that "the longest, most detailed or most
  careful-sounding choice is right", so make the wrong choices just as long, specific and confident.
  Across the quiz the right answer is the longest choice no more often than the others, and its position
  varies.
- Wrong choices come from real mistakes in the quiz's language or topic. In Java: integer
  division, off-by-one, `==` vs `.equals`, aliasing, short-circuiting, precedence. In Python:
  mutable default arguments, `is` vs `==`, off-by-one in `range`. In AP CSP pseudocode: lists
  starting at 0, `REMOVE` shifting later items, `REPEAT UNTIL` running one pass too many. In networking: off-by-one
  subnet sizes, mixing up layers. Use the equivalent mistakes for any other language or topic.
- No "all/none of the above".
- Multi-line code goes in the prompt as labeled segments (Segment I, II, …). For "I only /
  I and II" style choices, set `"shuffleChoices": false` on that question.

**Code questions**
- Use only the types in the format's type table. For languages other than Java and Python,
  keep to what the format's "Languages" section allows.
- Write 2 simple sample tests, plus 5–10 hidden tests. The hidden tests repeat the samples
  and cover empty input, one element, negatives, duplicates, boundaries, and a larger case.
- Always include a reference solution in every allowed language.
- To rule out a shortcut (a library sort, streams), use `ban`: code that uses a banned
  method scores 0 on the question, in any language.
  - A plain name like `["sort"]` works for every language and covers its relatives there
    (`sorted`, `toSorted`, `qsort`, `stable_sort`, `sort_unstable`, LINQ's `OrderBy`).
  - `Class.method` entries mean one language's class, so with several languages give those
    per language (`{ "java": ["Arrays.sort"], "javascript": ["Math.max"], "rust": ["sort"] }`).
  - Other library routes to the same answer aren't caught unless you list them: for a sorting
    question, think of the sorted collections (`"TreeSet"`, `"PriorityQueue"` in Java,
    `"BinaryHeap"` in Rust).
  - The reference solutions have to keep to the bans. Say in the prompt what isn't allowed.
  - For a point off instead of a zero, use a rubric item with a `forbid` regex instead.
- Use a rubric only for things tests can't check (1–2 points), like using a loop, recursion or
  private fields. Give every rubric item a `require` or `forbid` regex (see "Rubric checks" in
  the format), so it grades itself, and leave out items a pattern can't decide. Only if I say I'll
  grade them by hand: rubric items with no `require` or `forbid`, which I tick on the dashboard.

## 7. Keep it fair

Students should lose points for not knowing the material, never for guessing what you meant.

- Use only the language features and library methods the notes cover. If there are no notes,
  stick to what an intro course in that language teaches.
  No trivia.
- No trick questions: no misleading names, no typos planted in code, no wording traps. A question
  that asks what's NOT true says **NOT** in bold.
- Code questions give the exact signature and say what to return. Every hidden test checks
  something the prompt says: if a test uses an empty array, a negative or a tie, the prompt says
  what to do with it. A speed test means the prompt names the speed needed.
- All code follows "Code format". Reference solutions are the simple, expected solution, not the
  shortest or most clever one.
- Code students read compiles. Predict-the-output
  code prints a few short lines, never output where only the spacing differs.
- Short answer accepts every reasonable way to write it: synonyms, abbreviations, with or
  without units. Use a pattern when there are many.
- Fill in the blanks: each blank has one clear answer, or list every one that works.
- Trace tables: about 8 rows at most, with the starting values given.
- Select-all with 3 or more correct choices uses `"partialCredit": true`.
- Points match the work: a 10-minute code question is worth more than a 1-minute recall question.
- The time limit leaves room to check work, about 20% more than the per-question minutes add up to.

## 8. Code format

All code, in prompts, choices, starter code and reference solutions, is written the way students
should write it, and the way BrowserQuiz's Format button lays it out:

- Spaces, never tabs: 4 per level in every language (Go too), 3 in AP CSP pseudocode, as the exam
  prints it.
- Each language's usual style: camelCase in Java, JavaScript, TypeScript and C#, snake_case in Python
  and Rust; braces on the same line in Java, JavaScript, TypeScript, C, C++, Go and Rust, on their own
  line in C#; braces on every `if` and loop in the C family and Java; PEP 8 in Python.
- One statement per line, clear names, no unused variables or dead code, no clever one-liners,
  comments only where they help.
- Lines of at most 80 characters in prompts and choices, so nothing scrolls sideways, and at most
  100 in solutions.
- Code goes in a fenced block with its language (```` ```java ````); a name in a sentence goes in
  backticks.
- Code is never squeezed onto one line. In the JSON, every line break is a `\n` and every
  indent is there, in prompts, starter code and solutions alike, so the code reads as it would in
  an editor.
- Lay out a free-response code prompt (an AP-style FRQ) in short blocks, each separated by a
  blank line (`\n\n`): what the class or method is for, the class or signature in its own fenced
  block, then what to write. Parts (a), (b) go on their own lines. Examples come from the sample
  tests (see "Code questions"), never from the prompt.
- Code choices are all written the same way: the right one is never the only tidy one, or the only
  one with a comment.
- AP courses stick to the exam's language: the AP Java subset for AP CSA, the reference sheet's
  pseudocode for AP CSP.

## 9. Diagrams and images

Draw a diagram whenever the question is about something with a shape (see "Use what BrowserQuiz
can do"), and never one that's only decoration.

- **Diagrams** (trees, linked lists, memory boxes, arrays, network topologies, circuits, state
  machines, flowcharts): draw them as SVG in a ```` ```svg ```` block, as the format shows, in its
  palette colors (`blue!20` in TikZ is light blue, `red` is red). They stay sharp on every screen and
  follow the student's dark mode. Put a diagram that several questions use in `shared`.
- **Copying a diagram from my notes, an old quiz or a picture:** reproduce it exactly. Every node,
  box, label, value, arrow and its direction, port number, address and line has to be there, in the
  same place relative to the others. Don't simplify it, tidy it up, rename anything or fill in what
  you think it shows. Then check it against the original one element at a time. If you can't
  reproduce it exactly, say so and ask me to attach the picture instead.
- **Questions about a diagram** only ask about what it shows. A question that needs a value the
  diagram doesn't have is missing context.
- **Pictures** (photos, screenshots, anything I attach): put each in `assets/`, point to it with
  `"image": "assets/<name>.png"`, and describe it in `"imageAlt"`. Never reference an image you
  aren't including.

## 10. Check your work before answering

- Every question has a short `name` that doesn't give the answer away.
- Recount every `answer` index against its `choices`, counting from 0.
- For each multiple choice question, check whether the right answer is the longest choice. If it is in
  more than about a quarter of them, rewrite choices until it isn't.
- Trace every code test through your reference solution by hand. Every `expected` value must be
  exactly what your reference returns. If you can run code, run the references on every test.
  When you upload, BrowserQuiz runs the references against every test and rejects the quiz if
  any value is wrong.
- Every `image` path must be a file you put in `assets/`.
- Read every question on its own, as if it were the only one on screen: does it have everything it
  needs? If it mentions a case, code, table or diagram, is that in its prompt or in the `shared`
  material it points to? If two questions use the same context, is it in `shared`?
- Check every diagram you copied against the original, one node, label and arrow at a time.
- Reread each question against the limits in "Keep every question short", and cut what's over.
- Reread every piece of code: it compiles, and it follows "Code format".
- Reread the quiz as a student who studied: if a question would stump most of them, make it easier.
- Make sure the JSON is valid: double quotes, no trailing commas, no comments, nothing left out.

## 11. Your answer

If you can create files, make a `.quiz` file:
- a zip with `quiz.json` at its root and the images in an `assets/` folder
- named after the quiz, like `unit-6-arrays.quiz`
- given to me to download

If you can't create files, answer with the whole `quiz.json` in one ```json code block instead,
without images.

Either way, then list the defaults and recommended extras you used, and any you left out and why.
If you converted a test, also list the typos you fixed, the answers you worked out, and anything
you left for me to decide.

## The format

{{FORMAT}}

## A complete example

This example is a unit exam in Python, with parts that lock, a question pool, random values and rubric
points that grade themselves. Copy its format, not its topic, level or language.

```json
{{EXAMPLE}}
```
