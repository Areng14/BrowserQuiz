// The list of questions: a row for each, saying what it asks and what the answer is, and the open one
// in its place. Selecting, opening and closing, adding, duplicating, removing and moving them.

import { ICONS, h, icon, plural } from '../dash/core.js';
import { ed } from './state.js';
import { LANGS } from './formats.js';
import { blank, readCode, readTrace } from './model.js';
import { FORM_WORDS, M, answersOf, graphShapes, nextId, problemsOf, touch } from './core.js';
import { assetSrc } from './choices.js';
import { renderPane } from './pane.js';
import { crossEdge, dropNear, groupOf, hasGroups, toGroup, toMaterial, toNewGroup, toPool, toPoolMaterial } from './groups.js';
import { rowNote } from './boxes.js';
import { sectionName } from './sections.js';
import { defaultType } from './addmenu.js';
import { dragged, pickClick, picking, selected, tickBox } from './pick.js';
import { firstRow } from './prompt.js';
import { colorIn } from './colors.js';

// ---------- a question's row ----------
const md = () => window.BQ && window.BQ.md;
const mdOpts = () => ({ lang: ed.quiz.language, assetUrl: assetSrc });
// The first paragraph of some Markdown, on one line: no code, graphs or pictures
const firstPara = (src) => String(src || '').split(/\n\s*\n|```/)[0].replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
const inline = (src) => { const m = md(); return m ? m.renderInline(src, mdOpts()) : document.createTextNode(src); };
const joined = (nodes, sep) => nodes.flatMap((n, k) => (k ? [sep, n] : [n]));
const mono = (s) => h('code', { class: 'qe-row-code', text: s });
const mathOf = (src) => {
  const t = M ? M.toTex(src) : null;
  const m = md();
  return t != null && m ? h('span', { class: 'qe-math' }, m.renderInline(`$${t}$`)) : document.createTextNode(src);
};

// What the answer is, in a few words: [label, nodes], or null when there's nothing to show yet
function answerOf(q) {
  if (q.type === 'single' || q.type === 'multi') {
    const ks = q.type === 'single' ? (q.answer == null ? [] : [q.answer]) : q.answer;
    const picked = ks.map((k) => firstPara(q.choices[k])).filter(Boolean);
    return picked.length ? ['Answer', joined(picked.map(inline), '; ')] : null;
  }
  if (q.type === 'text') {
    const list = q.answer.map((a) => a.trim()).filter(Boolean);
    return list.length ? ['Answer', joined(list.map((a) => h('span', { text: a })), ', ')] : null;
  }
  if (q.type === 'math' || q.type === 'graph') {
    const list = answersOf(q);
    if (!list.length) return null;
    return ['Answer', [...joined(list.map(mathOf), ', '), q.type === 'math' && q.form ? `, ${FORM_WORDS[q.form]}` : null]];
  }
  if (q.type === 'output') {
    const out = String(q.answer || '').replace(/\s+$/, '');
    if (!out) return null;
    const lines = out.split('\n');
    return ['Prints', [mono(lines[0] + (lines.length > 1 ? ' …' : ''))]];
  }
  if (q.type === 'trace') {
    const t = readTrace(q);
    return t.columns.some(Boolean) ? ['Table', [joined(t.columns.filter(Boolean).map(mono), ', '), `, ${plural(t.rows.length, 'row')}`]] : null;
  }
  if (q.type === 'fill') {
    // a blank's accepted answers are one per line: "+= or = total +", not run together
    const list = q._ui.blanks.map((b) => b.split('\n').map((x) => x.trim()).filter(Boolean)).filter((alts) => alts.length);
    return list.length ? ['Blanks', joined(list.map((alts) => joined(alts.map(mono), ' or ')), ', ')] : null;
  }
  if (q.type === 'code') {
    let n = 0;
    try { n = readCode(q).hidden.tests.length; } catch (e) { /* a test that doesn't read yet: its problem says so */ }
    return n ? ['', [plural(n, 'hidden test')]] : null;
  }
  if (q.type === 'essay') {
    const items = (q.rubric || []).filter((x) => x.text.trim());
    return items.length ? ['Rubric', [plural(items.length, 'item')]] : null;
  }
  return null;
}
// A graph question's answer, small, next to its row
function thumbOf(q) {
  if (q.type !== 'graph' || !window.BQGraph || !M) return null;
  const g = graphShapes(q);
  if (g.problem || !g.shapes || !g.shapes.length) return null;
  try {
    const v = window.BQGraph.view({ window: q.window, step: q.step, shapes: g.shapes, label: 'Answer' });
    v.classList.add('answer');
    return h('span', { class: 'qe-gthumb', 'aria-hidden': 'true' }, v);
  } catch (e) { return null; }
}
// The question as students read it: its prompt, its code, its choices (the right ones ticked)
const CHOICE = new Set(['single', 'multi']);
function asStudents(q, text) {
  const m = md();
  const p = h('span', { class: `qe-q-prompt prompt${text ? '' : ' t-muted'}` });
  if ((q.prompt || '').trim() && m) {
    const vals = Array.isArray(q.vars) && q.vars[0] ? firstRow(q, q.vars[0]) : q; // random values: the first student's
    p.append(m.render(vals.prompt, mdOpts()));
  } else p.append(text || 'No prompt yet');
  colorIn(p);
  const out = [p];
  if (q.image && assetSrc(q.image)) out.push(h('img', { class: 'qe-q-img', src: assetSrc(q.image), alt: q.imageAlt || '' }));
  if (['output', 'trace', 'fill'].includes(q.type) && (q.code || '').trim() && m) {
    const vals = Array.isArray(q.vars) && q.vars[0] ? firstRow(q, q.vars[0]) : q;
    const c = h('span', { class: 'qe-q-prompt prompt' });
    c.append(m.render(`\`\`\`${q.language || ed.quiz.language}\n${vals.code}\n\`\`\``, mdOpts()));
    colorIn(c);
    out.push(c);
  }
  if (CHOICE.has(q.type)) {
    const right = (k) => (q.type === 'multi' ? q.answer.includes(k) : q.answer === k);
    out.push(h('span', { class: 'qe-q-choices' }, ...q.choices.map((c, k) => (c.trim() ? h('span', { class: `qe-q-choice${right(k) ? ' right' : ''}`, 'data-ch': String(k) },
      right(k) ? icon(ICONS.check, 16) : h('span', { class: `qe-q-dot${q.type === 'multi' ? ' sq' : ''}` }), right(k) ? h('span', { class: 'qe-sr', text: 'Correct: ' }) : null, h('span', {}, inline(c))) : null)).filter(Boolean)));
  }
  return out;
}
// The row's insides, drawn again as the quiz changes (the row itself stays, so dragging keeps working)
function rowBody(i) {
  const q = ed.quiz.questions[i];
  const probs = ed.problems[i] || [];
  const shout = probs.length && (ed.tried || ed.fromServer.has(q));
  const text = q.name || firstPara(q.prompt);
  const ans = answerOf(Array.isArray(q.vars) && q.vars[0] ? firstRow(q, q.vars[0]) : q); // random values: the first student's
  // What's left to do shows in place of the answer, as plain words: red once Save has asked for it
  const second = probs.length && (shout || !ans)
    ? h('span', { class: `qe-row-sub ${shout ? 't-error' : 'qe-todo'}`, text: probs[0].split('\n')[0] })
    : ans ? h('span', { class: 'qe-row-sub' }, h('span', { class: 'qe-row-k', text: ans[0] }), ' ', ...ans[1].flat().filter((x) => x != null)) : null;
  return [
    picking() ? tickBox() : h('span', { class: 'qe-grip', 'aria-hidden': 'true' }, icon(ICONS.grip, 16)),
    h('span', { class: 'qe-row-n', text: String(i + 1) }),
    h('span', { class: 'qe-row-main' }, ...asStudents(q, text), CHOICE.has(q.type) && !probs.length ? null : second),
    thumbOf(q),
    h('span', { class: 'qe-row-end' }, rowNote(q),
      q.pool && !q.group && !hasGroups(q.pool) ? null : h('span', { class: 'qe-row-pts', text: plural(Number(q.points) || 0, 'pt') })), // a pool of questions only says its points in its box
  ];
}
// Everything a row's insides are drawn from, so a row is only drawn again when one of them changed: each
// row's math and graph take long enough that redrawing all of them on every keystroke made typing lag.
const drawn = new WeakMap(); // row -> what it was drawn from
function rowKey(i) {
  const q = ed.quiz.questions[i];
  const probs = ed.problems[i] || [];
  return JSON.stringify([i, ed.quiz.language, !!(probs.length && (ed.tried || ed.fromServer.has(q))), probs, q]);
}
// A click opens the question on the part that was clicked: a choice, its points, or else its prompt
function openAt(e, i) {
  const ch = e.target.closest && e.target.closest('[data-ch]');
  const pts = e.target.closest && e.target.closest('.qe-row-pts');
  select(i, !ch && !pts);
  const el = ch ? ed.pane.querySelectorAll('.qe-open .qe-choice textarea')[Number(ch.dataset.ch)] : pts ? ed.pane.querySelector('.qe-open .qe-pts input') : null;
  if (el) { el.focus({ preventScroll: true }); if (pts) el.select(); else el.setSelectionRange(el.value.length, el.value.length); }
}
// The + between two questions: a new one there, of the kind added last
function insertBtn(i) {
  return h('button', { class: 'qe-ins', type: 'button', 'aria-label': `Add a question after question ${i + 1}`, title: 'Add a question here', onclick: () => { ed.sel = i; addQuestion(defaultType()); } }, icon(ICONS.plus, 16));
}
function rowOf(i) {
  // while a pool is being made a row is a tick box (pick.js); else a click opens it, and Ctrl or Shift click selects it
  const pick = picking() ? { role: 'checkbox', 'aria-checked': String(ed.pick.on.has(ed.quiz.questions[i])) } : selected(ed.quiz.questions[i]) ? { 'aria-pressed': 'true' } : {};
  const btn = h('button', Object.assign({ class: 'qe-row-btn', type: 'button', onclick: (e) => { if (!pickClick(e, i)) openAt(e, i); } }, pick), ...rowBody(i));
  btn.addEventListener('mousedown', (e) => { if (e.shiftKey) e.preventDefault(); }); // a Shift click selects rows, not the page's text
  const li = h('li', { class: `qe-row${i === ed.sel && ed.selDiv == null && !picking() && !ed.multi ? ' sel' : ''}`, 'data-q': String(i) }, btn, picking() || i === ed.quiz.questions.length - 1 ? null : insertBtn(i));
  drawn.set(li, rowKey(i));
  return li;
}

