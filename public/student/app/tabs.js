// One tab per attempt (server tabs.js): the newest tab to open the quiz takes it over, and an older one
// stops, saves nothing more, and says so, with a button to take it back. Tabs in this browser hear of it at
// once (a storage event on the bq-tab key); the server refusing an older tab's requests (other_tab) is the
// real check, for when storage is off.

import { BQ, S, api, cfg, resetState } from './state.js';
import { exitFullscreen, h, mount } from './dom.js';
import { agreeAndWait, beginQuiz, entry } from './entry.js';
import { disposeEditor } from './quiz.js';
import { hideFsOverlay } from './overlays.js';
import { dropUnsent } from './answers.js';

const off = () => cfg.preview || cfg.watch || cfg.demo || !BQ.tab;
// the student in this browser, as answers.js keys what it keeps
const ownerKey = () => 'bq-tab:' + [S.run && (S.run.runId || S.run.title), S.me && S.me.name].join(':');
let held = ''; // the key this tab holds while it has the quiz
let shown = false;

function owner(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v && typeof v.tab === 'string' ? v : null;
  } catch (e) { return null; }
}

// This tab opened the quiz (I agree, Start, Continue, Use this tab) and the server agreed: it's the one now.
function claimed() {
  if (off() || !S.run) return;
  shown = false;
  held = ownerKey();
  try { localStorage.setItem(held, JSON.stringify({ tab: BQ.tab, at: Date.now() })); } catch (e) { /* the server still checks */ }
}
// Whether this tab may keep answers in this browser: not once another tab has the quiz.
function mayKeep() {
  if (off() || !S.run) return true;
  const v = owner(ownerKey());
  return !v || v.tab === BQ.tab;
}

// Another tab has the quiz now: everything here stops, without a last heartbeat or a kept copy of the answers.
function otherTab() {
  if (off() || shown || !S.run) return;
  shown = true;
  held = '';
  const run = S.run;
  const me = S.me;
  const inQuiz = !!S.quiz || !!run.practice || !!run.corrections; // or waiting for the teacher's start
  clearInterval(S.timer);
  clearInterval(S.poll);
  dropUnsent();
  hideFsOverlay();
  disposeEditor();
  if (S.monitor) S.monitor.disarm(false);
  Object.values(S.models).forEach((m) => m && !m.isDisposed() && m.dispose());
  exitFullscreen();
  resetState();
  S.run = run;
  S.me = me;
  // Taking it back loads the answers from the server (and anything the other tab hadn't sent yet).
  const btn = h('button', { class: 'btn primary', type: 'button', text: 'Use this tab' });
  const msg = h('p', { class: 'error', role: 'alert' });
  btn.addEventListener('click', () => (inQuiz ? beginQuiz(btn, msg, 'Use this tab') : agreeAndWait(btn, msg, 'Use this tab')));
  mount(entry(h('div', { class: 'panel' },
    h('p', { class: 'eyebrow', text: run.title }),
    h('div', { class: 'heading' }, h('h1', { text: 'This quiz is open in another tab' })),
    btn, msg)));
  btn.focus();
}

// Another tab in this browser took it: stop now rather than at the next heartbeat. Not while turning in:
// the server's answer to that decides.
window.addEventListener('storage', (e) => {
  if (!held || e.key !== held || !e.newValue || S.submitting) return;
  let v = null;
  try { v = JSON.parse(e.newValue); } catch (x) { return; }
  if (v && v.tab !== BQ.tab && S.monitor && S.monitor.armed) otherTab();
});
// Closed or reloading: the page that opens next takes the quiz without a note for the teacher.
window.addEventListener('pagehide', () => {
  if (!held) return;
  const v = owner(held);
  if (v && v.tab !== BQ.tab) return;
  if (api && api.tabGone) api.tabGone();
  try { localStorage.removeItem(held); } catch (e) { /* nothing kept */ }
});

export { claimed, mayKeep, otherTab };
