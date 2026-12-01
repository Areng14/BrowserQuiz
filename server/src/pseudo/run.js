'use strict';
// Runs AP CSP pseudocode (public/student/pseudo.js parses it) to work out the answer keys of output and
// trace questions. The code is the teacher's, run on the server, so it's an interpreter over the parsed
// tree and nothing else: it can only reach its own variables, and every run is bounded (steps, procedure
// calls in progress, list length, what it displays). Semantics are the reference sheet's:
// - lists start at 1, and an index below 1 or past the end stops the program (INSERT included);
// - a ← b stores a copy (of a list too); a list passed to a procedure is that list, so APPEND inside
//   changes the caller's (as in the languages CSP courses teach in);
// - DISPLAY shows a value followed by a space; a / b divides exactly (17 / 5 is 3.4);
// - a MOD b needs a ≥ 0 and b > 0, whole numbers, as the sheet assumes;
// - + - * / work on numbers only (the sheet has no way to join text); AND and OR stop early;
// - RANDOM and INPUT need a seed and the input to give; the robot can't run here.
const P = require('../../../public/student/pseudo.js');

const LIMITS = { steps: 1000000, calls: 200, listLength: 10000, output: 5000 };

class RunError extends Error {
  constructor(message, line) { super(message); this.line = line || null; }
}
const RETURN = Symbol('return');

