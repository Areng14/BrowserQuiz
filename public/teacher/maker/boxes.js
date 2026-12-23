// The boxes in the question list (what they do is in groups.js). Only one of them is ever drawn as a box, so
// they don't stack up inside each other: a pool of questions is a soft panel, and a pool of groups is its
// sentence ("Each student gets 2 of these 4 groups") over a panel for each group. A group is headed by its
// shared material's title, or by its own name when it has none, and its material reads as text above its
// questions. Shared material in the main list is a panel the same way, with the questions that use it.
// Each of them is a place to drop a dragged question (data-drop, pane.js).

import { ICONS, h, icon, plural } from '../dash/core.js';
import { moreMenu } from '../dash/cells.js';
import { ed } from './state.js';
import { grow } from './editing.js';
import { area, touch } from './core.js';
import { addImage, addInlineImage, assetSrc, imageEditor } from './choices.js';
import { colorIn } from './colors.js';
import {
  NAME, addCase, addGroupMaterial, breakUp, caseOf, copyGroup, firstShared, groupPoints, hasGroups, materialOf, membersOf, membersOfGroup, ownMaterials,
  groupTitle, emptyGroupsOf, newEmptyGroup, offPick, picksOf, poolNames, removeEmptyGroup, removeEmptyPool, removeGroupMaterial, removeMaterial, rename, takeOutGroup, titleOf, ungroup,
} from './groups.js';

const numBox = (value, label, attrs, on) => {
  const el = h('input', Object.assign({ class: 'input t-points qe-group-num', type: 'number', value: String(value), 'aria-label': label }, attrs));
  el.addEventListener('input', () => { on(el.value); touch(); });
  return el;
};
// A pool's or a group's name, as quiz.json has it: letters, digits, - and _ (a space becomes -)
function nameBox(kind, name, label) {
  const box = h('input', { class: 'input qe-group-name', value: name, 'aria-label': label, maxlength: '40', spellcheck: 'false', autocomplete: 'off' });
  box.addEventListener('input', () => { box.value = box.value.replace(NAME, '-'); box.setCustomValidity(''); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); box.blur(); } else if (e.key === 'Escape') { box.value = name; box.blur(); } });
  box.addEventListener('change', () => {
    const to = box.value.replace(/^-+|-+$/g, '');
    const why = rename(kind, name, to);
    if (why) { box.setCustomValidity(why); box.reportValidity(); }
    if (why || !to || to === name) { box.value = name; return; }
    ed.rerender();
  });
  if (ed.focusName === `${kind}:${name}`) { ed.focusName = null; requestAnimationFrame(() => { box.focus(); box.select(); }); }
  return box;
}

// Rename, for a pool or a group whose name isn't on the page
async function renameBox(kind, name) {
  const to = await window.BQAsk.ask({ title: `Rename ${kind}`, label: 'Name', value: name, ok: 'Rename', max: 40 });
  if (to == null) return;
  const why = rename(kind, name, to.trim().replace(NAME, '-').replace(/^-+|-+$/g, ''));
  if (why) await window.BQAsk.notice({ title: "Couldn't rename it", text: why });
  ed.rerender();
}

