'use strict';
const T = require('../../../public/teacher/types.js');
const { IDENT, RESERVED, fail } = require('./common');

// ---------- values ----------
// Types and their values live in public/teacher/types.js, shared with the quiz maker.
const { checkValue, elementType } = T;
function checkType(where, t, allowVoid, D) {
  const c = T.canon(t);
  if (allowVoid && c === 'void') return c;
  if (!T.isValueType(c, D)) fail(`${where}: "${t}" isn't a type. Use ${T.HELP}${allowVoid ? ', or void' : ''}.`);
  return c;
}

function checkIdent(where, name) {
  if (typeof name !== 'string' || !IDENT.test(name) || RESERVED.has(name)) fail(`${where}: "${name}" isn't a usable name.`);
  return name;
}
function checkParams(where, params, D) {
  if (!Array.isArray(params)) fail(`${where}: params must be a list.`);
  const seen = new Set();
  return params.map((p, i) => {
    const name = checkIdent(`${where}.params[${i}]`, p && p.name);
    if (seen.has(name)) fail(`${where}: duplicate parameter "${name}".`);
    seen.add(name);
    return { name, type: checkType(`${where}.params[${i}]`, p.type, false, D) };
  });
}
// A big argument made in the sandbox instead of written out: { "range": [start, stop, step?] } is
// start, start+step, ... up to (not including) stop, like Python's range. For int[], long[] and list<int>.
const RANGE_TYPES = ['int[]', 'long[]', 'list<int>'];
const MAX_RANGE = 10000000;
const isRange = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Array.isArray(v.range);
function rangeLength([start, stop, step]) {
  return step > 0 ? Math.max(0, Math.ceil((stop - start) / step)) : Math.max(0, Math.ceil((start - stop) / -step));
}
function checkRange(where, type, v) {
  const r = v.range;
  if (!RANGE_TYPES.includes(type)) fail(`${where}: range only works for ${RANGE_TYPES.join(', ')}.`);
  if (r.length < 2 || r.length > 3 || !r.every(Number.isSafeInteger)) fail(`${where}: range needs [start, stop] or [start, stop, step], all whole numbers.`);
  const [start, stop, step = 1] = r;
  if (step === 0) fail(`${where}: a range's step can't be 0.`);
  const n = rangeLength([start, stop, step]);
  if (n > MAX_RANGE) fail(`${where}: a range can have at most ${MAX_RANGE.toLocaleString('en-US')} numbers.`);
  const last = start + (n - 1) * step;
  if (type !== 'long[]' && n && [start, last].some((x) => x < -2147483648 || x > 2147483647)) fail(`${where}: range goes past the int limits.`);
  return { range: [start, stop, step] };
}
function checkArgs(where, params, args, D) {
  if (!Array.isArray(args) || args.length !== params.length) fail(`${where}: needs ${params.length} argument(s).`);
  return args.map((a, i) => {
    if (isRange(a) && RANGE_TYPES.includes(params[i].type)) return checkRange(`${where}: argument ${i + 1}`, params[i].type, a);
    if (!checkValue(params[i].type, a, D)) fail(`${where}: argument ${i + 1} isn't a valid ${params[i].type}.`);
    return a;
  });
}

module.exports = { checkValue, elementType, checkType, checkIdent, checkParams, RANGE_TYPES, isRange, rangeLength, checkArgs };
