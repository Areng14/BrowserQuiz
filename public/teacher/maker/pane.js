// The open question, shared material, Settings and section dividers.

import { ICONS, h, icon, iconButton, plural, post, tip } from '../dash/core.js';
import { moreMenu } from '../dash/cells.js';
import { ed } from './state.js';
import { LANGS, TYPES } from './formats.js';
import { blank } from './model.js';
import { grow, sortable } from './editing.js';
import { FORMS, FORM_TIP, M, VAR_TYPES, answersOf, area, card, check, field, graphShapes, input, problemsOf, touch, typeset } from './core.js';
import { valuesEditor, withValues } from './values.js';
import { acceptedEditor } from './answers.js';
import { emptyMaterials, emptyPools, firstShared, hasGroups, menuItems, ownMaterials } from './groups.js';
import { alongWith, pickBar, picking, selectBar, stopPicking } from './pick.js';
import { emptyMaterialBox, emptyPoolBox, groupBox, materialBox, poolBox, poolEnd } from './boxes.js';
import { assetSrc } from './choices.js';
import { autoSections, mergeAuto, sectionDrag, sectionKeys, sectionName } from './sections.js';

// Done: what's open goes back to being a row
const doneBtn = () => h('button', { class: 'btn small qe-done', type: 'button', text: 'Done', onclick: () => closeOpen() });
import { choicesEditor } from './choices.js';
import { promptEditor, rubricEditor } from './prompt.js';
import { fillEditor, outputEditor, traceEditor } from './code.js';
import { fillTestsEditor, solutionEditor } from './codeq.js';
import { aiCard, jsonText } from './fromai.js';
import { addQuestion, closeOpen, dropOnBox, duplicate, moveQuestion, remove, renderOutline, reveal, rowOf, select, settingsOpen } from './outline.js';
import { showQuizEditor } from './main.js';