// ---------- after each edit: rows, totals, Undo ----------
// The open question isn't redrawn here (it's being typed in): only the rows, part totals and the bar.
function renderOutline() {
  ed.problems = ed.quiz.questions.map(problemsOf);
  for (const li of ed.outline.querySelectorAll('li.qe-row')) {
    const i = Number(li.dataset.q);
    if (!ed.quiz.questions[i] || li.contains(document.activeElement)) continue;
    const key = rowKey(i);
    if (drawn.get(li) === key) continue;
    drawn.set(li, key);
    li.firstChild.replaceChildren(...rowBody(i).filter(Boolean));
  }
  for (const p of ed.parts || []) p.pts.textContent = plural(Math.round(ed.quiz.questions.slice(p.from, p.to).reduce((s, x) => s + (Number(x.points) || 0), 0) * 100) / 100, 'point');
  // What each student gets: with pools, that's fewer questions than are written
  // (a pool gives whole picks, a group or a question on its own: as many as each student gets of its first pick's questions and points)
  const each = { n: 0, pts: 0 };
  const pooled = new Map(); // pool -> its units (groups, or questions): [{ group, n, pts }]
  ed.quiz.questions.forEach((x, i) => {
    if (!x.pool) { each.n++; each.pts += Number(x.points) || 0; return; }
    const units = pooled.get(x.pool) || [];
    const last = units[units.length - 1];
    const prev = ed.quiz.questions[i - 1];
    if (x.group && last && prev && prev.pool === x.pool && prev.group === x.group) { last.n++; last.pts += Number(x.points) || 0; } else units.push({ n: 1, pts: Number(x.points) || 0 });
    pooled.set(x.pool, units);
  });
  for (const [name, units] of pooled) { const k = Math.min(units.length, (ed.quiz.pools || {})[name] || 1); each.n += k * units[0].n; each.pts += k * units[0].pts; }
  const pts = Math.round(each.pts * 100) / 100;
  ed.total.textContent = !ed.quiz.questions.length ? '' : pooled.size
    ? `${plural(ed.quiz.questions.length, 'question')}, ${each.n} each, ${plural(pts, 'point')}`
    : `${plural(ed.quiz.questions.length, 'question')}, ${plural(pts, 'point')}`;
  drawNav();
  ed.settingsBtn.setAttribute('aria-expanded', String(settingsOpen()));
  if (ed.undoRow.shows === ed.removed) return; // said once, not on every key
  ed.undoRow.shows = ed.removed;
  ed.undoRow.replaceChildren(...(ed.removed ? [`${ed.removed.text} `, h('button', { class: 't-link', type: 'button', text: 'Undo', onclick: undoLast })] : []));
}
// Takes back the last delete, cut, paste or duplicate
function undoLast() {
  const r = ed.removed;
  ed.removed = null;
  r.undo();
  if (document.activeElement !== document.body) return; // the page was redrawn: on to what came back
  const el = ed.pane.querySelector('.qe-open .qe-type select') || ed.pane.querySelector(`li.qe-row[data-q="${ed.sel}"] .qe-row-btn`) || ed.pane.querySelector('.qe-row-btn');
  if (el) el.focus({ preventScroll: true });
}

