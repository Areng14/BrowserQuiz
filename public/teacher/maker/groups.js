// Question pools, groups and shared material: what moving a question in and out of their boxes does to the
// quiz. A pool gives each student some of its picks, at random: a pick is a question on its own, or a whole
// group (questions with the same "group", next to each other). A pool can have both, and every pick in it
// needs as many questions and as many points (server: pools.js). Shared material shows in a box with the
// questions that use it, and a group can have its own. The quiz.json is unchanged: questions keep "pool",
// "group" and "shared", and "pools" says how many picks each student gets. The boxes are drawn in boxes.js.

import { plural } from '../dash/core.js';
import { ed } from './state.js';
import { touch } from './core.js';

const NAME = /[^A-Za-z0-9_-]/g; // what a pool's or a group's name can't have (quizfile.js QID)
const qs = () => ed.quiz.questions;
const firstShared = (q) => [].concat(q.shared || [])[0] || null;
const materialOf = (id) => (ed.quiz.shared || []).find((m) => m.id === id);
const titleOf = (m) => (m.title || '').trim() || `Shared material ${(ed.quiz.shared || []).indexOf(m) + 1}`;
const membersOf = (pool) => qs().filter((x) => x.pool === pool);
// A new pool (New pool in the Add menu) has no questions until one goes in: the editor keeps it here
// (ed.emptyPools: names), shows it at the end of the list, and doesn't save it.
const emptyPools = () => { ed.emptyPools = (ed.emptyPools || []).filter((p) => !qs().some((x) => x.pool === p)); return ed.emptyPools; };
const poolNames = () => { const used = [...new Set(qs().map((x) => x.pool).filter(Boolean))]; return [...used, ...emptyPools().filter((p) => !used.includes(p))]; };
const users = (id) => qs().filter((x) => [].concat(x.shared || []).includes(id)).length;
const round = (x) => Math.round(x * 100) / 100;
const groupPoints = (list) => round(list.reduce((t, x) => t + (Number(x.points) || 0), 0));
// a pool with groups picks its groups and its questions on their own alike; one with none is a pool of questions
const hasGroups = (pool) => membersOf(pool).some((x) => x.group);
// A pool's box sits in its material's box when all its questions use the same one (or none do). Otherwise,
// and in a pool with groups, each question on its own shows its material in a box inside the pool's.
const ownMaterials = (pool) => hasGroups(pool) || new Set(membersOf(pool).map(firstShared)).size > 1;
const groupOf = (q) => (q.group ? qs().filter((x) => x.pool === q.pool && x.group === q.group) : [q]);
const membersOfGroup = (pool, group) => qs().filter((x) => x.pool === pool && x.group === group);

// ---------- empty groups ----------
// A group is its questions, so a new one has none until a question goes in: the editor keeps it here
// (ed.emptyGroups: [{ pool, group }]) and doesn't save it.
const empties = () => { ed.emptyGroups = (ed.emptyGroups || []).filter((g) => (membersOf(g.pool).length || emptyPools().includes(g.pool)) && !membersOfGroup(g.pool, g.group).length); return ed.emptyGroups; };
const emptyGroupsOf = (pool) => empties().filter((g) => g.pool === pool).map((g) => g.group);
const keepEmpty = (pool, group) => { if (!empties().some((g) => g.group === group)) ed.emptyGroups.push({ pool, group }); };
const dropEmpty = (group) => { ed.emptyGroups = empties().filter((g) => g.group !== group); };
// every group of a pool, in order: those with questions, then the empty ones
const groupsOf = (pool) => [...new Set(membersOf(pool).map((x) => x.group).filter(Boolean)), ...emptyGroupsOf(pool)];
const groupNames = () => new Set([...qs().map((x) => x.group).filter(Boolean), ...empties().map((g) => g.group)]);
// a new group's name: G1, G2, ... (or `like` when it's free)
function newGroupName(like) {
  const used = groupNames();
  if (like && !used.has(like)) return like;
  let n = 1;
  while (used.has(`G${n}`)) n++;
  return `G${n}`;
}
function newPoolName() {
  const used = new Set(poolNames());
  return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((c) => !used.has(c)) || `P${used.size + 1}`;
}

