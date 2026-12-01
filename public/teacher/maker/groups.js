// Question pools and shared material as boxes in the question list. A pool's questions sit in one box
// whose heading says everything about it (its name, how many each student gets, the points each is worth);
// shared material shows in a box with the questions that use it. A question joins from its ⋯ menu or by
// being dragged between two of a box's questions, and leaves the same way. A pool can also pick whole
// groups (cases): each group is a box inside the pool's, with the shared material its questions use. The
// quiz.json is unchanged: questions keep "pool", "group" and "shared", and "pools" says how many
// (server: quizfile.js, pools.js).

import { ICONS, h, icon, plural } from '../dash/core.js';
import { moreMenu } from '../dash/cells.js';
import { ed } from './state.js';
import { grow } from './editing.js';
import { area, touch } from './core.js';
import { addImage, addInlineImage, assetSrc, imageEditor } from './choices.js';
import { colorIn } from './colors.js';

const POOL_NAME = /[^A-Za-z0-9_-]/g; // what a pool's name can't have (quizfile.js QID)
const firstShared = (q) => [].concat(q.shared || [])[0] || null;
const materialOf = (id) => (ed.quiz.shared || []).find((m) => m.id === id);
const titleOf = (m) => (m.title || '').trim() || `Shared material ${(ed.quiz.shared || []).indexOf(m) + 1}`;
const membersOf = (pool) => ed.quiz.questions.filter((x) => x.pool === pool);
const poolNames = () => [...new Set(ed.quiz.questions.map((x) => x.pool).filter(Boolean))];
// A pool of groups picks whole groups: its units are its groups, else its questions one by one.
const grouped = (pool) => membersOf(pool).some((x) => x.group);
const groupOf = (q) => (q.group ? ed.quiz.questions.filter((x) => x.pool === q.pool && x.group === q.group) : [q]);
const groupsOf = (pool) => [...new Set(membersOf(pool).map((x) => x.group).filter(Boolean))];
const unitCount = (pool) => (grouped(pool) ? groupsOf(pool).length : membersOf(pool).length);
const groupPoints = (list) => Math.round(list.reduce((t, x) => t + (Number(x.points) || 0), 0) * 100) / 100;
const groupTitle = (pool, group) => {
  const m = materialOf(firstShared(groupOf({ pool, group })[0]));
  return m ? titleOf(m) : `Group ${groupsOf(pool).indexOf(group) + 1}`;
};
// a group's name in quiz.json: its material's id when it has one, else g1, g2, ...
function newGroupId(like) {
  const used = new Set(ed.quiz.questions.map((x) => x.group).filter(Boolean));
  if (like && !used.has(like)) return like;
  let n = 1;
  while (used.has(`g${n}`)) n++;
  return `g${n}`;
}
// how many a pool gives each student, kept to what it has
function clampPool(name) {
  const pools = ed.quiz.pools || {};
  if (!membersOf(name).length) delete pools[name];
  else if (pools[name] > unitCount(name)) pools[name] = Math.max(1, unitCount(name));
}

// ---------- moving a question to its box ----------
// Takes the question at `from` out and puts it at `to` (an index once it's out), keeping sections right:
// it joins the section of the question before it.
function relocate(from, to) {
  const qs = ed.quiz.questions;
  if (ed.quiz.sections.some((d) => d.at === from + 1)) ed.quiz.sections = ed.quiz.sections.filter((d) => d.at !== from); // its section had only it
  for (const d of ed.quiz.sections) if (d.at > from) d.at--;
  const q = qs.splice(from, 1)[0];
  for (const d of ed.quiz.sections) if (d.at >= to && to > 0) d.at++;
  qs.splice(to, 0, q);
  ed.quiz.sections = ed.quiz.sections.filter((d) => d.at < qs.length);
}
// Moves questions (in order) after the last of the others that share their key: a pool's, or a material's
function gather(list, keyOf) {
  const qs = ed.quiz.questions;
  const key = keyOf(list[0]);
  if (!key) return;
  for (const q of list) {
    let last = -1;
    qs.forEach((x, k) => { if (x !== q && keyOf(x) === key && (!list.includes(x) || list.indexOf(x) < list.indexOf(q))) last = k; });
    if (last < 0) continue;
    const from = qs.indexOf(q);
    relocate(from, from < last ? last : last + 1);
  }
}
// q takes the shared material of `from` (a question of the group it joins)
const shareOf = (q, from) => { const ids = [].concat(from.shared || []); if (ids.length) q.shared = ids.length === 1 ? ids[0] : ids.slice(); else delete q.shared; };
// q joins the group `x` is in, leaving its own (and its pool's count follows)
function intoGroupOf(q, x) {
  const was = q.pool;
  q.pool = x.pool;
  q.group = x.group;
  shareOf(q, x);
  if (was) clampPool(was);
}
// q leaves its group, and so its pool, and the shared material it had from the group
function outOfGroup(q) {
  const name = q.pool;
  const others = groupOf(q).filter((x) => x !== q);
  for (const id of new Set(others.flatMap((x) => [].concat(x.shared || [])))) dropMaterial(q, id);
  delete q.pool;
  delete q.group;
  clampPool(name);
}
const poolKey = (q) => q.pool || null;
const groupKey = (q) => (q.group ? `${q.pool}/${q.group}` : null);
const done = (q) => { touch(q); ed.sel = ed.quiz.questions.indexOf(q); };

