// Small text-editing helpers, dragging to reorder, and the editor's constants.

// ---------- small text-editing helpers ----------
// Typed through the browser so Ctrl+Z still works.
function insert(el, text) {
  el.focus();
  if (document.execCommand && document.execCommand('insertText', false, text)) return;
  el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
function wrap(el, before, after) {
  const s = el.selectionStart;
  const text = el.value.slice(s, el.selectionEnd);
  insert(el, before + text + after);
  el.setSelectionRange(s + before.length, s + before.length + text.length);
}
function grow(el) {
  if (!el.isConnected) return;
  const y = window.scrollY;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2 + (el.scrollWidth > el.clientWidth ? 16 : 0)}px`; // room for a sideways scrollbar
  if (window.scrollY !== y) window.scrollTo(0, y);
}
// Tab indents, Shift+Tab outdents, Enter keeps the indent. Esc, then Tab (or Shift+Tab), moves on.
function codeKeys(el) {
  let leave = false;
  el.setAttribute('aria-description', 'Tab indents. Esc, then Tab, moves on.');
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { leave = true; return; }
    if (e.key === 'Tab' && leave) { leave = false; return; } // the browser moves focus as usual
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) leave = false;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const v = el.value;
    const s = el.selectionStart;
    const end = el.selectionEnd;
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    if (e.key === 'Tab') {
      e.preventDefault();
      if (s === end && !e.shiftKey) { insert(el, '    '); return; }
      const block = v.slice(ls, end);
      const out = e.shiftKey ? block.replace(/^ {1,4}/gm, '') : block.replace(/^/gm, '    ');
      if (out === block) return;
      el.setSelectionRange(ls, end);
      insert(el, out);
      if (s === end) { const at = Math.max(ls, s - (block.length - out.length)); el.setSelectionRange(at, at); } else el.setSelectionRange(ls, ls + out.length);
    } else if (e.key === 'Enter' && !e.shiftKey) {
      const line = v.slice(ls, s);
      const indent = /^ */.exec(line)[0] + (/[{:]\s*$/.test(line) ? '    ' : '');
      if (!indent) return;
      e.preventDefault();
      insert(el, '\n' + indent);
    }
  });
}
// The page scrolls while something is dragged near its top or bottom edge (a long quiz). top(): where the
// visible area starts, under a sticky bar.
const edge = { on: false, y: -1, top: () => 0, frame: 0, unmark: null };
// over nothing that takes the drop (a gap between boxes): nothing is marked, since nothing would happen
window.addEventListener('dragover', (e) => { edge.y = e.clientY; if (edge.on && !e.qeDone && edge.unmark) edge.unmark(); });
function edgeScroll(on, top) {
  edge.on = on;
  edge.y = -1;
  if (top) edge.top = top;
  cancelAnimationFrame(edge.frame);
  if (!on) return;
  const step = () => {
    if (!edge.on) return;
    const zone = 72;
    const t = edge.top();
    let dy = 0;
    if (edge.y >= 0 && edge.y < t + zone) dy = -Math.ceil((t + zone - edge.y) / 4);
    else if (edge.y > innerHeight - zone) dy = Math.ceil((edge.y - (innerHeight - zone)) / 4);
    if (dy) window.scrollBy(0, Math.max(-24, Math.min(24, dy)));
    edge.frame = requestAnimationFrame(step);
  };
  edge.frame = requestAnimationFrame(step);
}
// Drag rows to reorder. With handleOf, a row only drags by its handle, so text in it still selects.
// opts, for rows in boxes (the question list): zones are boxes a row can be dropped on anywhere that isn't
// another row (onZone(from, zone)); boxOf(row) is the box a row is in, and endOf(zone) the row or box a drop
// on that zone lands after, both shown while dragging. onMove(from, to, { at, after }) also says which row it
// was dropped by. top() turns on scrolling at the page's edges. along(i) lists the rows that move when row i is
// dragged (the selected ones): none of them takes the drop.
// A mouse drags the browser's way (draggable). A finger or pen on the handle drags by hand (pointer events):
// a touch screen only starts the browser's drag after a long press, if at all, and never on a handle that
// turns draggable on mousedown, which a touch sends only once the finger is up.
function sortable(rows, onMove, handleOf, opts = {}) {
  let from = -1;
  let going = []; // the rows being dragged
  const zones = opts.zones || [];
  const marked = [];
  const unmark = () => { for (const el of marked.splice(0)) el.classList.remove('qe-drop-before', 'qe-drop-after', 'qe-drop-in'); };
  const mark = (el, cls) => { if (el) { el.classList.add(cls); marked.push(el); } };
  const clear = () => { unmark(); rows.forEach((r) => r.classList.remove('qe-dragging')); if (opts.top) edgeScroll(false); };
  const after = (row, y) => { const r = row.getBoundingClientRect(); return y > r.top + r.height / 2; };
  const begin = (i) => {
    from = i;
    going = opts.along ? opts.along(i) : [i];
    for (const k of going) rows[k].classList.add('qe-dragging');
    if (opts.top) { edgeScroll(true, opts.top); edge.unmark = unmark; }
  };
  // over a row (k) or a box: what a drop there would do, marked
  const overRow = (k, y) => {
    unmark();
    if (going.includes(k)) return;
    mark(rows[k], after(rows[k], y) ? 'qe-drop-after' : 'qe-drop-before');
    if (opts.boxOf) mark(opts.boxOf(rows[k]), 'qe-drop-in');
  };
  const overZone = (zone) => { unmark(); mark(zone, 'qe-drop-in'); if (opts.endOf) mark(opts.endOf(zone), 'qe-drop-after'); };
  const dropRow = (k, y) => {
    const a = after(rows[k], y);
    let to = k + (a ? 1 : 0);
    if (from < to) to--;
    const f = from;
    from = -1;
    clear();
    if (!going.includes(k)) onMove(f, to, { at: k, after: a });
  };
  const dropZone = (zone) => { const f = from; from = -1; clear(); opts.onZone(f, zone); };
  // what's under a finger: the row it's on, or else the innermost box
  const under = (x, y) => {
    const el = document.elementFromPoint(x, y);
    if (!el) return null;
    const k = rows.findIndex((r) => r.contains(el));
    if (k >= 0) return { k };
    const zone = zones.filter((z) => z.contains(el)).sort((a, b) => (a.contains(b) ? 1 : -1))[0];
    return zone ? { zone } : null;
  };
  rows.forEach((row, i) => {
    const handle = handleOf && handleOf(row);
    if (handle) {
      handle.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') { row.draggable = true; return; }
        if (!e.isPrimary) return;
        e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        begin(i);
        let at = null;
        const move = (ev) => {
          edge.y = ev.clientY;
          at = under(ev.clientX, ev.clientY);
          if (!at) unmark(); else if (at.zone) overZone(at.zone); else overRow(at.k, ev.clientY);
        };
        const up = (ev) => {
          handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
          if (ev.type === 'pointerup' && at && from >= 0) { if (at.zone) dropZone(at.zone); else dropRow(at.k, ev.clientY); return; }
          from = -1;
          clear();
        };
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      });
    } else row.draggable = true;
    row.addEventListener('dragstart', (e) => {
      if (e.target !== row) return; // a list inside this row being dragged
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(i + 1));
      begin(i);
      if (going.length > 1) { // how many are moving, under the pointer
        const n = document.createElement('div');
        n.className = 'qe-drag-n';
        n.textContent = `${going.length} questions`;
        document.body.append(n);
        e.dataTransfer.setDragImage(n, -12, -8);
        setTimeout(() => n.remove());
      }
    });
    row.addEventListener('dragend', (e) => { if (e.target !== row) return; from = -1; clear(); if (handle) row.draggable = false; });
    row.addEventListener('dragover', (e) => {
      if (from < 0 || e.qeDone) return;
      e.qeDone = true; // the boxes around it leave it to the row
      e.preventDefault();
      overRow(i, e.clientY);
    });
    row.addEventListener('drop', (e) => {
      if (from < 0 || e.qeDone) return;
      e.qeDone = true;
      e.preventDefault();
      dropRow(i, e.clientY);
    });
  });
  for (const zone of zones) {
    zone.addEventListener('dragover', (e) => {
      if (from < 0 || e.qeDone) return;
      e.qeDone = true; // the innermost box takes it
      e.preventDefault();
      overZone(zone);
    });
    zone.addEventListener('drop', (e) => {
      if (from < 0 || e.qeDone) return;
      e.qeDone = true;
      e.preventDefault();
      dropZone(zone);
    });
  }
}
const snippet = (md) => String(md || '').replace(/```[\w+#-]*(?:[ \t]+(?:blocks|text)\b)?/gi, ' ').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);

// ---------- the editor ----------
const IMAGE_MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const extOf = (p) => (String(p).match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
const MOD = /Mac|iP(hone|ad)/.test(navigator.platform || '') ? '⌘' : 'Ctrl+';
const ALT = MOD === '⌘' ? '⌥' : 'Alt+';

// preset: { quiz, missing } from a pasted quiz.json, loaded into this editor unsaved.

export { ALT, IMAGE_MIME, MOD, codeKeys, edge, edgeScroll, extOf, grow, insert, snippet, sortable, wrap };
