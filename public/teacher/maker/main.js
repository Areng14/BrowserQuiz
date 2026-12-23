// The quiz maker: the whole quiz as one list, a row a question with its answer, the one being edited open in
// its place. It saves the same quiz.json format as an upload. Each part is a module in this folder; this one
// opens it.

import { ICONS, api, bar, h, icon, iconButton, labeled, mount } from '../dash/core.js';
import { guard, shell } from '../dash/home.js';
import { ed } from './state.js';
import { dash } from '../dash/state.js';
import { withUi } from './model.js';
import { ALT, MOD } from './editing.js';
import { touch } from './core.js';
import { renderPane } from './pane.js';
import { addControl } from './addmenu.js';
import { closeOpen, select, settingsOpen } from './outline.js';
import { clickAway } from './pick.js';
import { clipKeys } from './clip.js';
import { leave, leaveOk, onKey, onUnload, save } from './save.js';

async function showQuizEditor(id, preset) {
  const seq = ++dash.navSeq; // a page still loading doesn't land on top of the maker, nor the maker on a newer page
  ed.id = id; ed.preset = preset;
  ed.quiz = undefined;
  ed.currentId = ed.id;
  ed.existingAssets = new Set(); // images already stored with the quiz being edited
  ed.assetQuizId = ed.id;
  ed.newAssets = {}; // assets/<name> -> base64, added here and sent on save
  if (ed.id) {
    let src;
    try { src = await api(`/api/t/quizzes/${encodeURIComponent(ed.id)}/source`); } catch (e) {
      // deleted, or an old link: say so in Quizzes instead of a blank page (unless another page was asked for since)
      if (e.message !== 'login' && seq === dash.navSeq) mount(shell('quizzes', h('section', { class: 't-section' }, h('p', { class: 't-error', text: e.message }))));
      return;
    }
    if (seq !== dash.navSeq) return;
    ed.quiz = src.quiz;
    ed.existingAssets = new Set(src.assets);
  }
  if (ed.preset) ed.quiz = ed.preset.quiz;
  if (!ed.quiz) ed.quiz = { format: 1, title: '', timeLimitMin: 20, language: 'java', shuffleQuestions: true, shuffleChoices: true, questions: [] };
  if (window.BQPseudo) window.BQPseudo.defaultView = ed.quiz.pseudocodeView; // how its pseudocode shows (pseudoview.js)
  ed.quiz.questions.forEach(withUi);
  // The languages this server's code runner has (null: not known), for the code questions' language menu
  ed.runnerLangs = null;
  api('/api/t/runner').then((r) => { ed.runnerLangs = r.languages; }).catch(() => {});
  // Section dividers: here each sits at a place in the list (before question number at+1), so moving a question
  // across one moves it into that section. Saved as the id of the question each starts at (collect).
  ed.quiz.sections = (ed.quiz.sections || []).map((sec) => Object.assign({ at: ed.quiz.questions.findIndex((q) => q.id === sec.before), title: sec.title || '', directions: sec.directions || '', timeLimitMin: sec.timeLimitMin || 0 }, sec.calculator ? { calculator: sec.calculator } : {}))
    .filter((d) => d.at >= 0).sort((a, b) => a.at - b.at);

  ed.sel = -1; // the selected question; -1 is Settings
  ed.selDiv = null; // the section divider that's open, if any
  ed.closed = true; // nothing open: the quiz opens as its list of rows
  ed.aiOpen = false; // the "From an AI" card belongs to the quiz it was opened in
  ed.dirty = !!ed.preset;
  ed.edits = 0;
  ed.saving = false;
  ed.tried = false; // Save was pressed with problems left: show them
  ed.removed = null; // the last delete, cut or paste, for Undo: { text, undo }
  ed.emptyGroups = []; // groups made in a pool that have no questions yet (groups.js)
  ed.emptyPools = []; // pools made from the Add menu that have no questions yet
  ed.emptyMaterials = []; // shared material made from the Add menu that no question uses yet
  ed.key = `${Date.now()}-${Math.random()}`; // this quiz, open here: a paste from it needs no images brought (clip.js)
  ed.multi = null; // the questions selected with Ctrl or Shift click (pick.js)
  ed.pick = null; // the questions ticked for a new pool, while one is being made (pick.js)
  ed.paneTick = null; // repaints the live parts of the open question
  ed.problems = [];
  ed.fromServer = new WeakMap(); // question -> what the server said about it

  ed.status = h('span', { class: 't-small qe-status', role: 'status' });
  ed.globalMsg = h('pre', { class: 't-error t-problems', role: 'alert' });
  ed.total = h('span', { class: 't-small t-muted qe-total' });
  ed.outline = h('ol', { class: 'qe-outline', 'aria-label': 'Questions' });
  ed.undoRow = h('span', { class: 't-small qe-undo', role: 'status' });
  ed.pane = h('main', { class: 'qe-list tk-scope' });
  ed.wantSettings = false; // Settings asked for, on a quiz with no questions yet
  ed.settingsBtn = labeled(h('button', { class: 'btn qe-word', type: 'button', 'aria-expanded': 'false', onclick: () => {
    if (settingsOpen()) { closeOpen(); return; }
    ed.wantSettings = true;
    select(-1);
  } }), 'sliders', 'Settings'); // "Settings" alone is the teacher's own (dash/settings.js)
  ed.queued = false;
  ed.saveBtn = labeled(h('button', { class: 'btn primary', type: 'button', title: `${MOD}S`, onclick: () => save() }), 'check', 'Save');
  ed.previewBtn = labeled(h('button', { class: 'btn qe-word', type: 'button' }), 'eye', 'Preview');
  ed.previewBtn.addEventListener('click', async () => {
    const w = window.open('about:blank', '_blank'); // open now: after the save, a popup blocker would stop it
    const saved = ed.dirty || !ed.currentId ? await save() : ed.currentId;
    if (saved && w) w.location = `/teacher/preview.html?quiz=${encodeURIComponent(saved)}`;
    else if (w) w.close();
  });

  ed.title = h('input', { class: 'input qe-title', value: ed.quiz.title || '', placeholder: 'Quiz title', 'aria-label': 'Title', maxlength: '120' });
  // the page's heading and the browser tab's title, as every other teacher page has
  const heading = h('h1', { class: 'qe-sr', text: ed.quiz.title || 'New quiz' });
  ed.title.addEventListener('input', () => {
    ed.quiz.title = ed.title.value;
    heading.textContent = ed.quiz.title.trim() || 'New quiz';
    document.title = `${heading.textContent} - BrowserQuiz`;
    touch();
  });
  ed.keys = [[`${MOD}Enter`, 'New question'], [`${ALT}↑ ↓`, 'Previous, next question'], [`${ALT}Shift+↑ ↓`, 'Move question or section'], ['Enter', 'Next choice'], [`${MOD}click, Shift+click`, 'Select questions to move together'], [`${MOD}C, X, V, D`, 'Copy, cut, paste, duplicate selected questions'], [`${MOD}Z`, 'Undo a cut, paste or delete'], ['Esc, then Tab', 'Leave a code box'], [`${ALT}Shift+F`, 'Format code'], [`${MOD}S`, 'Save']];
  // Adding: a split button, the kind added last and a menu of the rest (addmenu.js)
  ed.addWrap = addControl();
  ed.keysEl = h('details', { class: 'qe-keys t-small' }, h('summary', { text: 'Shortcuts' }),
    h('dl', {}, ed.keys.map(([k, what]) => [h('dt', { text: k }), h('dd', { text: what })])));
  ed.bar = h('header', { class: 'qe-bar' }, h('button', { class: 'btn qe-back', type: 'button', 'aria-label': 'Back to Quizzes', title: 'Quizzes', onclick: leave }, icon(ICONS.back, 18)), ed.title, ed.total, h('span', { class: 'qe-grow' }), ed.undoRow, ed.status, ed.settingsBtn, ed.previewBtn, ed.saveBtn);
  ed.nav = h('nav', { class: 'qe-nav', 'aria-label': 'Questions in this quiz' });
  ed.root = h('div', { class: 'qe' }, heading, ed.bar, ed.globalMsg, h('div', { class: 'qe-body' }, ed.nav, ed.pane));
  document.addEventListener('keydown', onKey);
  document.addEventListener('click', clickAway);
  // a click on the empty page closes what's open, like Done
  ed.root.addEventListener('pointerdown', (e) => { ed.blank = !ed.closed && e.target.matches('.qe, .qe-body, .qe-list, .qe-outline, .qe-divider, .qe-nav'); });
  ed.root.addEventListener('click', (e) => { if (ed.blank && !ed.closed && !settingsOpen() && e.target.matches('.qe, .qe-body, .qe-list, .qe-outline, .qe-divider, .qe-nav')) closeOpen(); });
  clipKeys();
  window.addEventListener('beforeunload', onUnload);

  // on a phone the title gets its own line, above the questions
  const slim = matchMedia('(max-width: 760px)');
  const placeTitle = () => (slim.matches ? ed.root.insertBefore(ed.title, ed.globalMsg) : ed.bar.insertBefore(ed.title, ed.total));
  slim.addEventListener('change', placeTitle);
  placeTitle();
  mount(ed.root);
  // The browser's Back button asks too.
  guard(leaveOk);
  renderPane();
  if (!ed.id && !ed.preset) ed.title.focus();
}

export { showQuizEditor };