// ---------- a pool's picks, and whether they're fair ----------
// A pool's picks in quiz order (as pools.js unitsOf): [{ group, list }], group null for a question on its own
function picksOf(pool) {
  const out = [];
  let last = null;
  for (const x of qs()) {
    if (x.pool !== pool) continue;
    if (x.group && last && last.group === x.group) last.list.push(x);
    else out.push(last = { group: x.group || null, list: [x] });
  }
  return out;
}
// What a group is called on the page: its shared material's title, which heads it, or its own name
const groupTitle = (pool, group) => { const first = membersOfGroup(pool, group)[0]; const m = first && materialOf(firstShared(first)); return (m && (m.title || '').trim()) || group; };
const pickName = (p) => (p.group ? groupTitle(p.list[0].pool, p.group) : `question ${qs().indexOf(p.list[0]) + 1}`);
const upper = (s) => s[0].toUpperCase() + s.slice(1);
// the value most picks have (the first's on a tie), and the first pick with it
function usual(picks, of) {
  const tally = new Map();
  for (const p of picks) tally.set(of(p), (tally.get(of(p)) || 0) + 1);
  let best = of(picks[0]);
  for (const [v, n] of tally) if (n > tally.get(best)) best = v;
  return picks.find((p) => of(p) === best);
}
// What's unfair in a pool, in a sentence that names the pick that's off: null when every pick has as many
// questions and points as the rest
function offPick(pool) {
  const picks = picksOf(pool);
  if (picks.length < 2) return null;
  const size = usual(picks, (p) => p.list.length);
  const off = picks.find((p) => p.list.length !== size.list.length);
  const has = (p) => (p.group ? `has ${plural(p.list.length, 'question')}` : 'is on its own');
  if (off) return `${upper(pickName(off))} ${has(off)} and ${pickName(size)} ${size.group && off.group ? `has ${size.list.length}` : has(size)}. Every pick needs the same number of questions.`;
  const worth = usual(picks, (p) => groupPoints(p.list));
  const bad = picks.find((p) => groupPoints(p.list) !== groupPoints(worth.list));
  if (bad) return `${upper(pickName(bad))} is worth ${plural(groupPoints(bad.list), 'point')} and ${pickName(worth)} ${groupPoints(worth.list)}. Every pick needs the same points.`;
  return null;
}
// For Save: the first pool that isn't fair
function poolProblem() {
  for (const name of poolNames()) { const text = offPick(name); if (text) return { pool: name, text }; }
  return null;
}

