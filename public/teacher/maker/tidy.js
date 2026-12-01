// Format in the quiz maker: tidies the code in a code box without changing what it does.
//
// JavaScript and TypeScript go through Prettier (public/vendor/prettier, loaded the first time), and code it
// can't parse (a fill question's blanks, a slip) is re-indented instead. Python's indentation is rebuilt
// from its blocks as Python itself reads them (tidypy.js). Everything else is re-indented here: each line's
// indent comes from the brackets, switch cases, continued statements and braceless if/for/while bodies
// around it. Only whitespace at the start and end of lines changes; lines that start inside a string are
// left exactly as they are, and no line is added or removed.
//
// tidy(code, lang) -> Promise of { text } or { error }: a short reason it wasn't changed.

import { tidyPython } from './tidypy.js';

const UNIT = 4;
const PSEUDO_UNIT = 3; // as the AP exam (and the example quizzes) write it
const BRACE_LANGS = ['java', 'javascript', 'typescript', 'c', 'cpp', 'csharp', 'go', 'rust', 'pseudocode'];

// The longest first: '>>>=' before '>>' before '>'
const OPS = ['>>>=', '...', '===', '!==', '<<=', '>>=', '>>>', '**=', '??=', '&&=', '||=', '->', '=>', '==', '!=', '<=', '>=', '&&',
  '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '>>', '::', '?.', '??', ':=', '<-', '**'];
// A line ending in one of these goes on to the next line; so does a line starting with one of CONT_START
const CONT_END = new Set(['+', '-', '*', '/', '%', '=', '==', '!=', '===', '!==', '<=', '>=', '&&', '||', '?', '??', '->', '=>', '.', '::',
  '<<', '>>', '>>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '>>>=', '**=', '??=', '&&=', '||=', ':=', '**', '&', '|', '^', '?.', ':']);
const CONT_START = new Set(['.', '?.', '&&', '||', '?', '??', ':', '+', '-', '->', '=>', '<<', '>>', '=', '/', '%', '==', '!=', '===', '!==', '**']);
// Keywords whose (...) can be followed by one statement without braces
const HEADERS = new Set(['if', 'for', 'while', 'foreach', 'using', 'lock', 'fixed']);
// After one of these, / starts a regex in JavaScript
const BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const ID_START = /[\p{L}\p{Nl}_$]/u;
const ID_PART = /[\p{L}\p{Nl}\p{Mn}\p{Mc}\p{Nd}\p{Pc}_$‌‍]/u;
const OPENS = { ')': '(', ']': '[', '}': '{' };
const SPACE = /[ \t\r\f\v ﻿]/;

class TidyError extends Error {}
const fail = (msg) => { throw new TidyError(msg); };

// ---------- reading the code ----------
// Per line: start ('code', 'cmt' inside a block comment, 'verb' inside a string or a directive carried on),
// toks (the code tokens, with col: offset in the line), end (the same, at the end of the line), dir (a C or
// C# directive), cmtCol (where a block comment that goes on to the next line starts), label (pseudocode's
// "Line 3:").
function lex(src, lang) {
  const js = lang === 'javascript' || lang === 'typescript';
  const cish = lang === 'c' || lang === 'cpp';
  const pseudo = lang === 'pseudocode';
  const lines = src.split('\n');
  const info = [];
  const stack = [{ t: 'code', depth: 0 }]; // code, then strings, comments and the code in their holes
  let carry = null; // a C directive or // comment that a backslash carries to the next line
  let lastTok = null; // for telling a regex from a division
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const top0 = stack[stack.length - 1];
    const inf = { start: carry ? 'verb' : stack.length === 1 ? 'code' : top0.t === 'bc' && stack.length === 2 ? 'cmt' : 'verb', toks: [], end: 'code', dir: false, cmtCol: -1 };
    info.push(inf);
    if (carry) { // the rest of a directive or comment
      if (!/\\[ \t]*$/.test(line)) carry = null;
      continue;
    }
    let j = 0;
    if (pseudo && stack.length === 1) {
      const m = /^[ \t]*(Line[ \t]+\d+[ \t]*:)[ \t]*/.exec(line);
      if (m) { inf.label = m[1]; inf.labelEnd = m[0].length; j = m[0].length; }
    }
    const tok = (k, v, col) => { const t = { k, v, col }; if (stack.length === 1) inf.toks.push(t); lastTok = t; return t; };
    while (j < line.length) {
      const top = stack[stack.length - 1];
      const c = line[j];
      if (top.t === 'code') {
        if (SPACE.test(c)) { j++; continue; }
        const two = line.slice(j, j + 2);
        if (stack.length === 1 && (cish || lang === 'csharp') && c === '#' && !line.slice(0, j).trim()) { // a directive
          inf.dir = true;
          if (cish && /\\[ \t]*$/.test(line)) carry = 'dir';
          break;
        }
        if (!pseudo && two === '//') {
          if (cish && /\\[ \t]*$/.test(line)) carry = 'lc';
          break;
        }
        if (!pseudo && two === '/*') {
          if (stack.length === 1) inf.cmtCol = j;
          stack.push({ t: 'bc', n: 1, line: i });
          j += 2;
          continue;
        }
        if (pseudo) {
          if (c === '"' || c === '“') { // no escapes; an unclosed one ends with the line, as pseudo.js reads it
            const close = c === '"' ? '"' : '”';
            const k = line.indexOf(close, j + 1);
            tok('s', c, j);
            j = k < 0 ? line.length : k + 1;
            continue;
          }
        } else if (c === '"' || c === "'" || c === '`' || (c === '@' && line[j + 1] === '"') || (c === '$' && /^\$+@?"|^\$@"/.test(line.slice(j)) && lang === 'csharp') || (c === '@' && line[j + 1] === '$' && line[j + 2] === '"' && lang === 'csharp')) {
          tok('s', c, j);
          j = startString(line, j, lang, stack, i, js);
          continue;
        }
        if (ID_START.test(c) || (c === '@' && lang === 'csharp' && ID_START.test(line[j + 1] || ''))) {
          let k = j + 1;
          while (k < line.length && ID_PART.test(line[k])) k++;
          const word = line.slice(j, k);
          // raw strings: C++ R"x(...)x", Rust r#"..."#
          if (lang === 'cpp' && /^(u8|u|U|L)?R$/.test(word) && line[k] === '"') {
            const m = /^"([^()\\\s"]{0,16})\(/.exec(line.slice(k));
            if (m) { tok('s', '"', j); stack.push({ t: 'raw', end: `)${m[1]}"`, line: i }); j = k + m[0].length; continue; }
          }
          if (lang === 'rust' && /^[bc]?r$/.test(word) && /^#*"/.test(line.slice(k))) {
            const hashes = /^#*/.exec(line.slice(k))[0];
            tok('s', '"', j);
            stack.push({ t: 'raw', end: `"${hashes}`, line: i });
            j = k + hashes.length + 1;
            continue;
          }
          tok('w', word, j);
          j = k;
          continue;
        }
        if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(line[j + 1] || ''))) {
          let k = j + 1;
          while (k < line.length && (/[0-9A-Za-z_.]/.test(line[k]) || (cish && line[k] === "'" && /[0-9A-Za-z]/.test(line[k + 1] || '')))) k++;
          tok('n', line.slice(j, k), j);
          j = k;
          continue;
        }
        if (c === '(' || c === '[' || c === '{') {
          if (stack.length > 1 && c === '{') top.depth++;
          tok('o', c, j);
          j++;
          continue;
        }
        if (c === ')' || c === ']' || c === '}') {
          if (c === '}' && stack.length > 1) {
            if (top.depth === 0) { stack.pop(); j++; continue; } // the end of a ${...} or {...} hole: back in its string
            top.depth--;
          }
          tok('c', c, j);
          j++;
          continue;
        }
        if (js && c === '/' && regexAllowed(lastTok)) {
          const k = regexEnd(line, j);
          if (k > 0) { tok('s', '/', j); j = k; continue; }
        }
        const op = OPS.find((o) => line.startsWith(o, j)) || c;
        tok('p', op, j);
        j += op.length;
        continue;
      }
      j = inString(line, j, top, stack, lang);
    }
    // the end of the line
    const top = stack[stack.length - 1];
    if (top.t === 'str' && !top.multi) {
      if (top.cont && /\\$/.test(line)) { /* a backslash carries the string on */ } else fail(`The ${top.what || 'string'} on line ${top.line + 1} isn't closed.`);
    }
    inf.end = carry ? 'verb' : stack.length === 1 ? 'code' : top.t === 'bc' && stack.length === 2 ? 'cmt' : 'verb';
  }
  if (stack.length > 1) {
    const s = stack[1];
    fail(s.t === 'bc' ? `The comment on line ${s.line + 1} isn't closed.` : `The ${s.what || 'string'} on line ${s.line + 1} isn't closed.`);
  }
  return { lines, info };
}

