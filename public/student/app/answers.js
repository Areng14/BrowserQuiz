// Saving: the connection, answers and when they reach the server, and the parts with their directions.

import { BQ, ERRORS, PARTS, S, api, cfg } from './state.js';
import { announce, h, plural, toast } from './dom.js';
import { icon } from './theme.js';
import { screenJoin } from './entry.js';
import { lockOn, renderQuestion, toTop } from './quiz.js';
import { toggleScratch } from './scratch.js';
import { renderSheet } from './nav.js';
import { endQuiz, leaveQuiz, showNotice, signedOut } from './overlays.js';
import { mayKeep, otherTab } from './tabs.js';

// ---------- connection + save state ----------
function onBeat(res, info) {
  if (!S.el) return;
  if (S.padSending) { S.padSent = S.padSending; S.padSending = null; }
  if (res && res.now) S.skew = res.now - Date.now();
  const resumed = !!S.pausedAt && !!res && !res.paused && !res.done; // the clocks moved on by the time it was paused
  const wasLeft = S.deadline ? clockLeft() : 0;
  let shorter = false;
  if (res && res.deadline && res.deadline !== S.deadline) { // the teacher added time, or moved the end time
    if (S.deadline && !resumed) {
      if (res.deadline > S.deadline + 30000) toast('Your teacher gave you more time.', 6000);
      else if (res.deadline < S.deadline - 30000) shorter = true;
    }
    S.deadline = res.deadline;
  }
  if (res && res.turnInAt !== undefined) S.turnInAt = res.turnInAt || 0; // added time can keep them in until its end
  if (res && res.partEnds) S.partEnds = res.partEnds; // added time moves the parts along too
  if (shorter && !cfg.watch) {
    const msg = shortened(wasLeft);
    if (S.tickTimer) S.tickTimer(); // the clock shows the new time with it
    if (msg) toast(msg, 6000);
  }
  if (res && res.parts) takeParts(res.parts);
  if (res && res.done && !S.submitting) { sendLast(); return endQuiz('mine'); } // the teacher ended this student's quiz (or time ran out offline)
  if (res && (res.paused || 0) !== (S.pausedAt || 0)) setPaused(res.paused || 0);
  if (res && res.held && S.monitor) S.monitor.answersDirty = true; // not taken while paused: they go after
  if (res && res.notice && res.notice.id !== S.noticeId) { S.noticeId = res.notice.id; showNotice(res.notice.text); }
  if (res && res.note && res.note.id !== S.noteId) { S.noteId = res.note.id; showNotice(res.note.text); }
  setOnline(true);
  // the server has them all, unless something changed while this heartbeat was on its way
  if (info && info.answers && !res.held && S.monitor && !S.monitor.answersDirty) {
    if (S.saveState === 'saving') setSave('saved');
    clearUnsent();
  }
}
function onBeatError(err, failures) {
  if (S.done || !S.el) return;
  if (err && err.code === 'run_closed') { sendLast(); return endQuiz('ended'); }
  if (err && err.code === 'other_tab') return otherTab();
  if (err && err.code === 'no_attempt') return leaveQuiz(signedOut);
  if (err && err.code === 'other_network') return leaveQuiz(() => screenJoin(ERRORS.other_network));
  if (failures >= 2) setOnline(false);
}
function setOnline(ok) {
  if (!S.el || !S.el.conn) return;
  S.el.conn.hidden = ok;
  if (!ok) setSave('offline');
  else if (S.saveState === 'offline') setSave(S.monitor && S.monitor.answersDirty ? 'saving' : 'saved');
}
// A part's answers went in with it being done (api.partDone): the server has them all, so "Saving…" can't
// wait for a heartbeat that has nothing left to send.
function partSaved() {
  if (S.monitor) S.monitor.answersDirty = false;
  if (S.saveState === 'saving') setSave('saved');
}
function setSave(state) {
  if (!S.monitor) return; // preview: nothing is saved
  if (state === S.saveState && S.el && S.el.save && S.el.save.textContent) return;
  S.saveState = state;
  if (!S.el || !S.el.save) return;
  S.el.save.textContent = state === 'saved' ? 'Saved' : state === 'saving' ? 'Saving…' : 'Not saved yet';
  S.el.save.classList.toggle('bad', state === 'offline');
}