// ---------- the open question ----------
function questionPane(q, i) {
  const vt = (el) => (VAR_TYPES.has(q.type) ? withValues(el, q) : el); // a text box whose {{name}}s show as tags
  const n = ed.quiz.questions.length;
  const type = h('select', { class: 'input qe-narrow', 'aria-label': 'Type' }, Object.entries(TYPES).map(([v, t]) => h('option', { value: v, text: t, selected: q.type === v })));
  type.addEventListener('change', () => {
    const to = type.value;
    const old = JSON.parse(JSON.stringify(q));
    const secsWere = ed.quiz.sections.map((d) => Object.assign({}, d));
    if ((q.type === 'single' || q.type === 'multi') && (to === 'single' || to === 'multi')) { // choices stay
      q.answer = to === 'multi' ? (q.answer == null ? [] : [q.answer]) : q.answer.length === 1 ? q.answer[0] : null;
      q.type = to;
    } else ed.quiz.questions[i] = blank(to, Object.assign({}, q, { language: to === 'essay' || q.type === 'essay' ? null : q.language }));
    ed.removed = { text: `Changed question ${i + 1} to ${TYPES[to].toLowerCase()}.`, undo: () => { ed.quiz.questions[i] = old; ed.quiz.sections = secsWere; touch(old); select(i); } };
    mergeAuto();
    touch(ed.quiz.questions[i]);
    renderPane();
    renderOutline();
    const sel = ed.pane.querySelector('.qe-open .qe-type select');
    if (sel) sel.focus({ preventScroll: true });
  });
  const head = h('div', { class: 'qe-head' },
    h('span', { class: 'qe-grip', title: 'Drag to move', 'aria-hidden': 'true' }, icon(ICONS.grip, 16)),
    h('h2', { class: 'qe-n' }, h('span', { class: 'qe-sr', text: 'Question ' }), String(i + 1)),
    h('span', { class: 'qe-type' }, type),
    h('span', { class: 'qe-grow' }),
    h('label', { class: 'qe-pts' }, 'Points', input(q, q.points, (v) => { q.points = Number(v); if (q.pool && !q.group && !hasGroups(q.pool)) for (const x of ed.quiz.questions) if (x.pool === q.pool) x.points = q.points; }, { type: 'number', min: '0.5', step: '0.5', class: 'input t-points' })),
    );
  const foot = h('div', { class: 'qe-foot' }, h('span', { class: 'qe-grow' }),
    moreMenu(`More for question ${i + 1}`, 'qe-more-q', [
      { text: 'Duplicate', onclick: () => duplicate(i) },
      i > 0 ? { text: 'Move up', onclick: () => moveQuestion(i, i - 1) } : null,
      i < n - 1 ? { text: 'Move down', onclick: () => moveQuestion(i, i + 1) } : null,
      ...menuItems(q, () => select(ed.quiz.questions.indexOf(q))),
      { text: 'Delete', danger: true, onclick: () => remove(i) },
    ].filter(Boolean)),
    doneBtn());
  const probs = h('ul', { class: 't-error qe-problems', role: 'alert' });
  // Optional. Students see names, types and points before they start, so a name shouldn't give the answer away.
  const name = field('Name', input(q, q.name || '', (v) => { const t = v.replace(/\s+/g, ' ').trim(); if (t) q.name = t; else delete q.name; renderOutline(); }, { class: 'input qe-name', maxlength: '80', placeholder: 'Optional' }));
  // What's to be answered, by type (a code question's parts come under the columns)
  const answer = [];
  const add = (nodes) => answer.push(...nodes.filter(Boolean));
  let answerTitle = null;
  if (q.type === 'single' || q.type === 'multi') { answer.push(choicesEditor(q)); answerTitle = null; }
  if (q.type === 'text') answer.push(acceptedEditor(q)); // its own two headings: Accepted answers, Try an answer
  let answerTick = null;
  if (q.type === 'math') {
    answerTitle = 'Accepted answers';
    const reads = h('div', { class: 'qe-math-reads' });
    answerTick = () => {
      const list = answersOf(q).map(typeset).filter(Boolean);
      reads.replaceChildren(...(list.length ? [h('span', { class: 'field-label', text: 'Reads as' }), ...list] : []));
    };
    const form = h('select', { class: 'input qe-narrow' }, FORMS.map(([v, t]) => h('option', { value: v, text: t, selected: (q.form || '') === v })));
    form.addEventListener('change', () => { if (form.value) q.form = form.value; else delete q.form; tip.text(form, FORM_TIP[form.value]); touch(q); });
    answer.push(field('One per line', vt(area(q, q.answer.join('\n'), (v) => { q.answer = v.split('\n'); }, { rows: 2, placeholder: 'x = 4' }))), reads,
      h('div', { class: 'qe-line qe-fields' }, tip(field('Answer form', form), form, FORM_TIP[q.form || '']),
        (() => {
          const tol = input(q, q.tolerance || '', (v) => { if (Number(v) > 0) q.tolerance = Number(v); else delete q.tolerance; }, { type: 'number', min: '0', step: 'any', class: 'input t-points', placeholder: '0' });
          return tip(field('Tolerance', tol), tol, "How far a number can be from the correct value and still count. With 0.01, 3.14 is accepted for 3.1416. Leave it empty to require an exact value.");
        })()));
  }
  if (q.type === 'graph') {
    answerTitle = 'What students draw';
    const pic = h('div', { class: 'qe-graph-answer' });
    answerTick = () => {
      const g = M ? graphShapes(q) : { shapes: [] };
      pic.replaceChildren(...(g.shapes && g.shapes.length && window.BQGraph ? [h('span', { class: 'field-label', text: 'Answer' }), window.BQGraph.view({ window: q.window, step: q.step, shapes: g.shapes, label: 'Answer' })] : []));
      if (pic.querySelector('.gr-view')) pic.querySelector('.gr-view').classList.add('answer');
    };
    const num = (k, label) => input(q, q.window[k], (v) => { const n = Number(v); if (v.trim() !== '' && Number.isFinite(n)) q.window[k] = n; }, { type: 'number', step: 'any', class: 'input t-points', 'aria-label': label });
    // the fields, and the answer drawn beside them
    answer.push(h('div', { class: 'qe-graph-ans' },
      h('div', { class: 'qe-stack' },
        field('Equations, inequalities or points, one per line', vt(area(q, q.answer.join('\n'), (v) => { q.answer = v.split('\n'); }, { rows: 2, placeholder: 'e.g. y = 3x + 2' }))),
        h('div', { class: 'qe-line' },
          field('x from', num(0, 'x from')), field('x to', num(1, 'x to')), field('y from', num(2, 'y from')), field('y to', num(3, 'y to')),
          (() => {
            const st = input(q, q.step, (v) => { const n = Number(v); if (n > 0) q.step = n; }, { type: 'number', min: '0', step: 'any', class: 'input t-points' });
            return tip(field('Grid step', st), st, "The distance between grid lines. Points that students drag snap to the grid, so every point in the answer must be on it.");
          })()),
        (() => {
          const pc = check(q, q.partialCredit, 'Partial credit when there\'s more than one', (v) => { if (v) q.partialCredit = true; else delete q.partialCredit; });
          return tip(pc, pc.querySelector('input'), "Each shape drawn correctly earns its share of the points, and each extra shape takes a share away.");
        })()),
      pic));
  }
  let fillParts = null;
  if (q.type === 'output') add(outputEditor(q));
  if (q.type === 'trace') add(traceEditor(q));
  const fillHooks = {};
  if (q.type === 'fill') { fillParts = fillEditor(q, fillHooks); add(fillParts.nodes); fillParts.after(); }
  if (q.type === 'essay') {
    const kind = h('select', { class: 'input qe-narrow' }, [['', 'Text'], ...Object.entries(LANGS).map(([l, n]) => [l, `${n} code`])].map(([v, t]) => h('option', { value: v, text: t, selected: (q.language || '') === v })));
    kind.addEventListener('change', () => { if (kind.value) q.language = kind.value; else delete q.language; touch(q); });
    const rubric = rubricEditor(q, 'Gives a reason and an example');
    // a written answer's grade is its ticked items: say when they can't add up to the question's points
    const sumUp = () => {
      const total = q.rubric.filter((x) => String(x.text || '').trim()).reduce((n, x) => n + (Number(x.points) || 0), 0);
      const pts = Number(q.points) || 0;
      rubric.worth.textContent = total && total !== pts ? `The rubric adds up to ${total} of the question's ${plural(pts, 'point')}.` : '';
      rubric.worth.classList.toggle('qe-off', !!rubric.worth.textContent);
    };
    rubric.node.addEventListener('input', sumUp);
    requestAnimationFrame(() => { const p = rubric.node.closest('.qe-open') && rubric.node.closest('.qe-open').querySelector('.qe-pts input'); if (p) p.addEventListener('input', sumUp); });
    sumUp();
    add([h('div', { class: 'qe-line' }, field('Students write', kind)), rubric.node]);
  }
  // Why the answer is right: with the answer in a practice quiz's review, in reports, and for AI grading
  const explanation = field('Explanation', vt(area(q, q.explanation || '', (v) => { if (v.trim()) q.explanation = v; else delete q.explanation; },
    { rows: 2, spellcheck: 'true', placeholder: 'Optional. Shown with the answer after a practice quiz.' })));
  // Pools and shared material: most questions have neither, so they're folded away until used
  // the calculator: the section's (or the quiz's), unless this question says otherwise
  const secAbove = [...(ed.quiz.sections || [])].filter((d) => d.at <= i).sort((a, b) => b.at - a.at)[0];
  const inherited = (secAbove && secAbove.calculator) || ed.quiz.calculator || 'none';
  const calcField = field('Calculator', calcOverrideSelect(q, `Same as the ${secAbove && secAbove.calculator ? 'section' : 'quiz'} (${CALC_NAMES[inherited]})`));
  const more = h('details', { class: 'qe-more', open: ed.tried && (ed.problems[i] || []).some((t) => t.startsWith('Random values')) }, h('summary', { text: 'More options' }),
    h('div', { class: 'qe-stack' }, q.type === 'multi' ? (() => {
      const pc = check(q, !!q.partialCredit, 'Partial credit', (v) => { if (v) q.partialCredit = true; else delete q.partialCredit; });
      return tip(pc, pc.querySelector('input'), 'Each correct choice a student picks earns its share of the points, and each wrong choice takes a share away.');
    })() : null, q.type === 'single' || q.type === 'multi' ? check(q, q.shuffleChoices === false, 'Keep choices in this order', (v) => { if (v) q.shuffleChoices = false; else delete q.shuffleChoices; }) : null, explanation, name, calcField, VAR_TYPES.has(q.type) ? valuesEditor(q, touch, (t) => window.BQ.md.render(t, { lang: ed.quiz.language, assetUrl: assetSrc })) : null));
  const code = q.type === 'code' ? solutionEditor(q) : q.type === 'fill' && q._ui.run ? fillTestsEditor(q, fillParts.compile) : null;
  if (code && code.sync) fillHooks.changed = code.sync;
  const main = h('div', { class: 'qe-stack' },
    card(null, promptEditor(q)),
    answer.length ? card(answerTitle, ...answer) : null,
    code && code.node,
    more);
  ed.paneTick = () => {
    if (answerTick) answerTick();
    const list = ed.tried || ed.fromServer.has(q) ? problemsOf(q) : [];
    probs.replaceChildren(...list.map((p) => { // a compiler's lines keep their columns, so its ^ points at something
      const [first, ...rest] = p.split('\n');
      return h('li', {}, first, rest.length ? h('pre', { class: 'qe-mono', text: rest.join('\n') }) : null);
    }));
    probs.hidden = !list.length;
    if (code) code.tick();
  };
  return [head, probs, main, foot];
}

