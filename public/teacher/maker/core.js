// The editor's plumbing (status, redraws, what's wrong with a question) and its form fields.

import { ICONS, h, icon, tip } from '../dash/core.js';
import { ed } from './state.js';
import { countBlanks } from './formats.js';
import { readCode, readTrace } from './model.js';
import { grow } from './editing.js';
import { renderOutline } from './outline.js';
import { firstRow } from './prompt.js';
import { valueProblems } from './values.js';

const imageMissing = (p) => !ed.newAssets[p] && !ed.existingAssets.has(p);
// The images written into text as Markdown: prompts, choices, shared material and directions.
const markdownImages = (qz) => {
  const texts = [];
  for (const q of qz.questions || []) texts.push(q.prompt, q.explanation, ...(Array.isArray(q.choices) ? q.choices : []));
  for (const m of qz.shared || []) texts.push(m.text);
  if (qz.directions && typeof qz.directions === 'object') texts.push(...Object.values(qz.directions));
  for (const sec of qz.sections || []) texts.push(sec.directions);
  const out = new Set();
  for (const t of texts) if (typeof t === 'string') for (const m of t.matchAll(/!\[[^\]]*\]\((?:\.\/)?(assets\/[A-Za-z0-9_.-]+)\)/g)) out.add(m[1]);
  return [...out];
};

function setStatus(text, bad) { ed.status.textContent = text; ed.status.classList.toggle('t-error', !!bad); }
function refreshSoon() {
  if (ed.queued) return;
  ed.queued = true;
  requestAnimationFrame(() => { ed.queued = false; renderOutline(); if (ed.paneTick) ed.paneTick(); });
}
function touch(q) {
  ed.dirty = true;
  ed.edits++;
  if (ed.status.textContent) setStatus('');
  if (q) ed.fromServer.delete(q);
  refreshSoon();
}
const nextId = () => { let n = ed.quiz.questions.length + 1; while (ed.quiz.questions.some((q) => q.id === `q${n}`)) n++; return `q${n}`; };

