// Selecting questions in the list, and making a pool of them.
// With a mouse, Ctrl or ⌘ click on a row selects it, Shift click selects everything up to it, and dragging one
// of them moves them all (outline.js moveQuestion). Escape, or a click anywhere else, lets them go.
// Make a pool, under the list, works without a keyboard: every row turns into a tick box, and a bar at the
// bottom of the screen says so and asks how many each student gets. Make pool puts the ticked questions in a new pool (groups.js
// makePool) and the boxes go away. With questions selected it starts with those ticked.

import { ICONS, h, icon, plural } from '../dash/core.js';
import { ed } from './state.js';
import { makePool } from './groups.js';

const qs = () => ed.quiz.questions;
const picking = () => !!ed.pick;
const picked = () => qs().filter((q) => ed.pick.on.has(q)); // in the list's order
const rowBtn = (q) => ed.outline.querySelector(`li.qe-row[data-q="${qs().indexOf(q)}"] .qe-row-btn`);

// ---------- selected questions ----------
// ed.multi: { on: the selected questions, anchor: where a Shift click's range starts }, or null
const selected = (q) => !!ed.multi && ed.multi.on.has(q);
// What moves when q is dragged: every selected question, in the list's order, or just q when it isn't one
const dragged = (q) => (selected(q) ? qs().filter(selected) : [q]);
const alongWith = (i) => dragged(qs()[i]).map((q) => qs().indexOf(q));
function rangeOf(a, b) {
  const [i, j] = [qs().indexOf(a), qs().indexOf(b)].sort((x, y) => x - y);
  return qs().slice(Math.max(0, i), j + 1);
}
function selectClick(e, i) {
  const q = qs()[i];
  if (!ed.multi) {
    // what's open closes: the row stays under the pointer
    const top = e.currentTarget.getBoundingClientRect().top;
    ed.multi = { on: new Set(), anchor: (e.shiftKey && qs()[ed.sel]) || q };
    ed.closed = true;
    ed.selDiv = null;
    ed.aiOpen = false;
    ed.rerender();
    const b = rowBtn(q);
    window.scrollBy(0, b.getBoundingClientRect().top - top);
    b.focus({ preventScroll: true });
  }
  const { on, anchor } = ed.multi;
  if (e.shiftKey) {
    if (!e.ctrlKey && !e.metaKey) on.clear();
    for (const x of rangeOf(anchor, q)) on.add(x);
  } else {
    if (on.has(q)) on.delete(q); else on.add(q);
    ed.multi.anchor = q;
  }
  if (!on.size) clearSelected(); else drawSelected();
}
// The rows aren't drawn again: a click elsewhere may have just put the cursor in a pool's box
function drawSelected() {
  for (const li of ed.outline.querySelectorAll('li.qe-row')) {
    const b = li.querySelector('.qe-row-btn');
    if (selected(qs()[Number(li.dataset.q)])) b.setAttribute('aria-pressed', 'true'); else b.removeAttribute('aria-pressed');
  }
  if (ed.multi) ed.selCount.textContent = `${plural(ed.multi.on.size, 'question')} selected`;
}
function clearSelected() {
  ed.multi = null;
  drawSelected();
  const bar = ed.pane.querySelector('.qe-selbar');
  if (bar) bar.remove();
}
function clickAway(e) {
  if (!ed.root.isConnected) { document.removeEventListener('click', clickAway); return; }
  if (ed.multi && e.target.isConnected && !e.target.closest('.qe-row, .qe-selbar') && !ed.saveBtn.contains(e.target)) clearSelected();
}
function selectBar() {
  if (!ed.multi) return null;
  ed.selCount = h('span', { role: 'status', text: `${plural(ed.multi.on.size, 'question')} selected` });
  return h('div', { class: 'qe-pick qe-selbar', role: 'group', 'aria-label': 'Selected questions' }, ed.selCount, h('span', { class: 'qe-grow' }),
    h('button', { class: 'btn', type: 'button', text: 'Clear', onclick: clearSelected }),
    h('button', { class: 'btn t-ib', type: 'button', onclick: () => startPicking(ed.multi) }, icon(ICONS.pool, 16), 'Make a pool'));
}

// ---------- making a pool ----------
// anchor: where a Shift click's range starts. each: how many each student gets, once the teacher has typed it.
function startPicking(from) {
  ed.pick = { on: new Set(from ? from.on : []), anchor: from ? from.anchor : null, each: null, points: null };
  ed.multi = null;
  ed.closed = true;
  ed.selDiv = null;
  ed.aiOpen = false;
  ed.rerender();
}
function stopPicking() { ed.pick = null; ed.pickBar = null; ed.multi = null; }
function cancelPicking() {
  stopPicking();
  ed.rerender();
  if (ed.poolBtn) ed.poolBtn.focus({ preventScroll: true });
}