// ---------- answers ----------
function codeAnswer(q) {
  let a = S.answers[q.id];
  if (!a) {
    a = { language: q.languages[0], code: {} };
    for (const l of q.languages) a.code[l] = (q.starter && q.starter[l]) || '';
    S.answers[q.id] = a;
  }
  return a;
}
function restoreAnswers(saved) {
  const out = {};
  for (const q of S.quiz.questions) {
    if (typeof saved[q.id + '~why'] === 'string') out[q.id + '~why'] = saved[q.id + '~why'];
    const v = saved[q.id];
    if (v == null) continue;
    if (q.type === 'code') {
      const a = { language: q.languages.includes(v.language) ? v.language : q.languages[0], code: {} };
      for (const l of q.languages) a.code[l] = (q.starter && q.starter[l]) || '';
      if (typeof v.code === 'string') a.code[a.language] = v.code;
      out[q.id] = a;
    } else {
      out[q.id] = v;
    }
  }
  return out;
}
function serializeAnswers() {
  const out = {};
  for (const q of S.quiz.questions) {
    if (S.answers[q.id + '~why'] != null) out[q.id + '~why'] = S.answers[q.id + '~why']; // corrections: what went wrong
    const a = S.answers[q.id];
    if (a == null) continue;
    out[q.id] = q.type === 'code' ? { language: a.language, code: a.code[a.language] } : a;
  }
  return out;
}
function isAnswered(q) {
  const a = S.answers[q.id];
  if (a == null) return false;
  if (q.type === 'multi') return Array.isArray(a) && a.length > 0;
  if (q.type === 'text' || q.type === 'math') return String(a).trim() !== '';
  if (q.type === 'graph') return Array.isArray(a) && a.length > 0;
  if (q.type === 'code') return (a.code[a.language] || '').trim() !== ((q.starter && q.starter[a.language]) || '').trim();
  if (q.type === 'output' || q.type === 'essay') return String(a).trim() !== '';
  if (q.type === 'fill') return Array.isArray(a) && a.some((x) => String(x || '').trim());
  if (q.type === 'trace') return Array.isArray(a) && a.some((r) => Array.isArray(r) && r.some((x) => String(x || '').trim()));
  return true;
}
function setAnswer(qid, value) {
  if (value === undefined) delete S.answers[qid];
  else S.answers[qid] = value;
  changedAt.set(String(qid).split('~')[0], Math.round(performance.now()));
  if (S.monitor) S.monitor.markAnswersDirty(String(qid).split('~')[0]);
  keepUnsent();
  if (S.saveState !== 'offline') setSave('saving');
  renderSheet();
}

// ---------- parts + directions ----------
// Back-to-back questions of the same type form a part, unless the teacher divided the quiz into sections:
// each section is a part, whatever its questions' types. Entering a part the first time shows its directions.
// types: each question's type, in order. sections: [{ start, title, directions }] from the server.
function partsFor(types, sections) {
  const starts = new Map((sections || []).map((sec) => [sec.start, sec]));
  const parts = [];
  types.forEach((type, i) => {
    const last = parts[parts.length - 1];
    if (starts.has(i)) parts.push({ type, types: [type], start: i, end: i, section: starts.get(i) });
    else if (last && (last.section || last.type === type)) { last.end = i; if (!last.types.includes(type)) last.types.push(type); }
    else parts.push({ type, types: [type], start: i, end: i });
  });
  // an untitled section is named after its questions' type while they're all one type, as the quiz maker names it
  let made = 0;
  parts.forEach((p, n) => {
    p.n = n + 1;
    if (p.section) made++;
    const kind = (PARTS[p.type] || { title: 'Questions' }).title;
    p.title = p.section ? p.section.title || (p.types.length === 1 && PARTS[p.type] ? kind : `Section ${made}`) : kind;
  });
  return parts;
}
function buildParts(questions) {
  const custom = S.quiz.directions || {};
  const parts = partsFor(questions.map((q) => q.type), S.quiz.sections);
  for (const p of parts) {
    // A section's own directions, or else each of its kinds' (the teacher's for that kind, or the built-in).
    const inPart = questions.slice(p.start, p.end + 1);
    const partial = inPart.some((q) => q.type === 'multi') && inPart.every((q) => q.type !== 'multi' || q.partialCredit);
    const textOf = (t) => custom[t] || (t === 'multi' && partial ? 'Each right choice earns credit, and each wrong one takes it back.' : (PARTS[t] || { text: '' }).text);
    if (p.section && p.section.directions) p.md = p.section.directions;
    else if (p.types.length > 1) p.list = p.types.map((t) => [(PARTS[t] || { title: t }).title, textOf(t)]);
    else p.text = textOf(p.type);
  }
  return parts;
}
const partOf = (i) => S.parts.find((p) => i >= p.start && i <= p.end);