// ---------- moving a question ----------
// Takes the question at `from` out and puts it at `to` (an index once it's out), keeping sections right:
// it joins the section of the question before it.
function relocate(from, to) {
  const list = qs();
  if (ed.quiz.sections.some((d) => d.at === from + 1)) ed.quiz.sections = ed.quiz.sections.filter((d) => d.at !== from); // its section had only it
  for (const d of ed.quiz.sections) if (d.at > from) d.at--;
  const q = list.splice(from, 1)[0];
  for (const d of ed.quiz.sections) if (d.at >= to && d.at > 0) d.at++; // (the first section takes in what lands on top of it)
  list.splice(to, 0, q);
  ed.quiz.sections = ed.quiz.sections.filter((d) => d.at < list.length);
}
// q goes just before or after x. After it, it's in x's section: when it was already there and started the next
// one, that section starts at the question after it, or goes when it had only that one.
function placeBy(q, x, after) {
  if (q === x) return;
  const from = qs().indexOf(q);
  let to = qs().indexOf(x) + (after ? 1 : 0);
  if (from < to) to--;
  if (to !== from) { relocate(from, to); return; }
  const sec = after && ed.quiz.sections.find((d) => d.at === from);
  if (!sec) return;
  if (from + 1 < qs().length && !ed.quiz.sections.some((d) => d.at === from + 1)) sec.at++;
  else ed.quiz.sections = ed.quiz.sections.filter((d) => d !== sec);
}
// q goes after the last of `list` (the others), or stays put when there are none
const placeAfterLast = (q, list) => { const rest = list.filter((x) => x !== q); if (rest.length) placeBy(q, rest[rest.length - 1], true); };
// Moves questions (in order) after the last of the others that share their key: a pool's, or a material's
function gather(list, keyOf) {
  const key = keyOf(list[0]);
  if (!key) return;
  for (const q of list) {
    let last = -1;
    qs().forEach((x, k) => { if (x !== q && keyOf(x) === key && (!list.includes(x) || list.indexOf(x) < list.indexOf(q))) last = k; });
    if (last < 0) continue;
    const from = qs().indexOf(q);
    relocate(from, from < last ? last : last + 1);
  }
}
function dropMaterial(x, id) {
  const list = [].concat(x.shared || []).filter((y) => y !== id);
  if (!list.length) delete x.shared; else x.shared = list.length === 1 ? list[0] : list;
}
// q takes the shared material of `from` (a question of the group it joins)
const shareOf = (q, from) => { const ids = [].concat(from.shared || []); if (ids.length) q.shared = ids.length === 1 ? ids[0] : ids.slice(); else delete q.shared; };
// q goes into the box of material `id` (none: no box), leaving the box it was in when others are in it
function adoptMaterial(q, id) {
  const s = firstShared(q);
  if (s === id) return;
  if (s && users(s) > 1) dropMaterial(q, s);
  if (id) { const rest = [].concat(q.shared || []).filter((x) => x !== id); q.shared = rest.length ? [id, ...rest].slice(0, 3) : id; }
}
// how many a pool gives each student, kept to what it has
function clampPool(name) {
  const pools = ed.quiz.pools || {};
  const n = picksOf(name).length;
  if (!n) delete pools[name];
  else if (pools[name] > n) pools[name] = n;
}
const openPool = (name) => { ed.quiz.pools = Object.assign({}, ed.quiz.pools); if (ed.quiz.pools[name] == null) ed.quiz.pools[name] = 1; };
// q leaves its group (not its pool), without the shared material it had from the group. keep: a group left
// with no questions stays, empty, for more to go in.
function leaveGroup(q, keep) {
  if (!q.group) return;
  const others = groupOf(q).filter((x) => x !== q);
  for (const id of new Set(others.flatMap((x) => [].concat(x.shared || [])))) dropMaterial(q, id);
  if (!others.length && keep && membersOf(q.pool).length > 1) keepEmpty(q.pool, q.group);
  delete q.group;
}
function outOfPool(q, keep) {
  const name = q.pool;
  if (!name) return;
  leaveGroup(q, keep);
  delete q.pool;
  clampPool(name);
}
// q joins a group (one with questions, or an empty one), at no particular place yet
function intoGroup(q, pool, group, keep) {
  if (q.pool === pool && q.group === group) return;
  const was = q.pool;
  const members = membersOfGroup(pool, group).filter((x) => x !== q);
  leaveGroup(q, keep);
  if (members.length) shareOf(q, members[0]);
  else adoptMaterial(q, null); // a new group: the question's own material, if only it uses that, becomes the group's
  q.pool = pool;
  q.group = group;
  dropEmpty(group);
  openPool(pool);
  if (was && was !== pool) clampPool(was);
}
// q joins a pool on its own (no group), at no particular place yet. In a pool of questions only it takes
// their points, and their material when the pool sits in that material's box; otherwise it keeps its own.
function intoPool(q, pool, keep) {
  const was = q.pool;
  leaveGroup(q, keep);
  const like = membersOf(pool).find((x) => x !== q);
  const own = ownMaterials(pool);
  q.pool = pool;
  if (like && !hasGroups(pool)) q.points = like.points;
  if (like && !own) shareOf(q, like);
  else { const s = firstShared(q); if (s && !membersOf(pool).some((x) => x !== q && !x.group && firstShared(x) === s)) adoptMaterial(q, null); }
  openPool(pool);
  if (was && was !== pool) clampPool(was);
}
const done = (q) => { touch(q); ed.sel = qs().indexOf(q); };