// ---------- pools ----------
function joinPool(q, name) {
  const others = membersOf(name);
  q.pool = name;
  if (others.length) q.points = others[0].points;
  ed.quiz.pools = Object.assign({}, ed.quiz.pools);
  if (ed.quiz.pools[name] == null) ed.quiz.pools[name] = 1;
  // a pool's questions use the same shared material, so the pool stays in one box
  const like = others[0];
  if (like) { const ids = [].concat(like.shared || []); if (ids.length) q.shared = ids.length === 1 ? ids[0] : ids.slice(); else delete q.shared; }
  gather([q], poolKey);
  done(q);
}
function newPool(q) {
  const name = newPoolName();
  joinPool(q, name);
  ed.focusPool = name;
}
function leavePool(q) {
  const name = q.pool;
  if (q.group) outOfGroup(q);
  delete q.pool;
  clampPool(name);
  // out of the box: after its last question
  const qs = ed.quiz.questions;
  let last = -1;
  qs.forEach((x, k) => { if (x.pool === name) last = k; });
  const from = qs.indexOf(q);
  if (last > from) relocate(from, last);
  done(q);
}
function breakUp(name) {
  for (const x of membersOf(name)) { delete x.pool; delete x.group; }
  if (ed.quiz.pools) delete ed.quiz.pools[name];
  touch();
}

// ---------- groups in a pool ----------
// A question joins a group at its end, with the group's shared material
function joinGroup(q, pool, group) {
  intoGroupOf(q, groupOf({ pool, group })[0]);
  gather([q], groupKey);
  done(q);
}
// The questions in a shared material's box become a group: of a pool of groups there is, or of a new one
function caseOf(id) {
  return ed.quiz.questions.filter((x) => !x.pool && firstShared(x) === id);
}
function addCase(id, pool) {
  const list = caseOf(id);
  if (!list.length) return;
  const name = pool || newPoolName();
  const group = newGroupId(id);
  for (const x of list) { x.pool = name; x.group = group; }
  ed.quiz.pools = Object.assign({}, ed.quiz.pools);
  if (ed.quiz.pools[name] == null) ed.quiz.pools[name] = 1;
  if (pool) gather(list, poolKey);
  if (!pool) ed.focusPool = name;
  touch();
  ed.rerender();
}
// A group out of its pool: its questions stay where they are, in their material's box
function takeOutGroup(pool, group) {
  const list = groupOf({ pool, group });
  // after the pool's last question, so the pool stays in one piece
  const qs = ed.quiz.questions;
  let last = -1;
  qs.forEach((x, k) => { if (x.pool === pool && !list.includes(x)) last = k; });
  for (const x of list) { delete x.pool; delete x.group; }
  clampPool(pool);
  for (const x of list) { const from = qs.indexOf(x); if (last > from) relocate(from, last); }
  touch();
  ed.rerender();
}
// A copy of a group, after it: its questions and its shared material, to write the next case from
function copyGroup(pool, group) {
  const list = groupOf({ pool, group });
  const qs = ed.quiz.questions;
  const m = materialOf(firstShared(list[0]));
  let copy = null;
  if (m) {
    let n = ed.quiz.shared.length + 1;
    while (ed.quiz.shared.some((x) => x.id === `s${n}`)) n++;
    copy = Object.assign(JSON.parse(JSON.stringify(m)), { id: `s${n}`, title: m.title ? `${m.title} (copy)` : '' });
    ed.quiz.shared.push(copy);
  }
  const id = newGroupId(copy && copy.id);
  const at = qs.indexOf(list[list.length - 1]) + 1;
  let n = qs.length + 1;
  const fresh = list.map((x) => {
    const y = JSON.parse(JSON.stringify(x));
    while (qs.some((z) => z.id === `q${n}`)) n++;
    y.id = `q${n++}`;
    y.group = id;
    if (copy) { const ids = [].concat(y.shared).map((s) => (s === m.id ? copy.id : s)); y.shared = ids.length === 1 ? ids[0] : ids; }
    return y;
  });
  for (const d of ed.quiz.sections) if (d.at >= at) d.at += fresh.length;
  qs.splice(at, 0, ...fresh);
  if (copy) ed.editMaterial = copy.id;
  touch();
  ed.sel = at;
  ed.rerender();
}
function newPoolName() {
  const used = new Set(poolNames());
  return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((c) => !used.has(c)) || `P${used.size + 1}`;
}