// With locked parts, a later part's questions come only as it opens (part-done, or a heartbeat for a page
// that was offline then): until then the page has each one's place (later: true, its type and points).
function takeParts(p) {
  if (!p || !S.quiz) return;
  let here = false;
  for (const q of p.questions || []) {
    const i = S.quiz.questions.findIndex((x) => x.id === q.id);
    if (i < 0 || !S.quiz.questions[i].later) continue;
    S.quiz.questions[i] = q;
    if (i === S.idx) here = true;
  }
  if (p.shared) S.quiz.shared = Object.assign({}, S.quiz.shared, p.shared);
  if (p.sections) { S.quiz.sections = p.sections; S.parts = buildParts(S.quiz.questions); } // with their directions now
  if (here && S.el && !S.reviewOpen) renderQuestion();
}
// The part being worked on (or one before it) that the page has only the places of
function missingPart() {
  if (!S.quiz || !S.parts || !S.quiz.lockParts) return false;
  const upTo = timedParts() ? partNow() : (S.locked || 0) + 1;
  return S.quiz.questions.some((q, i) => q.later && partOf(i) && partOf(i).n <= upTo);
}
const rangeOf = (p) => (p.start === p.end ? `Question ${p.start + 1}` : `Questions ${p.start + 1}-${p.end + 1}`);

