// An exam's steps on its page: Quiz, Grade, Corrections, Scores. The exam and its corrections share the join
// code and one page (run.js): the server says where things are (teacher/live.js flowOf), this draws it.

import { h, icon, ICONS, plural, scoreText } from './core.js';

// 0 quiz open, 1 grading, 2 graded, 3 corrections open, 4 corrections closed, 5 scores released
function phase(f) {
  if (f.quiz === 'open') return 0;
  if (f.corr && f.corr.status === 'open') return 3;
  if (f.released) return 5;
  if (f.corr) return 4;
  return f.toGrade ? 1 : 2; // code still grading (f.grading) isn't the teacher's: the steps stay put while it runs
}

// The page to show for a run: an exam with corrections shows its corrections (their table has the exam's
// scores), except while the exam is open again for a make-up: then the exam's live table.
const pageFor = (run) => {
  const f = run.flow;
  if (!f || !f.corr) return run.id;
  return f.quiz === 'open' ? f.exam : f.corr.id;
};

function track(f, where) {
  const p = phase(f);
  // to grade: the teacher's, as on the Grade page. Code the runner is still grading (a regrade, say) is nobody's
  // to grade yet: the step says so, and which step is next stays as it was.
  const nq = f.toGrade;
  const nf = f.corr ? f.corr.toGrade : 0;
  const had = !!f.corr;
  const shut = p === 4 || p === 5; // corrections closed (maybe released since)
  // what's next, as the quiz page's main button (run.js): the exam's answers to grade come first, then fixes
  // (corrections open, they're the step), then corrections (optional, once graded), then the scores
  const cur = p === 0 ? 0 : nq && p !== 3 ? 1 : p === 2 || p === 3 || (shut && nf) ? 2 : 3;
  const done = [p >= 1, p >= 1 && !nq, shut && had && !nf, p === 5];
  const gradeSays = nq ? `${plural(nq, 'answer')} to grade` : f.grading ? 'Grading…' : 'Done';
  const fixSays = nf ? `${nf} ${nf === 1 ? 'fix' : 'fixes'} to grade` : f.corr && f.corr.grading ? 'Grading…' : 'Closed';
  const says = [
    p === 0 ? 'Open' : 'Closed',
    p === 0 ? '' : gradeSays,
    p === 0 && had ? 'Closed' : p <= 2 ? 'Optional' : p === 3 ? 'Open' : had ? fixSays : 'Skipped',
    // where students see them, here rather than a line above the steps that comes and goes
    p === 5 ? (where ? `Released at ${where}` : 'Released') : cur === 3 ? 'Not released' : '',
  ];
  const todo = [false, p >= 1 && !!nq, shut && !!nf, false];
  // Reopened after corrections (a make-up): Grade and Corrections were done, and stay so, in amber
  const again = p === 0 && had;
  if (again) says[1] = gradeSays;
  return h('ol', { class: 't-steps', 'aria-label': 'Steps' }, ['Quiz', 'Grade', 'Corrections', 'Scores'].map((label, i) => {
    const held = again && (i === 1 || i === 2);
    const d = held || done[i];
    const c = i === cur && !d;
    const cls = held ? 'held' : d ? 'done' : c ? 'cur' : '';
    return h('li', { class: cls, 'aria-current': i === cur ? 'step' : null, title: held ? 'Done before the quiz was reopened.' : null },
      h('span', { class: 't-step-l' }, h('span', { class: 't-step-dot', 'aria-hidden': 'true' }, d ? icon(ICONS.check, 12, { 'stroke-width': 3 }) : String(i + 1)), label),
      h('span', { class: 't-step-s' + (todo[i] ? ' todo' : ''), text: says[i] }));
  }));
}

// The live table's columns: an open quiz's are run.js's own; closed, what's left to grade; corrections, the
// exam's score, what was fixed and earned back, and the total.
const CLOSED_COLS = ['Student', 'Status', 'Integrity', 'Strikes', 'To grade', 'Score'];
const CORR_COLS = ['Student', 'Status', 'Quiz', 'Fixed', 'Earned back', 'Total'];
const FLOW_NUMS = ['To grade', 'Quiz', 'Fixed', 'Earned back', 'Total'];
const tableFor = (run) => (run.flow && run.corrections ? 'corr' : run.flow && run.status !== 'open' ? 'closed' : 'live');

// the teacher's to grade, as on the Grade page: code still grading isn't (Score says so)
const toGrade = (a) => (a && a.status === 'submitted' ? a.review || 0 : 0);
const corrOf = (s) => (s.attempt ? s.attempt.corrections : s.corrections) || null;
const pts = (x) => String(Math.round(x * 100) / 100);
const FLOW_SORT = {
  'To grade': (s) => (s.attempt ? toGrade(s.attempt) : null),
  Quiz: (s) => { const c = corrOf(s); return c && c.max ? c.exam / c.max : null; },
  Fixed: (s) => { const c = corrOf(s); return c ? (c.fixed != null ? c.fixed : -1) : null; },
  'Earned back': (s) => { const c = corrOf(s); return c ? c.bonus : null; },
  Total: (s) => { const c = corrOf(s); return c && c.max ? c.final / c.max : null; },
};

// Someone with no attempt: after the quiz, they didn't take it; in corrections, nothing to fix or not joined yet.
function absentCell(s, table) {
  const c = table === 'corr' ? corrOf(s) : null;
  return h('td', { class: 't-muted', text: table === 'corr' && c ? (c.of ? 'Not joined' : 'Nothing to fix') : "Didn't take the quiz" });
}
function toGradeCell(a) {
  const n = toGrade(a);
  return h('td', { class: 'num' + (n ? ' st-waiting' : ''), 'data-label': 'To grade', text: n ? String(n) : '' });
}
// Quiz, Fixed, Earned back and Total for a corrections row
function corrCells(s) {
  const c = corrOf(s);
  const a = s.attempt;
  if (!c) return CORR_COLS.slice(2).map((col) => h('td', { class: 'num', 'data-label': col }));
  const wait = toGrade(a);
  const fixed = c.fixed != null ? `${c.fixed} of ${c.of}` : c.of ? `${c.of} to fix` : '';
  return [
    h('td', { class: 'num', 'data-label': 'Quiz', text: `${pts(c.exam)} / ${c.max}` }),
    h('td', { class: 'num', 'data-label': 'Fixed' }, fixed, wait ? h('span', { class: 'st-waiting', text: ` (${wait} to grade)` })
      : a && a.status === 'submitted' && a.pending ? h('span', { class: 't-muted', text: ' (grading)' }) : null),
    h('td', { class: 'num st-good', 'data-label': 'Earned back', text: c.bonus ? `+${pts(c.bonus)}` : '' }),
    h('td', { class: 'num t-total', 'data-label': 'Total', text: scoreText(pts(c.final), c.max) }),
  ];
}

export { CLOSED_COLS, CORR_COLS, FLOW_NUMS, FLOW_SORT, absentCell, corrCells, pageFor, phase, tableFor, toGradeCell, track };