// A value as DISPLAY shows it, and as a trace table cell holds it
function show(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (typeof x === 'string' ? `"${x}"` : show(x))).join(', ')}]`;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  return String(v);
}
const kind = (v) => (Array.isArray(v) ? 'a list' : typeof v === 'string' ? 'text' : typeof v === 'boolean' ? (v ? 'true' : 'false') : show(v));

// opts: input (values INPUT() returns, in order), seed (RANDOM's, else RANDOM stops the run), trace
// ({ line, columns: [text] }: a row of the columns' values each time that line has run, or at the end of
// each pass when it starts a loop; no line: the first loop), steps (the most this run may take).
// Returns { output, rows, steps }, or throws a RunError (used: the steps it took; limit: 'steps' when it ran
// out of them), or a PseudoError for code that doesn't parse.
function run(src, opts) {
  opts = opts || {};
  const prog = typeof src === 'string' ? P.parse(src) : src;
  const maxSteps = Math.min(LIMITS.steps, opts.steps || LIMITS.steps);
  let steps = 0;
  let line = 1;
  let out = '';
  const input = Array.isArray(opts.input) ? opts.input.slice() : null;
  let seed = Number.isFinite(opts.seed) ? opts.seed >>> 0 : null;
  const fail = (msg, at) => new RunError(msg, at || line);
  const tick = (n) => {
    steps += n || 1;
    if (steps > maxSteps) throw Object.assign(fail(`the code ran over ${maxSteps.toLocaleString('en-US')} steps. Does a loop ever end?`), { limit: 'steps' });
  };

  // ---------- procedures, and where the trace rows come from ----------
  const procs = new Map();
  const loops = [];
  const byLine = new Map();
  (function scan(list, inProc) {
    for (const st of list) {
      if (!byLine.has(st.line)) byLine.set(st.line, st);
      if (st.type === 'Proc') {
        if (procs.has(st.name)) throw fail(`there are two procedures named ${st.name}.`, st.line);
        procs.set(st.name, st);
        scan(st.body, true);
      } else if (st.type === 'Return' && !inProc) throw fail('RETURN can only be used inside a PROCEDURE.', st.line);
      if (st.type === 'Repeat' || st.type === 'Until' || st.type === 'ForEach') loops.push(st);
      for (const k of ['then', 'else', 'body']) if (st[k] && st.type !== 'Proc') scan(st[k], inProc);
    }
  }(prog.body, false));
  let traceAt = null;
  let columns = null;
  const rows = opts.trace ? [] : null;
  if (opts.trace) {
    const t = opts.trace;
    if (t.line != null) {
      traceAt = byLine.get(Number(t.line));
      if (!traceAt) throw fail(`no statement starts on line ${t.line}, so the table has no rows.`, Number(t.line));
    } else {
      traceAt = loops.slice().sort((a, b) => a.line - b.line)[0];
      if (!traceAt) throw fail('the code has no loop to make the table\'s rows from. Say which line ends a row (traceLine).', 1);
    }
    columns = t.columns.map((c) => {
      let e;
      try { e = P.parseExpression(c); } catch (err) { throw fail(`the column "${c}" isn't a variable in the code.`, traceAt.line); }
      (function pure(n) {
        if (!n || typeof n !== 'object') return;
        if (n.type === 'Call' && n.name !== 'LENGTH') throw fail(`the column "${c}" can only read values (LENGTH is the one procedure it can use).`, traceAt.line);
        if (n.type === 'Hole') throw fail(`the column "${c}" isn't a variable in the code.`, traceAt.line);
        for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach(pure); else if (v && typeof v === 'object') pure(v);
      }(e));
      return { name: c, e };
    });
  }

  // ---------- variables ----------
  const globals = new Map();
  const frames = []; // a procedure's own variables, while it runs
  const scope = () => frames[frames.length - 1] || globals;
  function get(name) {
    const local = frames[frames.length - 1];
    if (local && local.has(name)) return local.get(name);
    if (globals.has(name)) return globals.get(name);
    if (procs.has(name)) throw fail(`${name} is a procedure: call it as ${name}(…).`);
    const hint = P.BUILTIN.has(name.toUpperCase()) || P.CONTROL.has(name.toUpperCase()) || P.KEYWORD.has(name.toUpperCase()) ? ` (did you mean ${name.toUpperCase()}?)` : '';
    throw fail(`${name} is used before it's given a value${hint}.`);
  }
  // In a procedure: its own variable if it has one by that name, else the program's if there is one, else a new one of its own.
  function set(name, v) {
    const local = frames[frames.length - 1];
    if (local && !local.has(name) && globals.has(name)) globals.set(name, v);
    else scope().set(name, v);
  }
  // a copy, for storing (a list's items are values too)
  function copy(v) {
    if (!Array.isArray(v)) return v;
    tick(v.length);
    return v.map(copy);
  }
  function same(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) { tick(a.length); return a.length === b.length && a.every((x, i) => same(x, b[i])); }
    return a === b;
  }

  // ---------- expressions ----------
  const num = (v, what) => { if (typeof v !== 'number') throw fail(`${what} works on numbers, and got ${kind(v)}.`); return v; };
  const bool = (v, what) => { if (typeof v !== 'boolean') throw fail(`${what} needs true or false, and got ${kind(v)}.`); return v; };
  const finite = (v) => { if (!Number.isFinite(v)) throw fail('a number got too big.'); return v; };
  const listOf = (v, what) => { if (!Array.isArray(v)) throw fail(`${what} needs a list, and got ${kind(v)}.`); return v; };
  function at(list, i, what) {
    if (typeof i !== 'number' || !Number.isInteger(i)) throw fail(`a list index has to be a whole number, and ${what} got ${kind(i)}.`);
    if (i < 1 || i > list.length) throw fail(`index ${i} is out of range: the list has ${list.length} ${list.length === 1 ? 'item' : 'items'}, at 1${list.length > 1 ? ` to ${list.length}` : ''}.`);
    return i - 1;
  }
  function grow(list) { if (list.length >= LIMITS.listLength) throw fail(`a list grew past ${LIMITS.listLength.toLocaleString('en-US')} items.`); }
  function evaluate(e) {
    tick();
    if (e.line) line = e.line;
    switch (e.type) {
      case 'Num': return e.value;
      case 'Str': return e.value;
      case 'Bool': return e.value;
      case 'Group': return evaluate(e.expr);
      case 'Name': return get(e.name);
      case 'Hole': throw fail(`${e.text} has to be filled in before the code can run.`);
      case 'List': {
        if (e.items.length > LIMITS.listLength) throw fail(`a list has more than ${LIMITS.listLength} items.`);
        return e.items.map((x) => copy(evaluate(x)));
      }
      case 'Index': {
        const list = listOf(evaluate(e.list), 'aList[i]');
        const i = evaluate(e.index);
        line = e.line;
        return list[at(list, i, 'aList[i]')];
      }
      case 'Unary': {
        const v = evaluate(e.arg);
        line = e.line;
        return e.op === 'NOT' ? !bool(v, 'NOT') : -num(v, 'A minus sign');
      }
      case 'Binary': return binary(e);
      case 'Call': return call(e, true);
      default: throw fail("this can't run.");
    }
  }
  function binary(e) {
    if (e.op === 'AND' || e.op === 'OR') {
      const a = bool(evaluate(e.left), e.op);
      line = e.line;
      if (e.op === 'AND' ? !a : a) return a;
      const b = bool(evaluate(e.right), e.op);
      line = e.line;
      return b;
    }
    const a = evaluate(e.left);
    const b = evaluate(e.right);
    line = e.line;
    switch (e.op) {
      case '=': return same(a, b);
      case '≠': return !same(a, b);
      case '<': case '>': case '≤': case '≥': {
        if (!((typeof a === 'number' && typeof b === 'number') || (typeof a === 'string' && typeof b === 'string'))) {
          throw fail(`${e.op} compares two numbers (or two pieces of text), and got ${kind(a)} and ${kind(b)}.`);
        }
        return e.op === '<' ? a < b : e.op === '>' ? a > b : e.op === '≤' ? a <= b : a >= b;
      }
      case '+': case '-': case '*': case '/': {
        const what = e.op === '+' && (typeof a === 'string' || typeof b === 'string') ? '+ (the reference sheet has no way to join text)' : e.op;
        num(a, what); num(b, what);
        if (e.op === '/' && b === 0) throw fail('division by zero.');
        return finite(e.op === '+' ? a + b : e.op === '-' ? a - b : e.op === '*' ? a * b : a / b);
      }
      case 'MOD': {
        num(a, 'MOD'); num(b, 'MOD');
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b <= 0) {
          throw fail(`a MOD b needs a whole number a ≥ 0 and a whole number b > 0, as on the reference sheet, and got ${show(a)} MOD ${show(b)}.`);
        }
        return a % b;
      }
      default: throw fail(`${e.op} can't run.`);
    }
  }

  // ---------- procedures ----------
  const ROBOT = new Set(['MOVE_FORWARD', 'ROTATE_LEFT', 'ROTATE_RIGHT', 'CAN_MOVE']);
  const ARITY = { DISPLAY: 1, INPUT: 0, RANDOM: 2, APPEND: 2, INSERT: 3, REMOVE: 2, LENGTH: 1 };
  function random(a, b) {
    if (seed == null) throw fail('RANDOM can\'t be used here: the answer has to be the same every time the code runs.');
    if (!Number.isInteger(a) || !Number.isInteger(b) || a > b) throw fail(`RANDOM(a, b) needs whole numbers with a ≤ b, and got ${show(a)} and ${show(b)}.`);
    seed = (seed + 0x6D2B79F5) >>> 0; // mulberry32
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return a + Math.floor(r * (b - a + 1));
  }
  function call(e, wantValue) {
    const name = e.name;
    if (ROBOT.has(name)) throw fail(`the robot (${name}) can't run here. Show the grid as an image, and ask about it in a choice question.`);
    if (ARITY[name] != null) {
      if (e.args.length !== ARITY[name]) throw fail(`${name} takes ${ARITY[name] || 'no'} ${ARITY[name] === 1 ? 'value' : 'values'}, and got ${e.args.length}.`);
      const args = e.args.map(evaluate);
      line = e.line;
      switch (name) {
        case 'DISPLAY': {
          out += show(args[0]) + ' ';
          if (out.length > LIMITS.output) throw fail(`the code displays more than ${LIMITS.output.toLocaleString('en-US')} characters.`);
          tick(String(args[0]).length);
          return noValue(name, wantValue);
        }
        case 'INPUT': {
          if (!input) throw fail('INPUT() needs the values the user types: give the question an "input" list.');
          if (!input.length) throw fail('INPUT() is called more times than the question\'s "input" list has values.');
          return input.shift();
        }
        case 'RANDOM': return random(args[0], args[1]);
        case 'LENGTH': return listOf(args[0], 'LENGTH').length;
        case 'APPEND': {
          const list = listOf(args[0], 'APPEND');
          grow(list);
          list.push(copy(args[1]));
          return noValue(name, wantValue);
        }
        case 'INSERT': {
          const list = listOf(args[0], 'INSERT');
          const i = at(list, args[1], 'INSERT');
          grow(list);
          tick(list.length);
          list.splice(i, 0, copy(args[2]));
          return noValue(name, wantValue);
        }
        case 'REMOVE': {
          const list = listOf(args[0], 'REMOVE');
          const i = at(list, args[1], 'REMOVE');
          tick(list.length);
          list.splice(i, 1);
          return noValue(name, wantValue);
        }
        default: break;
      }
    }
    const proc = procs.get(name);
    if (!proc) {
      const up = name.toUpperCase();
      throw fail(`there's no procedure named ${name}${up !== name && (ARITY[up] != null || ROBOT.has(up)) ? ` (did you mean ${up}?)` : ''}.`);
    }
    if (e.args.length !== proc.params.length) throw fail(`${name} takes ${proc.params.length || 'no'} ${proc.params.length === 1 ? 'value' : 'values'}, and got ${e.args.length}.`);
    const args = e.args.map(evaluate);
    line = e.line;
    if (frames.length >= LIMITS.calls) throw fail(`procedures called more than ${LIMITS.calls} deep. Does a procedure call itself forever?`);
    const frame = new Map(proc.params.map((pn, i) => [pn, args[i]]));
    frames.push(frame);
    let res;
    try { res = block(proc.body); } finally { frames.pop(); }
    line = e.line;
    if (res && res[RETURN]) {
      if (wantValue && res.value === undefined) throw fail(`${name} doesn't RETURN a value.`);
      return res.value;
    }
    return noValue(name, wantValue);
  }
  function noValue(name, wantValue) {
    if (wantValue) throw fail(`${name} doesn't RETURN a value, so it can't be used as one.`);
    return undefined;
  }

  // ---------- statements ----------
  function record(at) {
    if (rows.length >= 40) throw fail('the table would have more than 40 rows.', at.line);
    rows.push(columns.map((c) => {
      let v;
      try { v = evaluate(c.e); } catch (err) {
        if (err instanceof RunError) throw fail(`the column "${c.name}" can't be read at row ${rows.length + 1}: ${err.message}`, at.line);
        throw err;
      }
      return show(v);
    }));
  }
  const pass = (st) => { if (st === traceAt) record(st); };
  function block(list) {
    for (const st of list) {
      const r = statement(st);
      if (r) return r;
      if (traceAt === st && st.type !== 'Repeat' && st.type !== 'Until' && st.type !== 'ForEach') record(st);
    }
    return null;
  }
  function statement(st) {
    tick();
    line = st.line;
    switch (st.type) {
      case 'Proc': return null; // defined before the program starts
      case 'Hole': throw fail(`${st.text} has to be filled in before the code can run.`);
      case 'Assign': {
        const v = copy(evaluate(st.value));
        line = st.line;
        if (st.target.type === 'Name') { set(st.target.name, v); return null; }
        const list = listOf(evaluate(st.target.list), 'aList[i] ←');
        const i = evaluate(st.target.index);
        line = st.line;
        list[at(list, i, 'aList[i] ←')] = v;
        return null;
      }
      case 'Call': call(st.expr, false); return null;
      case 'If': {
        const go = bool(evaluate(st.test), 'IF');
        return go ? block(st.then) : st.else ? block(st.else) : null;
      }
      case 'Repeat': {
        const n = evaluate(st.count);
        line = st.line;
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) throw fail(`REPEAT n TIMES needs a whole number 0 or more, and got ${kind(n)}.`);
        for (let k = 0; k < n; k++) {
          tick();
          const r = block(st.body);
          if (r) return r;
          pass(st);
        }
        return null;
      }
      case 'Until': {
        for (;;) {
          line = st.line;
          if (bool(evaluate(st.test), 'REPEAT UNTIL')) return null;
          const r = block(st.body);
          if (r) return r;
          pass(st);
        }
      }
      case 'ForEach': {
        const items = listOf(evaluate(st.list), 'FOR EACH').slice(); // the items as the loop starts
        for (const item of items) {
          tick();
          set(st.name, copy(item));
          const r = block(st.body);
          if (r) return r;
          pass(st);
        }
        return null;
      }
      case 'Return': return { [RETURN]: true, value: st.value ? evaluate(st.value) : undefined };
      default: throw fail("this can't run.");
    }
  }

  try { block(prog.body); } catch (err) {
    const e = err instanceof RangeError ? fail('the code goes too deep (procedures inside procedures, or lists inside lists).') : err;
    if (e instanceof RunError) e.used = steps; // what it took before it stopped
    throw e;
  }
  return { output: out.replace(/ +$/, ''), rows, steps };
}

module.exports = { run, show, RunError, LIMITS };