// ---------- the places a question can go, by dragging or from its ⋯ ----------
// Dropped on x's row: into the box x is in, before or after it
function dropNear(q, x, after) {
  if (q === x) return;
  if (x.group) intoGroup(q, x.pool, x.group, true);
  else if (x.pool) { const own = ownMaterials(x.pool); intoPool(q, x.pool, true); if (own) adoptMaterial(q, firstShared(x)); } // a material's box in the pool
  else { outOfPool(q, true); adoptMaterial(q, firstShared(x)); }
  placeBy(q, x, after);
  done(q);
}
// q goes after the last of `list`; with none (a new pool's first question), to the end of the quiz, where
// the new pool's box is
const placeLast = (q, list) => { if (list.some((x) => x !== q)) placeAfterLast(q, list); else relocate(qs().indexOf(q), qs().length - 1); };
// into a group, at its end (an empty group's question goes at the end of its pool)
function toGroup(q, pool, group) {
  const members = membersOfGroup(pool, group).filter((x) => x !== q);
  const others = membersOf(pool).filter((x) => x !== q);
  intoGroup(q, pool, group, true);
  placeLast(q, members.length ? members : others);
  done(q);
}
// into a pool on its own, at the pool's end
function toPool(q, pool) {
  const others = membersOf(pool).filter((x) => x !== q);
  intoPool(q, pool, true);
  placeLast(q, others);
  done(q);
}
// a new group in a pool, with q in it
function toNewGroup(q, pool) { toGroup(q, pool, newGroupName()); }
// out of its pool, after the pool's last question
function toMain(q) {
  const name = q.pool;
  const rest = membersOf(name).filter((x) => x !== q);
  outOfPool(q, true);
  placeAfterLast(q, rest);
  done(q);
}
// out of its group, still in the pool: after the group's last question, so the group stays in one piece
function outOfGroup(q) {
  const rest = groupOf(q).filter((x) => x !== q);
  leaveGroup(q, true);
  placeAfterLast(q, rest);
  done(q);
}
// into a shared material's box in the main list
function toMaterial(q, id) {
  const others = qs().filter((x) => x !== q && !x.pool && firstShared(x) === id);
  outOfPool(q, true);
  adoptMaterial(q, id);
  placeLast(q, others);
  done(q);
}
// into a material's box in a pool with groups: on its own in the pool, with that material
function toPoolMaterial(q, pool, id) {
  intoPool(q, pool, true);
  adoptMaterial(q, id);
  placeAfterLast(q, membersOf(pool).filter((x) => !x.group && firstShared(x) === id));
  done(q);
}
// New pool in the Add menu: an empty pool at the end of the list, its name ready to type
function newEmptyPool() {
  const name = newPoolName();
  emptyPools().push(name);
  ed.focusName = `pool:${name}`;
  ed.rerender();
}
function removeEmptyPool(name) { ed.emptyPools = emptyPools().filter((p) => p !== name); ed.rerender(); }
function newPool(q) {
  const name = newPoolName();
  outOfPool(q, true);
  q.pool = name;
  openPool(name);
  ed.focusName = `pool:${name}`;
  done(q);
}

