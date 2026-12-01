'use strict';
// Math and graph questions.
const M = require('../../../public/student/mathexpr.js');
const { LIMITS, QuizError, fail } = require('./common');

let mathLeft = Infinity; // what normalizeQuiz has left of LIMITS.mathChars
function spendMath(list) {
  mathLeft -= list.reduce((n, a) => n + a.length, 0);
  if (mathLeft >= 0) return;
  const e = new QuizError(`This quiz has too much math to check: over ${LIMITS.mathChars.toLocaleString('en-US')} characters of answers, counting each row of random values. Use fewer rows or fewer accepted answers.`);
  e.whole = true; // about the whole quiz, not the question it ran out on
  throw e;
}
// normalizeQuiz, as each quiz starts: all of LIMITS.mathChars left.
const budget = () => { mathLeft = LIMITS.mathChars; };

// A math answer (mathexpr.js): accepted answers as math, matched by value, not by spelling. form asks for
// the answer written a certain way (expanded, factored, exact, lowest terms); tolerance accepts rounding.
const FORM_WORDS = { expanded: 'expanded', factored: 'factored', exact: 'exact (no decimals)', lowest: 'in lowest terms' };
function normalizeMath(where, q) {
  const out = {};
  const ans = Array.isArray(q.answer) ? q.answer : [q.answer];
  if (!ans.length || ans.length > 20 || ans.some((a) => (typeof a !== 'string' && typeof a !== 'number') || !String(a).trim())) {
    fail(`${where}: answer must be math, like "2x + 3" or "x = 4", or a list of accepted answers.`);
  }
  out.answer = ans.map((a) => String(a).trim().slice(0, 500));
  spendMath(out.answer);
  if (q.form != null && q.form !== '' && q.form !== 'any') {
    if (!M.FORM_NAMES.includes(q.form)) fail(`${where}: form must be "expanded", "factored", "exact" or "lowest".`);
    out.form = q.form;
  }
  for (const a of out.answer) {
    const why = M.checkAnswer(a);
    if (why) fail(`${where}: can't read the answer "${a}". ${why}`);
    if (out.form && !M.inForm(a, out.form)) fail(`${where}: the answer "${a}" isn't ${FORM_WORDS[out.form]} itself.`);
  }
  if (q.tolerance != null && q.tolerance !== '') {
    const t = Number(q.tolerance);
    if (!(t >= 0) || t > 1e9) fail(`${where}: tolerance must be a number, 0 or more (0.01 accepts answers within 0.01).`);
    if (t > 0) out.tolerance = t;
  }
  return out;
}

// A graph question: the student draws shapes on a grid (mathexpr.js shapes). answer: equations,
// inequalities or points to draw; window: [xmin, xmax, ymin, ymax]; step: the grid, where points snap.
function normalizeGraph(where, q) {
  const out = {};
  const ans = Array.isArray(q.answer) ? q.answer : [q.answer];
  if (!ans.length || ans.length > 10 || ans.some((a) => typeof a !== 'string' || !a.trim())) {
    fail(`${where}: answer must be what to draw, like "y = 2x - 1" or "(2, -3)", or a list of them.`);
  }
  out.answer = ans.map((a) => a.trim().slice(0, 200));
  spendMath(out.answer);
  const win = q.window == null ? [-10, 10, -10, 10] : q.window;
  if (!Array.isArray(win) || win.length !== 4 || !win.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    fail(`${where}: window must be [xmin, xmax, ymin, ymax], like [-10, 10, -10, 10].`);
  }
  const step = q.step == null || q.step === '' ? 1 : Number(q.step);
  if (!(step > 0) || !Number.isFinite(step)) fail(`${where}: step must be a number more than 0, like 1 or 0.5.`);
  if (!(win[0] < win[1] && win[2] < win[3])) fail(`${where}: the window is [xmin, xmax, ymin, ymax], each min below its max.`);
  if (win.some((v) => Math.abs(v) > 1e6) || step < 1e-6) fail(`${where}: the window's numbers go up to 1,000,000, and the step down to 0.000001.`);
  const across = (win[1] - win[0]) / step;
  const high = (win[3] - win[2]) / step;
  if (across < 4 || high < 4 || across > 100 || high > 100) fail(`${where}: the window should be 4 to 100 grid steps across and high (step ${step}).`);
  out.window = win;
  out.step = step;
  const shapes = [];
  for (const a of out.answer) {
    try {
      for (const sh of M.shapes.shapesOf(a)) { M.shapes.checkDrawable(sh, win, step, a); shapes.push(sh); }
    } catch (e) {
      if (e instanceof M.MathError) fail(`${where}: ${e.message}`);
      throw e;
    }
  }
  if (shapes.length > 10) fail(`${where}: at most 10 things to draw.`);
  out.shapes = shapes;
  // The drawing tools students get: what the answer needs, plus any the teacher adds
  const need = [...new Set(shapes.map((sh) => sh.kind))];
  let tools = need;
  if (q.tools != null) {
    if (!Array.isArray(q.tools) || q.tools.some((t) => !M.shapes.KINDS.includes(t))) fail(`${where}: tools can be ${M.shapes.KINDS.map((k) => `"${k}"`).join(', ')}.`);
    for (const k of need) if (!q.tools.includes(k)) fail(`${where}: tools has to include "${k}", which the answer needs.`);
    tools = q.tools;
  }
  out.tools = M.shapes.KINDS.filter((k) => tools.includes(k));
  if (q.partialCredit === true && shapes.length > 1) out.partialCredit = true;
  return out;
}

module.exports = { budget, normalizeMath, normalizeGraph };