// A question in a pool of groups (pools.js, as the server checks): every group the same size and worth the
// same as the pool's first. Said on a group's last question, where adding or taking one away fixes it.
function groupProblems(q, first) {
  if (!q.group) return [`Put it in a group, like the rest of pool "${q.pool}".`];
  const qs = ed.quiz.questions;
  const of = (x) => qs.filter((y) => y.pool === x.pool && y.group === x.group);
  const mine = of(q);
  if (mine[mine.length - 1] !== q || first.group === q.group) return [];
  const theirs = of(first);
  const pts = (list) => Math.round(list.reduce((t, x) => t + (Number(x.points) || 0), 0) * 100) / 100;
  if (mine.length !== theirs.length) return [`This group has ${mine.length} question${mine.length === 1 ? '' : 's'} and the pool's first has ${theirs.length}. Every group in a pool needs as many.`];
  if (pts(mine) !== pts(theirs)) return [`This group is worth ${pts(mine)} points and the pool's first ${pts(theirs)}. Every group in a pool needs the same total.`];
  return [];
}
function problemsOf(q) {
  const out = [];
  if (!q.prompt.trim()) out.push('Write the prompt.');
  if (!(Number(q.points) > 0)) out.push('Points must be more than 0.');
  if (q.pool) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(q.pool)) out.push('A pool name can only use letters, digits, - and _.');
    const first = ed.quiz.questions.find((x) => x.pool === q.pool);
    if (first && first.group) out.push(...groupProblems(q, first));
    else if (q.group) out.push(`Pool "${q.pool}" picks single questions. Take it out of the pool, or put it in a pool of groups.`);
    else if (first && Number(first.points) !== Number(q.points)) out.push(`Make it worth ${Number(first.points) || 0}, like the rest of pool "${q.pool}", so every student's quiz is out of the same points.`);
  }
  if (q.image && imageMissing(q.image)) out.push(`Add the image file for ${q.image}.`);
  const sharedOf = [].concat(q.shared || []).map((id) => (ed.quiz.shared || []).find((x) => x.id === id)).filter(Boolean);
  for (const p of markdownImages({ questions: [q], shared: sharedOf })) if (imageMissing(p)) out.push(`Add the image file for ${p}, or take it out of the text.`);
  for (const sid of [].concat(q.shared || [])) {
    const m = (ed.quiz.shared || []).find((x) => x.id === sid);
    if (!m || (!(m.text || '').trim() && !m.image)) out.push('Write the shared material, or stop using it (⋯).');
    else if (m.image && imageMissing(m.image)) out.push(`Add the image file for ${m.image}.`);
  }
  if (q.type === 'single' || q.type === 'multi') {
    const marked = q.type === 'single' ? (q.answer == null ? [] : [q.answer]) : q.answer;
    if (q.choices.filter((c) => c.trim()).length < 2) out.push('Write at least 2 choices.');
    if (!marked.length) out.push(q.type === 'single' ? 'Mark the correct choice.' : 'Mark at least one correct choice.');
    else if (marked.some((k) => !(q.choices[k] || '').trim())) out.push('A choice marked correct is empty.');
  }
  if (q.type === 'text' && !q.answer.some((a) => a.trim())) out.push('Add an accepted answer.');
  if (q.type === 'math' || q.type === 'graph') out.push(...mathProblems(q));
  if (q.type === 'code') out.push(...readCode(q).problems);
  if (q.type === 'output' && !(q.code || '').trim()) out.push('Write the code.');
  if (q.type === 'trace') {
    const t = readTrace(q);
    if (t.columns.some((c) => !c)) out.push('Name every column.');
    const filled = (q.language || ed.quiz.language) === 'pseudocode' && (q.code || '').trim(); // saving fills it in from the code
    if (!t.rows.length) { if (!filled) out.push('Fill in the table.'); }
    else if (t.rows.some((row) => row.some((v) => !v))) out.push('Fill in every cell, or clear the whole row.');
    else if (t.given.length >= t.rows.length * t.columns.length) out.push('Leave at least one cell for students.');
  }
  if (q.type === 'fill') {
    const n = countBlanks(q.code);
    if (!(q.code || '').trim()) out.push('Write the code.');
    else if (!n) out.push('Mark a blank in the code with ___.');
    else if (n > 30) out.push('At most 30 blanks.');
    q._ui.blanks.forEach((b, k) => { if (!b.trim()) out.push(`Blank ${k + 1} needs an answer.`); });
    if (q._ui.run) out.push(...readCode(q).problems);
  }
  if (q.type === 'essay' && (q.rubric || []).filter((x) => x.text.trim()).reduce((sum, x) => sum + (Number(x.points) || 0), 0) > Number(q.points)) {
    out.push('Rubric points add up to more than the question\'s points.');
  }
  if (VAR_TYPES.has(q.type)) out.push(...valueProblems(q));
  return out.concat(ed.fromServer.get(q) || []);
}

