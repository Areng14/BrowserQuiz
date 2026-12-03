// AP CSP pseudocode on the page: the text, colored like other code, or the reference sheet's block form
// (a box for each statement; IF, REPEAT, FOR EACH and PROCEDURE hold their statements in a box inside),
// with a Text / Blocks switch. Needs pseudo.js. Builds DOM nodes with textContent only.
// Both views are made at once and the switch only hides one, so the text in the box stays the same
// whichever is shown (the student app keeps highlights as offsets in it, marks.js).
(function () {
  'use strict';
  const P = window.BQPseudo;
  if (!P) return;

  function h(tag, cls, ...kids) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    for (const k of kids.flat()) if (k != null && k !== false) el.append(k);
    return el;
  }
  const span = (cls, text) => { const el = h('span', cls); el.textContent = text; return el; };
  const word = (w) => span(`pc-w ${P.CONTROL.has(w.split(' ')[0]) ? 'sy-c' : 'sy-k'}`, w);
  // ← drawn as an arrow, as on the sheet; screen readers hear "gets"
  const arrow = () => { const el = h('span', 'pc-arrow'); el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'gets'); return el; };
  const box = (...kids) => h('span', 'pc-bx', ...kids);
  const pill = (...kids) => h('span', 'pc-pl', ...kids);
  // what goes in a box or a pill: the box stands for its brackets, IF (x > 3) is IF [x > 3]
  const bare = (e) => (e.type === 'Group' ? bare(e.expr) : e);
  const join = (items) => items.flatMap((x, i) => (i ? [', ', x] : [x]));

  // ---------- expressions, inline ----------
  function ex(e) {
    switch (e.type) {
      case 'Num': return span('sy-n', e.raw);
      case 'Str': return span('sy-s', `"${e.value}"`);
      case 'Bool': return span('sy-k', String(e.value));
      case 'Name': return span('sy-i', e.name);
      case 'Hole': return span('sy-m', e.text);
      case 'Group': return h('span', null, '(', ex(e.expr), ')');
      case 'List': return box(...join(e.items.map(ex)));
      case 'Index': return h('span', null, ex(e.list), ' ', box(ex(e.index)));
      case 'Call': return h('span', null, span('sy-f', e.name), e.args.length ? [' ', box(...join(e.args.map(ex)))] : null);
      case 'Unary': return e.op === 'NOT' ? h('span', null, span('sy-k', 'NOT'), ' ', ex(e.arg)) : h('span', null, '-', ex(e.arg));
      case 'Binary': return h('span', null, ex(e.left), ' ', /^[A-Z]/.test(e.op) ? span('sy-k', e.op) : e.op, ' ', ex(e.right));
      default: return span(null, '');
    }
  }
  // what a statement's box holds: a call is its name and a box of its arguments
  const callParts = (e) => [span('sy-f', e.name), e.args.length ? box(...join(e.args.map(ex))) : null];

  // ---------- statements ----------
  const st = (...kids) => h('div', 'pc-st', ...kids);
  const head = (...kids) => h('div', 'pc-hd', ...kids);
  const inner = (list) => h('div', 'pc-in', list.map(stmt));
  const compound = (...kids) => h('div', 'pc-cmp', ...kids);
  function stmt(s) {
    switch (s.type) {
      case 'Assign': return st(ex(s.target), arrow(), ex(s.value));
      case 'Call': return st(callParts(s.expr));
      case 'Return': return st(word('RETURN'), s.value ? box(ex(bare(s.value))) : null);
      case 'Hole': return st(span('sy-m', s.text));
      case 'If': return compound(head(word('IF'), pill(ex(bare(s.test)))), inner(s.then), s.else ? [head(word('ELSE')), inner(s.else)] : null);
      case 'Repeat': return compound(head(word('REPEAT'), ex(s.count), word('TIMES')), inner(s.body));
      case 'Until': return compound(head(word('REPEAT UNTIL'), pill(ex(bare(s.test)))), inner(s.body));
      case 'ForEach': return compound(head(word('FOR EACH'), span('sy-i', s.name), word('IN'), ex(s.list)), inner(s.body));
      case 'Proc': return compound(head(word('PROCEDURE'), span('sy-f', s.name), s.params.length ? box(...join(s.params.map((p) => span('sy-i', p)))) : null), inner(s.body));
      default: return st();
    }
  }
  // The block form of src, or null when it isn't pseudocode that parses (it's then shown as text only).
  // A lone expression (a choice like NOT (a AND b)) is drawn on its own.
  function blocks(src) {
    let body;
    try { body = P.parse(src).body.map(stmt); } catch (e) {
      try { body = [h('div', 'pc-ex', ex(P.parseExpression(src)))]; } catch (e2) { return null; }
    }
    if (!body.length) return null;
    const el = h('div', 'pc-blocks', body);
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Code as blocks');
    return el;
  }

  // The code as students see it. opts.blocks: start in the block form; opts.toggle (default true): offer
  // the switch. Returns a <pre> when there's only the text to show.
  // P.defaultView: the quiz's pseudocodeView ("text", "blocks" or "both"), for blocks that don't pick
  function view(src, opts) {
    opts = opts || {};
    if (opts.blocks == null && (P.defaultView === 'text' || P.defaultView === 'blocks')) opts = Object.assign({}, opts, { blocks: P.defaultView === 'blocks', toggle: false });
    const text = P.display(src);
    const code = h('code');
    code.dataset.lang = 'pseudocode';
    code.textContent = text;
    const pre = h('pre', 'md-code pc-text', code);
    const toggle = opts.toggle !== false;
    if (!toggle && !opts.blocks) return pre;
    const drawn = blocks(text);
    if (!drawn) return pre;
    if (!toggle) return drawn;
    const wrap = h('div', 'pc');
    // The switch's words are drawn by CSS (data-label), so they aren't part of the question's text.
    const seg = h('div', 'pc-seg');
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', 'Show code as');
    const btns = [['text', 'Text'], ['blocks', 'Blocks']].map(([v, label]) => {
      const b = h('button');
      b.type = 'button';
      b.dataset.v = v;
      b.dataset.label = label;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', () => show(v));
      return b;
    });
    seg.append(...btns);
    function show(v) {
      wrap.dataset.view = v;
      pre.hidden = v !== 'text';
      drawn.hidden = v === 'text';
      for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.v === v));
    }
    wrap.append(seg, pre, drawn);
    show(opts.blocks ? 'blocks' : 'text');
    return wrap;
  }

  P.view = view;
  P.blocks = blocks;
}());