// ---------- a pool ----------
// Its box: the heading, then its picks (the list the caller fills; poolEnd adds its empty groups and New group)
function poolBox(name, list) {
  const members = membersOf(name);
  const mixed = hasGroups(name);
  const picks = picksOf(name);
  const units = picks.length;
  const allGroups = picks.every((p) => p.group);
  const each = Math.min(units, (ed.quiz.pools || {})[name] || 1);
  const count = numBox(each, !mixed ? 'Questions each student gets' : allGroups ? 'Groups each student gets' : 'Picks each student gets', { min: '1', max: String(units), step: '1' }, (v) => {
    ed.quiz.pools = Object.assign({}, ed.quiz.pools, { [name]: Math.max(1, Math.min(units, Math.round(Number(v)) || 1)) });
  });
  count.addEventListener('change', () => { count.value = String((ed.quiz.pools || {})[name] || 1); });
  // a pool of questions only: one number for their points. With groups, each row says its own.
  const pts = mixed ? null : numBox(members[0] ? members[0].points : 1, 'Points for each question in the pool', { min: '0.5', step: '0.5' }, (v) => { for (const x of members) x.points = Number(v); });
  const off = offPick(name);
  const head = h('div', { class: 'qe-group-head' }, icon(ICONS.pool, 18),
    h('label', { class: 'qe-group-set' }, 'Each student gets', count, allGroups && mixed ? `of these ${plural(units, 'group')}` : `of these ${units}`),
    pts ? h('label', { class: 'qe-group-set' }, pts, 'pt each') : null,
    h('span', { class: 'qe-grow' }),
    moreMenu(`More for pool ${name}`, `qe-pool-${name}`, [{ text: 'New group', onclick: () => newEmptyGroup(name) }, { text: 'Rename pool', onclick: () => renameBox('pool', name) }, { text: 'Break up pool', onclick: () => breakUp(name) }]));
  return h('li', { class: `qe-group qe-pool-box${mixed ? ' qe-cases' : ''}`, 'data-pool': name, 'data-drop': 'pool', 'aria-label': `Pool ${name}` },
    head, off ? h('p', { class: 'qe-group-warn', text: off }) : null, list);
}
// A new pool with no questions yet (New pool in the Add menu): a place to drop them, at the end of the list
function emptyPoolBox(name) {
  const count = numBox(1, 'Questions each student gets', { min: '1', max: '1', step: '1', disabled: true }, () => {});
  const head = h('div', { class: 'qe-group-head' }, icon(ICONS.pool, 18), nameBox('pool', name, 'Pool name'), h('span', { class: 'qe-grow' }),
    h('label', { class: 'qe-group-set' }, 'Each student gets', count, 'of 0'),
    moreMenu(`More for pool ${name}`, `qe-pool-${name}`, [{ text: 'Remove pool', danger: true, onclick: () => removeEmptyPool(name) }]));
  return h('li', { class: 'qe-group qe-pool-box qe-pool-empty', 'data-pool': name, 'data-drop': 'pool', 'aria-label': `Pool ${name}` },
    head, emptyGroupsOf(name).length ? null : emptyHint(), h('ol', { class: 'qe-group-list' }));
}
// A new shared material with no questions yet (Shared material in the Add menu)
function emptyMaterialBox(id) {
  const list = h('ol', { class: 'qe-group-list' });
  const box = materialBox(id, list);
  box.insertBefore(emptyHint(), list);
  return box;
}
const emptyHint = () => h('p', { class: 'qe-group-hint' }, h('span', { class: 'qe-wide', text: 'Drag questions here' }), h('span', { class: 'qe-narrow-only', text: 'No questions yet' }));
// The end of a pool's box: its empty groups (in its list) and the New group slot (click, or drop a question on it)
function poolEnd(name, box) {
  const list = box.querySelector(':scope > .qe-group-list');
  for (const g of ed.emptyGroups || []) if (g.pool === name) list.append(emptyGroupBox(name, g.group));
  box.append(h('button', { class: 'qe-new-group', type: 'button', 'data-pool': name, 'data-drop': 'new', onclick: () => newEmptyGroup(name) }, icon(ICONS.plus, 16), 'New group'));
}