// Timed parts: each part has its own clock, one after another (S.partEnds, on the server's clock). The
// student can't move on before a part's time is up; when it is, the part locks and the next one starts.
const timedParts = () => !!(S.partEnds && S.parts && S.parts.length > 1 && S.partEnds.length === S.parts.length);
const timedNav = () => timedParts() && lockOn();
// The server's clock, held where it stopped while the teacher has the quiz paused (S.pausedAt)
const serverNow = () => { const t = Date.now() + (S.skew || 0); return S.pausedAt ? Math.min(t, S.pausedAt) : t; };
// the part whose clock is running (from 1)
function partNow() {
  const over = S.partEnds.filter((e) => e <= serverNow()).length;
  return Math.min(Math.max(over, S.locked || 0) + 1, S.partEnds.length);
}
const partLeft = (n) => Math.max(0, S.partEnds[n - 1] - serverNow());
// what the clock shows: the part's time with timed parts, else the quiz's
const clockLeft = () => Math.max(0, (timedParts() ? S.partEnds[partNow() - 1] : S.deadline) - serverNow());
// The end time came sooner: the toast for it. What's left, as the clock shows it, unless the clock didn't move (a later part's
// time) or is held (paused). Out of time: nothing, the quiz turns itself in.
function shortened(wasLeft) {
  const left = clockLeft();
  if (left <= 0) return null;
  // the "5 minutes left" warnings this already covers, so they don't replace it
  S.warned = S.warned || {};
  for (const m of [5, 1]) if (left <= m * 60000 + 1000) S.warned[m] = true;
  const moved = !S.pausedAt && left < wasLeft - 30000;
  const rest = left < 60000 ? 'Less than a minute' : plural(Math.floor(left / 60000), 'minute');
  return moved ? `Your teacher shortened the quiz. ${rest} left.` : 'Your teacher shortened the quiz.';
}
const mmss = (ms) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
// The next part, locked until this one's time is up (the question list and the review page).
function nextPartRow(withMinutes) {
  if (!timedNav()) return null;
  const n = partNow();
  const next = S.parts[n];
  if (!next) return null;
  const mins = Math.round((S.partEnds[n] - S.partEnds[n - 1]) / 60000); // their own, with extra time
  return h('div', { class: 'next-part' }, lockIcon(),
    h('span', { class: 'np-text' }, h('b', { text: next.title }), ` ${rangeOf(next)}${withMinutes ? `, ${plural(mins, 'minute')}` : ''}`),
    h('span', { class: 'np-when' }, 'Opens in ', h('span', { class: 'np-left', 'data-part-left': '', text: mmss(partLeft(n)) })));
}
const lockIcon = (size = 18) => icon('lock', size);
// The teacher paused the quiz, or went on (at: when this student's clock stopped, on the server's
// clock, or 0). Paused, every clock holds and the questions are hidden; nothing they do counts.
function setPaused(at) {
  const was = !!S.pausedAt;
  S.pausedAt = at || 0;
  if (!S.el || S.done || S.submitting || was === !!at) return; // turning in: that decides (submitNow)
  if (at) {
    // whatever's open over the quiz waits (the teacher's messages stay)
    for (const b of [...S.el.wrap.querySelectorAll('.modal-backdrop')]) if (b._release && !b.classList.contains('notice-backdrop')) { b.remove(); b._release(false); }
    if (!S.el.scratch.hidden) toggleScratch(false);
  }
  renderQuestion();
  if (S.tickTimer) S.tickTimer(); // the clock says Paused, or runs, now rather than at its next tick
  toTop();
  if (!cfg.watch) {
    const head = document.getElementById('q-heading');
    if (head && !S.el.wrap.querySelector('.modal-backdrop')) head.focus({ preventScroll: true });
    if (!at) announce('The quiz is back on.');
  }
}
function pausedView() {
  return h('div', { class: 'qview paused-view', role: 'status' },
    h('span', { class: 'paused-mark' }, pauseGlyph(20)),
    h('h1', { id: 'q-heading', tabindex: '-1', text: 'Your teacher paused the quiz' }));
}
const pauseGlyph = (size) => icon('pause', size, { fill: 'currentColor', stroke: 'none' });

// A part's time is up: its last answers go in, it locks, and the next part's directions come up.
async function partTimeUp(done) {
  if (S.moving || S.done || S.submitting || !S.el) return;
  S.moving = true;
  // whatever's open over the quiz (the question list, snake) was for the part that ended
  for (const b of [...S.el.wrap.querySelectorAll('.modal-backdrop')]) if (b._release && !b.classList.contains('notice-backdrop')) { b.remove(); b._release(false); }
  try {
    const r = await api.partDone(done, serializeAnswers(), changesOut());
    S.locked = Math.max(S.locked || 0, r.locked || done);
    takeParts(r.parts);
    partSaved();
  } catch (e) {
    if (e.code === 'other_tab') { S.moving = false; return otherTab(); }
    S.locked = Math.max(S.locked || 0, done); // offline: the server locks it on time anyway
  }
  S.moving = false;
  const next = S.parts[done];
  if (S.done || !S.el || !next) return;
  S.timeUpFor = done;
  announce(`Time's up for Part ${done}.`);
  S.reviewOpen = false;
  S.idx = next.start;
  S.dirOpen = true;
  renderQuestion();
  toTop();
  const head = document.getElementById('q-heading');
  if (head) head.focus({ preventScroll: true });
}