// The quiz at a glance, beside it on a wide screen: each section and its question numbers, like the students'
function drawNav() {
  if (!ed.nav) return;
  const qs = ed.quiz.questions;
  const secs = ed.quiz.sections;
  const cuts = secs.length && secs[0].at === 0 ? secs : [{ at: 0, title: '' }, ...secs];
  const go = (i) => { const li = ed.outline.querySelector(`li[data-q="${i}"]`); if (li) { li.scrollIntoView({ block: 'center' }); const b = li.querySelector('.qe-row-btn'); if (b) b.focus({ preventScroll: true }); } };
  ed.nav.replaceChildren(...(qs.length < 2 ? [] : cuts.map((d, k) => h('div', { class: 'qe-nav-part' },
    secs.includes(d) ? h('div', { class: 'qe-nav-t', text: sectionName(secs.indexOf(d)) }) : null,
    h('div', { class: 'qe-nav-ns' }, qs.slice(d.at, cuts[k + 1] ? cuts[k + 1].at : qs.length).map((q, j) => {
      const i = d.at + j;
      const bad = (ed.problems[i] || []).length;
      return h('button', { class: `qe-nav-n${!ed.closed && ed.sel === i ? ' on' : ''}${bad ? ' bad' : ''}`, type: 'button', 'aria-label': `Question ${i + 1}${bad ? ', not finished' : ''}`, title: bad ? ed.problems[i][0] : firstPara(q.name || q.prompt), text: String(i + 1), onclick: () => go(i) });
    }))))));
}

