'use strict';
// Code questions (write a method or a class): signature or class, types, tests, rubric, bans, starters.
const T = require('../../../public/teacher/types.js');
const R = require('../rubric');
const B = require('../bans');
const { LANGS, RESERVED, langName, fail } = require('./common');
const { checkValue, checkType, checkIdent, checkParams, RANGE_TYPES, isRange, checkArgs } = require('./values');
const { languageProblem } = require('./langs');

// Classes a code question declares for its parameters and results: { "Point": { "x": "int", "y": "int" } }.
// BrowserQuiz writes them in both languages (types.js classSource) and students get them as given code.
const TAKEN_CLASSES = new Set(('Solution BQMain BQJ Support Given String Object Integer Long Double Float Short Byte Boolean Character '
  + 'Number Math StrictMath System Thread Runtime Class Record Enum Iterable Comparable Exception RuntimeException Error '
  + 'List ArrayList LinkedList Map HashMap TreeMap LinkedHashMap Set HashSet TreeSet LinkedHashSet Queue Deque ArrayDeque '
  + 'PriorityQueue Stack Vector Arrays Collections Collection Iterator Comparator Scanner Random Optional Objects '
  + 'Function BiFunction Predicate Consumer Supplier Stream IntStream Collectors').split(' '));
function normalizeTypes(where, raw, taken) {
  if (raw == null) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) fail(`${where}.types should be an object, like { "Point": { "x": "int", "y": "int" } }.`);
  const names = Object.keys(raw);
  if (names.length > 10) fail(`${where}: at most 10 classes in types.`);
  const D = {};
  for (const n of names) {
    if (!T.CLASS.test(n) || RESERVED.has(n) || TAKEN_CLASSES.has(n) || n === taken) fail(`${where}.types: "${n}" can't be a class name here. Use a name that starts with a capital letter and isn't a Java or Python class already.`);
    const f = raw[n];
    if (!f || typeof f !== 'object' || Array.isArray(f)) fail(`${where}.types.${n} should list its fields, like { "x": "int", "y": "int" }.`);
    if (Object.keys(f).length > 20) fail(`${where}.types.${n}: at most 20 fields.`);
    D[n] = Object.keys(f).map((k) => {
      const name = checkIdent(`${where}.types.${n}`, k);
      if (name === 'self' || name === n) fail(`${where}.types.${n}: "${name}" can't be a field name.`);
      return { name, type: f[k] };
    });
  }
  for (const n of names) for (const fl of D[n]) fl.type = checkType(`${where}.types.${n}.${fl.name}`, fl.type, false, D);
  return names.length ? D : null;
}