// ---------- groups ----------
function newEmptyGroup(pool) {
  const group = newGroupName();
  empties().push({ pool, group });
  ed.focusName = `group:${group}`;
  touch();
  ed.rerender();
}
function removeEmptyGroup(group) { dropEmpty(group); touch(); ed.rerender(); }
// A new name for a group (or a pool): letters, digits, - and _, not already used. The reason when it can't be.
function rename(kind, from, to) {
  if (!to || to === from) return null;
  if (kind === 'pool') {
    if (poolNames().includes(to)) return `There's already a pool called ${to}.`;
    const groups = empties(); // before its questions move, while they still say which pool they're in
    ed.emptyPools = emptyPools().map((p) => (p === from ? to : p));
    for (const x of membersOf(from)) x.pool = to;
    for (const g of groups) if (g.pool === from) g.pool = to;
    const pools = Object.assign({}, ed.quiz.pools);
    if (pools[from] != null) { pools[to] = pools[from]; delete pools[from]; }
    ed.quiz.pools = pools;
  } else {
    if (groupNames().has(to)) return `There's already a group called ${to}.`;
    for (const x of qs()) if (x.group === from) x.group = to;
    for (const g of empties()) if (g.group === from) g.group = to;
  }
  touch();
  return null;
}
// A group's shared material: a new one for all its questions, or none
function addMaterial() {
  ed.quiz.shared = ed.quiz.shared || [];
  let n = ed.quiz.shared.length + 1;
  while (ed.quiz.shared.some((m) => m.id === `s${n}`)) n++;
  ed.quiz.shared.push({ id: `s${n}`, title: '', text: '' });
  return `s${n}`;
}
// Shared material in the Add menu: a new material with no questions yet, at the end of the list and open to
// write in. The editor keeps it here (ed.emptyMaterials: ids) until a question uses it; unused, it isn't saved.
const emptyMaterials = () => { ed.emptyMaterials = (ed.emptyMaterials || []).filter((id) => materialOf(id) && !users(id)); return ed.emptyMaterials; };
function newEmptyMaterial() {
  const id = addMaterial();
  emptyMaterials().push(id);
  ed.editMaterial = id;
  ed.rerender();
}
function addGroupMaterial(pool, group) {
  const id = addMaterial();
  for (const x of membersOfGroup(pool, group)) { const rest = [].concat(x.shared || []); x.shared = rest.length ? [id, ...rest].slice(0, 3) : id; }
  ed.editMaterial = id;
  touch();
  ed.rerender();
}
function removeGroupMaterial(pool, group) {
  const members = membersOfGroup(pool, group);
  const id = firstShared(members[0]);
  for (const x of members) dropMaterial(x, id);
  touch();
  ed.rerender();
}
// A copy of a group, right after it: its questions (new ids) and its shared material
function copyGroup(pool, group) {
  const list = membersOfGroup(pool, group);
  const all = qs();
  const m = materialOf(firstShared(list[0]));
  let copy = null;
  if (m) {
    let n = ed.quiz.shared.length + 1;
    while (ed.quiz.shared.some((x) => x.id === `s${n}`)) n++;
    copy = Object.assign(JSON.parse(JSON.stringify(m)), { id: `s${n}`, title: m.title ? `${m.title} (copy)` : '' });
    ed.quiz.shared.push(copy);
  }
  const name = newGroupName(`${group}-copy`);
  const at = all.indexOf(list[list.length - 1]) + 1;
  let n = all.length + 1;
  const fresh = list.map((x) => {
    const y = JSON.parse(JSON.stringify(x));
    while (all.some((z) => z.id === `q${n}`)) n++;
    y.id = `q${n++}`;
    y.group = name;
    if (copy) { const ids = [].concat(y.shared).map((s) => (s === m.id ? copy.id : s)); y.shared = ids.length === 1 ? ids[0] : ids; }
    return y;
  });
  for (const d of ed.quiz.sections) if (d.at >= at) d.at += fresh.length;
  all.splice(at, 0, ...fresh);
  touch();
  ed.rerender();
}
// Its questions stay in the pool, each on its own
function ungroup(pool, group) {
  for (const x of membersOfGroup(pool, group)) delete x.group;
  touch();
  ed.rerender();
}
// Its questions go back to the main list, after the pool's last question (they keep their shared material)
function takeOutGroup(pool, group) {
  const list = membersOfGroup(pool, group);
  const rest = membersOf(pool).filter((x) => !list.includes(x));
  for (const x of list) { delete x.pool; delete x.group; }
  clampPool(pool);
  if (rest.length) for (const x of list.slice().reverse()) placeBy(x, rest[rest.length - 1], true);
  touch();
  ed.rerender();
}
function breakUp(name) {
  for (const x of membersOf(name)) { delete x.pool; delete x.group; }
  if (ed.quiz.pools) delete ed.quiz.pools[name];
  touch();
  ed.rerender();
}
// A new pool of these questions (Make a pool, pick.js), where the first of them is. Each keeps its shared material;
// one that was in a pool or a group leaves it. each: how many a student gets. points: for all of them, or null when
// they're worth the same already. Returns its name: a pool that's all in the new one gives it its own.
function makePool(list, each, points) {
  const first = list[0];
  const was = [...new Set(list.map((x) => x.pool).filter(Boolean))];
  const old = first.pool;
  for (const x of list) { delete x.pool; delete x.group; if (points != null) x.points = points; }
  empties(); // forgets the empty groups of a pool that's gone
  const name = was.find((p) => !membersOf(p).length) || newPoolName();
  for (const p of was) clampPool(p);
  // the first one goes after what's left of the pool it was in, which stays in one piece
  const rest = old ? membersOf(old) : [];
  if (rest.length && qs().indexOf(rest[rest.length - 1]) > qs().indexOf(first)) placeBy(first, rest[rest.length - 1], true);
  for (const x of list) x.pool = name;
  // and, in a pool of different materials, after the questions left in its material's box
  if (ownMaterials(name) && firstShared(first)) {
    let i = qs().indexOf(first);
    const next = () => { const x = qs()[i + 1]; return x && !ed.quiz.sections.some((d) => d.at === i + 1) && (list.includes(x) || (!x.pool && firstShared(x) === firstShared(first))); };
    while (next()) i++;
    placeBy(first, qs()[i], true);
  }
  for (let k = 1; k < list.length; k++) placeBy(list[k], list[k - 1], true);
  ed.quiz.pools = Object.assign({}, ed.quiz.pools, { [name]: each });
  for (const x of list) touch(x);
  return name;
}
// The questions in a shared material's box become a group: of a pool there is, or of a new one
const caseOf = (id) => qs().filter((x) => !x.pool && firstShared(x) === id);
function addCase(id, pool) {
  const list = caseOf(id);
  if (!list.length) return;
  const name = pool || newPoolName();
  const group = newGroupName(id);
  for (const x of list) { x.pool = name; x.group = group; }
  openPool(name);
  if (pool) gather(list, (x) => x.pool || null);
  else ed.focusName = `pool:${name}`;
  touch();
  ed.rerender();
}