// The student app's built-in directions for each part (student/app/state.js PARTS), shown as placeholders.
const PART_DIRECTIONS = {
  single: 'Pick the one best answer. Blank answers earn no credit.',
  multi: 'Credit only if you select every correct answer and no wrong ones.',
  text: "Spelling counts. Capital letters and extra spaces don't.",
  code: 'Assume needed imports are there and inputs match the question. Partial credit is possible.',
  output: 'Type exactly what the code prints, one line per line of output.',
  trace: 'Fill in each value as the code runs. Each correct cell earns credit.',
  fill: 'Fill in each blank so the code works. Partial credit is possible.',
  essay: 'Your teacher grades these.',
};
// A time limit as it's saved: whole minutes, 0 to 600. The box shows that once it's left.
const minutes = (v) => Math.max(0, Math.min(600, Math.round(Number(v) || 0)));
const clamped = (el) => { el.addEventListener('change', () => { if (el.value.trim()) el.value = String(minutes(el.value)); }); return el; };
function settingsPane() {
  const q = null;
  // Directions: one box for the whole quiz, and one for each kind of question the quiz has. Empty keeps the default.
  const setDir = (k, v) => { ed.quiz.directions = ed.quiz.directions || {}; if (v.trim()) ed.quiz.directions[k] = v; else delete ed.quiz.directions[k]; };
  const dirs = ed.quiz.directions || {};
  const used = [...new Set(ed.quiz.questions.map((x) => x.type))];
  const prose = { spellcheck: 'true' };
  const pasteArea = h('textarea', { class: 'input t-textarea', rows: 8, spellcheck: 'false', id: 'paste-json', placeholder: '{ "title": "...", "questions": [ ... ] }' });
  const pasteMsg = h('p', { class: 't-error', role: 'alert' });
  const pasteBtn = h('button', { class: 'btn small', type: 'button', text: 'Load' });
  pasteBtn.addEventListener('click', async () => {
    pasteMsg.textContent = '';
    if (!pasteArea.value.trim()) { pasteMsg.textContent = 'Paste a quiz.json first.'; return; }
    if (ed.dirty && ed.quiz.questions.length && !(await window.BQAsk.confirm({ title: "Replace what's here?", text: 'The pasted quiz takes its place. Changes you haven\'t saved are lost.', ok: 'Replace', danger: true }))) return;
    try {
      const r = await post('/api/t/quizzes/normalize', { json: jsonText(pasteArea.value) });
      showQuizEditor(ed.currentId, { quiz: r.quiz, missing: r.missingImages });
    } catch (e) { if (e.message !== 'login') pasteMsg.textContent = e.message; }
  });
  const langSel = h('select', { class: 'input' }, Object.entries(Object.assign({}, LANGS, { pseudocode: 'AP CSP pseudocode', none: 'None' })).map(([v, t]) => h('option', { value: v, text: t, selected: ed.quiz.language === v })));
  // AP CSP pseudocode: text and blocks with a switch, or only one of them (pseudoview.js)
  const viewSel = h('select', { class: 'input' }, [['', 'Text and blocks'], ['text', 'Text only'], ['blocks', 'Blocks only']].map(([v, t]) => h('option', { value: v, text: t, selected: (ed.quiz.pseudocodeView || '') === v })));
  viewSel.addEventListener('change', () => { if (viewSel.value) ed.quiz.pseudocodeView = viewSel.value; else delete ed.quiz.pseudocodeView; if (window.BQPseudo) window.BQPseudo.defaultView = ed.quiz.pseudocodeView; touch(); });
  const viewField = h('div', {}, field('Pseudocode shows as', viewSel));
  viewField.hidden = ed.quiz.language !== 'pseudocode';
  langSel.addEventListener('change', () => { ed.quiz.language = langSel.value; viewField.hidden = langSel.value !== 'pseudocode'; touch(); });
  // a calculator students can open during the quiz
  const calcSel = h('select', { class: 'input' }, [['', 'None'], ['scientific', 'Scientific'], ['graphing', 'Graphing']].map(([v, t]) => h('option', { value: v, text: t, selected: (ed.quiz.calculator || '') === v })));
  // what the less obvious settings do (shown on hover), each on its control
  const tipped = (el, text) => tip(el, el.querySelector('input, select'), text);
  calcSel.addEventListener('change', () => { if (calcSel.value) ed.quiz.calculator = calcSel.value; else delete ed.quiz.calculator; touch(); });
  ed.paneTick = null;
  // timed sections set the quiz's time (their total) and lock each part
  const timedSum = (ed.quiz.sections || []).reduce((t, d) => t + (d.timeLimitMin || 0), 0);
  const lockParts = tipped(check(q, ed.quiz.lockParts === true || timedSum > 0, timedSum ? 'Lock each section once it\'s done (timed sections do)' : 'Lock each section once it\'s done', (v) => { if (v) ed.quiz.lockParts = true; else delete ed.quiz.lockParts; }),
    "After a student moves on from a section, they can't go back to change its answers.");
  if (timedSum) lockParts.querySelector('input').disabled = true;
  return [h('header', { class: 't-dialog-head' }, h('h2', { id: 'qe-settings-t', text: 'Quiz settings' }), doneBtn()),
    h('div', { class: 'qe-settings-cards qe-settings-body' },
      card('Quiz',
        h('div', { class: 'qe-settings-grid' },
          timedSum ? field('Time limit (minutes, the sections added up)', input(q, timedSum, () => {}, { type: 'number', disabled: true }))
            : field('Time limit (minutes, 0 = none)', clamped(input(q, ed.quiz.timeLimitMin, (v) => { ed.quiz.timeLimitMin = minutes(v); }, { type: 'number', min: '0', max: '600' }))),
          tipped(field('Code highlighting', langSel), "Sets how code in your questions is colored. Choose None for a quiz without code."),
          tipped(viewField, "With Text only or Blocks only, students see pseudocode one way, with no switch. A code block labeled pseudocode text-only or blocks-only picks for itself."),
          tipped(field('Calculator', calcSel), "Students can open this calculator during the quiz. Graphing adds a screen for drawing graphs. A section or a question can use a different one.")),
        h('div', { class: 'qe-line' },
          tipped(check(q, ed.quiz.shuffleQuestions !== false, 'Shuffle question order', (v) => { ed.quiz.shuffleQuestions = v; }), "Each student gets the questions in a different order, shuffled within each section."),
          check(q, ed.quiz.shuffleChoices !== false, 'Shuffle choices', (v) => { ed.quiz.shuffleChoices = v; }),
          lockParts,
          tipped(check(q, ed.quiz.turnInEarly === true, 'Students can turn in before time is up', (v) => { if (v) ed.quiz.turnInEarly = true; else delete ed.quiz.turnInEarly; }),
            "When this is off, students who finish early have to wait until time is nearly up to turn in."))),
      card('Directions',
        field('For the whole quiz', area(q, dirs.quiz, (v) => setDir('quiz', v), Object.assign({ rows: 3, placeholder: 'Optional' }, prose))),
        used.length ? h('details', { class: 'qe-paste', open: used.some((t) => dirs[t]) },
          h('summary', { text: 'For each question type' }),
          used.map((t) => field(TYPES[t], area(q, dirs[t], (v) => setDir(t, v), Object.assign({ rows: 2, placeholder: PART_DIRECTIONS[t] }, prose))))) : null),
      h('details', { class: 'qe-card qe-paste qe-paste-json' }, h('summary', {}, h('span', { class: 'qe-card-title', text: 'Paste a quiz.json (from an AI)' })),
        h('label', { class: 'field', for: 'paste-json' }, h('span', { class: 'field-label', text: 'quiz.json' }), pasteArea),
        h('div', {}, pasteBtn), pasteMsg))];
}

