'use strict';
// Loads and validates a .quiz upload: a zip with quiz.json at the root and images under assets/.
// Everything that reaches the database has passed through here.
const { readZip, MAX_UNPACKED } = require('./zip');
const { textOf } = require('./quiztext');
const R = require('./rubric');
const SVG = require('../../public/student/svg.js');
const Kind = require('../../public/teacher/imagekind.js');
const M = require('../../public/student/mathexpr.js');
const Pools = require('./pools');
const PK = require('./pseudo/keys');
const { LIMITS, QID, PART_TYPES, readLang, normOutput, normBlank, normCell, fillTemplate, QuizError, fail } = require('./quizload/common');
const { checkValue, elementType, isRange, rangeLength } = require('./quizload/values');
const { putVars, checkVars } = require('./quizload/vars');
const { markdownImages, svgBlocks } = require('./quizload/markdown');
const MathQ = require('./quizload/math');
const { normalizeCode } = require('./quizload/code');
const { normalizeNewType } = require('./quizload/newtypes');

const ASSET_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

function loadQuizFile(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) fail('The upload was empty.');
  if (buf.length > LIMITS.uploadBytes) fail('The .quiz file is bigger than 25 MB.');
  let files;
  try { files = readZip(buf); } catch (e) {
    if (e.code === 'too_big') fail(`The .quiz is too big: over ${MAX_UNPACKED / 1024 / 1024} MB once unzipped.`);
    if (e.code === 'too_many') fail(`The .quiz has more than ${LIMITS.files} files.`);
    fail("That isn't a .quiz file. Pick a .quiz from BrowserQuiz, or a quiz.json.");
  }
  for (const name of [...files.keys()]) {
    if (name.startsWith('__MACOSX/') || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(name)) files.delete(name);
    else if (name.startsWith('/') || name.split('/').some((s) => s === '..' || s === '')) fail(`Bad file name in the zip: ${name}`);
  }
  if (files.size > LIMITS.files) fail(`The .quiz has more than ${LIMITS.files} files.`);

  let prefix = '';
  if (!files.has('quiz.json')) {
    const hits = [...files.keys()].filter((n) => /^[^/]+\/quiz\.json$/.test(n));
    if (hits.length !== 1) fail('quiz.json must be at the root of the .quiz file.');
    prefix = hits[0].slice(0, -'quiz.json'.length);
  }
  let raw;
  try { raw = JSON.parse(textOf(files.get(prefix + 'quiz.json'))); } catch (e) { fail('quiz.json is not valid JSON: ' + e.message); }

  const assets = new Map();
  for (const [name, data] of files) {
    if (!name.startsWith(prefix + 'assets/')) continue;
    const rel = name.slice(prefix.length);
    const ext = (rel.match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
    if (!ASSET_TYPES[ext]) fail(`${rel}: only png, jpg, gif, webp and svg images are allowed in assets/.`);
    const why = imageProblem(ext, data);
    if (why) fail(`${rel} ${why}`);
    assets.set(rel, { mime: imageMime(ext, data), bytes: data });
  }
  return { quiz: normalizeQuiz(raw, new Set(assets.keys())), assets };
}

// A diagram (svg.js): shown as an image, so it can't run anything, but checked all the same. Any other image
// has to really be a png, jpg, gif or webp (imagekind.js), and is served as what it is, whatever its name says.
const imageProblem = (ext, bytes) => (ext === '.svg' ? SVG.problem(bytes.toString('utf8')) : Kind.mime(bytes) ? null : Kind.NOT_IMAGE);
const imageMime = (ext, bytes) => (ext === '.svg' ? ASSET_TYPES[ext] : Kind.mime(bytes));

const CALCULATORS = ['scientific', 'graphing'];
// A part's or a question's own calculator, over the quiz's: "none", "scientific" or "graphing" (unset: the quiz's)
function calcOverride(v, where) {
  if (v == null || v === '') return undefined;
  if (v === false) return 'none';
  if (v !== 'none' && !CALCULATORS.includes(v)) fail(`${where}.calculator must be "none", "scientific" or "graphing".`);
  return v;
}

// The calculator a question has: its own, else its section's, else the quiz's. null: none.
function calculatorOf(quiz) {
  const at = new Map(quiz.questions.map((qq, i) => [qq.id, i]));
  const starts = (quiz.sections || []).map((sec) => ({ i: at.get(sec.before), calc: sec.calculator })).filter((x) => x.i != null).sort((a, b) => a.i - b.i);
  const out = new Map();
  quiz.questions.forEach((qq, i) => {
    let sec;
    for (const s of starts) if (s.i <= i) sec = s; else break;
    const c = qq.calculator || (sec && sec.calc) || quiz.calculator || 'none';
    out.set(qq.id, c === 'none' ? null : c);
  });
  return out;
}

