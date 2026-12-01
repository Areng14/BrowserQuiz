// AP Computer Science Principles pseudocode, as the exam reference sheet writes it: the words, the
// colors and the parse. Shared by the browser (window.BQPseudo: colors, the block view) and the server
// (require: server/src/pseudo/run.js runs what parse() builds, to work out output and trace keys).
//
//   a ← expression            DISPLAY(x)   INPUT()      RANDOM(a, b)
//   + - * /  a MOD b          = ≠ > < ≥ ≤  NOT AND OR   true false
//   IF (c) { } ELSE { }       REPEAT n TIMES { }        REPEAT UNTIL (c) { }
//   aList ← [1, 2]  aList[i]  INSERT(aList, i, v)  APPEND(aList, v)  REMOVE(aList, i)  LENGTH(aList)
//   FOR EACH item IN aList { }                PROCEDURE name(p1, p2) { ... RETURN(x) }
//   MOVE_FORWARD()  ROTATE_LEFT()  ROTATE_RIGHT()  CAN_MOVE(direction)
//
// A teacher may type <- != <= >= for ← ≠ ≤ ≥; display() shows the symbols. "Line 3:" before a line (as
// exam questions number them) and <MISSING CODE> style blanks are read too: shown, never run.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BQPseudo = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const words = (s) => new Set(s.split(' '));
  const CONTROL = words('IF ELSE REPEAT TIMES UNTIL FOR EACH IN RETURN');
  const KEYWORD = words('PROCEDURE NOT AND OR MOD true false');
  const BUILTIN = words('DISPLAY INPUT RANDOM APPEND INSERT REMOVE LENGTH MOVE_FORWARD ROTATE_LEFT ROTATE_RIGHT CAN_MOVE');
  const RESERVED = new Set([...CONTROL, ...KEYWORD]);
  // ASCII a teacher may type, and the sheet's symbol it stands for
  const SYMBOL = { '<-': '←', '!=': '≠', '<=': '≤', '>=': '≥', '−': '-' };
  const NAMES = ['pseudocode', 'pseudo', 'csp'];
  const isName = (lang) => NAMES.includes(String(lang || '').toLowerCase());

  // ---------- tokens ----------
  // Each token: { t: kind, v: text as written, s: start offset, line, nl: a line break before it }.
  // Kinds: num str id op label hole ws bad. Nothing is ever dropped: the tokens' text joins back to src.
  const RULES = [
    ['ws', /[ \t\r\n\f\v ]+/y],
    ['label', /Line[ \t]+\d+[ \t]*:/y], // only at the start of a line (below)
    ['str', /"[^"\n]*"?|“[^”\n]*”?/y],
    ['num', /\d+(?:\.\d+)?/y],
    ['id', /[A-Za-z_][A-Za-z0-9_]*/y],
    ['hole', /<[A-Za-z][A-Za-z0-9 ]*[A-Za-z0-9]>|<[A-Za-z]>/y],
    ['op', /<-|!=|<=|>=|[←≠≤≥=<>+\-−*/()[\]{},]/y],
  ];
  function lex(src) {
    src = String(src == null ? '' : src);
    const out = [];
    let i = 0;
    let line = 1;
    let nl = true;
    let lineStart = true;
    while (i < src.length) {
      let tok = null;
      for (const [t, re] of RULES) {
        if (t === 'label' && !lineStart) continue;
        if (t === 'hole' && i > 0 && /[\w)\]"”]/.test(src[i - 1])) continue; // a<b AND b>c is two comparisons
        re.lastIndex = i;
        const m = re.exec(src);
        if (m && m[0]) { tok = { t, v: m[0], s: i, line, nl }; break; }
      }
      if (!tok) tok = { t: 'bad', v: String.fromCodePoint(src.codePointAt(i)), s: i, line, nl };
      out.push(tok);
      i += tok.v.length;
      if (tok.t === 'ws') {
        const breaks = (tok.v.match(/\n/g) || []).length;
        if (breaks) { line += breaks; nl = true; lineStart = true; }
      } else { nl = false; lineStart = false; }
    }
    return out;
  }

  // ---------- colors ----------
  // [class, text] pieces that join back to src exactly (the student app's highlights are kept as offsets
  // in the text), with the editor's code classes (app.css --sy-*). ← gets pc-ar too, to draw it larger.
  function colors(src) {
    const toks = lex(src);
    const out = [];
    const push = (cls, text) => {
      const last = out[out.length - 1];
      if (last && last[0] === cls) last[1] += text; else out.push([cls, text]);
    };
    let prev = null;
    const next = []; // the next token that isn't space
    for (let k = toks.length - 1, n = null; k >= 0; k--) { next[k] = n; if (toks[k].t !== 'ws') n = toks[k]; }
    toks.forEach((tok, k) => {
      let cls = null;
      if (tok.t === 'str') cls = 'sy-s';
      else if (tok.t === 'num') cls = 'sy-n';
      else if (tok.t === 'label' || tok.t === 'hole') cls = 'sy-m';
      else if (tok.t === 'op' && (tok.v === '←' || tok.v === '<-')) cls = 'pc-ar';
      else if (tok.t === 'id') {
        const called = next[k] && next[k].v === '(' && !next[k].nl;
        cls = CONTROL.has(tok.v) ? 'sy-c' : KEYWORD.has(tok.v) ? 'sy-k'
          : BUILTIN.has(tok.v) || called || (prev && prev.v === 'PROCEDURE') ? 'sy-f' : 'sy-i';
      }
      if (tok.t !== 'ws') prev = tok;
      push(cls, tok.v);
    });
    return out;
  }
  // The text as students see it: <- != <= >= as ← ≠ ≤ ≥ (strings left alone)
  function display(src) {
    return lex(src).map((tok) => (tok.t === 'op' && SYMBOL[tok.v] ? SYMBOL[tok.v] : tok.v)).join('');
  }

  // ---------- parse ----------
  // Statements: Assign { target, value }, Call { expr }, If { test, then, else }, Repeat { count, body },
  // Until { test, body }, ForEach { name, list, body }, Proc { name, params, body }, Return { value },
  // Hole { text }. Expressions: Num, Str, Bool, Name, List { items }, Index { list, index },
  // Call { name, args }, Unary { op, arg }, Binary { op, left, right }, Group { expr }, Hole.
  // Every node has its line. A mistake throws a PseudoError with the line it's on.
  class PseudoError extends Error {
    constructor(message, line) { super(message); this.line = line || null; }
  }
  const MAX_DEPTH = 100;
  const REL = new Set(['=', '≠', '<', '>', '≤', '≥']);

  function parser(src) {
    const toks = lex(src).filter((tok) => tok.t !== 'ws' && tok.t !== 'label');
    let p = 0;
    let depth = 0;
    const lastLine = toks.length ? toks[toks.length - 1].line : 1;
    const peek = (k) => toks[p + (k || 0)] || null;
    const val = (tok) => (tok ? (tok.t === 'op' && SYMBOL[tok.v] ? SYMBOL[tok.v] : tok.v) : null);
    const is = (v, k) => { const tok = peek(k); return !!tok && (tok.t === 'op' || tok.t === 'id') && val(tok) === v; };
    const lineNow = () => (peek() ? peek().line : lastLine);
    const err = (msg, line) => new PseudoError(msg, line || lineNow());
    const what = (tok) => (!tok ? 'the end of the code' : tok.t === 'str' ? 'text in quotes' : tok.t === 'num' ? `the number ${tok.v}` : `"${val(tok)}"`);
    function expect(v, why) {
      if (is(v)) return toks[p++];
      throw err(`expected ${v}${why ? ` ${why}` : ''}, found ${what(peek())}.`);
    }
    function name(why) {
      const tok = peek();
      if (tok && tok.t === 'id' && !RESERVED.has(tok.v)) { p++; return tok.v; }
      throw err(`expected a name ${why}, found ${what(tok)}.`);
    }
    function deeper() { if (++depth > MAX_DEPTH) throw err('the code is nested too deeply.'); }

    function block(after) {
      expect('{', `after ${after}`);
      const body = [];
      while (!is('}')) {
        if (!peek()) throw err(`a { after ${after} is never closed with }.`);
        body.push(statement(false));
      }
      p++;
      return body;
    }
    function statement(top) {
      const tok = peek();
      const line = tok.line;
      deeper();
      try {
        if (tok.t === 'hole') { p++; return { type: 'Hole', text: tok.v, line }; }
        if (tok.t === 'id') {
          switch (tok.v) {
            case 'IF': {
              p++;
              const test = expression();
              const then = block('IF (…)');
              let other = null;
              let elseLine = null;
              if (is('ELSE')) {
                elseLine = peek().line;
                p++;
                other = is('IF') ? [statement(false)] : block('ELSE');
              }
              return { type: 'If', test, then, else: other, elseLine, line };
            }
            case 'REPEAT': {
              p++;
              if (is('UNTIL')) { p++; const test = expression(); return { type: 'Until', test, body: block('REPEAT UNTIL (…)'), line }; }
              const count = expression();
              expect('TIMES', 'after REPEAT n');
              return { type: 'Repeat', count, body: block('REPEAT n TIMES'), line };
            }
            case 'FOR': {
              p++;
              expect('EACH', 'after FOR');
              const item = name('after FOR EACH');
              expect('IN', `after FOR EACH ${item}`);
              const list = expression();
              return { type: 'ForEach', name: item, list, body: block('FOR EACH … IN …'), line };
            }
            case 'PROCEDURE': {
              if (!top) throw err('a PROCEDURE goes on its own, not inside another block.');
              p++;
              const proc = name('after PROCEDURE');
              if (BUILTIN.has(proc)) throw err(`${proc} is already a procedure on the reference sheet: pick another name.`);
              expect('(', `after PROCEDURE ${proc}`);
              const params = [];
              while (!is(')')) {
                if (params.length) expect(',', 'between parameters');
                const pn = name('for a parameter');
                if (params.includes(pn)) throw err(`${proc} has two parameters named ${pn}.`);
                params.push(pn);
              }
              p++;
              return { type: 'Proc', name: proc, params, body: block(`PROCEDURE ${proc}(…)`), line };
            }
            case 'RETURN': {
              p++;
              const next = peek();
              const value = next && !next.nl && !is('}') ? expression() : null;
              return { type: 'Return', value, line };
            }
            case 'ELSE': throw err('ELSE has to come right after the } of an IF.');
            case 'TIMES': case 'UNTIL': case 'EACH': case 'IN': throw err(`${tok.v} is out of place here.`);
            default: break;
          }
        }
        if (is('{')) throw err('a { here doesn\'t belong to an IF, REPEAT, FOR EACH or PROCEDURE.');
        const e = expression();
        if (is('←')) {
          if (e.type !== 'Name' && e.type !== 'Index') throw err('only a variable or a list item like aList[i] can go left of ←.');
          p++;
          return { type: 'Assign', target: e, value: expression(), line };
        }
        if (e.type === 'Call') return { type: 'Call', expr: e, line };
        if (e.type === 'Binary' && e.op === '=' && e.left.type === 'Name') throw err(`to store a value in ${e.left.name}, write ${e.left.name} ← value (= compares).`);
        throw err('this line doesn\'t do anything: store a value with ←, or call a procedure.', e.line);
      } finally { depth--; }
    }

    // ---------- expressions, loosest first ----------
    function expression() { deeper(); try { return or(); } finally { depth--; } }
    function or() {
      let e = and();
      while (is('OR')) { const line = toks[p++].line; e = { type: 'Binary', op: 'OR', left: e, right: and(), line }; }
      return e;
    }
    function and() {
      let e = not();
      while (is('AND')) { const line = toks[p++].line; e = { type: 'Binary', op: 'AND', left: e, right: not(), line }; }
      return e;
    }
    function not() {
      if (is('NOT')) { const line = toks[p++].line; deeper(); try { return { type: 'Unary', op: 'NOT', arg: not(), line }; } finally { depth--; } }
      return relation();
    }
    function relation() {
      const e = sum();
      if (!peek() || peek().t !== 'op' || !REL.has(val(peek()))) return e;
      const tok = toks[p++];
      const out = { type: 'Binary', op: val(tok), left: e, right: sum(), line: tok.line };
      if (peek() && peek().t === 'op' && REL.has(val(peek()))) throw err('compare two values at a time, like a < b AND b < c.');
      return out;
    }
    function sum() {
      let e = product();
      while (is('+') || is('-')) { const tok = toks[p++]; e = { type: 'Binary', op: val(tok), left: e, right: product(), line: tok.line }; }
      return e;
    }
    function product() {
      let e = unary();
      while (is('*') || is('/') || is('MOD')) { const tok = toks[p++]; e = { type: 'Binary', op: tok.v, left: e, right: unary(), line: tok.line }; }
      return e;
    }
    function unary() {
      if (is('-')) { const line = toks[p++].line; deeper(); try { return { type: 'Unary', op: '-', arg: unary(), line }; } finally { depth--; } }
      return postfix();
    }
    function postfix() {
      let e = primary();
      while (is('[') && !peek().nl) {
        const line = toks[p++].line;
        e = { type: 'Index', list: e, index: expression(), line };
        expect(']', 'to close the [ of a list index');
      }
      return e;
    }
    function list(close, why) {
      const items = [];
      while (!is(close)) {
        if (!peek()) throw err(`a ${close === ']' ? '[' : '('} is never closed with ${close}.`);
        if (items.length) expect(',', why);
        items.push(expression());
      }
      p++;
      return items;
    }
    function primary() {
      const tok = peek();
      if (!tok) throw err('the code stops in the middle of an expression.');
      const line = tok.line;
      if (tok.t === 'num') { p++; return { type: 'Num', value: Number(tok.v), raw: tok.v, line }; }
      if (tok.t === 'str') {
        p++;
        const q = tok.v[0] === '“' ? '”' : '"';
        if (tok.v.length < 2 || tok.v[tok.v.length - 1] !== q) throw err('text in quotes needs a closing " on the same line.', line);
        return { type: 'Str', value: tok.v.slice(1, -1), line };
      }
      if (tok.t === 'hole') { p++; return { type: 'Hole', text: tok.v, line }; }
      if (is('(')) {
        p++;
        const e = expression();
        expect(')', 'to close (');
        return { type: 'Group', expr: e, line };
      }
      if (is('[')) { p++; return { type: 'List', items: list(']', 'between list items'), line }; }
      if (tok.t === 'id') {
        if (tok.v === 'true' || tok.v === 'false') { p++; return { type: 'Bool', value: tok.v === 'true', line }; }
        if (RESERVED.has(tok.v)) throw err(`expected a value, found ${tok.v}.`);
        p++;
        if (is('(') && !peek().nl) { p++; return { type: 'Call', name: tok.v, args: list(')', 'between arguments'), line }; }
        return { type: 'Name', name: tok.v, line };
      }
      if (tok.t === 'bad') throw err(`"${tok.v}" isn't part of the pseudocode.`);
      throw err(`expected a value, found ${what(tok)}.`);
    }

    return {
      program() {
        const body = [];
        while (peek()) {
          if (is('}')) throw err('this } has no { to close.');
          body.push(statement(true));
        }
        return { type: 'Program', body };
      },
      // one expression and nothing after it (a choice like NOT (a AND b), a trace table's column)
      expression() {
        const e = expression();
        if (peek()) throw err(`unexpected ${what(peek())} after the expression.`);
        return e;
      },
    };
  }
  const parse = (src) => parser(src).program();
  const parseExpression = (src) => parser(src).expression();

  return { CONTROL, KEYWORD, BUILTIN, NAMES, isName, lex, colors, display, parse, parseExpression, PseudoError };
}));
