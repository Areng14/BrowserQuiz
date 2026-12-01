'use strict';
const { fail } = require('./common');

// ---------- random values ----------
// A question's `vars`: rows of values ({ "x": 7, "out": "1" }). Each student gets one row, put in for
// {{x}} everywhere in the question's text, answers included, so different students see different numbers.
// Not on code, fill or essay questions: their hidden tests, runs and grading don't change per student.
const VAR_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,19}$/;
const VAR_REF = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
const VAR_TYPES = new Set(['single', 'multi', 'text', 'math', 'graph', 'output', 'trace']);
function putVars(v, row) {
  if (typeof v === 'string') return v.replace(VAR_REF, (m, name) => (Object.hasOwn(row, name) ? row[name] : m));
  if (Array.isArray(v)) return v.map((x) => putVars(x, row));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (k !== 'vars') out[k] = putVars(x, row);
    return out;
  }
  return v;
}
function checkVars(where, q, type) {
  if (!VAR_TYPES.has(type)) fail(`${where}: random values (vars) work on single, multi, text, math, graph, output and trace questions.`);
  const rows = q.vars;
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 30) fail(`${where}: vars must be a list of 2 to 30 rows, like [{ "x": 3 }, { "x": 5 }].`);
  let names = null;
  const out = rows.map((row, r) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) fail(`${where}: vars row ${r + 1} must be an object, like { "x": 3 }.`);
    const keys = Object.keys(row);
    if (!keys.length || keys.length > 10) fail(`${where}: each vars row needs 1 to 10 values.`);
    for (const k of keys) if (!VAR_NAME.test(k)) fail(`${where}: "${k}" in vars isn't a name (letters, digits and _, starting with a letter).`);
    if (names && (keys.length !== names.length || keys.some((k) => !names.includes(k)))) fail(`${where}: every vars row needs the same names (${names.join(', ')}).`);
    names = names || keys;
    const clean = {};
    for (const k of keys) {
      const v = row[k];
      if (!['string', 'number', 'boolean'].includes(typeof v)) fail(`${where}: vars row ${r + 1}: "${k}" must be text or a number.`);
      clean[k] = String(v).slice(0, 200);
    }
    return clean;
  });
  const used = new Set();
  const scan = (v) => {
    if (typeof v === 'string') for (const m of v.matchAll(VAR_REF)) used.add(m[1]);
    else if (Array.isArray(v)) v.forEach(scan);
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'vars') scan(x);
  };
  scan(q);
  if (!used.size) fail(`${where}: it has vars, but nothing uses them. Write {{${names[0]}}} where a value goes.`);
  for (const n of used) if (!names.includes(n)) fail(`${where}: {{${n}}} isn't one of its vars (${names.join(', ')}).`);
  return out;
}

module.exports = { putVars, checkVars };
