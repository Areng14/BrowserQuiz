// Format for Python: every block indented 4 spaces, the blocks exactly the ones Python reads. Indents are
// compared the way Python's tokenizer compares them (tabs to 8 columns, and again as 1), so code whose
// tabs and spaces could be read two ways is refused rather than guessed at. Lines inside brackets keep
// their brackets' shape (lined up after the bracket, or 4 more when the bracket ends its line), lines
// inside strings stay exactly as they are, and no line is added or removed. A snippet indented as a whole
// (a method copied out of its class) comes back to the left edge.
//
// tidyPython(code) -> { text } or { error }

const UNIT = 4;
const PREFIX = /^(r|u|b|f|t|br|rb|fr|rf|tr|rt)$/i;
const OPEN = { '(': ')', '[': ']', '{': '}' };
const CLOSE = { ')': '(', ']': '[', '}': '{' };

class PyError extends Error {}
const fail = (msg) => { throw new PyError(msg); };

// Python's two measures of an indent: tabs to the next multiple of 8, and tabs as 1
function measure(ws) {
  let col = 0;
  let alt = 0;
  for (const ch of ws) {
    if (ch === '\t') { col = (Math.floor(col / 8) + 1) * 8; alt++; } else if (ch === '\f') { col = 0; alt = 0; } else { col++; alt++; }
  }
  return { col, alt };
}

function tidyPython(src) {
  try { return { text: run(String(src)) }; } catch (e) {
    if (e instanceof PyError) return { error: e.message };
    throw e;
  }
}