// ---------- a group ----------
function groupBox(pool, group, list) {
  const members = membersOfGroup(pool, group);
  const m = materialOf(firstShared(members[0]));
  const { title, body } = m ? materialParts(m) : { title: nameBox('group', group, 'Group name'), body: null };
  const items = [
    m ? { text: 'Rename group', onclick: () => renameBox('group', group) } : null,
    m ? { text: 'Remove shared material', danger: true, onclick: () => dropGroupMaterial(pool, group, m) } : { text: 'Add shared material', onclick: () => addGroupMaterial(pool, group) },
    { text: 'Copy group', onclick: () => copyGroup(pool, group) },
    { text: 'Ungroup', onclick: () => ungroup(pool, group) },
    { text: 'Take out of the pool', onclick: () => takeOutGroup(pool, group) },
  ];
  const name = groupTitle(pool, group);
  const head = h('div', { class: 'qe-group-head' }, title, h('span', { class: 'qe-grow' }),
    h('span', { class: 'qe-group-count', text: `${plural(members.length, 'question')}, ${plural(groupPoints(members), 'point')}` }),
    moreMenu(`More for group ${name}`, `qe-group-${pool}-${group}`, items));
  return h('li', Object.assign({ class: 'qe-group qe-group-box', 'data-pool': pool, 'data-group': group, 'data-drop': 'group', 'aria-label': `Group ${name}` }, m ? { 'data-material': m.id } : {}),
    head, body, list);
}
// Material written for the group goes with it; material other questions use too stays for them
async function dropGroupMaterial(pool, group, m) {
  const others = ed.quiz.questions.filter((x) => [].concat(x.shared || []).includes(m.id)).length > membersOfGroup(pool, group).length;
  if (!others && ((m.text || '').trim() || m.image) && !(await window.BQAsk.confirm({ title: `Remove ${titleOf(m)}?`, text: "The group's questions stay, without it.", ok: 'Remove', danger: true }))) return;
  removeGroupMaterial(pool, group);
}
// A group with no questions yet: a place to drop them
function emptyGroupBox(pool, group) {
  const head = h('div', { class: 'qe-group-head' }, nameBox('group', group, 'Group name'), h('span', { class: 'qe-grow' }),
    moreMenu(`More for group ${group}`, `qe-group-${pool}-${group}`, [{ text: 'Remove group', danger: true, onclick: () => removeEmptyGroup(group) }]));
  return h('li', { class: 'qe-group qe-group-box qe-group-empty', 'data-pool': pool, 'data-group': group, 'data-drop': 'group', 'aria-label': `Group ${group}` },
    head, emptyHint());
}

// ---------- shared material ----------
// Its title, and the material as students read it (a click edits it)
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
    const view = h('button', { class: 'qe-group-material qe-pview prompt', type: 'button', 'aria-label': `Edit ${titleOf(m)}`, onclick: () => { ed.editMaterial = id; ed.rerender(); const t = ed.pane.querySelector(`[data-material="${id}"] textarea`); if (t) t.focus(); } });
    const md = window.BQ && window.BQ.md;
    if (m.image) view.append(h('img', { class: 'qe-group-img', src: assetSrc(m.image), alt: m.imageAlt || '' }));
    view.append(md ? md.render(m.text || '', { lang: ed.quiz.language, assetUrl: assetSrc }) : m.text || '');
    colorIn(view);
    body = view;
  }
  return { title, body };
}
// Shared material's box: its heading, the material, its questions. In a pool (pool: its name) it holds
// questions of the pool that are on their own (groups.js ownMaterials).
function materialBox(id, list, pool) {
  const m = materialOf(id);
  if (!m) return h('li', { class: 'qe-group' }, list);
  const count = ed.quiz.questions.filter((x) => firstShared(x) === id && (pool ? x.pool === pool && !x.group : !x.pool || !ownMaterials(x.pool))).length;
  const { title, body } = materialParts(m);
  // its questions as a group of a pool
  const loose = !pool && caseOf(id).length;
  const head = h('div', { class: 'qe-group-head' }, title, h('span', { class: 'qe-grow' }),
    h('span', { class: 'qe-group-count', text: plural(count, 'question') }),
    moreMenu(`More for ${titleOf(m)}`, `qe-material-${id}`, [
      ...(loose ? poolNames().map((p) => ({ text: `Add as a group to pool ${p}`, onclick: () => addCase(id, p) })) : []),
      loose ? { text: 'Add as a group to a new pool', onclick: () => addCase(id, null) } : null,
      { text: 'Remove from quiz', danger: true, onclick: () => removeMaterial(m) },
    ].filter(Boolean)));
  return h('li', Object.assign({ class: 'qe-group qe-material-box', 'data-material': id, 'data-drop': pool ? 'pool-material' : 'material', 'aria-label': titleOf(m) }, pool ? { 'data-pool': pool } : {}), head, body, list);
}

// On a row: the other materials a question uses (its box shows the first)
function rowNote(q) {
  const ids = [].concat(q.shared || []);
  const rest = ids.slice(1).map(materialOf).filter(Boolean);
  if (!rest.length) return null;
  return h('span', { class: 'qe-row-note', text: `Also uses ${rest.map(titleOf).join(', ')}` });
}

export { emptyMaterialBox, emptyPoolBox, groupBox, materialBox, poolBox, poolEnd, rowNote };
