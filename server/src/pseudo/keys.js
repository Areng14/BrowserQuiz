'use strict';
// Output and trace questions in AP CSP pseudocode work out their own answer keys when the quiz is saved
// (quizfile.js): the code runs here (run.js), no code runner needed. An answer the teacher wrote has to
// match what the code does; a missing one is filled in. A question with random values has {{name}} in its
// code: that one is checked row by row instead (quizfile.js builds each row as a question of its own).
// fail(message, whole) throws the quiz's error; whole: about the whole quiz, not one question.
const P = require('../../../public/student/pseudo.js');
const { run, RunError, LIMITS } = require('./run');

const LANG = 'pseudocode';
const isPseudo = (lang) => P.isName(lang);
const VAR_REF = /\{\{\s*[A-Za-z]\w*\s*\}\}/;

// Steps left for the whole quiz: every question and every row of random values runs on the one server
// thread, so a quiz gets this many in all (budget() starts a quiz).
const QUIZ_STEPS = 5000000;
let left = QUIZ_STEPS;
const budget = () => { left = QUIZ_STEPS; };

// What the question gives INPUT() (a list of numbers and text), and the line that ends a trace row.
function options(where, q, fail) {
  const o = {};
  if (q.input != null) {
    if (!Array.isArray(q.input) || q.input.length > 100 || q.input.some((v) => !['string', 'number'].includes(typeof v) || (typeof v === 'number' && !Number.isFinite(v)))) {
      fail(`${where}: "input" must be a list of up to 100 numbers and strings, the values INPUT() returns in order.`);
    }
    o.input = q.input.map((v) => (typeof v === 'string' ? v.slice(0, 200) : v));
  }
  if (q.traceLine != null && q.traceLine !== '') {
    if (!Number.isInteger(Number(q.traceLine)) || Number(q.traceLine) < 1) fail(`${where}: "traceLine" must be a line number of the code, counting from 1.`);
    o.traceLine = Number(q.traceLine);
  }
  return o;
}

function exec(where, code, opts, fail) {
  const steps = Math.min(LIMITS.steps, left);
  try {
    const r = run(code, Object.assign({ steps }, opts));
    left -= r.steps;
    return r;
  } catch (e) {
    if (!(e instanceof RunError) && !(e instanceof P.PseudoError)) throw e;
    if (e.limit === 'steps' && steps < LIMITS.steps) {
      left = 0;
      fail(`This quiz has too much pseudocode to run: its output and trace questions, with every row of random values, take over ${QUIZ_STEPS.toLocaleString('en-US')} steps in all.`, true);
    }
    left -= Math.min(left, e.used || 0);
    fail(`${where}: ${e.line ? `line ${e.line} of the code: ` : ''}${e.message}`);
  }
  return null;
}

// An output question (out: what quizfile.js has made of it so far): its answer filled in, or checked
function outputKey(where, q, out, fail) {
  const o = options(where, q, fail);
  if (o.input) out.input = o.input;
  if (VAR_REF.test(out.code)) {
    if (q.vars && out.answer == null) fail(`${where}: with random values, give the answer as {{name}} and put each row's in the row.`);
    return;
  }
  const printed = exec(where, out.code, { input: o.input }, fail).output.slice(0, 5000);
  if (!printed) fail(`${where}: the code doesn't DISPLAY anything.`);
  if (out.answer == null) out.answer = printed;
  else if (out.answer !== printed) fail(`${where}: the code displays ${JSON.stringify(printed.slice(0, 200))}, but the answer says ${JSON.stringify(out.answer.slice(0, 200))}.`);
}

// A trace question: { rows } the code makes, and { q } with them when its table was left empty (cells marked
// given before there were rows stay given where the rows reach). null for code with {{name}} in it.
function traceKey(where, q, out, fail) {
  const o = options(where, q, fail);
  Object.assign(out, o);
  const empty = !Array.isArray(q.rows) || q.rows.every((r) => !Array.isArray(r) || r.every((v) => v == null || String(v).trim() === ''));
  if (VAR_REF.test(out.code)) {
    if (empty) fail(`${where}: with random values, write the table's rows with {{name}} values, and put each row's in the row.`);
    return null;
  }
  const r = exec(where, out.code, { input: o.input, trace: { line: o.traceLine, columns: out.columns } }, fail);
  if (!r.rows.length) fail(`${where}: the code never gets to ${o.traceLine ? `line ${o.traceLine}` : 'the end of a pass through its loop'}, so the table has no rows.`);
  if (!empty) return { rows: r.rows };
  const given = (Array.isArray(q.given) ? q.given : []).filter((g) => Array.isArray(g) && g[0] < r.rows.length);
  return { rows: r.rows, q: Object.assign({}, q, { rows: r.rows, given }) };
}
// The table as written (out.rows) against the rows the code makes
function sameRows(where, out, rows, normCell, fail) {
  const clear = 'Clear the table to have it filled in from the code.';
  if (rows.length !== out.rows.length) fail(`${where}: the code makes ${rows.length} ${rows.length === 1 ? 'row' : 'rows'}, but the table has ${out.rows.length}. ${clear}`);
  out.rows.forEach((row, r) => row.forEach((cell, c) => {
    if (normCell(cell) !== normCell(rows[r][c])) fail(`${where}: row ${r + 1}, ${out.columns[c]}: the code gives ${rows[r][c]}, but the table says ${cell}. ${clear}`);
  }));
}

module.exports = { LANG, isPseudo, budget, outputKey, traceKey, sameRows };