// ---------- quiz ----------
function normalizeQuiz(raw, assetNames) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('quiz.json must be an object.');
  MathQ.budget();
  PK.budget();
  const g = raw.integrity || {};
  const quiz = {
    format: 1,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 120) : 'Untitled quiz',
    timeLimitMin: Number(raw.timeLimitMin) > 0 ? Math.min(600, Math.round(Number(raw.timeLimitMin))) : 0,
    shuffleQuestions: raw.shuffleQuestions !== false,
    shuffleChoices: raw.shuffleChoices !== false,
    // Once a student moves on from a part, its answers are final (student.js keepLocked).
    lockParts: raw.lockParts === true,
    // A timed exam turns in when time is up; with this, students can also turn it in before that.
    turnInEarly: raw.turnInEarly === true,
    // How inline code is highlighted; "none" leaves it plain (say, networking or math quizzes).
    language: readLang(raw.language) || (raw.language === 'none' ? 'none' : 'java'),
    // One free slip by default: the student gets the "You left the quiz" warning, and the second time counts.
    integrity: { graceStrikes: g.graceStrikes == null || g.graceStrikes === '' ? 1 : Math.max(0, Math.min(10, Math.floor(Number(g.graceStrikes) || 0))) },
    directions: {},
    questions: [],
  };
  // A calculator students can open during the quiz: "scientific", or "graphing" (adds a Graph screen).
  if (raw.calculator != null && raw.calculator !== false && raw.calculator !== 'none' && raw.calculator !== '') {
    if (!CALCULATORS.includes(raw.calculator)) fail('calculator must be "scientific", "graphing" or "none".');
    quiz.calculator = raw.calculator;
  }
  if (raw.directions && typeof raw.directions === 'object') {
    for (const t of PART_TYPES) {
      if (typeof raw.directions[t] === 'string' && raw.directions[t].trim()) quiz.directions[t] = raw.directions[t].trim().slice(0, 2000);
    }
    // The teacher's own directions for the whole quiz (Markdown): on the start screen and with each part's.
    if (typeof raw.directions.quiz === 'string' && raw.directions.quiz.trim()) quiz.directions.quiz = raw.directions.quiz.trim().slice(0, 4000);
  }
  // An image on a question or a shared material: a file in assets/, with alt text.
  const imageOf = (where, src, out) => {
    if (src.image == null) return;
    const img = String(src.image).replace(/^\.?\//, '');
    if (!assetNames.has(img)) fail(`${where}: image "${img}" isn't in the assets folder.`);
    out.image = img;
    if (typeof src.imageAlt === 'string') out.imageAlt = src.imageAlt.slice(0, 300);
  };
  // Shared material: a passage, case or code listing that several questions use, written once.
  if (raw.shared != null) {
    if (!Array.isArray(raw.shared)) fail('"shared" must be a list.');
    if (raw.shared.length > 50) fail('A quiz can have at most 50 shared materials.');
    const sids = new Set();
    quiz.shared = raw.shared.map((m, i) => {
      const where = `Shared material ${i + 1}`;
      if (!m || typeof m !== 'object') fail(`${where} must be an object.`);
      const id = m.id == null ? `s${i + 1}` : String(m.id);
      if (!QID.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id)) fail(`${where}: id "${id}" can only use letters, digits, - and _.`);
      if (sids.has(id)) fail(`${where}: duplicate id "${id}".`);
      sids.add(id);
      const out = { id, title: typeof m.title === 'string' ? m.title.trim().slice(0, 120) : '', text: typeof m.text === 'string' ? m.text.slice(0, 20000) : '' };
      imageOf(where, m, out);
      if (!out.text.trim() && !out.image) fail(`${where}: needs text or an image.`);
      return out;
    });
  }
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) fail('quiz.json needs a non-empty "questions" list.');
  if (raw.questions.length > LIMITS.questions) fail(`A quiz can have at most ${LIMITS.questions} questions.`);
  const ids = new Set();
  let patternsInQuiz = 0; // text answers like /this/: see the text type below
  raw.questions.forEach((q, i) => {
    const where = `Question ${i + 1}`;
    let counted = false; // its patterns, counted once (build runs again for each row of random values)
    if (!q || typeof q !== 'object') fail(`${where} must be an object.`);
    const id = q.id == null ? `q${i + 1}` : String(q.id);
    if (!QID.test(id) || ['__proto__', 'constructor', 'prototype'].includes(id)) fail(`${where}: id "${id}" can only use letters, digits, - and _.`);
    if (ids.has(id)) fail(`${where}: duplicate id "${id}".`);
    ids.add(id);
    const type = q.type || 'single';
    if (!PART_TYPES.includes(type)) fail(`${where}: type must be single, multi, text, math, graph, code, output, trace, fill or essay.`);
    // The question from its raw form. Run once as written, and once per row of random values to check them.
    const build = (q) => {
      if (typeof q.prompt !== 'string' || !q.prompt.trim()) fail(`${where}: prompt is required.`);
      const out = { id, type, prompt: q.prompt.slice(0, 10000), points: Number(q.points) > 0 ? Math.min(1000, Number(q.points)) : 1 };
      // An optional short name. Students see it once the quiz has started.
      const name = typeof q.name === 'string' ? q.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
      if (name) out.name = name;
      // The shared material it uses: one id, or a list of up to 3 (shown in that order).
      if (q.shared != null && q.shared !== '') {
        const sids = [...new Set((Array.isArray(q.shared) ? q.shared : [q.shared]).map(String).filter(Boolean))];
        if (sids.length > 3) fail(`${where}: a question can use up to 3 shared materials.`);
        for (const sid of sids) if (!(quiz.shared || []).some((m) => m.id === sid)) fail(`${where}: shared "${sid}" isn't one of the quiz's shared materials.`);
        if (sids.length) out.shared = sids.length === 1 ? sids[0] : sids;
      }
      imageOf(where, q, out);
      // Why the answer is right (Markdown): in the practice review after turning in, and in reports.
      if (q.explanation != null && typeof q.explanation !== 'string') fail(`${where}: explanation must be text.`);
      if (typeof q.explanation === 'string' && q.explanation.trim()) out.explanation = q.explanation.trim().slice(0, 4000);
      const calc = calcOverride(q.calculator, where);
      if (calc) out.calculator = calc;
      // A question pool: each student gets some of its questions, picked at random (quiz.pools says how many).
      if (q.pool != null && q.pool !== '') {
        const pool = String(q.pool);
        if (!QID.test(pool) || ['__proto__', 'constructor', 'prototype'].includes(pool)) fail(`${where}: pool "${pool}" can only use letters, digits, - and _.`);
        out.pool = pool;
      }
      // A group in a pool: its questions go together, and the pool picks whole groups (pools.js).
      if (q.group != null && q.group !== '') {
        const group = String(q.group);
        if (!QID.test(group) || ['__proto__', 'constructor', 'prototype'].includes(group)) fail(`${where}: group "${group}" can only use letters, digits, - and _.`);
        out.group = group;
      }
      if (type === 'text') {
        const ans = Array.isArray(q.answer) ? q.answer : [q.answer];
        if (!ans.length || ans.some((a) => typeof a !== 'string' || !a.trim())) fail(`${where}: answer must be a string or a list of strings.`);
        if (ans.length > 100) fail(`${where}: up to 100 accepted answers.`);
        out.answer = ans.map((a) => String(a).slice(0, 500));
        // /like this/ is a pattern: it has to be a working regex that doesn't accept a blank answer. Each
        // one runs on every student's answer, so a question has at most 5 (with a time limit: rubric.js).
        const patterns = out.answer.filter((a) => /^\/.+\/$/s.test(a.trim()));
        if (patterns.length > 5) fail(`${where}: up to 5 patterns (/like this/) per question.`);
        if (!counted) { patternsInQuiz += patterns.length; counted = true; }
        if (patternsInQuiz > 60) fail(`${where}: up to 60 patterns (/like this/) in a quiz.`);
        for (const a of patterns) {
          const t = a.trim();
          try { new RegExp(t.slice(1, -1), 'i'); } catch (e) { fail(`${where}: the pattern ${t} isn't a valid regex: ${e.message}`); }
          const empty = R.matches(t.slice(1, -1), '', 'i');
          if (empty === null) fail(`${where}: the pattern ${t} takes too long to check. Make it simpler.`);
          if (empty) fail(`${where}: the pattern ${t} matches an empty answer. Make it need some text.`);
        }
        out.caseSensitive = !!q.caseSensitive;
      } else if (type === 'single' || type === 'multi') {
        if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 8) fail(`${where}: needs 2 to 8 choices.`);
        out.choices = q.choices.map((c) => String(c).slice(0, 2000));
        const ans = type === 'single' ? [q.answer] : q.answer;
        if (!Array.isArray(ans) || !ans.length || ans.some((a) => !Number.isInteger(a) || a < 0 || a >= out.choices.length)) {
          fail(`${where}: answer must be ${type === 'single' ? 'one choice index' : 'a list of choice indexes'}, counting from 0.`);
        }
        out.answer = type === 'single' ? q.answer : [...new Set(q.answer)].sort((a, b) => a - b);
        if (q.shuffleChoices === false) out.shuffleChoices = false; // e.g. "I only", "I and II", ... in order
        if (type === 'multi' && q.partialCredit === true) out.partialCredit = true; // right picks earn, wrong ones take back
      } else if (type === 'code') {
        Object.assign(out, normalizeCode(where, q));
      } else {
        Object.assign(out, normalizeNewType(where, type, q, quiz.language, out.points));
      }
      return out;
    };
    // each row of random values copies the question: a question that has them stays a sensible size
    if (q.vars != null && JSON.stringify(q).length > 200000) fail(`${where}: a question with random values can be at most 200,000 characters.`);
    const rows = q.vars != null ? checkVars(where, q, type) : null;
    // A graph's answer with {{x}} in it can't be drawn until a row is put in: the first row stands in
    const out = build(rows && type === 'graph' ? Object.assign({}, q, { answer: putVars(q.answer, rows[0]) }) : q);
    if (rows) {
      out.vars = rows;
      const each = rows.map((row, r) => {
        try { return build(putVars(q, row)); } catch (e) {
          if (e instanceof QuizError && !e.whole) fail(`${where}, random values row ${r + 1}: ${e.message.replace(/^Question \d+: /, '')}`);
          throw e;
        }
      });
      if (type === 'graph') {
        // each row draws its own shapes (store.withVars gives a student theirs); the tools cover every row's
        out.answer = [].concat(q.answer).map((a) => String(a).trim().slice(0, 200));
        out.rowShapes = each.map((b) => b.shapes);
        if (q.tools == null) out.tools = M.shapes.KINDS.filter((k) => each.some((b) => b.tools.includes(k)));
      }
    }
    quiz.questions.push(out);
  });
  // Question pools, and groups in them: how many each student gets, and every student's quiz out of the same points.
  Pools.checkPools(quiz, raw, fail);
  // Section dividers the teacher put in: each starts at a question, with its own title and directions.
  // Questions before the first one are grouped by type, as without any.
  if (raw.sections != null) {
    if (!Array.isArray(raw.sections)) fail('sections should be a list.');
    const at = new Map(quiz.questions.map((qq, i) => [qq.id, i]));
    const seen = new Set();
    quiz.sections = raw.sections.slice(0, 50).map((sec, k) => {
      const where = `sections[${k}]`;
      if (!sec || typeof sec !== 'object') fail(`${where} should be an object.`);
      const before = String(sec.before || '');
      if (!at.has(before)) fail(`${where}.before: there's no question "${before}".`);
      if (seen.has(before)) fail(`${where}: two sections start at question "${before}".`);
      seen.add(before);
      const out = { before, title: typeof sec.title === 'string' ? sec.title.trim().slice(0, 120) : '', directions: typeof sec.directions === 'string' ? sec.directions.trim().slice(0, 4000) : '' };
      if (sec.timeLimitMin != null && sec.timeLimitMin !== '') {
        const mins = Number(sec.timeLimitMin);
        if (!(mins > 0)) fail(`${where}.timeLimitMin should be a number of minutes, more than 0.`);
        out.timeLimitMin = Math.max(1, Math.round(mins));
      }
      const calc = calcOverride(sec.calculator, where);
      if (calc) out.calculator = calc;
      return out;
    }).sort((a, b) => at.get(a.before) - at.get(b.before));
    if (!quiz.sections.length) delete quiz.sections;
    // Timed parts: each section has its own minutes, one after another (student.js, parts.js). Its parts
    // lock as their time runs out, and the quiz's time is theirs added up.
    const timed = (quiz.sections || []).filter((sec) => sec.timeLimitMin);
    if (timed.length) {
      if (timed.length < quiz.sections.length) fail('Give every section a timeLimitMin, or none of them.');
      if (at.get(quiz.sections[0].before) !== 0) fail(`With timed sections, the first one has to start at the first question ("${quiz.questions[0].id}").`);
      const total = timed.reduce((sum, sec) => sum + sec.timeLimitMin, 0);
      if (total > 600) fail(`The sections' times add up to ${total} minutes; 600 at most.`);
      quiz.timeLimitMin = total;
      quiz.lockParts = true;
      quiz.timedParts = true;
    }
    Pools.checkSections(quiz, fail);
  }
  // Images written into the text as Markdown, ![alt](assets/name.png), have to be in assets/ too.
  for (const img of markdownImages(quiz)) if (!assetNames.has(img)) fail(`The image "${img}" in the text isn't in the assets folder.`);
  // Diagrams written into the text (```svg blocks) are checked like svg files.
  for (const { where, svg } of svgBlocks(quiz)) { const why = SVG.problem(svg); if (why) fail(`${where}: a diagram (svg block) ${why}`); }
  return quiz;
}

module.exports = { imageProblem, imageMime, loadQuizFile, normalizeQuiz, calculatorOf, putVars, markdownImages, checkValue, elementType, isRange, rangeLength, QuizError, LIMITS, ASSET_TYPES, normOutput, normBlank, normCell, fillTemplate };