function selectDivider(k) {
  ed.selDiv = k;
  ed.closed = false;
  ed.aiOpen = false;
  renderPane();
  reveal();
  const t = ed.pane.querySelector('#qe-div-title');
  if (t) t.focus({ preventScroll: true });
}
// A divider goes before the open question (the first one from Settings).
function addDivider() {
  if (!ed.quiz.questions.length) return;
  const at = Math.max(0, ed.sel);
  autoSections(); // the sections the list is about to get anyway: they'd shift the one that opens
  if (!ed.quiz.sections.some((d) => d.at === at)) {
    ed.quiz.sections.push({ at, title: '', directions: '' });
    ed.quiz.sections.sort((a, b) => a.at - b.at);
    autoSections(); // and the one before it, for the questions that had none
    touch();
  }
  selectDivider(ed.quiz.sections.findIndex((d) => d.at === at));
}
// Timed sections (docs/quiz-format.md): every one has minutes, and the first starts at question 1, as
// the server checks (quizfile.js). Which section is off, and what to do, for its pane and for Save.
function sectionTimeProblem() {
  const secs = ed.quiz.sections || [];
  if (!secs.some((d) => d.timeLimitMin > 0)) return null;
  const untimed = secs.findIndex((d) => !(d.timeLimitMin > 0));
  if (untimed >= 0) return { k: untimed, text: 'Give every section a time limit, or none of them.' };
  const first = secs.reduce((m, d) => (d.at < m.at ? d : m), secs[0]);
  if (first.at !== 0) return { k: secs.indexOf(first), text: 'With timed sections, the first one starts at question 1. Add a section there.' };
  return null;
}
// A part's or a question's own calculator, over the one above it (the quiz's, or the part's)
function calcOverrideSelect(obj, inherit) {
  const sel = h('select', { class: 'input qe-narrow' }, [['', inherit], ['none', 'None'], ['scientific', 'Scientific'], ['graphing', 'Graphing']]
    .map(([v, t]) => h('option', { value: v, text: t, selected: (obj.calculator || '') === v })));
  sel.addEventListener('change', () => { if (sel.value) obj.calculator = sel.value; else delete obj.calculator; touch(); });
  return sel;
}
const CALC_NAMES = { none: 'none', scientific: 'scientific', graphing: 'graphing' };
function dividerPane(k) {
  const d = ed.quiz.sections[k];
  const title = input(null, d.title, (v) => { d.title = v; renderOutline(); }, { id: 'qe-div-title', maxlength: '120', placeholder: sectionName(k) });
  const dirs = area(null, d.directions, (v) => { d.directions = v; }, { rows: 4, spellcheck: 'true', placeholder: 'Optional' });
  // timed parts (docs/quiz-format.md): every section gets its own minutes, or none does
  const timeMsg = h('p', { class: 't-error t-small', role: 'alert' });
  const showTime = () => { const p = sectionTimeProblem(); timeMsg.textContent = p && p.k === k ? p.text : ''; };
  const mins = clamped(input(null, d.timeLimitMin || '', (v) => { d.timeLimitMin = minutes(v); showTime(); }, { type: 'number', min: '0', max: '600', placeholder: 'None' }));
  showTime();
  const del = h('button', { class: 'btn small', type: 'button', text: 'Remove section', onclick: () => { ed.quiz.sections.splice(k, 1); touch(); ed.selDiv = null; ed.closed = true; renderPane(); } });
  ed.paneTick = null;
  return [h('div', { class: 'qe-head' }, h('h2', { class: 'qe-n', text: d.title.trim() || `Section ${k + 1}` }), h('span', { class: 'qe-grow' }), del, doneBtn()),
    h('div', { class: 'qe-stack' }, field('Title', title), field('Time limit (minutes)', mins, timeMsg),
      field('Calculator', calcOverrideSelect(d, `Same as the quiz (${CALC_NAMES[ed.quiz.calculator] || 'none'})`)), field('Directions', dirs))];
}

