// Cut, copy, paste and duplicate for whole questions, on the ones selected in the list (pick.js).
// They use the browser's own clipboard events, so a copy goes to another quiz in any tab, and typing in a box
// keeps the normal ones. The questions travel as JSON under their own type, next to their prompts as plain text.
// Pasted questions go after the selected ones (or the last one opened), with their shared material and images.

import { plural } from '../dash/core.js';
import { ed } from './state.js';
import { TYPES } from './formats.js';
import { IMAGE_MIME, extOf } from './editing.js';
import { markdownImages, nextId, setStatus, touch } from './core.js';
import { clampPool, copyGroup, dropNear, firstShared, membersOfGroup } from './groups.js';
import { headerFor, insertAt, putBack, takeOut } from './outline.js';
import { picking, selected } from './pick.js';

const KIND = 'application/x-browserquiz-questions';
const qs = () => ed.quiz.questions;
const copyOf = (x) => JSON.parse(JSON.stringify(x));
const many = (n) => plural(n, 'question');
const picks = () => qs().filter(selected);
const ready = () => ed.root.isConnected && !picking() && !document.querySelector('dialog[open]');
const typing = (t) => !!(t && t.closest && t.closest('input, textarea, select, [contenteditable]'));
const idsOf = (q) => [].concat(q.shared || []);
const setIds = (q, ids) => { if (ids.length) q.shared = ids.length === 1 ? ids[0] : ids; else delete q.shared; };

// ---------- copy and cut ----------
function pack(list) {
  const used = new Set(list.flatMap(idsOf));
  const shared = (ed.quiz.shared || []).filter((m) => used.has(m.id));
  const fresh = {}; // images not saved yet have no address to get them from
  for (const p of imagesIn(list, shared)) if (ed.newAssets[p]) fresh[p] = ed.newAssets[p];
  return { from: ed.key, quizId: ed.assetQuizId, questions: list, shared, images: fresh };
}
const imagesIn = (questions, shared) => [...new Set([...[...questions, ...shared].map((x) => x.image).filter(Boolean), ...markdownImages({ questions, shared })])];
function onCopy(e) {
  if (gone()) return;
  if (!ready() || !ed.multi || typing(e.target)) return;
  const list = picks();
  e.preventDefault();
  e.clipboardData.setData(KIND, JSON.stringify(pack(list)));
  e.clipboardData.setData('text/plain', list.map((q) => q.prompt || '').join('\n\n'));
  if (e.type === 'cut') cut(list); else setStatus(`Copied ${many(list.length)}`);
}
function cut(list) {
  const pools = Object.assign({}, ed.quiz.pools);
  const at = qs().indexOf(list[0]);
  const out = list.slice().reverse().map((q) => takeOut(qs().indexOf(q)));
  for (const p of new Set(list.map((q) => q.pool).filter(Boolean))) clampPool(p);
  ed.removed = { text: `Cut ${many(list.length)}.`, undo: () => {
    for (const r of out.slice().reverse()) putBack(r);
    for (const q of list) if (q.pool) ed.quiz.pools = Object.assign({}, ed.quiz.pools, { [q.pool]: pools[q.pool] || 1 });
    show(list);
  } };
  ed.multi = null;
  ed.sel = Math.min(at, qs().length) - 1; // a paste goes back where these were
  ed.closed = true;
  touch();
  ed.rerender();
}

// ---------- paste and duplicate ----------
// The last question of the box x is in: its pool's, or its shared material's
function boxEnd(x) {
  let i = qs().indexOf(x);
  const s = firstShared(x);
  for (let y = qs()[i + 1]; y && !ed.quiz.sections.some((d) => d.at === i + 1) && ((x.pool && y.pool === x.pool) || (s && firstShared(y) === s)); y = qs()[i + 1]) i++;
  return i;
}
// Puts copies in after x: inside its box when they join it, or else after the box, each on its own
function place(list, x, join) {
  let at = !x ? qs().length : join ? qs().indexOf(x) + 1 : boxEnd(x) + 1;
  let prev = x;
  for (const q of list) {
    q.id = nextId();
    delete q.pool;
    delete q.group;
    insertAt(q, at);
    if (join) dropNear(q, prev, true); else headerFor(at);
    at = qs().indexOf(q) + 1;
    prev = q;
  }
}
// What was put in stays selected, in view
function show(list) {
  ed.multi = { on: new Set(list), anchor: list[0] };
  ed.closed = true;
  ed.selDiv = null;
  ed.aiOpen = false;
  ed.sel = qs().indexOf(list[list.length - 1]);
  touch();
  ed.rerender();
  const row = (q) => ed.outline.querySelector(`li.qe-row[data-q="${qs().indexOf(q)}"] .qe-row-btn`);
  const last = row(list[list.length - 1]);
  if (last) last.scrollIntoView({ block: 'nearest' });
  const first = row(list[0]);
  if (first) { first.scrollIntoView({ block: 'nearest' }); first.focus({ preventScroll: true }); }
}
function added(list, word, pools, materials) {
  const ids = list.map((q) => q.id);
  ed.removed = { text: `${word} ${many(list.length)}.`, undo: () => {
    for (const id of ids.slice().reverse()) { const i = qs().findIndex((q) => q.id === id); if (i >= 0) takeOut(i); }
    ed.quiz.shared = (ed.quiz.shared || []).filter((m) => !materials.includes(m.id) || qs().some((q) => idsOf(q).includes(m.id)));
    for (const p of Object.keys(ed.quiz.pools || {})) { if (pools[p]) ed.quiz.pools[p] = pools[p]; clampPool(p); }
    ed.multi = null;
    ed.sel = Math.min(ed.sel, qs().length - 1);
    ed.closed = true;
    touch();
    ed.rerender();
  } };
  show(list);
}
function duplicateSelected() {
  const list = picks();
  const x = list[list.length - 1];
  const pools = Object.assign({}, ed.quiz.pools);
  const before = new Set(qs());
  const materials = new Set((ed.quiz.shared || []).map((m) => m.id));
  if (x.group && list.length === membersOfGroup(x.pool, x.group).length && list.every((q) => q.group === x.group && q.pool === x.pool)) {
    copyGroup(x.pool, x.group); // all of a group: another group
    added(qs().filter((q) => !before.has(q)), 'Duplicated', pools, ed.quiz.shared ? ed.quiz.shared.map((m) => m.id).filter((id) => !materials.has(id)) : []);
    return;
  }
  const copies = list.map(copyOf);
  place(copies, x, !!(x.pool || firstShared(x)) && list.every((q) => q.pool === x.pool && q.group === x.group && firstShared(q) === firstShared(x)));
  added(copies, 'Duplicated', pools, []);
}

