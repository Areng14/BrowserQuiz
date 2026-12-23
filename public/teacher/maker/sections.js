// Sections in the quiz maker. No list is grouped by type here: where a quiz would split into parts by type
// (questions before its first section, docs/quiz-format.md "Parts"), the maker makes those parts real sections,
// so what's on screen is what students get and every part moves and renames like any section.
// An untitled section is named after its questions' type while they're all one type ("Multiple choice"),
// as the student's page names it (student/app/answers.js partsFor), or else "Section 2".
//
// Dragging a section's grip moves the whole section, its questions with it. With Shift held, only its header
// moves: the section then starts at another question. A mouse drags the browser's way, a finger or pen by
// hand (pointer events), as question rows do (editing.js sortable).

import { ed } from './state.js';
import { edge, edgeScroll } from './editing.js';
import { firstShared, hasGroups } from './groups.js';

// what students see a type's part called (student/app/state.js PARTS)
const KIND = { single: 'Multiple choice', multi: 'Select all that apply', text: 'Short answer', math: 'Math', graph: 'Graphing', code: 'Free response', output: 'Predict the output', trace: 'Trace tables', fill: 'Fill in the blanks', essay: 'Written answers' };

const secs = () => ed.quiz.sections;
const qs = () => ed.quiz.questions;
const endOf = (k) => (secs()[k + 1] ? secs()[k + 1].at : qs().length);
const sortSecs = () => secs().sort((a, b) => a.at - b.at);
// where a section can start: not on a question in the middle of a pool's group (the server keeps groups whole)
const canStart = (at) => at >= 0 && at < qs().length && !secs().some((d) => d.at === at) && !(at > 0 && qs()[at].group && qs()[at].group === qs()[at - 1].group && qs()[at].pool === qs()[at - 1].pool);

// What a part runs on: its type, or the pool when a pool's groups mix types. A pool's or a shared material's
// questions stay in one part.
const kindOf = (q) => (q.pool && hasGroups(q.pool) ? `pool:${q.pool}` : q.type);
const sameRun = (a, b) => kindOf(a) === kindOf(b) || (a.pool && a.pool === b.pool) || (!!firstShared(a) && firstShared(a) === firstShared(b));

// The type parts before the first section, made sections. Nothing when the quiz is one part anyway.
function autoSections() {
  const list = qs();
  if (!list.length) return;
  const first = secs().length ? secs()[0].at : list.length;
  if (first === 0) return;
  const starts = [0];
  for (let i = 1; i < first; i++) if (!sameRun(list[i - 1], list[i])) starts.push(i);
  if (!secs().length && starts.length < 2) return;
  for (const at of starts) secs().push({ at, title: '', directions: '', auto: true });
  sortSecs();
}

// After a question changes type: a section the app made (auto), still as it made it, goes back into the one
// before when both are the same kind again
function mergeAuto() {
  const bare = (d) => d.auto && !d.title.trim() && !d.directions.trim() && !d.timeLimitMin && !d.calculator;
  const types = (k) => new Set(qs().slice(secs()[k].at, endOf(k)).map((q) => q.type));
  for (let k = secs().length - 1; k > 0; k--) {
    const both = new Set([...types(k - 1), ...types(k)]);
    if (bare(secs()[k]) && !secs()[k - 1].title.trim() && both.size === 1) secs().splice(k, 1);
  }
  if (secs().length === 1 && secs()[0].at === 0 && bare(secs()[0]) && types(0).size === 1) secs().pop();
}

// A section's name in the list, and in its title box when it has none
function sectionName(k) {
  const d = secs()[k];
  if (d.title.trim()) return d.title.trim();
  const types = new Set(qs().slice(d.at, endOf(k)).map((q) => q.type));
  return types.size === 1 ? KIND[[...types][0]] || `Section ${k + 1}` : `Section ${k + 1}`;
}

// Keeps the open question and the open section open through a move
function keeping(change) {
  const q = qs()[ed.sel];
  const d = ed.selDiv != null ? secs()[ed.selDiv] : null;
  change();
  if (q) ed.sel = qs().indexOf(q);
  if (d) ed.selDiv = secs().indexOf(d);
}

// Section k and its questions go before section t (t = the number of sections: to the end).
function moveSection(k, t) {
  if (t === k || t === k + 1) return false;
  keeping(() => {
    const list = qs();
    const starts = secs().map((d) => list[d.at]);
    const block = list.splice(secs()[k].at, endOf(k) - secs()[k].at);
    const at = t < secs().length ? list.indexOf(starts[t]) : list.length;
    list.splice(at, 0, ...block);
    secs().forEach((d, n) => { d.at = list.indexOf(starts[n]); });
    sortSecs();
  });
  return true;
}
// Only section k's header moves: the section starts at question `at` instead
function moveHeader(k, at) {
  if (!canStart(at)) return false;
  keeping(() => { secs()[k].at = at; sortSecs(); });
  return true;
}