// A quiz with no questions yet opens on the kinds of question to start with
const HINTS = { single: 'One right answer', multi: 'Several right answers', text: 'A word or a number', math: 'An expression or equation', graph: 'Drawn on a grid', output: 'What code prints',
  trace: 'Track variables by hand', fill: 'Complete the code', code: 'Write code that\'s tested', essay: 'Graded by you' };
function startPane() {
  ed.paneTick = null;
  return [h('div', { class: 'qe-head' }, h('h2', { class: 'qe-n', text: 'Add a question' })),
    h('div', { class: 'qe-tiles' }, Object.keys(TYPES).map((t) => h('button', { class: 'qe-tile', type: 'button', 'data-add': t, onclick: () => addQuestion(t) },
      icon(ICONS[t], 22), h('span', { class: 'qe-tile-name', text: TYPES[t] }), h('span', { class: 'qe-tile-hint', text: HINTS[t] }))),
      h('button', { class: 'qe-tile', type: 'button', 'data-add': 'ai', onclick: () => openAi() },
        icon(ICONS.spark, 22), h('span', { class: 'qe-tile-name', text: 'From an AI' }), h('span', { class: 'qe-tile-hint', text: 'Written from a prompt' }))),
    h('p', { class: 't-muted' }, 'Or ', h('button', { class: 't-link', type: 'button', text: 'paste a quiz.json', onclick: () => {
      ed.wantSettings = true;
      select(-1);
      const d = ed.settingsDlg && ed.settingsDlg.querySelector('.qe-paste-json'); // in the Settings dialog
      if (d) { d.open = true; d.querySelector('textarea').focus(); }
    } }), ' an AI wrote.')];
}