// A string, char, template or raw string starting at line[j]: pushes it and returns where to go on
function startString(line, j, lang, stack, i, js) {
  const c = line[j];
  const rest = line.slice(j);
  if (lang === 'csharp') {
    const m = /^(\$*)(@?)(\$*)("+)/.exec(rest);
    if (m && (c === '$' || c === '@' || c === '"')) {
      const dollars = (m[1] + m[3]).length;
      const verbatim = m[2] === '@';
      const quotes = m[4].length;
      if (quotes >= 3 && !verbatim) { stack.push({ t: 'raw', end: '"'.repeat(quotes), line: i, multi: true }); return j + m[0].length; }
      if (quotes === 2 && !verbatim) return j + m[0].length; // ""
      const at = j + m[0].length - quotes + 1;
      if (dollars) stack.push({ t: 'csi', verbatim, line: i, what: 'string' });
      else stack.push({ t: 'str', q: '"', esc: !verbatim, dbl: verbatim, multi: verbatim, line: i });
      return at;
    }
  }
  if (c === '"' && (lang === 'java' || lang === 'csharp') && rest.startsWith('"""')) {
    if (lang === 'java') { stack.push({ t: 'str', q: '"""', esc: true, multi: true, line: i, what: 'text block' }); return j + 3; }
  }
  if (c === '`') {
    if (js) { stack.push({ t: 'tpl', line: i, what: 'template string' }); return j + 1; }
    if (lang === 'go') { stack.push({ t: 'raw', end: '`', line: i }); return j + 1; }
    fail(`Line ${i + 1} has a stray \`.`);
  }
  if (c === "'" && !js) {
    if (lang === 'rust') {
      // a char ('a', '\n', '\u{1F600}') or a lifetime or label ('a, 'outer)
      if (line[j + 1] === '\\') { stack.push({ t: 'str', q: "'", esc: true, line: i, what: 'character' }); return j + 1; }
      const cp = line.codePointAt(j + 1);
      if (cp === undefined) fail(`Line ${i + 1} has a stray '.`);
      const w = cp > 0xffff ? 2 : 1;
      if (line[j + 1 + w] === "'") return j + 2 + w;
      return j + 1; // a lifetime: its name is read as a word
    }
    stack.push({ t: 'str', q: "'", esc: true, line: i, what: 'character' });
    return j + 1;
  }
  // "..." (and '...' in JavaScript): Rust's go on over lines; C's, C++'s and JavaScript's do after a backslash
  stack.push({ t: 'str', q: c, esc: true, multi: lang === 'rust', cont: lang === 'c' || lang === 'cpp' || js, line: i });
  return j + 1;
}

// Inside a string, comment or the like: returns where its part of the line ends
function inString(line, j, top, stack, lang) {
  if (top.t === 'bc') {
    while (j < line.length) {
      if (lang === 'rust' && line.startsWith('/*', j)) { top.n++; j += 2; continue; }
      if (line.startsWith('*/', j)) { j += 2; if (--top.n === 0) { stack.pop(); return j; } continue; }
      j++;
    }
    return j;
  }
  if (top.t === 'raw') {
    const k = line.indexOf(top.end, j);
    if (k < 0) return line.length;
    stack.pop();
    let e = k + top.end.length;
    if (top.end[0] === '"' && /^"+$/.test(top.end)) while (line[e] === '"') e++; // C# raw: extra quotes end it too
    return e;
  }
  if (top.t === 'tpl') {
    while (j < line.length) {
      const c = line[j];
      if (c === '\\') { j += 2; continue; }
      if (c === '`') { stack.pop(); return j + 1; }
      if (c === '$' && line[j + 1] === '{') { stack.push({ t: 'code', depth: 0 }); return j + 2; }
      j++;
    }
    return j;
  }
  if (top.t === 'csi') {
    while (j < line.length) {
      const c = line[j];
      if (c === '{' && line[j + 1] === '{') { j += 2; continue; }
      if (c === '{') { stack.push({ t: 'code', depth: 0 }); return j + 1; }
      if (top.verbatim && c === '"' && line[j + 1] === '"') { j += 2; continue; }
      if (!top.verbatim && c === '\\') { j += 2; continue; }
      if (c === '"') { stack.pop(); return j + 1; }
      j++;
    }
    if (!top.verbatim) fail(`The string on line ${top.line + 1} isn't closed.`);
    return j;
  }
  // a plain string or char
  while (j < line.length) {
    const c = line[j];
    if (top.esc && c === '\\') { j += 2; continue; }
    if (top.dbl && c === '"' && line[j + 1] === '"') { j += 2; continue; }
    if (line.startsWith(top.q, j)) { stack.pop(); return j + top.q.length; }
    j++;
  }
  return j;
}

function regexAllowed(prev) {
  if (!prev) return true;
  if (prev.k === 'w') return BEFORE_REGEX.has(prev.v);
  if (prev.k === 'n' || prev.k === 's') return false;
  if (prev.k === 'c') return prev.v === '}';
  if (prev.k === 'o') return true;
  return !(prev.v === '++' || prev.v === '--');
}
// The end of a regex starting at line[j], or -1 when it isn't one on this line
function regexEnd(line, j) {
  if (line[j + 1] === '/' || line[j + 1] === '*') return -1;
  let k = j + 1;
  let cls = false;
  while (k < line.length) {
    const c = line[k];
    if (c === '\\') { k += 2; continue; }
    if (c === '[') cls = true; else if (c === ']') cls = false;
    else if (c === '/' && !cls) { k++; while (k < line.length && /[a-z]/i.test(line[k])) k++; return k; }
    k++;
  }
  return -1;
}

// ---------- the indent of each line ----------
function reindent(src, lang) {
  const pseudo = lang === 'pseudocode';
  const U = pseudo ? PSEUDO_UNIT : UNIT;
  const { lines, info } = lex(src, lang);
  const braceless = !pseudo && lang !== 'go' && lang !== 'rust';
  const conts = !pseudo;
  const go = lang === 'go';
  const cish = lang === 'c' || lang === 'cpp';
  const level = (ch, anchor, content, prevTok, line) => ({ ch, anchor, content, stmt: content, brl: null, sw: false, hasSw: false, sawCase: false, prevTok, line });
  const stack = [level(null, 0, 0, null, 0)];
  const cur = () => stack[stack.length - 1];
  let prev = null; // the end of the last line with code: { lvl, tok, caseLike }
  let cmt = null; // a block comment going on: { delta, starCol }
  const out = [];
  const lead = (s) => /^[ \t\r\f\v ﻿]*/.exec(s)[0];
  const cols = (ws) => { let n = 0; for (const ch of ws) n = ch === '\t' ? n + UNIT - (n % UNIT) : n + 1; return n; };
  const pad = (n) => ' '.repeat(Math.max(0, n));
  const isCase = (toks) => !!toks.length && toks[0].k === 'w' && (toks[0].v === 'case' || (toks[0].v === 'default' && toks[1] && (toks[1].v === ':' || toks[1].v === '->')));
  const isAccess = (toks) => cish && toks.length >= 2 && toks[0].k === 'w' && /^(public|private|protected)$/.test(toks[0].v) && toks[1].v === ':';
  const caseLike = (toks) => isCase(toks) || isAccess(toks) || (toks.length === 2 && toks[0].k === 'w' && toks[1].v === ':');

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const inf = info[i];
    const toks = inf.toks;
    const ws = inf.label ? raw.slice(0, inf.labelEnd) : lead(raw);
    let body = raw.slice(ws.length);
    const trimEnd = (s) => (inf.end === 'verb' || (cish && /\\[ \t]*$/.test(s)) ? s : s.replace(/[ \t\r\f\v ]+$/, ''));
    let ind = null; // the new indent, when the line gets one
    if (inf.start === 'verb') {
      out.push(raw);
    } else if (inf.start === 'cmt') {
      const b = trimEnd(body);
      out.push(!b ? '' : b[0] === '*' && cmt ? pad(cmt.starCol) + b : pad(cols(ws) + (cmt ? cmt.delta : 0)) + b);
    } else if (!body.replace(/[ \t\r\f\v]+/g, '') && !inf.label) {
      out.push(inf.end === 'verb' ? raw : '');
    } else if (inf.dir) {
      const region = /^#\s*(region|endregion)\b/.test(body);
      ind = lang === 'csharp' && region ? baseOf(cur()) : 0;
      out.push(pad(ind) + trimEnd(body));
      continue; // a directive's brackets aren't the code's
    } else {
      // leading closers set the indent from what they close
      const L0 = cur();
      const first = toks[0];
      let cont = false;
      if (first && first.k === 'c') {
        if (L0.ch === null) fail(`There's an extra ${first.v} on line ${i + 1}.`);
        ind = L0.anchor;
      } else if (!toks.length) {
        ind = L0.brl != null ? L0.brl : baseOf(L0); // a comment line
      } else if (goesOn(L0, toks)) {
        cont = true;
        ind = L0.stmt + U;
      } else if (L0.ch === '(' || L0.ch === '[') {
        ind = L0.content;
      } else if (L0.sw && isCase(toks)) {
        L0.sawCase = true;
        ind = go ? L0.anchor : L0.content;
      } else if (isAccess(toks) && L0.ch === '{') {
        ind = L0.anchor;
      } else if (L0.brl != null) {
        ind = first.v === '{' ? L0.brl - U : L0.brl;
        if (first.v === '{') L0.brl = null;
      } else {
        ind = baseOf(L0);
      }
      if (inf.label) out.push(trimEnd(`${inf.label}${body ? ` ${pad(ind)}${body}` : ''}`));
      else out.push(pad(ind) + trimEnd(body));
      // a block comment going on to the next lines keeps its shape, moved with this line
      if (inf.end === 'cmt' && inf.cmtCol >= 0) {
        const delta = ind - cols(ws);
        cmt = { delta, starCol: cols(raw.slice(0, inf.cmtCol)) + delta + 1 };
      }
      feed(toks, i, ind, ws.length, cont);
      continue;
    }
    if (inf.end === 'cmt' && inf.cmtCol >= 0) cmt = { delta: 0, starCol: cols(raw.slice(0, inf.cmtCol)) + 1 };
    if (toks.length) feed(toks, i, null, 0, false);
  }

  // Whether a line goes on from the line before, in the same statement
  function goesOn(L, toks) {
    const first = toks[0];
    if (!conts || L.ch === '(' || L.ch === '[' || first.v === '{' || !prev || prev.lvl !== L) return false; // (in brackets, a line is an item)
    if (prev.tok.k === 'p' && CONT_END.has(prev.tok.v) && !(prev.tok.v === ':' && prev.caseLike)) return true;
    return first.k === 'p' && CONT_START.has(first.v);
  }
  // the indent of a statement line in level L
  function baseOf(L) {
    if (L.ch === null) return 0;
    if (L.ch !== '{') return L.content;
    if (L.sw && L.sawCase) return (go ? L.anchor : L.content) + U;
    return L.content;
  }
  // The line's tokens, in order: brackets open and close levels, a ; ends a braceless body, and the line's end
  // says whether the next line goes on from it. ind: this line's new indent (null: the line is as it was).
  function feed(toks, i, ind, cut, cont) {
    if (!toks.length) return;
    let t = 0;
    while (t < toks.length && toks[t].k === 'c') close(toks[t++], i);
    const startDepth = stack.length;
    if (ind != null && toks[0].k !== 'c' && !cont) cur().stmt = ind; // (a line starting with } goes on the statement it ends)
    for (; t < toks.length; t++) {
      const tok = toks[t];
      const L = cur();
      if (tok.k === 'o') {
        const last = t === toks.length - 1;
        let anchor;
        if (stack.length < startDepth) anchor = L.stmt; // if (a &&\n    b) {: the block goes with the if
        else if (cont && tok.v === '{' && last && stack.length === startDepth) anchor = L.stmt; // (a C++ initializer list)
        else anchor = ind == null ? L.stmt : ind;
        // C++'s namespace { and extern "C" { don't indent what's in them
        const flat = cish && tok.v === '{' && toks.slice(0, t).some((x) => x.k === 'w' && (x.v === 'namespace' || x.v === 'extern'));
        const content = flat ? anchor : anchor + U;
        const lv = level(tok.v, anchor, content, toks[t - 1] || null, i);
        if (tok.v === '{') { lv.sw = L.hasSw; L.hasSw = false; }
        stack.push(lv);
      } else if (tok.k === 'c') {
        close(tok, i);
      } else if (tok.k === 'w' && (tok.v === 'switch' || (go && tok.v === 'select'))) {
        L.hasSw = true;
      } else if (tok.v === ';' && (L.ch === '{' || L.ch === null)) {
        L.brl = null;
      }
    }
    const L = cur();
    const lastTok = toks[toks.length - 1];
    prev = { lvl: L, tok: lastTok, caseLike: caseLike(toks) };
    // if (x) / else / do / for (...) without a brace: the next statement is the body
    if (braceless && (L.ch === '{' || L.ch === null)) {
      const header = (lastTok.k === 'w' && (lastTok.v === 'else' || lastTok.v === 'do'))
        || (lastTok.v === ')' && lastTok.opener && lastTok.opener.prevTok && lastTok.opener.prevTok.k === 'w' && HEADERS.has(lastTok.opener.prevTok.v));
      if (header) L.brl = L.stmt + U;
      else if (lastTok.v === '}' && lastTok.k === 'c') L.brl = null;
    }
  }
  function close(tok, i) {
    const L = cur();
    if (L.ch === null) fail(`There's an extra ${tok.v} on line ${i + 1}.`);
    if (OPENS[tok.v] !== L.ch) fail(`The brackets don't match on line ${i + 1}.`);
    stack.pop();
    tok.opener = L;
  }
  if (stack.length > 1) fail(`The ${stack[stack.length - 1].ch} on line ${stack[stack.length - 1].line + 1} is never closed.`);
  return out.join('\n');
}

// ---------- JavaScript and TypeScript: Prettier ----------
let prettierP = null;
function loadPrettier() {
  if (window.prettier && window.prettierPlugins && window.prettierPlugins.babel && window.prettierPlugins.estree) return Promise.resolve();
  if (!prettierP) {
    const load = (src) => new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error('prettier failed to load'));
      document.head.append(s);
    });
    prettierP = Promise.all(['standalone', 'plugins/babel', 'plugins/estree'].map((f) => load(`/vendor/prettier/${f}.js?v=1`)));
    prettierP.catch(() => { prettierP = null; });
  }
  return prettierP;
}
async function prettierFormat(src, lang) {
  const P = window.prettierPlugins;
  // the code's own habits: its quotes, and semicolons or none
  let singles = 0;
  let doubles = 0;
  try { for (const inf of lex(src, lang).info) for (const t of inf.toks) { if (t.v === "'") singles++; else if (t.v === '"') doubles++; } } catch (e) { /* counted what it could */ }
  const out = await window.prettier.format(src, {
    parser: lang === 'typescript' ? 'babel-ts' : 'babel',
    plugins: [P.babel, P.estree],
    tabWidth: UNIT,
    printWidth: 100,
    singleQuote: singles > doubles,
    semi: /;[ \t]*(\/\/.*)?$/m.test(src) || !/\S/.test(src),
  });
  return out;
}

async function tidy(src, lang) {
  const text = String(src || '');
  const ending = /\n$/.test(text);
  // how: 'prettier' or 'indent' (the lines are the same lines, re-indented)
  const finish = (s, how) => {
    let r = s.replace(/\n+$/, ''); // (lines at the end inside a string can't be: it would be unclosed)
    if (ending) r += '\n';
    return { text: r, how };
  };
  try {
    if (lang === 'python') {
      const r = tidyPython(text);
      return r.error ? r : finish(r.text, 'indent');
    }
    if (lang === 'javascript' || lang === 'typescript') {
      await loadPrettier(); // (not loading is an error to show)
      try { return finish(await prettierFormat(text, lang), 'prettier'); } catch (e) {
        // code Prettier can't read (a blank to fill in, a slip): re-indented instead
      }
    }
    if (!BRACE_LANGS.includes(lang)) return { error: 'Format works for code.' };
    return finish(reindent(text, lang), 'indent');
  } catch (e) {
    if (e instanceof TidyError) return { error: e.message };
    throw e;
  }
}

export { lex, reindent, tidy };