// ---------- shared material ----------
// what a question's material goes with: its group's questions, an (ungrouped) pool's, or it alone
const withPool = (q) => (q.group ? groupOf(q) : q.pool ? membersOf(q.pool) : [q]);
function useMaterial(q, id) {
  const group = withPool(q);
  const first = ![].concat(q.shared || []).length;
  for (const x of group) { const list = [].concat(x.shared || []); x.shared = list.length ? [...new Set([...list, id])] : id; }
  if (first && !q.group) gather(group, firstShared); // a group's questions stay in their group
  done(q);
}
// a new, empty shared material: its id
function addMaterial() {
  ed.quiz.shared = ed.quiz.shared || [];
  let n = ed.quiz.shared.length + 1;
  while (ed.quiz.shared.some((m) => m.id === `s${n}`)) n++;
  ed.quiz.shared.push({ id: `s${n}`, title: '', text: '' });
  return `s${n}`;
}
function newMaterial(q) {
  ed.editMaterial = addMaterial();
  useMaterial(q, ed.editMaterial);
}
function dropMaterial(x, id) {
  const list = [].concat(x.shared || []).filter((y) => y !== id);
  if (!list.length) delete x.shared; else x.shared = list.length === 1 ? list[0] : list;
}
function stopMaterial(q, id) {
  for (const x of withPool(q)) dropMaterial(x, id);
  done(q);
}
async function removeMaterial(m) {
  const users = ed.quiz.questions.filter((x) => [].concat(x.shared || []).includes(m.id));
  if (!(await window.BQAsk.confirm({ title: `Remove ${titleOf(m)}?`, text: users.length ? `Its ${plural(users.length, 'question')} stay, without it.` : null, ok: 'Remove', danger: true }))) return;
  for (const x of users) { const list = [].concat(x.shared).filter((y) => y !== m.id); if (!list.length) delete x.shared; else x.shared = list.length === 1 ? list[0] : list; }
  ed.quiz.shared = ed.quiz.shared.filter((x) => x !== m);
  touch();
  ed.rerender();
}