function setPicked(q, on) {
  if (on) ed.pick.on.add(q); else ed.pick.on.delete(q);
  const b = rowBtn(q);
  if (b) b.setAttribute('aria-checked', String(on));
}
function toggle(q, range) {
  const from = range ? qs().indexOf(ed.pick.anchor) : -1;
  if (from >= 0) {
    const to = qs().indexOf(q);
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) setPicked(qs()[i], true);
  } else setPicked(q, range || !ed.pick.on.has(q));
  ed.pick.anchor = q;
  drawBar();
}
// A click on a row. True when it ticked or selected the question, so it doesn't open.
function pickClick(e, i) {
  if (picking()) { toggle(qs()[i], e.shiftKey); return true; }
  if (!e.ctrlKey && !e.metaKey && !e.shiftKey) return false;
  selectClick(e, i);
  return true;
}

// The points most of the ticked questions have, when they aren't all the same: a pool's questions are worth the same
function pointsOf(list) {
  const tally = new Map();
  for (const q of list) tally.set(Number(q.points), (tally.get(Number(q.points)) || 0) + 1);
  if (tally.size < 2) return null;
  return [...tally].sort((a, b) => b[1] - a[1])[0][0];
}
const eachOf = (n) => Math.max(1, Math.min(n, ed.pick.each || n - 1));

// The bar: made once, then kept up to date, so a number being typed isn't lost
function pickBar() {
  const num = (label, attrs, on) => {
    const el = h('input', Object.assign({ class: 'input t-points qe-pick-num', type: 'number', 'aria-label': label }, attrs));
    el.addEventListener('input', () => on(Number(el.value)));
    el.addEventListener('change', drawBar);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); finish(); } });
    return el;
  };
  const each = num('Questions each student gets', { id: 'qe-pick-each', min: '1', step: '1' }, (v) => { ed.pick.each = Math.round(v) || null; });
  const pts = num('Points for each question in the pool', { id: 'qe-pick-pts', min: '0.5', step: '0.5' }, (v) => { ed.pick.points = v > 0 ? v : null; });
  const of = h('span', { role: 'status' });
  const title = h('h2', { class: 'qe-pick-title', text: 'New pool: tick the questions to put in it' });
  const eachSet = h('label', { class: 'qe-group-set' }, 'Each student gets', each, of);
  const ptsSet = h('label', { class: 'qe-group-set' }, pts, 'pt each');
  const ok = h('button', { class: 'btn primary', type: 'button', text: 'Make pool', onclick: finish });
  const el = h('div', { class: 'qe-pick', role: 'group', 'aria-label': 'Make a pool' }, title, eachSet, ptsSet, h('span', { class: 'qe-grow' }),
    h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: cancelPicking }), ok);
  ed.pickBar = { el, each, pts, of, eachSet, ptsSet, ok };
  drawBar();
  return el;
}
function drawBar() {
  const b = ed.pickBar;
  if (!b || !picking()) return;
  const list = picked();
  const usual = pointsOf(list);
  b.eachSet.hidden = list.length < 2;
  b.ptsSet.hidden = usual == null;
  b.of.textContent = `of these ${list.length} questions, picked at random`;
  b.each.max = String(list.length);
  b.ok.disabled = list.length < 2;
  if (list.length && document.activeElement !== b.each) b.each.value = String(eachOf(list.length));
  if (usual != null && document.activeElement !== b.pts) b.pts.value = String(ed.pick.points || usual);
}
function finish() {
  const list = picked();
  if (list.length < 2) return;
  const usual = pointsOf(list);
  const name = makePool(list, eachOf(list.length), usual == null ? null : ed.pick.points || usual);
  stopPicking();
  ed.sel = -1;
  ed.closed = true;
  ed.rerender();
  const box = ed.outline.querySelector(`.qe-pool-box[data-pool="${CSS.escape(name)}"]`);
  if (!box) return;
  box.scrollIntoView({ block: 'nearest' });
  const row = box.querySelector('.qe-row-btn');
  if (row) row.focus({ preventScroll: true });
}

// The button beside Add
function poolButton() {
  ed.poolBtn = h('button', { class: 'btn t-ib qe-pool-btn', type: 'button', onclick: () => {
    startPicking(ed.multi);
    ed.pickBar.el.querySelector('.btn').focus({ preventScroll: true });
  } }, icon(ICONS.pool, 16), 'Make a pool');
  return ed.poolBtn;
}
// What a row shows while picking, in place of its grip
const tickBox = () => h('span', { class: 'qe-tick', 'aria-hidden': 'true' }, icon(ICONS.check, 14));

export { alongWith, cancelPicking, clearSelected, clickAway, dragged, pickBar, pickClick, picking, poolButton, selectBar, selected, stopPicking, tickBox };
