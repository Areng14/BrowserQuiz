// Grading by question: one question across every student.

import { dash } from './state.js';
import { ICONS, api, h, icon, iconButton, labeled, mount, plural, post, tip } from './core.js';
import { aiDialog } from './ai.js';
import { bench } from './bench.js';
import { typeIn } from './typein.js';
import { moreMenu } from './cells.js';
import { setHash, shell } from './home.js';
import { showRun } from './run.js';

// ---------- grading by question ----------
// One question at a time, across the class: everyone who got it down the left (their points for it, or
// Not graded), the one picked on the right with the rubric, points and feedback. Save and next goes on to
// the next one still to grade. AI grades count as graded: the teacher chose AI, and can still change one.
// #grade/<run id>/<question id>, or #grade/<run id>//<attempt id> for one student's first answer to grade
// Code that didn't run, or failed an example, comes to the teacher instead of the tests' score (grade.js brokenCode)
const BROKE = { compile: "Didn't compile", crash: 'Crashed', sample: 'Failed an example', none: 'Failed every test' };
const SENT = { compile: "Sent to you: it didn't compile", crash: 'Sent to you: it crashed on every test', sample: 'Sent to you: it failed an example test', none: 'Sent to you: it failed every test' };
// Corrections left as they were in the quiz, or without the reason asked for: not fixes (corrections.js markKept)
const KEPT = { same: 'Same as in the quiz', why: 'No reason given' };
const QTYPE = { single: 'Multiple choice', multi: 'Select-all', text: 'Short answer', math: 'Math', graph: 'Graph', output: 'Predict the output', trace: 'Trace table', fill: 'Fill in the blanks', essay: 'Written answer', code: 'Code' };
// Names hidden (Settings, on unless turned off): Student 1, 2, ... instead
const hidden = () => !(dash.who && dash.who.hideNames === false);
// the sidebar as on the quiz's own page (run.js), so going to grade and back doesn't move it
const tabOf = (runId) => (dash.openRuns && dash.openRuns.some((r) => r.id === runId) ? 'open' : ['grades', 'recent'].includes(dash.tab) ? dash.tab : 'give');
async function showGrade(runId, qid, opts) {
  const o = opts || {};
  const seq = ++dash.navSeq;
  let data;
  const which = qid ? `?q=${encodeURIComponent(qid)}` : o.attempt ? `?attempt=${encodeURIComponent(o.attempt)}` : '';
  try { data = await api(`/api/t/runs/${encodeURIComponent(runId)}/grade${which}`); } catch (e) {
    if (e.message !== 'login') mount(shell(tabOf(runId), h('section', { class: 't-section' }, h('p', { class: 't-error', text: e.message }))));
    return;
  }
  if (seq !== dash.navSeq) return;
  const qs = data.questions;
  const at = qs.findIndex((x) => x.id === data.q);
  const q = qs[at];
  setHash('#grade/' + encodeURIComponent(runId) + (q ? '/' + encodeURIComponent(q.id) : ''), true);
  document.title = `Grade - ${data.run.title} - BrowserQuiz`;
  const back = h('a', { class: 't-link t-back', href: '#run/' + encodeURIComponent(runId) }, icon(ICONS.back, 16), data.run.title);
  if (!q) { showRun(runId, true); return; } // nothing to grade here: back to the quiz's page
  // Save and next on this question's last answer to grade: on to the next question that has some
  const onTo = o.after && !q.toGrade && [...qs.slice(at + 1), ...qs.slice(0, at)].find((x) => x.toGrade);
  if (onTo) { showGrade(runId, onTo.id, { moved: true }); return; }
  const students = data.students;
  const graded = (s) => s.x.state === 'done' && !s.x.review;
  // who's on the right: the one asked for, the next one still to grade after the one just saved, or the first not graded
  let cur = students.find((s) => s.attemptId === o.pick || (s.attemptId === o.attempt && !graded(s)));
  if (o.after) {
    const i = students.findIndex((s) => s.attemptId === o.after);
    cur = [...students.slice(i + 1), ...students.slice(0, i + 1)].find((s) => !graded(s)) || students[i];
  }
  if (!cur) cur = students.find((s) => !graded(s)) || students[0];
  const nameOf = (s) => (hidden() ? `Student ${students.indexOf(s) + 1}` : s.name);
  const label = (x) => `Question ${x.n}: ${QTYPE[x.type] || x.type}${x.title ? `, ${x.title}` : ''}${x.toGrade ? ` (${x.toGrade} to grade)` : ''}`;
  const go = (x) => showGrade(runId, x.id);
  const prevQ = iconButton(h('button', { class: 'btn', type: 'button', disabled: at === 0, onclick: () => go(qs[at - 1]) }), 'prev', 'Previous question');
  const nextQ = iconButton(h('button', { class: 'btn', type: 'button', disabled: at === qs.length - 1, onclick: () => go(qs[at + 1]) }), 'next', 'Next question');
  const pickQ = h('select', { class: 'input t-gq-select', 'aria-label': 'Question' }, qs.map((x) => h('option', { value: x.id, text: label(x), selected: x.id === q.id })));
  pickQ.addEventListener('change', () => go(qs.find((x) => x.id === pickQ.value)));
  const done = students.filter(graded).length;
  // Grade with AI: this question's answers still to grade, or every question's, in the background. While it
  // runs, how far it's got; when it ends, the page again with its grades.
  const job = data.ai;
  const allToAi = qs.reduce((n, x) => n + x.toAi, 0); // answers the AI hasn't suggested a grade for yet
  let aiBtn = h('button', { class: 'btn', type: 'button' });
  const aiMsg = h('span', { class: 't-small t-muted', role: 'status' });
  const progress = (j) => labeled(aiBtn, 'spark', `Grading with AI… ${j.graded + j.failed} of ${j.total}`);
  const stay = () => ({ pick: cur && cur.attemptId });
  if (job && job.running) {
    aiBtn.disabled = true;
    progress(job);
    const poll = async () => {
      if (seq !== dash.navSeq) return;
      let j;
      try { j = (await api(`/api/t/runs/${encodeURIComponent(runId)}/grade?ai=1`)).ai; } catch (e) { return; }
      if (seq !== dash.navSeq) return;
      if (j && j.running) { progress(j); setTimeout(poll, 2000); } else showGrade(runId, q.id, Object.assign(stay(), { aiEnded: true }));
    };
    setTimeout(poll, 2000);
  } else {
    const after = (text) => showGrade(runId, q.id, Object.assign(stay(), { note: text }));
    const thisOne = () => aiDialog(runId, null, after, { id: q.id, n: q.n });
    const all = () => aiDialog(runId, null, after);
    if (q.toAi && allToAi > q.toAi) {
      // both make sense: which, from a menu
      const [mb, menu] = moreMenu('Grade with AI', 'gq:ai', [
        { text: `Question ${q.n} (${plural(q.toAi, 'answer')})`, onclick: thisOne },
        { text: `All questions (${plural(allToAi, 'answer')})`, onclick: all }], null, { text: 'Grade with AI' });
      mb.classList.remove('small');
      mb.prepend(icon(ICONS.spark, 16));
      aiBtn = h('span', { class: 't-gq-aimenu' }, mb, menu);
    } else {
      labeled(aiBtn, 'spark', 'Grade with AI');
      aiBtn.hidden = !allToAi;
      aiBtn.addEventListener('click', q.toAi ? thisOne : all);
    }
  }
  // the last one just saved: back to the quiz's page, where the next step is
  if (o.after && !qs.some((x) => x.toGrade) && !(job && job.running)) { showRun(runId, true); return; }
  if (o.note) aiMsg.textContent = o.note;
  else if (o.aiEnded && job && !job.running) {
    aiMsg.textContent = `AI graded ${plural(job.graded, 'answer')}${job.failed ? `; ${job.failed} didn't work: ${job.errors.join(' ')}` : '.'}${job.graded ? ' Save each one to count it.' : ''}`;
    if (job.failed) aiMsg.className = 't-small t-error';
  }
  const list = h('ul', { class: 't-gq-list', 'aria-label': 'Students', 'aria-describedby': 'gq-count' }, students.map((s) => {
    // the AI's grade waits for the teacher's Save before it counts
    const sg = !graded(s) && s.x.ai && s.x.ai.suggest;
    const st = drafts.has(draftKey(runId, q, s)) ? 'Not saved' : s.x.state === 'pending' ? 'Grading…' : s.x.state === 'failed' ? 'Grading failed' : sg ? `AI: ${sg.points} / ${s.x.max}` : !graded(s) ? BROKE[s.x.broken] || 'Not graded'
      : s.x.kept && KEPT[s.x.kept] ? KEPT[s.x.kept] : `${s.x.points} / ${s.x.max}${s.x.ai && !s.x.ai.changed ? ' (AI)' : ''}`;
    return h('li', {}, h('button', { class: 't-gq-who' + (s === cur ? ' on' : ''), type: 'button', 'aria-current': s === cur ? 'true' : null,
      onclick: () => showGrade(runId, q.id, { pick: s.attemptId }) }, h('span', { class: 't-gq-name', title: hidden() ? null : s.name, text: nameOf(s) }), h('span', { class: 't-gq-st' + (graded(s) ? ' ok' : !sg && s.x.broken ? ' warn' : ''), text: st })));
  }));
  // somewhere for Save and next to go: another answer on this question, or on another, still to grade
  const next = !!cur && (students.some((s) => s !== cur && !graded(s)) || qs.some((x) => x !== q && x.toGrade));
  const pane = cur ? gradePane(runId, q, cur, nameOf(cur), data.quiz, { next, todo: !graded(cur) }) : h('p', { class: 't-muted', text: 'Nobody got this question.' });
  // the question, once, above everyone's answers (with random values, the one this student got)
  const ask = cur && window.BQReport ? h('div', { class: 't-answers r-view t-gq-ask' }, window.BQReport.question(data.quiz, cur.rq, q.n - 1, { teacher: true, part: 'prompt' })) : null;
  // the list stays where it was scrolled to
  const where = `${runId}/${q.id}`;
  const old = dash.gradeAt === where && document.querySelector('.t-gq-list');
  const listAt = old ? old.scrollTop : 0;
  mount(shell(tabOf(runId), h('section', { class: 't-section t-gq-page' },
    back,
    h('div', { class: 't-gq-bar' }, h('h1', { text: 'Grade' }), aiBtn),
    h('div', { class: 't-gq-qnav' }, prevQ, h('span', { class: 't-gq-pick' }, pickQ), nextQ),
    aiMsg.textContent ? h('p', { class: 't-gq-ai' }, aiMsg) : null,
    ask,
    h('div', { class: 't-gq' },
      h('div', { class: 't-gq-side' }, h('p', { class: 't-gq-count', id: 'gq-count', text: `${done} of ${students.length} graded` }), list),
      pane))));
  if (cur && window.BQReport) { window.BQReport.highlight(ask); window.BQReport.highlight(pane); }
  list.scrollTop = listAt;
  // on another question, from the top
  if (dash.gradeAt !== where) { dash.gradeAt = where; window.scrollTo(0, 0); }
  showPicked(list);
  if (o.after || o.pick || o.moved) { const first = pane.querySelector('.t-gq-grade input, .t-gq-grade textarea'); if (first) first.focus({ preventScroll: true }); }
}
// The list moves only when the one picked is out of sight: to the middle of the part that shows
function showPicked(list) {
  const row = list.querySelector('.on');
  if (!row) return;
  const box = list.getBoundingClientRect();
  const r = row.getBoundingClientRect();
  let top = Math.max(box.top, 0);
  let bottom = Math.min(box.bottom, innerHeight);
  if (bottom - top < r.height) ({ top, bottom } = box); // a phone scrolled down to the grading: the list alone
  if (r.top >= top && r.bottom <= bottom) return;
  list.scrollTop += ((r.top + r.bottom - top - bottom) / 2) * (list.offsetHeight / box.height || 1); // big screens zoom the page
  // beside the answers, the end of a long list can be below the screen: the page goes down just enough
  const under = row.getBoundingClientRect().bottom + 16 - innerHeight;
  if (under > 0 && matchMedia('(min-width: 821px)').matches) window.scrollBy(0, under);
}
// One student's answer to the question, with the rubric, points and feedback
function gradePane(runId, q, s, name, quiz, o) {
  const card = window.BQReport.question(quiz, s.rq, q.n - 1, { teacher: true, attemptId: s.attemptId, noFeedback: true, part: 'answer' });
  // code graded by running: run it again, try a call, or a fixed copy (bench.js)
  const runs = s.x.answer != null && (q.type === 'code' || (q.type === 'fill' && s.rq.run));
  if (runs) bench(q, s, card);
  if (q.type === 'code') typeIn(card, s.attemptId, q.id, s.x.answer); // how it was typed, in a few seconds
  return h('section', { class: 't-gq-pane', 'aria-labelledby': 'gq-name' }, h('h2', { id: 'gq-name', tabindex: '-1', text: name }),
    h('div', { class: 't-answers r-view' }, card), gradeBox(runId, q, s, o)); // the report's styles, as in a student's panel
}
// With a rubric, the points box can stay empty: it shows, greyed, the total the ticked items come to (with
// any automatic score), updated as boxes are ticked. A number typed in replaces it.
function livePoints(input, boxes, x) {
  if (!boxes.length) return;
  const ticked = () => boxes.reduce((n, b) => n + (b.cb.checked ? b.r.points : 0), 0);
  // the part that isn't the rubric (tests), worked out from the score as it was saved; unknown once overridden
  const base = x.overridePoints != null ? null : (x.points != null ? x.points : 0) - x.rubric.reduce((n, r) => n + (r.checked ? r.points : 0), 0);
  const paint = () => { input.placeholder = base == null ? 'auto' : String(Math.round((Math.max(0, base) + ticked()) * 100) / 100); };
  for (const b of boxes) b.cb.addEventListener('change', paint);
  paint();
}
// Points that can't be saved: the field says so, read with it beside its tip, and has the focus to fix it.
// on false: it's fine again
function badPoints(input, msg, on) {
  const ids = (input.getAttribute('aria-describedby') || '').split(' ').filter((id) => id && id !== msg.id);
  input.setAttribute('aria-describedby', (on ? [msg.id, ...ids] : ids).join(' '));
  if (on) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid');
}
const POINTS_TIP = "If this is empty, the score is the total of the ticked items plus any automatic score. A number entered here replaces it.";
// Ticks, points and feedback not saved yet, by answer, so looking at someone else doesn't lose them
const drafts = new Map();
const draftKey = (runId, q, s) => `${runId}/${q.id}/${s.attemptId}`;
// The rubric (with the AI's reasons, when it graded), the points, and feedback for the student. Save and
// next: Enter in the points box, or Ctrl+Enter in the feedback. With nothing left after this one, just Save,
// and solid only while this answer still needs it.
function gradeBox(runId, q, s, o) {
  const x = s.x;
  // the AI's suggestion, filled in for the teacher to check and save
  const sg = x.review && x.ai && x.ai.suggest;
  const boxes = x.rubric.map((r) => {
    const cb = h('input', { type: 'checkbox', id: `gq-${r.id}`, checked: sg && sg.override == null ? !!sg.rubric[r.id] : r.checked });
    return { r, cb, el: h('label', { class: 't-check', for: cb.id }, cb, h('span', { text: `${r.text} (${plural(r.points, 'point')})` }),
      r.auto ? h('span', { class: 't-auto', text: 'Auto', title: 'Checked by the server. Change it and save to grade it yourself.' }) : null,
      x.ai && x.ai.items && x.ai.items[r.id] ? h('span', { class: 't-ai-why' }, h('b', { text: 'AI: ' }), x.ai.items[r.id].why) : null) };
  });
  const pts = h('input', { class: 'input t-points', type: 'number', min: '0', max: String(x.max), step: '0.5', id: 'gq-points',
    value: x.overridePoints != null ? String(x.overridePoints) : sg && sg.override != null ? String(sg.override) : (!boxes.length && x.points != null && !x.review ? String(x.points) : '') });
  const key = draftKey(runId, q, s);
  const kept = drafts.get(key);
  if (kept) { for (const b of boxes) b.cb.checked = !!kept.rubric[b.r.id]; pts.value = kept.pts; }
  livePoints(pts, boxes, x);
  const fb = h('textarea', { class: 'input t-gq-feedback', id: 'gq-feedback', rows: '3', maxlength: '2000', text: s.feedback || '' }); // what the server keeps
  fb.value = kept ? kept.fb : s.feedback || '';
  const need = h('span', { class: 't-small t-error', id: 'gq-need', role: 'alert' });
  const msg = h('span', { class: 't-small t-error', role: 'status' });
  const save = h('button', { class: o.next || o.todo ? 'btn primary' : 'btn', type: 'button', text: o.next ? 'Save and next' : 'Save' });
  const send = async () => {
    if (save.disabled) return;
    // nothing to go on: no rubric, and no score from the tests to keep
    if (pts.value === '' && !boxes.length && !pts.placeholder) { need.textContent = 'Enter the points.'; badPoints(pts, need, true); return; }
    save.disabled = true; msg.textContent = '';
    const rubric = Object.fromEntries(boxes.map((b) => [b.r.id, b.cb.checked]));
    try {
      await post(`/api/t/attempts/${encodeURIComponent(s.attemptId)}/grade`, { questionId: q.id, rubric, override: pts.value === '' ? null : Number(pts.value), feedback: fb.value });
      drafts.delete(key);
      showGrade(runId, q.id, { after: s.attemptId });
    } catch (e) {
      if (e.message === 'login') return;
      save.disabled = false;
      if (e.code === 'bad_points') { need.textContent = e.message; badPoints(pts, need, true); } else msg.textContent = e.message;
    }
  };
  const note = () => { drafts.set(key, { rubric: Object.fromEntries(boxes.map((b) => [b.r.id, b.cb.checked])), pts: pts.value, fb: fb.value }); need.textContent = ''; badPoints(pts, need, false); };
  for (const el of [pts, fb, ...boxes.map((b) => b.cb)]) el.addEventListener('input', note);
  save.addEventListener('click', send);
  pts.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
  fb.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
  // how this one's graded: by the tests alone, or sent here because the code didn't run or failed an example
  const how = x.kept && KEPT[x.kept] ? h('p', { class: 't-gq-how', text: `${KEPT[x.kept]}: it keeps the quiz's points` })
    : x.broken ? h('p', { class: 't-gq-how warn', text: SENT[x.broken] || SENT.crash })
    : x.byTests && x.state === 'done' ? h('p', { class: 't-gq-how ok', text: 'Graded by tests' }) : null;
  if (x.broken && !boxes.length && x.overridePoints == null) pts.placeholder = String(x.points != null ? x.points : 0); // the tests' score, kept when left empty
  return h('div', { class: 't-gq-grade' }, how,
    // the AI's overall reason, when it graded without a rubric (with one, its reasons sit on each item)
    x.ai && !x.ai.items && x.ai.why ? h('p', { class: 't-ai' }, h('b', { text: 'AI: ' }), x.ai.why) : null,
    boxes.length ? h('div', { class: 't-rubric' }, h('p', { class: 't-small', text: 'Rubric' }), boxes.map((b) => b.el)) : null,
    (() => {
      // the tip is on the word: on the box, which has the cursor after every save, it would cover Feedback
      const word = h('span', { class: boxes.length ? 't-term' : null, tabindex: boxes.length ? '0' : null, text: 'Points' });
      if (boxes.length) { tip(word, word, POINTS_TIP); pts.setAttribute('aria-describedby', word.getAttribute('aria-describedby')); }
      return h('div', { class: 't-gq-points' }, h('label', { for: pts.id }, word), pts, h('span', { class: 't-muted', text: `of ${x.max}` }), need);
    })(),
    h('div', { class: 't-gq-fb' }, h('label', { for: fb.id, text: 'Feedback' }), fb),
    h('div', { class: 't-row' }, save, msg));
}

export { POINTS_TIP, badPoints, livePoints, showGrade };