// A section in the list: its grip, its name, its points (outline.js renderOutline) and its time when it has one
function dividerRow(k) {
  const d = ed.quiz.sections[k];
  const pts = h('span', { class: 'qe-div-meta' });
  ed.parts.push({ from: d.at, to: ed.quiz.sections[k + 1] ? ed.quiz.sections[k + 1].at : ed.quiz.questions.length, pts });
  const btn = h('button', { class: 'qe-div-btn', type: 'button', onclick: () => selectDivider(k) },
    h('span', { class: 'qe-div-title', text: sectionName(k) }), pts,
    d.timeLimitMin ? h('span', { class: 'qe-div-meta', text: plural(d.timeLimitMin, 'minute') }) : null);
  btn.addEventListener('keydown', (e) => {
    if (!sectionKeys(e, k)) return;
    touch();
    renderPane();
    const at = ed.pane.querySelector(`li.qe-divider[data-k="${ed.quiz.sections.indexOf(d)}"] .qe-div-btn`);
    if (at) at.focus();
  });
  const grip = h('span', { class: 'qe-grip', 'aria-hidden': 'true' }, icon(ICONS.grip, 16));
  tip(grip, grip, 'Drag to move the section with its questions. Hold Shift to move only its header.');
  return h('li', { class: 'qe-divider', 'data-k': String(k) }, grip, btn);
}