// ---------- shared material from a question's ⋯ ----------
// what a question's material goes with: its group, a pool sitting in a material's box, or the question alone
const withPool = (q) => (q.group ? groupOf(q) : q.pool && !ownMaterials(q.pool) ? membersOf(q.pool) : [q]);
function useMaterial(q, id) {
  const group = withPool(q);
  const first = ![].concat(q.shared || []).length;
  for (const x of group) { const list = [].concat(x.shared || []); x.shared = list.length ? [...new Set([...list, id])] : id; }
  if (first && !q.group && !(q.pool && ownMaterials(q.pool))) gather(group, firstShared); // groups, and questions in a pool's own boxes, stay where they are
  done(q);
}
function newMaterial(q) {
  ed.editMaterial = addMaterial();
  useMaterial(q, ed.editMaterial);
}
function stopMaterial(q, id) {
  for (const x of withPool(q)) dropMaterial(x, id);
  done(q);
}
async function removeMaterial(m) {
  const list = qs().filter((x) => [].concat(x.shared || []).includes(m.id));
  if (!(await window.BQAsk.confirm({ title: `Remove ${titleOf(m)}?`, text: list.length ? `Its ${plural(list.length, 'question')} stay, without it.` : null, ok: 'Remove', danger: true }))) return;
  for (const x of list) dropMaterial(x, m.id);
  ed.quiz.shared = ed.quiz.shared.filter((x) => x !== m);
  touch();
  ed.rerender();
}