function run(src) {
  const lines = src.split('\n');
  const out = [];
  const strs = []; // strings and f-string parts open at the end of the last line
  const brackets = []; // { ch, line, anchor, content, col }
  let backslash = false; // the last line ended with \ (outside a string)
  let blocks = null; // the indents of the open blocks, outermost first: { col, alt }
  let colonLine = -1; // the last logical line ended with ':' (it opens a block)
  let logicalIndent = 0; // the new indent of the logical line going on
  let lastChar = ''; // the last character of code (not a comment) on the logical line

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const ws = /^[ \t\f]*/.exec(raw)[0];
    const rest = raw.slice(ws.length);
    let ind = null; // the line's new indent (null: unchanged)
    let kind;
    if (strs.length) kind = 'verb';
    else if (brackets.length || backslash) kind = 'cont';
    else if (!rest.trim()) kind = 'blank';
    else if (rest[0] === '#') kind = 'comment';
    else kind = 'logical';

    if (kind === 'logical') {
      const m = measure(ws);
      if (!blocks) blocks = [m];
      else {
        const top = blocks[blocks.length - 1];
        if (m.col > top.col) {
          if (m.alt <= top.alt) fail(`Line ${i + 1} mixes tabs and spaces, so its block isn't clear.`);
          if (colonLine < 0) fail(`Line ${i + 1} is indented, but the line before it doesn't open a block.`);
          blocks.push(m);
        } else {
          if (colonLine >= 0) fail(`Line ${i + 1} should be indented under line ${colonLine + 1}.`);
          while (blocks.length > 1 && m.col < blocks[blocks.length - 1].col) blocks.pop();
          const now = blocks[blocks.length - 1];
          if (m.col !== now.col) fail(`Line ${i + 1} doesn't line up with the lines above it.`);
          if (m.alt !== now.alt) fail(`Line ${i + 1} mixes tabs and spaces, so its block isn't clear.`);
        }
      }
      ind = UNIT * (blocks.length - 1);
      logicalIndent = ind;
      colonLine = -1;
      lastChar = '';
    } else if (kind === 'comment') {
      // where Python ignores it; it goes with the block it lines up with
      const c = measure(ws).col;
      let depth = 0;
      if (blocks) {
        depth = blocks.length - 1;
        while (depth > 0 && blocks[depth].col > c) depth--;
        if (colonLine >= 0 && c > blocks[blocks.length - 1].col) depth = blocks.length;
      }
      ind = UNIT * depth;
    } else if (kind === 'cont') {
      const b = brackets[brackets.length - 1];
      if (b && CLOSE[rest[0]] === b.ch) ind = b.anchor;
      else if (b) ind = b.content;
      else ind = logicalIndent + UNIT;
    }
    backslash = false;

    // the line's code: strings, brackets, comments
    const opened = [];
    let lastSig = -1; // offset of the last code character on this line
    let j = ws.length;
    if (kind === 'verb') j = 0;
    const at = (k) => (ind == null ? k : ind + k - ws.length); // where offset k ends up
    while (j < raw.length) {
      const top = strs[strs.length - 1];
      if (top && top.t !== 'fx') { j = inString(raw, j, top, strs, i); if (strs.length < 1 || strs[strs.length - 1] !== top) { lastSig = j - 1; lastChar = raw[j - 1]; } continue; }
      const c = raw[j];
      if (c === ' ' || c === '\t' || c === '\f' || c === '\r') { j++; continue; }
      if (c === '#' && !top) break;
      if (c === '\\' && !top) {
        if (/^\\[ \t\r]*$/.test(raw.slice(j))) { j = raw.length; backslash = true; break; }
        j++;
        continue;
      }
      if (c === '"' || c === "'") { strs.push(openString(raw, j, '', i)); j += strs[strs.length - 1].q.length; continue; }
      if (/[A-Za-z_]/.test(c) || c.charCodeAt(0) > 127) {
        let k = j + 1;
        while (k < raw.length && (/\w/.test(raw[k]) || raw.charCodeAt(k) > 127)) k++;
        const word = raw.slice(j, k);
        if ((raw[k] === '"' || raw[k] === "'") && PREFIX.test(word)) {
          strs.push(openString(raw, k, word.toLowerCase(), i));
          j = k + strs[strs.length - 1].q.length;
          continue;
        }
        lastSig = k - 1;
        lastChar = raw[k - 1];
        j = k;
        continue;
      }
      if (top) { // the code in an f-string's {...}
        if (OPEN[c]) top.depth++;
        else if (CLOSE[c]) {
          if (c === '}' && top.depth === 0) { strs.pop(); j++; continue; }
          top.depth--;
        } else if (c === ':' && top.depth === 0 && raw[j + 1] !== '=') { strs.push({ t: 'fs', line: i }); j++; continue; }
        j++;
        continue;
      }
      if (OPEN[c]) {
        const b = { ch: c, line: i, anchor: ind == null ? (brackets.length ? brackets[brackets.length - 1].content : logicalIndent) : ind, col: at(j) };
        brackets.push(b);
        opened.push(b);
      } else if (CLOSE[c]) {
        const b = brackets.pop();
        if (!b) fail(`There's an extra ${c} on line ${i + 1}.`);
        if (b.ch !== CLOSE[c]) fail(`The brackets don't match on line ${i + 1}.`);
      }
      lastSig = j;
      lastChar = c;
      j++;
    }
    for (const b of opened) {
      const last = lastSig >= 0 && at(lastSig) === b.col;
      b.content = last ? b.anchor + UNIT : b.col + 1;
    }
    // the end of the line
    const top = strs[strs.length - 1];
    if (top && !top.triple && top.t === 'str') {
      if (!/\\\r?$/.test(raw)) fail(`The string on line ${top.line + 1} isn't closed.`);
    }
    if (kind !== 'comment' && kind !== 'blank' && !strs.length && !brackets.length && !backslash && lastChar) {
      colonLine = lastChar === ':' ? i : -1; // the logical line ended here
    }
    if (kind === 'blank' || (kind === 'cont' && !rest.trim())) { out.push(''); continue; }
    if (kind === 'verb' || ind == null) { out.push(raw); continue; }
    // trailing spaces go, except inside a string going on, or after a \ (where they're a mistake to leave be)
    let body = rest;
    if (!strs.length && !/\\[ \t\r]*$/.test(body)) body = body.replace(/[ \t\r\f]+$/, '');
    out.push(' '.repeat(ind) + body);
  }
  if (strs.length) fail(`The string on line ${strs[0].line + 1} isn't closed.`);
  if (brackets.length) fail(`The ${brackets[brackets.length - 1].ch} on line ${brackets[brackets.length - 1].line + 1} is never closed.`);
  return out.join('\n');
}

function openString(raw, j, prefix, i) {
  const c = raw[j];
  const triple = raw.startsWith(c.repeat(3), j);
  return { t: 'str', q: triple ? c.repeat(3) : c, triple, raw: prefix.includes('r'), fmt: /[ft]/.test(prefix), line: i };
}

// Inside a string (or an f-string's format spec): returns where its part of the line ends
function inString(raw, j, top, strs, i) {
  if (top.t === 'fs') { // after the : in {x:>10}: text, with {...} in it, to the }
    while (j < raw.length) {
      const c = raw[j];
      if (c === '{') { strs.push({ t: 'fx', depth: 0, line: i }); return j + 1; }
      if (c === '}') { strs.pop(); strs.pop(); return j + 1; } // the spec and its field
      j++;
    }
    return j;
  }
  while (j < raw.length) {
    const c = raw[j];
    if (c === '\\') { j += 2; continue; }
    if (top.fmt && (c === '{' || c === '}')) {
      if (raw[j + 1] === c) { j += 2; continue; }
      if (c === '{') { strs.push({ t: 'fx', depth: 0, line: i }); return j + 1; }
      j++;
      continue;
    }
    if (raw.startsWith(top.q, j)) { strs.pop(); return j + top.q.length; }
    j++;
  }
  return j;
}

export { tidyPython };
