// Adding, under the list: a split button. Its big part adds the kind of question the teacher added last
// (remembered in this browser); its arrow opens a menu of every kind, and of the quiz's other parts (a pool, a
// section, shared material, questions from an AI, a pasted quiz.json). Picking a kind of question adds it and
// makes it the big part's kind.

import { ICONS, h, icon, tip } from '../dash/core.js';
import { ed } from './state.js';
import { TYPES } from './formats.js';
import { addDivider, openAi } from './pane.js';
import { newEmptyMaterial, newEmptyPool } from './groups.js';
import { addQuestion, select } from './outline.js';
import { poolButton } from './pick.js';

const KEY = 'bq-maker-add'; // the kind the big part adds
const ORDER = ['single', 'multi', 'text', 'essay', 'fill', 'math', 'graph', 'code', 'output', 'trace'];
const TIPS = {
  math: 'Students type math, and it is checked as math, so 2x + 3 matches 3 + 2x.',
  graph: 'Students draw points or lines on a grid.',
  fill: 'Students fill the gaps in a piece of code or text.',
  output: 'Students read some code and type exactly what it prints.',
  trace: 'Students fill in a table of the variables as the code runs, step by step.',
  pool: "Each student gets some of the pool's questions or groups, picked at random.",
  section: 'Starts a new section at the open question, with its own title and directions.',
  material: 'A passage, log, diagram or code that several questions use.',
  ai: 'Paste questions an AI wrote from the quiz prompt.',
};

function defaultType() {
  let t = null;
  try { t = localStorage.getItem(KEY); } catch (e) { /* none kept */ }
  return TYPES[t] ? t : 'single';
}
function keepType(t) { try { localStorage.setItem(KEY, t); } catch (e) { /* this page only */ } }

const items = () => [...ed.addMenu.querySelectorAll('.qe-add-item:not(:disabled)')];
function closeAdd(refocus) {
  ed.addMenu.hidden = true;
  ed.addBtn.setAttribute('aria-expanded', 'false');
  if (refocus) ed.addBtn.focus();
}
function label() { ed.addMain.replaceChildren(icon(ICONS.plus, 16), h('span', { text: `Add ${TYPES[defaultType()].toLowerCase()}` })); }

// The split button and its menu: ed.addMain (the big part), ed.addBtn (the arrow), ed.addMenu. Returns their box.
function addControl() {
  const item = (key, iconName, text, onclick, attrs) => {
    const b = h('button', Object.assign({ class: 'qe-add-item', type: 'button', role: 'menuitem', 'data-add': key, onclick: () => { closeAdd(true); onclick(); } }, attrs), icon(ICONS[iconName], 16), h('span', { text }));
    return TIPS[key] ? tip(h('div', { role: 'none', class: 'qe-add-tip' }, b), b, TIPS[key], true) : b;
  };
  const kind = (t) => item(t, t, TYPES[t], () => { keepType(t); label(); addQuestion(t); });
  ed.addMain = h('button', { class: 'qe-add-main', type: 'button', onclick: () => { closeAdd(); addQuestion(defaultType()); } });
  ed.addBtn = h('button', { class: 'qe-add-btn qe-add-more', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'More kinds' }, icon(ICONS.chevron, 16));
  ed.addMenu = h('div', { class: 'qe-add-menu', role: 'menu', 'aria-label': 'Add', hidden: true },
    h('div', { class: 'qe-add-cap', role: 'presentation', text: 'Questions' }),
    h('div', { class: 'qe-add-grid', role: 'none' }, ORDER.map(kind)),
    h('hr', { class: 'qe-add-sep', role: 'separator' }),
    h('div', { class: 'qe-add-grid', role: 'none' },
      item('pool', 'pool', 'New pool', newEmptyPool),
      item('section', 'section', 'Section divider', addDivider, { disabled: !ed.quiz.questions.length }),
      item('material', 'material', 'Shared material', newEmptyMaterial),
      item('ai', 'spark', 'From an AI', openAi),
      item('paste', 'copy', 'Paste a quiz.json', () => {
        ed.wantSettings = true;
        select(-1);
        const d = ed.settingsDlg && ed.settingsDlg.querySelector('.qe-paste-json');
        if (d) { d.open = true; d.querySelector('textarea').focus(); }
      })));
  label();
  ed.addBtn.addEventListener('click', () => {
    const open = ed.addMenu.hidden;
    ed.addMenu.hidden = !open;
    ed.addBtn.setAttribute('aria-expanded', String(open));
    ed.addMenu.querySelector('[data-add="section"]').disabled = !ed.quiz.questions.length;
    if (open) { ed.addMenu.scrollIntoView({ block: 'nearest' }); items()[0].focus(); }
  });
  // Up and Down (Left and Right too) go through the items in order, Home and End to the ends, Escape back to the arrow
  ed.addMenu.addEventListener('keydown', (e) => {
    const list = items();
    const k = list.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Escape') { e.preventDefault(); closeAdd(true); } else if (step) {
      e.preventDefault();
      list[(k + step + list.length) % list.length].focus();
    } else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1].focus(); } else if (e.key === 'Tab') closeAdd();
  });
  document.addEventListener('click', function outside(e) {
    if (!ed.root.isConnected) { document.removeEventListener('click', outside); return; }
    if (!ed.addMenu.hidden && !ed.addMenu.contains(e.target) && !ed.addBtn.contains(e.target)) closeAdd();
  });
  return h('div', { class: 'qe-add' }, h('div', { class: 'qe-add-line' }, h('div', { class: 'qe-add-split' }, ed.addMain, ed.addBtn), poolButton()), ed.addMenu);
}

export { addControl, closeAdd, defaultType };