// The whole list: Settings when open, the sections, each part's heading, a row per question with the
// open one in its place, then the Add button. Typing doesn't come here (renderOutline redraws the rows).
// One question from an AI: its card opens at the end of the list, on the button that copies the prompt
function openAi() {
  ed.aiOpen = true;
  ed.closed = true;
  ed.selDiv = null;
  renderPane();
  reveal();
  const b = ed.pane.querySelector('.qe-open-ai .t-split button');
  if (b) b.focus({ preventScroll: true });
}

ed.rerender = () => renderPane(); // for groups.js, which can't import this module
function renderPane() {
  autoSections(); // no grouping by type: where a quiz would split by type, it gets sections
  const qs = ed.quiz.questions;
  ed.problems = qs.map(problemsOf);
  ed.paneTick = null;
  const openQ = !ed.closed && ed.selDiv == null ? ed.sel : -1;
  const openDiv = !ed.closed ? ed.selDiv : null;
  if (openQ >= 0 || openDiv != null || ed.aiOpen) stopPicking(); // something opened (Save found a problem, say)
  for (const b of [ed.settingsBtn, ed.previewBtn, ed.saveBtn]) b.disabled = picking() || (b === ed.saveBtn && ed.saving);
  const kids = [];
  const rows = [];
  ed.parts = [];
  // Questions using the same shared material go in its box, and a pool's in its own box, inside the
  // material's when its questions use one (groups.js, boxes.js). Each box lasts while the questions keep its key.
  // A pool with groups is the other way round: its box holds a box for each group, with the group's material,
  // and its questions on their own (in a box of their material, if they have one). So does a pool whose
  // questions use different materials.
  let mat = null; // { id, list }: a material's box in the main list
  let pool = null; // { name, list, mixed }
  let grp = null; // { key, list }: a group's box in its pool's
  let imat = null; // { id, list }: a material's box in a pool's
  const into = () => (grp || imat || pool || mat || { list: kids }).list;
  const listEl = () => { const ol = h('ol', { class: 'qe-group-list' }); return [ol, { push: (el) => ol.append(el) }]; };
  const mixedOf = (x) => !!(x && x.pool && hasGroups(x.pool));
  const lastBox = new Map(); // pool -> its last box, where its empty groups and New group go
  qs.forEach((q, i) => {
    const k = ed.quiz.sections.findIndex((d) => d.at === i);
    const mixed = mixedOf(q);
    const own = !!(q.pool && ownMaterials(q.pool));
    const s = own ? null : firstShared(q);
    const inner = own && !q.group ? firstShared(q) : null;
    if (k >= 0 || (mat ? mat.id : null) !== s) { mat = null; pool = null; } // a material's box starts or ends, and a pool's box with it
    if (pool && (pool.name !== q.pool || pool.mixed !== mixed)) pool = null;
    if (!pool || (grp && grp.key !== q.group)) grp = null;
    if (!pool || q.group || (imat && imat.id !== inner)) imat = null;
    if (k >= 0) kids.push(openDiv === k ? h('li', { class: 'qe-open qe-open-div', 'data-k': String(k) }, dividerPane(k)) : dividerRow(k));
    if (s && !mat) { const [ol, list] = listEl(); kids.push(materialBox(s, ol)); mat = { id: s, list }; }
    if (q.pool && !pool) { const [ol, list] = listEl(); const box = poolBox(q.pool, ol); into().push(box); pool = { name: q.pool, list, mixed }; lastBox.set(q.pool, box); }
    if (q.group && !grp) { const [ol, list] = listEl(); pool.list.push(groupBox(q.pool, q.group, ol)); grp = { key: q.group, list }; }
    if (inner && !imat) { const [ol, list] = listEl(); pool.list.push(materialBox(inner, ol, q.pool)); imat = { id: inner, list }; }
    const el = i === openQ ? h('li', { class: 'qe-open', 'data-q': String(i) }, questionPane(q, i)) : rowOf(i);
    rows.push(el);
    into().push(el);
    if (i === openQ) into().push(h('li', { class: 'qe-add-here' }, ed.addWrap)); // the next question goes right under this one
  });
  for (const id of emptyMaterials()) kids.push(emptyMaterialBox(id)); // new shared material, at the end
  for (const name of emptyPools()) { const box = emptyPoolBox(name); kids.push(box); lastBox.set(name, box); } // new pools, at the end
  for (const [name, box] of lastBox) poolEnd(name, box);
  // Dragging a row: onto a row, it goes beside it in its box; onto a box, at the box's end
  const endOf = (zone) => { const list = zone.querySelector(':scope > .qe-group-list'); const items = list ? [...list.children].filter((x) => !x.matches('.qe-group-empty')) : []; return items[items.length - 1] || null; };
  if (!picking()) sortable(rows, moveQuestion, (row) => row.querySelector('.qe-grip'), {
    zones: kids.flatMap((k) => [...(k.matches('[data-drop]') ? [k] : []), ...k.querySelectorAll('[data-drop]')]),
    onZone: dropOnBox, endOf, boxOf: (row) => row.parentElement.closest('[data-drop]'), top: () => Math.max(0, ed.bar.getBoundingClientRect().bottom), along: alongWith,
  });
  ed.outline.replaceChildren(...kids);
  sectionDrag(() => { touch(); renderPane(); });
  ed.outline.classList.toggle('qe-picking', picking());
  // only the rows do anything while a pool is being made
  if (picking()) for (const el of ed.outline.querySelectorAll('.qe-divider, .qe-group-head, .qe-group-material, .qe-new-group')) el.inert = true;
  const ai = ed.aiOpen ? h('section', { class: 'qe-open qe-open-ai', 'aria-label': 'Question from an AI' }, aiCard(closeOpen)) : null;
  // Settings in a dialog over the list; a quiz with no questions yet shows the kinds to start with
  const start = !qs.length && !ai ? h('section', { class: 'qe-start' }, startPane()) : null;
  ed.pane.replaceChildren(...[start, ed.outline, ai, picking() ? pickBar() : qs.length && !ai && openQ < 0 ? ed.addWrap : null, picking() ? null : ed.keysEl, selectBar()].filter(Boolean));
  settingsDialog(settingsOpen() ? settingsPane() : null);
  ed.pane.querySelectorAll('textarea.qe-area').forEach(grow);
  if (ed.paneTick) ed.paneTick();
  ed.poolBtn.disabled = qs.length < 2;
  renderOutline();
}