// ---------- fields ----------
const input = (q, value, on, attrs) => {
  const el = h('input', Object.assign({ class: 'input', value: value == null ? '' : String(value) }, attrs || {}));
  el.addEventListener('input', () => { on(el.value); touch(q); });
  return el;
};
// The question types that can have random values (values.js; server: quizfile.js checkVars)
const VAR_TYPES = new Set(['single', 'multi', 'text', 'math', 'graph', 'output', 'trace']);
// Math and graph answers, read the way the server reads them (mathexpr.js). With random values, the
// first row's.
const M = window.BQMath;
const FORMS = [['', 'Any equivalent form'], ['expanded', 'Expanded'], ['factored', 'Factored'], ['exact', 'Exact, no decimals'], ['lowest', 'Lowest terms']];
// What each form asks of a student's answer, besides being equal to an accepted one (shown on hover)
const FORM_TIP = {
  '': "Any answer equal in value to an accepted answer is marked right, including the expression from the question copied back. Choose a form to require a specific way of writing it.",
  expanded: "The answer must be multiplied out with no brackets left, for example x^2 + 5x + 6 rather than (x + 2)(x + 3).",
  factored: "The answer must be written as a product, for example (x + 2)(x + 3) rather than x^2 + 5x + 6.",
  exact: "The answer can't use decimals, for example 3/4 or sqrt(2)/2 rather than 0.75 or 0.707.",
  lowest: "A fraction must be fully reduced and can't use decimals, for example 3/4 rather than 6/8 or 0.75.",
};
const FORM_WORDS = { expanded: 'expanded', factored: 'factored', exact: 'exact (no decimals)', lowest: 'in lowest terms' };
const answersOf = (q) => {
  const qa = Array.isArray(q.vars) && q.vars[0] ? firstRow(q, q.vars[0]) : q;
  return qa.answer.map((a) => String(a).trim()).filter(Boolean);
};
// The shapes a graph question's answer draws, or the first thing wrong with it
function graphShapes(q) {
  const shapes = [];
  const [x0, x1, y0, y1] = q.window;
  if (!(x0 < x1 && y0 < y1)) return { problem: 'The window needs each "from" below its "to".' };
  if (!(q.step > 0)) return { problem: 'The grid step has to be more than 0.' };
  const across = (x1 - x0) / q.step;
  const high = (y1 - y0) / q.step;
  if (across < 4 || high < 4 || across > 100 || high > 100) return { problem: 'Make the window 4 to 100 grid steps across and high.' };
  for (const a of answersOf(q)) {
    try { for (const s of M.shapes.shapesOf(a)) { M.shapes.checkDrawable(s, q.window, q.step, a); shapes.push(s); } } catch (e) { return { problem: e.message, shapes }; }
  }
  return { shapes };
}
function mathProblems(q) {
  const list = answersOf(q);
  if (!list.length) return [q.type === 'graph' ? 'Add what students should draw.' : 'Add an accepted answer.'];
  if (!M) return [];
  if (q.type === 'graph') { const g = graphShapes(q); return g.problem ? [g.problem] : []; }
  const out = [];
  for (const a of list) {
    const why = M.checkAnswer(a);
    if (why) out.push(`Can't read "${a}". ${why}`);
    else if (q.form && !M.inForm(a, q.form)) out.push(`"${a}" isn't ${FORM_WORDS[q.form]} itself.`);
  }
  return out;
}
// A math answer typeset, to check it reads as meant
const typeset = (src) => {
  const t = M ? M.toTex(src) : null;
  return t == null ? null : h('span', { class: 'qe-math' }, window.BQ.md.renderInline(`$${t}$`));
};
const area = (q, value, on, attrs) => {
  const el = h('textarea', Object.assign({ class: 'input qe-area', spellcheck: 'false', rows: 2 }, attrs || {}));
  el.value = value || '';
  el.addEventListener('input', () => { on(el.value); grow(el); touch(q); });
  return el;
};
const check = (q, checked, label, on) => {
  const cb = h('input', { type: 'checkbox', checked: !!checked });
  cb.addEventListener('change', () => { on(cb.checked); touch(q); });
  return h('label', { class: 't-check' }, cb, h('span', { text: label }));
};
const field = (label, el, ...more) => h('label', { class: 'field' }, h('span', { class: 'field-label', text: label }), el, ...more);
// A part of the open question or settings, in a box of its own
const card = (title, ...kids) => h('section', { class: 'qe-card' }, title ? h('h2', { class: 'qe-card-title', text: title }) : null, ...kids.flat(Infinity).filter(Boolean));
const xBtn = (label, onclick, disabled) => h('button', { class: 'btn small qe-x', type: 'button', 'aria-label': label, title: label, disabled, onclick }, icon(ICONS.x, 16));

export { FORMS, FORM_TIP, FORM_WORDS, M, VAR_TYPES, answersOf, area, card, check, field, graphShapes, imageMissing, input, markdownImages, nextId, problemsOf, refreshSoon, setStatus, touch, typeset, xBtn };