function normalizeCode(where, q) {
  const mode = q.mode === 'class' ? 'class' : 'method';
  // "any": every language that can run the question (the others are left out, see languageProblem)
  const any = q.languages === 'any' || (Array.isArray(q.languages) && q.languages.length === 1 && q.languages[0] === 'any');
  const languages = any ? [...LANGS] : Array.isArray(q.languages) && q.languages.length ? [...new Set(q.languages)] : ['java'];
  if (languages.some((l) => !LANGS.includes(l))) fail(`${where}: languages can be "any", or some of ${LANGS.join(', ')}.`);
  let overloaded = null;
  const out = { mode, languages };
  const D = normalizeTypes(where, q.types, mode === 'class' && q.class ? q.class.name : null);
  if (D) out.types = D;
  if (mode === 'method') {
    const s = q.signature || {};
    out.signature = { name: checkIdent(`${where}.signature.name`, s.name), params: checkParams(`${where}.signature`, s.params || [], D), returns: checkType(`${where}.signature.returns`, s.returns, false, D) };
  } else {
    const c = q.class || {};
    const name = checkIdent(`${where}.class.name`, c.name);
    if (!/^[A-Z]/.test(name)) fail(`${where}.class.name should start with a capital letter.`);
    const methods = Array.isArray(c.methods) ? c.methods : [];
    // Overloads (two methods with one name) are Java only: Python has no overloading.
    const seen = new Set();
    out.class = {
      name,
      constructor: checkParams(`${where}.class.constructor`, Array.isArray(c.constructor) ? c.constructor : [], D),
      methods: methods.map((m, i) => {
        const mn = checkIdent(`${where}.class.methods[${i}].name`, m && m.name);
        const params = checkParams(`${where}.class.methods[${i}]`, m.params || [], D);
        const key = `${mn}(${params.map((p) => p.type).join(',')})`;
        if (seen.has(key)) fail(`${where}: method ${key} is listed twice.`);
        if (!overloaded && [...seen].some((k) => k.startsWith(mn + '('))) overloaded = mn;
        seen.add(key);
        return { name: mn, params, returns: checkType(`${where}.class.methods[${i}].returns`, m.returns, true, D) };
      }),
    };
  }
  const t = q.tests || {};
  const hidden = Array.isArray(t.hidden) ? t.hidden : [];
  const sample = Array.isArray(t.sample) ? t.sample : [];
  if (!hidden.length) fail(`${where}: needs at least one hidden test.`);
  if (hidden.length > 100 || sample.length > 10) fail(`${where}: at most 100 hidden and 10 sample tests.`);
  const reference = {};
  if (q.reference && typeof q.reference === 'object') {
    for (const l of languages) if (typeof q.reference[l] === 'string') reference[l] = q.reference[l].slice(0, 50000);
  }
  const hasRef = Object.keys(reference).length > 0;
  const normTest = (kind, raw, i) => {
    const w = `${where}.tests.${kind}[${i}]`;
    if (!raw || typeof raw !== 'object') fail(`${w} must be an object.`);
    const weight = Number(raw.weight) > 0 ? Math.min(100, Number(raw.weight)) : 1;
    if (mode === 'method') {
      const args = checkArgs(w, out.signature.params, raw.args, D);
      // Speed test: the method is called `calls` times and must finish within 10x the reference's time.
      const speed = raw.speed === true ? { speed: true, calls: Math.max(1, Math.min(100000, Math.floor(Number(raw.calls) || 1))) } : {};
      if (raw.expected === undefined) {
        if (!hasRef) fail(`${w}: needs "expected", or add a reference solution to fill it in.`);
        return { args, weight, ...speed };
      }
      if (!checkValue(out.signature.returns, raw.expected, D)) fail(`${w}: expected isn't a valid ${out.signature.returns}.`);
      return { args, expected: raw.expected, weight, ...speed };
    }
    if (raw.speed) fail(`${w}: speed tests only work on "write a method" questions.`);
    if (!Array.isArray(raw.steps) || !raw.steps.length || raw.steps.length > 200) fail(`${w}: needs 1 to 200 steps.`);
    const objects = new Set();
    let lastObj = null;
    const steps = raw.steps.map((s, k) => {
      const sw = `${w}.steps[${k}]`;
      if (s && Array.isArray(s.new)) {
        const as = s.as == null ? 'a' : checkIdent(`${sw}.as`, s.as);
        checkArgs(sw, out.class.constructor, s.new, D);
        objects.add(as);
        lastObj = as;
        return { new: s.new, as };
      }
      // With overloads, the first method of that name whose parameters fit the arguments.
      const named = out.class.methods.map((x, k) => [x, k]).filter(([x]) => x.name === (s && s.call));
      if (!named.length) fail(`${sw}: call must name one of the class's methods.`);
      const fits = (x) => Array.isArray(s.args || []) && (s.args || []).length === x.params.length
        && (s.args || []).every((a, j) => (isRange(a) && RANGE_TYPES.includes(x.params[j].type)) || checkValue(x.params[j].type, a, D));
      const [m, mi] = named.find(([x]) => fits(x)) || named[0];
      const on = s.on == null ? lastObj : String(s.on);
      if (!on || !objects.has(on)) fail(`${sw}: there's no object "${on}" to call ${m.name} on yet.`);
      if (named.length > 1 && !fits(m)) fail(`${sw}: no ${m.name} method takes these arguments.`);
      const args = checkArgs(sw, m.params, s.args || [], D);
      const step = { call: m.name, args, on };
      if (named.length > 1) step.m = mi;
      if (s.expect !== undefined) {
        if (m.returns === 'void') fail(`${sw}: ${m.name} returns nothing, so it can't have expect.`);
        if (!checkValue(m.returns, s.expect, D)) fail(`${sw}: expect isn't a valid ${m.returns}.`);
        step.expect = s.expect;
      } else if (s.check === true && m.returns !== 'void') {
        if (!hasRef) fail(`${sw}: "check": true needs a reference solution to fill in the value.`);
        step.check = true;
      }
      return step;
    });
    return { steps, weight };
  };
  out.tests = { sample: sample.map((x, i) => normTest('sample', x, i)), hidden: hidden.map((x, i) => normTest('hidden', x, i)) };
  out.reference = reference;
  out.compare = q.compare === 'unordered' ? 'unordered' : 'ordered';
  // Written without running, like on paper: no Run examples. Grading still runs the hidden tests.
  if (q.noRun === true) out.noRun = true;
  const lim = q.limits || {};
  out.limits = {
    timeMs: Math.max(200, Math.min(5000, Number(lim.timeMs) || 2000)),
    memoryMb: Math.max(64, Math.min(512, Number(lim.memoryMb) || 256)),
  };
  out.rubric = [];
  if (Array.isArray(q.rubric)) {
    out.rubric = q.rubric.slice(0, 20).map((r, i) => {
      if (!r || typeof r !== 'object') fail(`${where}, rubric item ${i + 1}: should be an object with text and points.`);
      const item = { id: String(r.id || `r${i + 1}`).slice(0, 40), text: String(r.text || '').slice(0, 500), points: Math.max(0, Number(r.points) || 0) };
      try {
        const require = R.normalizePattern(r.require, languages, 'require');
        const forbid = R.normalizePattern(r.forbid, languages, 'forbid');
        if (require) item.require = require;
        if (forbid) item.forbid = forbid;
      } catch (e) {
        fail(`${where}, rubric item ${i + 1}: ${e.message}`);
      }
      return item;
    });
  }
  // Checked rubric items must give the reference solution its points, the same way the tests must.
  out.rubric.forEach((item, i) => {
    for (const lang of languages) {
      const rule = R.ruleFor(item, lang);
      if (!rule || !reference[lang]) continue;
      const r = R.check(rule, R.stripCode(reference[lang], lang));
      const name = langName(lang);
      if (r.ok === null) fail(`${where}, rubric item ${i + 1}: the ${name} pattern takes too long to run. Make it simpler.`);
      if (!r.ok) fail(`${where}, rubric item ${i + 1}: the ${name} reference solution ${r.why === 'require' ? "doesn't match \"require\"" : 'matches "forbid"'}.`);
    }
  });
  // Methods the student may not use (bans.js).
  try { const ban = B.normalizeBans(q.ban, languages); if (ban) out.ban = ban; } catch (e) { fail(`${where}: ${e.message}`); }
  // (The reference solutions have to keep to them too: checked when they run, in coderun.checkReferences.)
  const problems = languages.map((l) => [l, languageProblem(where, out, l, D, { overloaded, reference, languages })]);
  if (!any) {
    const bad = problems.find(([, p]) => p);
    if (bad) fail(bad[1]);
  } else {
    const keep = problems.filter(([, p]) => !p).map(([l]) => l);
    if (!keep.length) fail(problems[0][1]);
    const only = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([l]) => keep.includes(l))) : o);
    out.languages = keep;
    out.languagesAny = true;
    out.reference = only(reference);
    if (out.ban && !Array.isArray(out.ban)) out.ban = only(out.ban);
    for (const item of out.rubric) { if (item.require) item.require = only(item.require); if (item.forbid) item.forbid = only(item.forbid); }
  }
  const rubricPoints = out.rubric.reduce((s, r) => s + r.points, 0);
  // A rubric worth all the points makes the tests worth nothing: the teacher grades it, running the code on the Grade page.
  if (rubricPoints > Number(q.points || 1)) fail(`${where}: rubric points add up to more than the question is worth.`);
  // starter: "empty" | "stubs" (default) | { java: "...custom...", python: "..." }
  out.starterStyle = q.starter === 'empty' ? 'empty' : 'stubs';
  out.starter = {};
  out.support = {};
  for (const l of out.languages) {
    const s = q.starter && typeof q.starter === 'object' ? q.starter[l] : null;
    out.starter[l] = typeof s === 'string' ? s.slice(0, 50000) : null;
    if (q.support && typeof q.support[l] === 'string') out.support[l] = q.support[l].slice(0, 50000);
  }
  return out;
}

module.exports = { normalizeCode };
