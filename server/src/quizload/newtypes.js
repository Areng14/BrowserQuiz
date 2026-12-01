'use strict';
const PK = require('../pseudo/keys');
const { LANGS, readLang, BLANK, normOutput, normCell, fillTemplate, QuizError, fail } = require('./common');
const { normalizeCode } = require('./code');
const { normalizeMath, normalizeGraph } = require('./math');

// output (predict what it prints), trace (trace table), fill (fill in the blanks), essay (teacher-graded).
function normalizeNewType(where, type, q, quizLang, points) {
  const out = {};
  const lang = readLang(q.language) || readLang(quizLang) || 'java';
  const pseudo = lang === PK.LANG;
  const pfail = (msg, whole) => { const e = new QuizError(msg); if (whole) e.whole = true; throw e; };
  const code = (need) => {
    if (typeof q.code !== 'string' || !q.code.trim()) {
      if (need) fail(`${where}: needs "code".`);
      return null;
    }
    return q.code.replace(/\r\n?/g, '\n').slice(0, 20000);
  };
  if (type === 'output') {
    out.code = code(true);
    out.language = lang;
    // Optional: worked out by running the code at upload.
    if (q.answer != null) {
      if (typeof q.answer !== 'string') fail(`${where}: answer must be the exact output, as a string.`);
      out.answer = normOutput(String(q.answer == null ? '' : q.answer).slice(0, 20000)).slice(0, 5000);
    }
    if (pseudo) PK.outputKey(where, q, out, pfail); // run here: fills in the answer, or checks it
  } else if (type === 'trace') {
    out.code = code(false);
    out.language = lang;
    if (!Array.isArray(q.columns) || q.columns.length < 1 || q.columns.length > 8) fail(`${where}: needs 1 to 8 columns.`);
    out.columns = q.columns.map((c, i) => {
      if (typeof c !== 'string' || !c.trim()) fail(`${where}: column ${i + 1} needs a name.`);
      return c.trim().slice(0, 40);
    });
    // Pseudocode fills in an empty table from its code (q gets the rows), or checks the one written (below).
    const ran = pseudo && out.code ? PK.traceKey(where, q, out, pfail) : null;
    if (ran && ran.q) q = ran.q;
    if (!Array.isArray(q.rows) || q.rows.length < 1 || q.rows.length > 40) fail(`${where}: needs 1 to 40 rows.`);
    out.rows = q.rows.map((r, ri) => {
      if (!Array.isArray(r) || r.length !== out.columns.length) fail(`${where}: row ${ri + 1} needs ${out.columns.length} values, one per column.`);
      return r.map((v, ci) => {
        if (v == null || (typeof v === 'object')) fail(`${where}: row ${ri + 1}, column ${ci + 1} needs a value.`);
        return String(v).trim().slice(0, 200);
      });
    });
    if (ran && ran.rows) PK.sameRows(where, out, ran.rows, normCell, fail);
    // Cells shown filled in (not graded), as [row, column] counting from 0.
    const given = new Set();
    for (const g of Array.isArray(q.given) ? q.given : []) {
      if (!Array.isArray(g) || !Number.isInteger(g[0]) || !Number.isInteger(g[1]) || g[0] < 0 || g[1] < 0 || g[0] >= out.rows.length || g[1] >= out.columns.length) {
        fail(`${where}: each "given" cell is [row, column], counting from 0.`);
      }
      given.add(g[0] + ',' + g[1]);
    }
    out.given = [...given].map((k) => k.split(',').map(Number));
    if (given.size >= out.rows.length * out.columns.length) fail(`${where}: at least one cell has to be left for the student.`);
  } else if (type === 'fill') {
    out.code = code(true);
    out.language = lang;
    const blanks = (out.code.match(BLANK) || []).length;
    if (blanks < 1 || blanks > 30) fail(`${where}: mark 1 to 30 blanks in the code with ___ (three or more underscores).`);
    if (!Array.isArray(q.answer) || q.answer.length !== blanks) fail(`${where}: answer needs ${blanks} entries, one per blank.`);
    out.answer = q.answer.map((a, i) => {
      const list = (Array.isArray(a) ? a : [a]).map((x) => (x == null ? '' : String(x)));
      if (!list.length || list.some((x) => !x.trim())) fail(`${where}: blank ${i + 1} needs an answer (a string, or a list of accepted ones).`);
      return list.map((x) => x.slice(0, 500));
    });
    // With tests, the filled-in code is run and any blanks that work earn credit.
    if (q.tests && pseudo) fail(`${where}: fill questions in pseudocode can't be graded by running tests. Take out "tests".`);
    if (q.tests) {
      const c = normalizeCode(where, Object.assign({}, q, {
        languages: [lang], reference: { [lang]: fillTemplate(out.code, out.answer.map((a) => a[0])) }, starter: null, support: q.support,
      }));
      Object.assign(out, c, { run: true, language: lang, code: out.code, answer: out.answer });
    }
  } else if (type === 'math') {
    Object.assign(out, normalizeMath(where, q));
  } else if (type === 'graph') {
    Object.assign(out, normalizeGraph(where, q));
  } else if (type === 'essay') {
    // Graded by the teacher. With a language, students get a code box instead of a text box.
    out.language = LANGS.includes(q.language) ? q.language : null;
    out.rubric = (Array.isArray(q.rubric) ? q.rubric : []).slice(0, 20).map((r, i) => {
      if (!r || typeof r !== 'object') fail(`${where}, rubric item ${i + 1}: should be an object with text and points.`);
      if (r.require || r.forbid) fail(`${where}, rubric item ${i + 1}: "require" and "forbid" only work on code questions. The teacher grades written answers.`);
      return { id: String(r.id || `r${i + 1}`).slice(0, 40), text: String(r.text || '').slice(0, 500), points: Math.max(0, Number(r.points) || 0) };
    });
    if (out.rubric.reduce((s, r) => s + r.points, 0) > points) fail(`${where}: rubric points add up to more than the question is worth.`);
  }
  return out;
}

module.exports = { normalizeNewType };