// ---------- a question's ⋯ menu: into and out of boxes ----------
function menuItems(q, then) {
  const go = (fn) => () => { fn(); then(); };
  const items = [];
  if (q.pool) items.push({ text: `Take out of pool ${q.pool}`, onclick: go(() => leavePool(q)) });
  else {
    for (const p of poolNames()) {
      if (!grouped(p)) items.push({ text: `Add to pool ${p}`, onclick: go(() => joinPool(q, p)) });
      else for (const g of groupsOf(p)) items.push({ text: `Add to group ${groupTitle(p, g)}`, onclick: go(() => joinGroup(q, p, g)) });
    }
    items.push({ text: 'New pool', onclick: go(() => newPool(q)) });
  }
  const using = [].concat(q.shared || []);
  for (const id of using) { const m = materialOf(id); if (m) items.push({ text: `Stop using ${titleOf(m)}`, onclick: go(() => stopMaterial(q, id)) }); }
  if (using.length < 3) {
    for (const m of ed.quiz.shared || []) if (!using.includes(m.id)) items.push({ text: `${using.length ? 'Also use' : 'Use'} ${titleOf(m)}`, onclick: go(() => useMaterial(q, m.id)) });
    items.push({ text: 'New shared material', onclick: go(() => newMaterial(q)) });
  }
  return items;
}
// One step up or down at a box's edge crosses it, as at a section's: the question leaves its box (a pool's
// first, then its material's), or joins the box it's next to, and stays where it is. True when it did.
function crossEdge(q, from, to) {
  if (Math.abs(to - from) !== 1) return false;
  const other = ed.quiz.questions[to];
  if (!other) return false;
  // a group's edge: into the next group of its pool, or out of the pool; or into the group it's next to
  if (q.group && other.group && other.pool === q.pool && other.group !== q.group) { intoGroupOf(q, other); return true; }
  if (q.group && (other.group !== q.group || other.pool !== q.pool)) { outOfGroup(q); return true; }
  if (!q.pool && other.group) { intoGroupOf(q, other); return true; }
  if (q.pool && other.pool !== q.pool) {
    const name = q.pool;
    delete q.pool;
    clampPool(name);
    return true;
  }
  if (!q.pool && firstShared(q) && firstShared(other) !== firstShared(q)) { dropMaterial(q, firstShared(q)); return true; }
  if (!q.pool && firstShared(other) && firstShared(q) !== firstShared(other)) { q.shared = firstShared(other); return true; }
  if (!q.pool && other.pool && !other.group && firstShared(q) === firstShared(other)) {
    q.pool = other.pool;
    q.points = other.points;
    return true;
  }
  return false;
}
// After a question is dragged: between two of a box's questions it joins that box; away from the rest of
// its own, it leaves.
function settle(q) {
  const qs = ed.quiz.questions;
  const i = qs.indexOf(q);
  const prev = qs[i - 1];
  const next = qs[i + 1];
  const pools = ed.quiz.pools || {};
  const sameGroup = (x) => x && x.group && x.group === q.group && x.pool === q.pool;
  // between two of a group's questions: it joins the group
  if (prev && next && prev.group && prev.group === next.group && prev.pool === next.pool) { if (!sameGroup(prev)) intoGroupOf(q, prev); return; }
  if (q.group) {
    if (sameGroup(prev) || sameGroup(next)) return;
    // between two groups of its pool: the one before; away from them all: out of the pool
    const near = [prev, next].find((x) => x && x.group && x.pool === q.pool);
    if (near) intoGroupOf(q, near);
    else if (groupOf(q).length > 1) outOfGroup(q);
    return;
  }
  if (q.pool && (!prev || prev.pool !== q.pool) && (!next || next.pool !== q.pool) && membersOf(q.pool).length > 1) {
    const name = q.pool;
    delete q.pool;
    if (pools[name] > membersOf(name).length) pools[name] = membersOf(name).length;
  } else if (!q.pool && prev && next && prev.pool && prev.pool === next.pool && !prev.group) {
    q.pool = prev.pool;
    q.points = prev.points;
  }
  const s = firstShared(q);
  const users = (id) => qs.filter((x) => firstShared(x) === id).length;
  if (s && !q.pool && (!prev || firstShared(prev) !== s) && (!next || firstShared(next) !== s) && users(s) > 1) dropMaterial(q, s);
  else if (!s && prev && next && firstShared(prev) && firstShared(prev) === firstShared(next)) q.shared = firstShared(prev);
}