// Images from another quiz come along under a name that's free here. What can't be fetched shows as missing.
async function bringImages(clip, texts) {
  const names = new Map();
  await Promise.all(imagesIn(clip.questions, clip.shared).map(async (p) => {
    if (clip.from === ed.key && (ed.newAssets[p] || ed.existingAssets.has(p))) return;
    if (!IMAGE_MIME[extOf(p)]) return;
    let b64 = clip.images && clip.images[p];
    if (!b64 && clip.quizId) {
      try {
        const r = await fetch(`/api/t/quizzes/${encodeURIComponent(clip.quizId)}/asset?path=${encodeURIComponent(p)}`);
        if (r.ok) b64 = await base64(await r.blob());
      } catch (e) { /* offline: missing */ }
    }
    if (b64) names.set(p, b64);
  }));
  let out = texts;
  for (const [p, b64] of names) {
    let to = p;
    for (let n = 2; (ed.existingAssets.has(to) || ed.newAssets[to]) && ed.newAssets[to] !== b64; n++) to = p.replace(/(\.[^.]+)$/, `-${n}$1`);
    ed.newAssets[to] = b64;
    if (to !== p) out = out.split(p).join(to);
  }
  return out;
}
const base64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });

function onPaste(e) {
  if (gone()) return;
  const raw = ready() && e.clipboardData ? e.clipboardData.getData(KIND) : '';
  // (a new quiz opens with the cursor in its title)
  if (!raw || (typing(e.target) && !(e.target === ed.title && !qs().length))) return;
  e.preventDefault();
  paste(raw);
}
async function paste(raw) {
  let clip;
  try { clip = JSON.parse(raw); } catch (e) { return; }
  if (!clip || !Array.isArray(clip.questions) || !Array.isArray(clip.shared) || !clip.questions.length || !clip.questions.every((q) => q && TYPES[q.type])) return;
  const quiz = ed.quiz;
  const got = JSON.parse(await bringImages(clip, JSON.stringify({ questions: clip.questions, shared: clip.shared })));
  if (ed.quiz !== quiz || !ready()) return; // left while the images came
  // shared material: the quiz's own when it's here already, or else a copy
  const mine = quiz.shared = quiz.shared || [];
  const same = (a, b) => JSON.stringify(Object.assign({}, a, { id: '' })) === JSON.stringify(Object.assign({}, b, { id: '' }));
  const to = {};
  const materials = [];
  for (const m of got.shared) {
    const here = (clip.from === ed.key && mine.find((x) => x.id === m.id)) || mine.find((x) => same(x, m));
    if (here) { to[m.id] = here.id; continue; }
    let n = mine.length + 1;
    while (mine.some((x) => x.id === `s${n}`)) n++;
    to[m.id] = `s${n}`;
    materials.push(`s${n}`);
    mine.push(Object.assign(m, { id: `s${n}` }));
  }
  for (const q of got.questions) setIds(q, idsOf(q).map((id) => to[id]).filter(Boolean));
  const sel = picks();
  const x = sel.length ? sel[sel.length - 1] : qs()[ed.sel] || qs()[qs().length - 1];
  const s = x && firstShared(x);
  const pools = Object.assign({}, quiz.pools);
  place(got.questions, x, !!x && !!(x.pool || s) && got.questions.every((q) => (firstShared(q) ? firstShared(q) === s : !!x.pool)));
  added(got.questions, 'Pasted', pools, materials);
}

// ---------- the keys ----------
const EVENTS = { copy: onCopy, cut: onCopy, paste: onPaste, beforecopy: allow, beforecut: allow };
// Safari only sends copy and cut with nothing selected on the page when these are answered
function allow(e) { if (!gone() && ready() && ed.multi && !typing(e.target)) e.preventDefault(); }
function gone() {
  if (ed.root.isConnected) return false;
  for (const [k, on] of Object.entries(EVENTS)) document.removeEventListener(k, on);
  return true;
}
function clipKeys() { for (const [k, on] of Object.entries(EVENTS)) document.addEventListener(k, on); }
// Ctrl+D, and Ctrl+Z for the last cut, paste or delete (save.js onKey). True when the key was one of these.
function clipKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || typing(e.target) || !ready()) return false;
  const k = e.key.toLowerCase();
  if (k === 'd' && ed.multi) { duplicateSelected(); return true; }
  if (k === 'z' && !ed.removed) return true; // nothing of ours to undo: the browser would undo typing in some other box
  if (k === 'z') { const r = ed.removed; ed.removed = null; r.undo(); return true; }
  return false;
}

export { clipKey, clipKeys };