// Quiz settings: a dialog over the quiz, its page dimmed behind. Done, Escape or a click on the dimmed page
// closes it (closeOpen, which gives the focus back to the Settings button). It's in the maker's own element,
// so leaving the maker takes it away too.
function settingsDialog(content) {
  let d = ed.settingsDlg;
  if (!content) { if (d && d.open) d.close(); return; }
  if (!d || !d.isConnected) {
    d = ed.settingsDlg = h('dialog', { class: 't-dialog qe-settings-dlg', 'aria-labelledby': 'qe-settings-t' });
    d.addEventListener('cancel', (e) => { e.preventDefault(); closeOpen(); });
    let onVeil = false; // pressed and let go on the dimmed page, not a drag that ended there
    d.addEventListener('pointerdown', (e) => { onVeil = e.target === d; });
    d.addEventListener('click', (e) => { if (onVeil && e.target === d) closeOpen(); onVeil = false; });
    (ed.root || document.body).append(d);
  }
  const opening = !d.open;
  d.replaceChildren(...content);
  if (opening) d.showModal();
  d.querySelectorAll('textarea.qe-area').forEach(grow);
  if (opening) { const first = d.querySelector('.qe-settings-body input:not([disabled]), .qe-settings-body select'); if (first) first.focus(); }
}

export { addDivider, openAi, renderPane, sectionTimeProblem, selectDivider };