// ---------- the boxes ----------
const KINDS = { pool: [ICONS.pool, 'Pool'], material: [ICONS.material, 'Shared material'], group: [ICONS.group, 'Group'] };
const kindLabel = (kind) => h('span', { class: 'qe-group-kind' }, icon(KINDS[kind][0], 18), KINDS[kind][1]);
const numBox = (value, label, attrs, on) => {
  const el = h('input', Object.assign({ class: 'input t-points qe-group-num', type: 'number', value: String(value), 'aria-label': label }, attrs));
  el.addEventListener('input', () => { on(el.value); touch(); });
  return el;
};
// A pool's box: its heading, then its questions, or its groups' boxes (the list the caller fills)
function poolBox(name, list) {
  const members = membersOf(name);
  const cases = grouped(name);
  const units = unitCount(name);
  const nameBox = h('input', { class: 'input qe-group-name', value: name, 'aria-label': 'Pool name', maxlength: '40', spellcheck: 'false', autocomplete: 'off' });
  nameBox.addEventListener('input', () => { nameBox.value = nameBox.value.replace(POOL_NAME, '-'); nameBox.setCustomValidity(''); });
  nameBox.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameBox.blur(); } else if (e.key === 'Escape') { nameBox.value = name; nameBox.blur(); } });
  nameBox.addEventListener('change', () => {
    const to = nameBox.value.replace(/^-+|-+$/g, '');
    if (!to || to === name) { nameBox.value = name; return; }
    if (poolNames().includes(to)) { nameBox.setCustomValidity(`There's already a pool called ${to}.`); nameBox.reportValidity(); nameBox.value = name; return; }
    for (const x of members) x.pool = to;
    const pools = Object.assign({}, ed.quiz.pools);
    if (pools[name] != null) { pools[to] = pools[name]; delete pools[name]; }
    ed.quiz.pools = pools;
    touch();
    ed.rerender();
  });
  const each = Math.min(units, (ed.quiz.pools || {})[name] || 1);
  const count = numBox(each, cases ? 'Groups each student gets' : 'Questions each student gets', { min: '1', max: String(units), step: '1' }, (v) => {
    ed.quiz.pools = Object.assign({}, ed.quiz.pools, { [name]: Math.max(1, Math.min(units, Math.round(Number(v)) || 1)) });
  });
  count.addEventListener('change', () => { count.value = String((ed.quiz.pools || {})[name] || 1); });
  // a pool of groups: each group's points are its questions' (each row says its own)
  const pts = cases ? null : numBox(members[0] ? members[0].points : 1, 'Points for each question in the pool', { min: '0.5', step: '0.5' }, (v) => { for (const x of members) x.points = Number(v); });
  const head = h('div', { class: 'qe-group-head' }, kindLabel('pool'), nameBox, h('span', { class: 'qe-grow' }),
    h('label', { class: 'qe-group-set' }, 'Each student gets', count, cases ? `of ${plural(units, 'group')}` : `of ${members.length}`),
    pts ? h('label', { class: 'qe-group-set' }, pts, 'pt each') : null,
    moreMenu(`More for pool ${name}`, `qe-pool-${name}`, [{ text: 'Break up pool', onclick: () => { breakUp(name); ed.rerender(); } }]));
  if (ed.focusPool === name) { ed.focusPool = null; requestAnimationFrame(() => { nameBox.focus(); nameBox.select(); }); }
  return h('li', { class: `qe-group qe-pool-box${cases ? ' qe-cases' : ''}`, 'data-pool': name, 'aria-label': `Pool ${name}` }, head, list);
}
// A shared material's title, and the material as students read it (a click edits it)
function materialParts(m) {
  const id = m.id;
  const title = h('input', { class: 'input qe-group-name qe-group-title', value: m.title || '', placeholder: `Shared material ${(ed.quiz.shared || []).indexOf(m) + 1}`, 'aria-label': 'Shared material title', maxlength: '120' });
  title.addEventListener('input', () => { m.title = title.value; touch(); });
  const file = h('input', { type: 'file', hidden: true, accept: 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml' });
  file.addEventListener('change', () => { addImage(m, file.files[0]); file.value = ''; }); // the same file can be picked again
  const editing = ed.editMaterial === id || (!(m.text || '').trim() && !m.image);
  let body;
  if (editing) {
    const text = area(null, m.text, (v) => { m.text = v; }, { rows: 5, placeholder: 'The case, passage or code these questions use. Markdown works.', 'aria-label': `${titleOf(m)}: text` });
    const takeImage = (files, e) => { const f = [...(files || [])].find((x) => /^image\//.test(x.type)); if (f) { e.preventDefault(); if (m.image) addInlineImage(text, f); else addImage(m, f); } };
    text.addEventListener('paste', (e) => takeImage(e.clipboardData && e.clipboardData.files, e));
    text.addEventListener('drop', (e) => takeImage(e.dataTransfer && e.dataTransfer.files, e));
    const doneBtn = h('button', { class: 'btn small', type: 'button', text: 'Done', onclick: () => { ed.editMaterial = null; ed.rerender(); } });
    body = h('div', { class: 'qe-group-material qe-stack' }, text,
      m.image ? imageEditor(m, file) : null,
      h('div', { class: 'qe-line' }, m.image ? null : h('button', { class: 'btn small', type: 'button', text: 'Add image', onclick: () => file.click() }), doneBtn), file);
    if (ed.editMaterial === id) requestAnimationFrame(() => { grow(text); if (!(m.text || '').trim()) text.focus(); });
  } else {
    const view = h('button', { class: 'qe-group-material qe-pview prompt', type: 'button', 'aria-label': `Edit ${titleOf(m)}`, onclick: () => { ed.editMaterial = id; ed.rerender(); const t = ed.pane.querySelector(`.qe-group[data-material="${id}"] textarea`); if (t) t.focus(); } });
    const md = window.BQ && window.BQ.md;
    if (m.image) view.append(h('img', { class: 'qe-group-img', src: assetSrc(m.image), alt: m.imageAlt || '' }));
    view.append(md ? md.render(m.text || '', { lang: ed.quiz.language, assetUrl: assetSrc }) : m.text || '');
    colorIn(view);
    body = view;
  }
  return { title, body };
}
// Shared material's box: its heading, the material, its questions
function materialBox(id, list) {
  const m = materialOf(id);
  if (!m) return h('li', { class: 'qe-group' }, list);
  const users = ed.quiz.questions.filter((x) => firstShared(x) === id).length;
  const { title, body } = materialParts(m);
  // its questions as a group of a pool, which picks whole groups (one in a pool of single questions can't be)
  const pools = poolNames().filter(grouped);
  const loose = caseOf(id).length;
  const head = h('div', { class: 'qe-group-head' }, kindLabel('material'), title, h('span', { class: 'qe-grow' }),
    h('span', { class: 'qe-group-count', text: plural(users, 'question') }),
    moreMenu(`More for ${titleOf(m)}`, `qe-material-${id}`, [
      ...(loose ? pools.map((p) => ({ text: `Add as a group to pool ${p}`, onclick: () => addCase(id, p) })) : []),
      loose ? { text: 'New pool of groups', onclick: () => addCase(id, null) } : null,
      { text: 'Remove from quiz', danger: true, onclick: () => removeMaterial(m) },
    ].filter(Boolean)));
  return h('li', { class: 'qe-group qe-material-box', 'data-material': id, 'aria-label': titleOf(m) }, head, body, list);
}
// A group's box, in its pool's: the shared material its questions use (its title heads the box), then
// its questions
function groupBox(pool, group, list) {
  const members = groupOf({ pool, group });
  const m = materialOf(firstShared(members[0]));
  const parts = m ? materialParts(m) : null;
  const set = (id) => { for (const x of members) { if (id) x.shared = id; else dropMaterial(x, m.id); } touch(); ed.rerender(); };
  const items = [
    ...(m ? [{ text: `Stop using ${titleOf(m)}`, onclick: () => set(null) }]
      : [...(ed.quiz.shared || []).map((x) => ({ text: `Use ${titleOf(x)}`, onclick: () => set(x.id) })),
        { text: 'New shared material', onclick: () => { ed.editMaterial = addMaterial(); set(ed.editMaterial); } }]),
    { text: 'Copy group', onclick: () => copyGroup(pool, group) },
    { text: `Take out of pool ${pool}`, onclick: () => takeOutGroup(pool, group) },
  ];
  const label = groupTitle(pool, group);
  const head = h('div', { class: 'qe-group-head' }, kindLabel('group'), parts ? parts.title : null, h('span', { class: 'qe-grow' }),
    h('span', { class: 'qe-group-count', text: `${plural(members.length, 'question')}, ${plural(groupPoints(members), 'point')}` }),
    moreMenu(`More for group ${label}`, `qe-group-${pool}-${group}`, items));
  return h('li', { class: 'qe-group qe-group-box', 'data-group': group, 'data-material': m ? m.id : null, 'aria-label': `Group ${label}` }, head, parts ? parts.body : null, list);
}

// On a row: the other materials a question uses (its box shows the first)
function rowNote(q) {
  const ids = [].concat(q.shared || []);
  const rest = ids.slice(1).map(materialOf).filter(Boolean);
  if (!rest.length) return null;
  return h('span', { class: 'qe-row-note', text: `Also uses ${rest.map(titleOf).join(', ')}` });
}

export { crossEdge, firstShared, groupBox, groupOf, groupPoints, groupTitle, materialBox, menuItems, poolBox, rowNote, settle };