// ---------- dragging ----------
// A drop's place, from the list item under the pointer: { t } for a whole section (before section t),
// { at } for a header (the question it would start at), and what to mark.
function placeOf(k, li, y, headerOnly) {
  if (!li) return null;
  const r = li.getBoundingClientRect();
  const lower = y > r.top + r.height / 2;
  const n = secs().length;
  const rowEl = (i) => ed.outline.querySelector(`li[data-q="${i}"]`);
  const divEl = (t) => ed.outline.querySelector(`li[data-k="${t}"]`);
  if (headerOnly) {
    if (li.dataset.q == null) return null;
    const at = Number(li.dataset.q) + (lower ? 1 : 0);
    if (!canStart(at)) return null;
    return { at, mark: [li, lower ? 'qe-drop-after' : 'qe-drop-before'] };
  }
  let t;
  if (li.dataset.k != null) t = Number(li.dataset.k) + (lower ? 1 : 0);
  else { const i = Number(li.dataset.q); t = secs().filter((d) => d.at <= i).length; }
  if (t === k || t === k + 1) return null;
  return { t, mark: t < n ? [divEl(t), 'qe-drop-before'] : [rowEl(qs().length - 1), 'qe-drop-after'] };
}

// The list's items: its sections (li[data-k]) and questions (li[data-q]). onDone() redraws the list.
function sectionDrag(onDone) {
  const list = ed.outline;
  let from = -1;
  let place = null;
  const marked = [];
  const unmark = () => { for (const [el, cls] of marked.splice(0)) el.classList.remove(cls); };
  const lit = []; // what's being moved, dimmed
  const light = (headerOnly) => {
    for (const el of lit.splice(0)) el.classList.remove('qe-dragging');
    const els = [list.querySelector(`li[data-k="${from}"]`)];
    if (!headerOnly) for (let i = secs()[from].at; i < endOf(from); i++) els.push(list.querySelector(`li[data-q="${i}"]`));
    for (const el of els.filter(Boolean)) { el.classList.add('qe-dragging'); lit.push(el); }
  };
  const begin = (k, shift) => { from = k; light(shift); edgeScroll(true, () => Math.max(0, ed.bar.getBoundingClientRect().bottom)); edge.unmark = unmark; };
  const clear = () => { unmark(); for (const el of lit.splice(0)) el.classList.remove('qe-dragging'); edgeScroll(false); from = -1; place = null; };
  const over = (target, y, shift) => {
    light(shift);
    unmark();
    const li = target && target.closest ? target.closest('li[data-q], li[data-k]') : null;
    place = li && list.contains(li) ? placeOf(from, li, y, shift) : null;
    if (place && place.mark[0]) { place.mark[0].classList.add(place.mark[1]); marked.push(place.mark); }
  };
  const drop = () => {
    const k = from;
    const p = place;
    clear();
    if (!p) return;
    if (p.t != null ? moveSection(k, p.t) : moveHeader(k, p.at)) onDone();
  };

  list.querySelectorAll('li[data-k]').forEach((li) => {
    const k = Number(li.dataset.k);
    const grip = li.querySelector('.qe-grip');
    if (!grip) return;
    grip.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { li.draggable = true; return; }
      if (!e.isPrimary) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      begin(k, e.shiftKey);
      const move = (ev) => { edge.y = ev.clientY; over(document.elementFromPoint(ev.clientX, ev.clientY), ev.clientY, ev.shiftKey); };
      const up = (ev) => {
        grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
        if (ev.type === 'pointerup') drop(); else clear();
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', up);
      grip.addEventListener('pointercancel', up);
    });
    li.addEventListener('dragstart', (e) => {
      if (e.target !== li) return;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', sectionName(k));
      begin(k, e.shiftKey);
    });
    li.addEventListener('dragend', (e) => { if (e.target !== li) return; clear(); li.draggable = false; });
  });
  // The list's own listeners are added once (it's the same element every redraw) and reach this draw's drag
  list.qeDrag = { from: () => from, over, drop };
  if (list.qeSections) return;
  list.qeSections = true;
  list.addEventListener('dragover', (e) => {
    if (!list.qeDrag || list.qeDrag.from() < 0) return;
    e.qeDone = true;
    e.preventDefault();
    list.qeDrag.over(e.target, e.clientY, e.shiftKey);
  });
  list.addEventListener('drop', (e) => {
    if (!list.qeDrag || list.qeDrag.from() < 0) return;
    e.qeDone = true;
    e.preventDefault();
    list.qeDrag.drop();
  });
}
// Alt+Shift+↑ ↓ on a section: the whole section moves past the one above or below
function sectionKeys(e, k) {
  if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return false;
  e.preventDefault();
  return e.key === 'ArrowUp' ? k > 0 && moveSection(k, k - 1) : k + 1 < secs().length && moveSection(k, k + 2);
}

export { autoSections, mergeAuto, moveHeader, moveSection, sectionKeys, sectionDrag, sectionName };