// ---------- open and close ----------
// One thing is open at a time: a question, a section, or Settings (ed.sel -1). Done closes it.
const settingsOpen = () => !ed.closed && ed.selDiv == null && ed.sel < 0 && (ed.quiz.questions.length > 0 || ed.wantSettings);
// Brings what's open into view, its top under the sticky bar, unless all of it is in view already
function reveal() {
  const el = ed.pane.querySelector('.qe-open');
  if (!el) return;
  const r = el.getBoundingClientRect();
  const top = getComputedStyle(ed.bar).position === 'sticky' ? ed.bar.getBoundingClientRect().bottom : 0;
  if (r.top < top || r.bottom > window.innerHeight) el.scrollIntoView({ block: 'start' });
}
function select(i, focus) {
  ed.selDiv = null;
  ed.aiOpen = false;
  ed.closed = false;
  ed.sel = Math.max(-1, Math.min(ed.quiz.questions.length - 1, i));
  renderPane();
  reveal();
  if (focus) { const p = ed.pane.querySelector('#qe-prompt'); if (p) p.focus({ preventScroll: true }); }
}
// Done: the open thing goes back to a row, which keeps the focus
function closeOpen() {
  const ai = ed.aiOpen;
  ed.closed = true;
  ed.aiOpen = false;
  const div = ed.selDiv;
  renderPane();
  const back = ai ? ed.pane.querySelector('.qe-add-btn, .qe-tile[data-add="ai"]') : div != null ? ed.pane.querySelector(`li.qe-divider[data-k="${div}"] button`) : ed.sel >= 0 ? ed.pane.querySelector(`li.qe-row[data-q="${ed.sel}"] button`) : ed.settingsBtn;
  if (back) back.focus({ preventScroll: true });
  const row = back && back.closest('li');
  if (row) row.scrollIntoView({ block: 'nearest' });
}