// ---------- a question's ⋯ menu: where it can go, and its material ----------
function menuItems(q, then) {
  const go = (fn) => () => { fn(); then(); };
  const items = [];
  const poolText = (p) => (poolNames().length > 1 ? `pool ${p}` : 'the pool'); // one pool needs no name
  if (q.pool) items.push({ text: `Take out of ${poolText(q.pool)}`, onclick: go(() => toMain(q)) });
  if (q.group) items.push({ text: `Take out of group ${groupTitle(q.pool, q.group)}`, onclick: go(() => outOfGroup(q)) });
  for (const p of poolNames()) {
    if (q.pool !== p) items.push({ text: `Add to ${poolText(p)}`, onclick: go(() => toPool(q, p)) });
    for (const g of groupsOf(p)) if (q.group !== g) items.push({ text: `Add to group ${groupTitle(p, g)}`, onclick: go(() => toGroup(q, p, g)) });
    items.push({ text: `New group in ${poolText(p)}`, onclick: go(() => toNewGroup(q, p)) });
  }
  if (!q.pool) items.push({ text: 'New pool', onclick: go(() => newPool(q)) });
  const using = [].concat(q.shared || []);
  for (const id of using) { const m = materialOf(id); if (m) items.push({ text: `Stop using ${titleOf(m)}`, onclick: go(() => stopMaterial(q, id)) }); }
  if (using.length < 3) {
    for (const m of ed.quiz.shared || []) if (!using.includes(m.id)) items.push({ text: `${using.length ? 'Also use' : 'Use'} ${titleOf(m)}`, onclick: go(() => useMaterial(q, m.id)) });
    items.push({ text: 'New shared material', onclick: go(() => newMaterial(q)) });
  }
  return items;
}
// One step up or down (Alt+Shift+arrows, or Move up and down) at a box's edge crosses it, as at a section's:
// the question leaves its box, or joins the box it's next to, and stays where it is. True when it did.
function crossEdge(q, from, to) {
  if (Math.abs(to - from) !== 1) return false;
  const other = qs()[to];
  if (!other) return false;
  if (q.group) {
    if (other.pool === q.pool && other.group === q.group) return false; // inside its group: they swap
    if (other.group) intoGroup(q, other.pool, other.group); // into the group it's next to
    else if (other.pool === q.pool) leaveGroup(q); // on its own in its pool
    else outOfPool(q);
    return true;
  }
  if (other.group && (!q.pool || other.pool === q.pool)) { intoGroup(q, other.pool, other.group); return true; }
  if (q.pool && other.pool !== q.pool) { outOfPool(q); return true; }
  if (!q.pool && firstShared(q) && firstShared(other) !== firstShared(q)) { dropMaterial(q, firstShared(q)); return true; }
  if (!q.pool && firstShared(other) && firstShared(q) !== firstShared(other)) { q.shared = firstShared(other); return true; }
  if (!q.pool && other.pool && firstShared(q) === firstShared(other)) { intoPool(q, other.pool); return true; }
  return false;
}

export {
  NAME, addCase, groupTitle, addGroupMaterial, breakUp, caseOf, clampPool, copyGroup, crossEdge, dropNear, emptyGroupsOf, firstShared, groupOf, groupPoints, groupsOf, makePool,
  emptyMaterials, emptyPools, hasGroups, materialOf, ownMaterials, membersOf, membersOfGroup, menuItems, newEmptyGroup, newEmptyMaterial, newEmptyPool, offPick, picksOf, poolNames, poolProblem,
  removeEmptyGroup, removeEmptyPool,
  removeGroupMaterial, removeMaterial, rename, takeOutGroup, titleOf, toGroup, toMaterial, toNewGroup, toPool, toPoolMaterial, ungroup,
};
