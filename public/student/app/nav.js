// Getting around: the question sheet and navigator, the review screen, the game, the timer.

import { BQ, S, cfg } from './state.js';
import { h, plural, toast } from './dom.js';
import { icon } from './theme.js';
import { isAnswered, lockIcon, mmss, nextPartRow, partNow, partTimeUp, rangeOf, serverNow, timedNav, timedParts } from './answers.js';
import { go, lockOn, lockedAt, openReview, partToFinish, reviewButtons, reviewPart } from './quiz.js';
import { isMarked } from './marks.js';
import { holdFocus, submitNow, timedExam } from './overlays.js';

// One question's number: answered, marked for review, current, locked (a part that's finished: a lock in its corner).
function sheetDot(q, i, onPick, locked) {
  const done = isAnswered(q);
  const marked = isMarked(q);
  const here = i === S.idx && !S.reviewOpen; // the review page isn't on any one question
  return h('button', {
    type: 'button', class: 'sheet-dot' + (done ? ' answered' : '') + (here ? ' current' : '') + (marked ? ' marked' : '') + (locked ? ' locked' : ''),
    'aria-label': `Question ${i + 1}${q.name ? `, ${q.name}` : ''}${done ? ', answered' : ''}${marked ? ', marked for review' : ''}${locked ? ', locked' : ''}`, 'aria-current': here ? 'step' : null,
    title: locked ? `Question ${i + 1}, locked` : q.name ? `${i + 1}. ${q.name}` : null,
    onclick: () => onPick(i), disabled: locked || lockedAt(i) || null,
  }, locked ? lockIcon(11) : null, String(i + 1));
}
function renderSheet() {
  if (!S.el || !S.quiz) return;
  const n = S.quiz.questions.length;
  S.el.jump.replaceChildren(h('span', {}, h('span', { class: 'q-jump-word', text: 'Question ' }), `${S.idx + 1} of ${n}`), chevronUp());
  S.el.jump.setAttribute('aria-label', `Question ${S.idx + 1} of ${n}. Show all questions`);
}
// The key and every question by part, numbered: for the panel and the review page. With locked parts, the
// parts up to the one under way: the ones before it locked, and the next opens from its review.
function questionGrid(onPick) {
  const part = reviewPart();
  const parts = part ? S.parts.slice(0, part.n) : S.parts && S.parts.length ? S.parts : [{ title: 'Questions', start: 0, end: S.quiz.questions.length - 1 }];
  const legend = h('p', { class: 'nav-legend', 'aria-hidden': 'true' },
    h('span', {}, h('span', { class: 'sheet-dot mini answered' }), 'Answered'),
    h('span', {}, h('span', { class: 'sheet-dot mini marked' }), 'For review'),
    S.reviewOpen ? null : h('span', {}, h('span', { class: 'sheet-dot mini current' }), 'Current'));
  return [legend, ...parts.map((p) => {
    const range = rangeOf(p);
    const locked = !!part && p.n < part.n;
    return h('section', { class: 'nav-part', 'aria-label': `${p.title}, ${range}${locked ? ', locked' : ''}` },
      h('h3', {}, p.title, h('span', { class: 'nav-range', text: ` ${range}` })),
      h('div', { class: 'nav-grid' }, S.quiz.questions.slice(p.start, p.end + 1).map((q, k) => sheetDot(q, p.start + k, onPick, locked))));
  }), timedNav() ? nextPartRow(S.reviewOpen) : S.reviewOpen ? null : laterPartRow()];
}
// Untimed locked parts, in the question list: the part after this one (its review's button names it there).
// No lock: that means a part that's finished.
function laterPartRow() {
  const p = partToFinish();
  const next = p && S.parts[p.n];
  if (!next) return null;
  return h('div', { class: 'next-part' }, h('span', { class: 'np-text' }, h('b', { text: next.title }), ` ${rangeOf(next)}`),
    h('span', { class: 'np-when', text: 'Opens after this part' }));
}
function reviewView() {
  const now = reviewPart(); // locked parts: this part's questions (the grid shows the locked ones before it)
  const qs = now ? S.quiz.questions.slice(now.start, now.end + 1) : S.quiz.questions;
  const done = qs.filter(isAnswered).length;
  const marked = qs.filter(isMarked).length;
  return h('div', { class: 'qview review' },
    h('h1', { id: 'q-heading', tabindex: '-1', text: 'Check your work' }),
    h('p', { class: 'muted', text: `${done} of ${plural(qs.length, 'question')} answered${now && now.n > 1 ? ` in ${now.title}` : ''}${marked ? `, ${marked} for review` : ''}.` }),
    ...questionGrid(go));
}
// Play snake's icon
const gameIcon = () => icon('game', 18, { class: 'game-glyph' });
// Done before time is up on a timed exam: snake (snake.js) in a dialog, while they wait. Still in the quiz.
// mirror: the teacher's Watch copy of it (watch.js), drawn from what the student sends.
function openGame(mirror = false) {
  if (S.done || !S.el || !BQ.snake || S.el.wrap.querySelector('.modal-backdrop')) return;
  if (!mirror && (cfg.watch || (S.el.gameBtn && S.el.gameBtn.disabled))) return;
  let backdrop;
  let release = null;
  const close = () => { backdrop.remove(); release(); };
  const x = h('button', { class: 'btn small ghost nav-close', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: close }, closeIcon());
  backdrop = h('div', { class: 'modal-backdrop' },
    h('div', { class: 'modal game-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'game-title' },
      h('div', { class: 'nav-head' }, h('h2', { id: 'game-title', text: 'Snake' }), x),
      BQ.snake({ watch: mirror })));
  S.el.wrap.append(backdrop);
  release = holdFocus(backdrop, close);
  const play = backdrop.querySelector('.snake button');
  (play || x).focus();
}
const chevronUp = () => icon('chevronUp', 16, { 'stroke-width': 2.5 });

// Every question, numbered and grouped by part, to jump to any of them.
function openNavigator() {
  if (S.done || !S.el || S.el.wrap.querySelector('.modal-backdrop')) return;
  let backdrop;
  let release = null;
  const close = () => { backdrop.remove(); release(); };
  const pick = (i) => { backdrop.remove(); release(false); go(i); };
  const x = h('button', { class: 'btn small ghost nav-close', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: close }, closeIcon());
  const toReview = h('button', { class: 'btn', type: 'button', text: 'Review', onclick: () => { backdrop.remove(); release(false); openReview(); } });
  backdrop = h('div', { class: 'modal-backdrop nav-pop' },
    h('div', { class: 'modal q-navigator', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nav-title' },
      h('div', { class: 'nav-head' }, h('h2', { id: 'nav-title', text: `Question ${S.idx + 1} of ${S.quiz.questions.length}` }), x),
      ...questionGrid(pick),
      h('div', { class: 'nav-foot' }, toReview)));
  // It opens just above the bottom bar, like a menu from its button.
  const bar = S.el.next.closest('.qnav');
  if (bar) backdrop.style.paddingBottom = `${Math.max(16, Math.round(S.el.wrap.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + 8))}px`;
  S.el.wrap.append(backdrop);
  release = holdFocus(backdrop, close);
  const cur = backdrop.querySelector('.sheet-dot.current:not(.mini)');
  (cur || x).focus();
}
const closeIcon = () => icon('x', 18);

function startTimer() {
  clearInterval(S.timer);
  // a small line above the clock (which part, or Paused), or the clock alone
  const lines = (top, digits) => {
    if (!S.el.timerDigits) {
      S.el.timerPart = h('span', { class: 'timer-part' });
      S.el.timerDigits = h('span');
      S.el.timer.replaceChildren(S.el.timerPart, S.el.timerDigits);
      S.el.timer.classList.add('parts');
    }
    S.el.timerPart.textContent = top;
    S.el.timerDigits.textContent = digits;
  };
  const plain = (text) => {
    if (S.el.timerDigits) { S.el.timerDigits = S.el.timerPart = null; S.el.timer.classList.remove('parts'); }
    S.el.timer.textContent = text;
  };
  const tick = () => {
    const paused = !!S.pausedAt; // the teacher paused the quiz: the clock holds
    S.el.timer.classList.toggle('paused', paused);
    S.el.timer.setAttribute('aria-label', paused ? 'Paused, time left' : 'Time left');
    if (!S.deadline) { if (paused) lines('Paused', ''); else plain(''); return; }
    // timed parts: the part's own clock, and which part it is above it
    const tp = timedParts();
    const n = tp ? partNow() : 0;
    const left = Math.max(0, (tp ? S.partEnds[n - 1] : S.deadline) - serverNow());
    const quizLeft = Math.max(0, S.deadline - serverNow());
    if (tp || paused) lines(paused ? 'Paused' : `Part ${n} of ${S.partEnds.length}`, mmss(left));
    else plain(mmss(left));
    if (tp) {
      if (S.warnPart !== n) { S.warnPart = n; S.warned = {}; } // the warnings again for each part
      for (const el of S.el.wrap.querySelectorAll('[data-part-left]')) el.textContent = mmss(left);
      if (S.reviewOpen) reviewButtons();
      if (lockOn() && !cfg.watch && n - 1 > (S.locked || 0)) partTimeUp(n - 1);
    }
    S.el.timer.classList.toggle('warn', !paused && left < 5 * 60000 && left >= 60000);
    S.el.timer.classList.toggle('crit', !paused && left < 60000);
    for (const mins of [5, 1]) {
      if (left > mins * 60000 + 1000) S.warned[mins] = false; // re-arm after extra time
      else if (!S.warned[mins] && left > 0) {
        S.warned[mins] = true;
        // a part that ends before the quiz does: its own time, not the quiz's
        const where = tp && S.partEnds[n - 1] < S.deadline - 1000 ? ' in this part' : '';
        if (left > (mins - 1) * 60000 + 30000 && !cfg.watch) toast(`${plural(mins, 'minute')} left${where}.`, 6000);
      }
    }
    if (quizLeft <= 0 && !cfg.watch) submitNow('time');
    const locked = timedExam(); // the class's time is up and they have extra: they can turn in now
    if (S.lockedIn && !locked && left > 0) {
      if (S.reviewOpen) reviewButtons();
      if (!cfg.watch) toast('You can submit now.', 6000);
    } else if (!S.lockedIn && locked && S.reviewOpen) reviewButtons(); // added time that keeps them in
    S.lockedIn = locked;
  };
  tick();
  S.tickTimer = tick; // pausing or going on redraws it at once (setPaused)
  S.timer = setInterval(tick, 250);
}

// ---------- overlays ----------
// While a dialog or overlay is up, the quiz behind it can't be reached (inert), Tab stays inside it,
// Esc does onEscape (if any), and closing puts focus back where it was. Returns the close function.
// A message the teacher sent to everyone taking the quiz.

export { gameIcon, openGame, openNavigator, renderSheet, reviewView, startTimer };