// ---------- adding, copying, removing, moving ----------
// A new question goes after the picked one, in its section, or else at the end of the quiz. Questions aren't
// grouped by type: there's no "where its kind goes".
function placeFor() {
  return ed.quiz.questions[ed.sel] ? ed.sel + 1 : ed.quiz.questions.length;
}
// A new question at i that ends an untitled section of one other type starts a section of its own, as the
// type's part would have (sections.js)
function headerFor(i) {
  const list = ed.quiz.questions;
  const secs = ed.quiz.sections;
  const k = secs.filter((d) => d.at <= i).length - 1;
  if (k < 0) return;
  const d = secs[k];
  const end = secs[k + 1] ? secs[k + 1].at : list.length;
  if (d.at === i || end !== i + 1 || d.title.trim()) return;
  const before = list.slice(d.at, i);
  if (new Set(before.map((x) => x.type)).size === 1 && before[0].type !== list[i].type && !list[i].pool && !list[i].group) secs.splice(k + 1, 0, { at: i, title: '', directions: '', auto: true });
}
function insertAt(q, at) {
  for (const d of ed.quiz.sections) if (d.at >= at) d.at++; // a new question joins the section of the one before it
  ed.quiz.questions.splice(at, 0, q);
}
function addQuestion(type) {
  const cur = ed.quiz.questions[ed.sel];
  const like = cur && cur.type === type ? cur : null;
  // with a group's question open, the new one goes at the end of that group, whatever its type
  const group = cur && cur.group ? groupOf(cur) : null;
  const at = group ? ed.quiz.questions.indexOf(group[group.length - 1]) + 1 : placeFor();
  // code starts in the language of the last question with code, or else the quiz's
  const reads = (x) => x.type === 'output' || x.type === 'trace' || x.type === 'fill';
  const last = [...ed.quiz.questions].reverse().find((x) => reads(x) || (x.type === 'code' && !x.languagesAny && x.languages.length));
  const lang = !last ? null : last.type === 'code' ? last.languages[0] : last.language;
  const lastCode = last && last.type === 'code' ? last.languages.slice() : null;
  const start = lastCode || [lang, ed.quiz.language].filter((l) => LANGS[l] && (!ed.runnerLangs || ed.runnerLangs.includes(l))).slice(0, 1);
  const q = blank(type, like ? { id: nextId(), points: like.points, mode: type === 'code' ? like.mode : null, languages: like.languagesAny ? 'any' : like.languages && like.languages.slice(), language: like.language } : { id: nextId(), languages: type === 'code' && start.length ? start : null, language: lang && lang !== ed.quiz.language ? lang : null });
  if (like && like.shuffleChoices === false) q.shuffleChoices = false;
  if (group) Object.assign(q, { pool: cur.pool, group: cur.group }, cur.shared ? { shared: JSON.parse(JSON.stringify(cur.shared)) } : {});
  insertAt(q, at);
  if (!group) headerFor(at);
  ed.removed = null;
  touch();
  select(at, true);
}
// Questions written somewhere else (an AI chat), one after another where a new question goes; the first one opens
function insertQuestions(list) {
  for (const q of list) {
    q.id = nextId();
    const at = placeFor();
    insertAt(q, at);
    headerFor(at);
    ed.sel = at;
  }
  ed.removed = null;
  touch();
  select(ed.quiz.questions.indexOf(list[0]));
}
function duplicate(i) {
  const q = JSON.parse(JSON.stringify(ed.quiz.questions[i]));
  q.id = nextId();
  for (const d of ed.quiz.sections) if (d.at >= i + 1) d.at++;
  ed.quiz.questions.splice(i + 1, 0, q);
  ed.removed = null;
  touch();
  select(i + 1, true);
}
// Takes question i out. A section left with no questions goes too; later ones move up one. Returns what putBack needs.
function takeOut(i) {
  const secs = ed.quiz.sections;
  const own = secs.find((d) => d.at === i);
  const only = own && (i + 1 === ed.quiz.questions.length || secs.some((d) => d.at === i + 1)); // the section had only it
  if (only) ed.quiz.sections = secs.filter((d) => d !== own);
  for (const d of ed.quiz.sections) if (d.at > i) d.at--;
  return { q: ed.quiz.questions.splice(i, 1)[0], at: i, wasStart: !!own && !only, own: only ? own : null };
}
function putBack(r) {
  for (const d of ed.quiz.sections) if (r.wasStart ? d.at > r.at : d.at >= r.at) d.at++;
  const at = Math.min(r.at, ed.quiz.questions.length);
  ed.quiz.questions.splice(at, 0, r.q);
  if (r.own) { r.own.at = at; ed.quiz.sections.push(r.own); ed.quiz.sections.sort((a, b) => a.at - b.at); }
}
function remove(i) {
  const r = takeOut(i);
  ed.removed = { text: `Deleted question ${i + 1}.`, undo: () => { putBack(r); touch(); select(ed.quiz.questions.indexOf(r.q)); } };
  touch();
  ed.sel = ed.quiz.questions.length ? Math.min(i, ed.quiz.questions.length - 1) : -1;
  ed.closed = true;
  renderPane();
  const row = ed.pane.querySelector(ed.sel >= 0 ? `li.qe-row[data-q="${ed.sel}"] .qe-row-btn` : '.qe-tile');
  if (row) row.focus({ preventScroll: true });
}
// Moves a question one step (to: from ± 1), or, dragged (near: { at, after }), next to the row it was dropped
// by, into that row's box. Dragging one of the selected questions moves them all, one after another.
function moveQuestion(from, to, near) {
  if (to < 0 || to >= ed.quiz.questions.length || (from === to && !near)) return;
  const moved = ed.quiz.questions[from];
  afterMove(moved, () => {
    if (near) {
      const list = dragged(moved);
      // dropped just above a section's first question, under its header: they join that section
      const x = ed.quiz.questions[near.at];
      const head = !near.after && ed.quiz.sections.find((d) => ed.quiz.questions[d.at] === x);
      list.forEach((q, k) => dropNear(q, k ? list[k - 1] : x, k ? true : near.after));
      const at = ed.quiz.questions.indexOf(list[0]);
      if (head && ed.quiz.questions[at + list.length] === x) {
        head.at = at;
        ed.quiz.sections = ed.quiz.sections.filter((d) => d === head || d.at < at || d.at > at + list.length);
      }
      return;
    }
    // One step at the edge of a section crosses the divider: the question changes section and stays put,
    // instead of jumping over its neighbor. (Not when it's a section's only question.)
    const at = (i) => ed.quiz.sections.find((d) => d.at === i);
    const crossUp = to === from - 1 && at(from) && !at(from + 1) && from + 1 < ed.quiz.questions.length;
    const crossDown = to === from + 1 && at(to) && !at(from);
    if (crossUp) at(from).at = from + 1;
    else if (crossDown) at(to).at = from;
    else if (!crossEdge(moved, from, to)) ed.quiz.questions.splice(to, 0, ed.quiz.questions.splice(from, 1)[0]); // else out of its box, or into the one beside it
  });
}
// A dragged question dropped on a box (boxes.js, data-drop): at the end of it
function dropOnBox(from, zone) {
  const q = ed.quiz.questions[from];
  const d = zone.dataset;
  const list = dragged(q);
  afterMove(q, () => {
    list.forEach((x, k) => {
      if (d.drop === 'group') toGroup(x, d.pool, d.group);
      else if (d.drop === 'pool') toPool(x, d.pool);
      else if (d.drop === 'new') { if (k) toGroup(x, d.pool, list[0].group); else toNewGroup(x, d.pool); } // one new group for them all
      else if (d.drop === 'material') toMaterial(x, d.material);
      else if (d.drop === 'pool-material') toPoolMaterial(x, d.pool, d.material);
    });
  });
}
// Moves `moved` (change()), keeping what's open open and the focus where it was
function afterMove(moved, change) {
  const cur = ed.quiz.questions[ed.sel];
  const active = document.activeElement;
  const keep = ed.pane.contains(active) && active.id ? active.id : null;
  change();
  ed.sel = cur ? ed.quiz.questions.indexOf(cur) : ed.sel;
  ed.removed = null;
  touch();
  renderPane();
  if (keep) { const el = ed.pane.querySelector(`#${keep}`); if (el) el.focus({ preventScroll: true }); } else if (ed.closed || moved !== cur) {
    const row = ed.pane.querySelector(`li.qe-row[data-q="${ed.quiz.questions.indexOf(moved)}"] button`);
    if (row) row.focus({ preventScroll: true });
  }
}

export { addQuestion, closeOpen, dropOnBox, duplicate, headerFor, insertAt, insertQuestions, moveQuestion, putBack, remove, renderOutline, reveal, rowOf, select, settingsOpen, takeOut, undoLast };