// Answers the server doesn't have yet (offline, or typed in the seconds before a reload or a dead
// battery) stay in this browser until a heartbeat saves them. Back on this page, they're used if they're
// newer than the server's last word from this student (so an older copy here can't undo work done on
// another computer since). Cleared once saved, and on turn-in. Never from a tab another one took over from
// (tabs.js): what it has is older than what that tab loaded.
const unsentKey = () => 'bq-unsent:' + [S.run && (S.run.id || S.run.code || S.run.title), S.me && S.me.name, S.tag || ''].join(':');
let unsentTimer = 0;
function writeUnsent() {
  unsentTimer = 0;
  if (!mayKeep()) return;
  try { localStorage.setItem(unsentKey(), JSON.stringify({ at: Date.now() + (S.skew || 0), tab: BQ.tab, answers: serializeAnswers() })); } catch (e) { /* kept on the server only */ }
}
function keepUnsent() {
  if (cfg.preview || cfg.watch || cfg.demo || !S.monitor) return;
  clearTimeout(unsentTimer);
  unsentTimer = setTimeout(writeUnsent, 300);
}
// Reloaded or closed before that: kept now, as the page goes.
window.addEventListener('pagehide', () => { if (unsentTimer) { clearTimeout(unsentTimer); writeUnsent(); } });
// Another tab has the quiz (tabs.js): nothing more is kept here, and what this tab kept goes (the other tab
// already took it, if it shares this browser; if not, it may be typing after the takeover).
function dropUnsent() {
  clearTimeout(unsentTimer);
  unsentTimer = 0;
  try {
    const v = JSON.parse(localStorage.getItem(unsentKey()) || 'null');
    if (v && v.tab && v.tab === BQ.tab) localStorage.removeItem(unsentKey());
  } catch (e) { /* nothing kept */ }
}
// When each answer the server may not have yet last changed, on the page's steady clock (performance.now:
// setting the computer's clock doesn't move it). They go with the answers: ones that arrive after time ran
// out (back from offline) count only if they changed before (server: late.js). Done with once saved.
const changedAt = new Map();
const changesOut = () => Object.fromEntries(changedAt);
// The quiz ended while this page was offline or between heartbeats (the teacher closed it, time ran out):
// its last answers, typing and events go once more, for what was done before then. The page goes to the end
// screen either way.
function sendLast() {
  if (!S.monitor || cfg.preview || cfg.watch || cfg.demo) return;
  const edits = S.monitor.takeEdits();
  const late = S.monitor.takeLate();
  if (changedAt.size || edits.length || late.length) api.submit(serializeAnswers(), edits, late, changesOut()).catch(() => {});
}
function clearUnsent() {
  changedAt.clear();
  clearTimeout(unsentTimer);
  unsentTimer = 0;
  try { localStorage.removeItem(unsentKey()); } catch (e) { /* nothing kept */ }
}
// For leaving the quiz: a function that removes the answers kept in this browser, to call once the server
// has them (the state the key is made from is gone by then). Marks and the scratchpad stay, for Continue.
function forgetKept() {
  const key = unsentKey();
  return () => { try { localStorage.removeItem(key); } catch (e) { /* nothing kept */ } };
}
// What a quiz leaves in this browser (unsent answers, marks, the scratchpad) goes once nothing has touched it
// for a day: a laptop that died offline in a lab doesn't keep a student's answers for the next one. Ones from
// before they carried a time get one now.
const KEPT = /^bq-(unsent|marks|scratch):/;
function sweepKept() {
  try {
    const old = Date.now() - 24 * 3600000;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !KEPT.test(k)) continue;
      let v = null;
      try { v = JSON.parse(localStorage.getItem(k)); } catch (e) { /* not readable: goes */ }
      if (!v || typeof v !== 'object') localStorage.removeItem(k);
      else if (!v.at) localStorage.setItem(k, JSON.stringify(Object.assign(v, { at: Date.now() })));
      else if (v.at < old) localStorage.removeItem(k);
    }
  } catch (e) { /* storage off: nothing kept */ }
}
function takeUnsent(savedAt) {
  try {
    const v = JSON.parse(localStorage.getItem(unsentKey()) || 'null');
    if (v && v.answers && typeof v.answers === 'object' && v.at > (savedAt || 0)) return v.answers;
  } catch (e) { /* nothing kept */ }
  return null;
}

export { buildParts, changesOut, clearUnsent, dropUnsent, forgetKept, sweepKept, missingPart, partSaved, takeParts, codeAnswer, isAnswered, lockIcon, mmss, nextPartRow, onBeat, onBeatError, partLeft, partNow, partOf, partTimeUp, partsFor, pausedView, rangeOf, restoreAnswers, serializeAnswers, serverNow, setAnswer, setPaused, takeUnsent, timedNav, timedParts };
