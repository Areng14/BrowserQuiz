// Who grades a code question: the tests, the tests and the teacher, or the teacher. It isn't stored as
// such: it's read from the rubric (items the teacher ticks, and how much of the question they're worth),
// and picking one changes the rubric to match. A bar under it shows the points each side gets, when there's more than one. Code that
// doesn't compile, crashes on every test or fails an example goes to the teacher whatever this says
// (server/src/grade.js brokenCode).

import { h, plural } from '../dash/core.js';
import { ed } from './state.js';
import { touch } from './core.js';
import { rubricEditor } from './prompt.js';
import { renderPane } from './pane.js';

const MODES = [['tests', 'Tests'], ['both', 'Tests and me'], ['hand', 'Me']];
const isAuto = (r) => !!(r._auto || r.require || r.forbid);
const half = (n) => Math.round(n * 2) / 2;

// Points each side gets, and the mode they make
function split(q) {
  const P = Number(q.points) || 0;
  let hand = 0;
  let auto = 0;
  for (const r of q.rubric || []) { const p = Number(r.points) || 0; if (isAuto(r)) auto += p; else hand += p; }
  const tests = Math.max(0, P - hand - auto);
  const mode = hand <= 0 ? 'tests' : tests <= 0 && auto <= 0 ? 'hand' : 'both';
  return { P, hand, auto, tests, mode };
}

function gradedBy(q, langs) {
  q.rubric = q.rubric || [];
  const rubric = rubricEditor(q, 'Uses private instance variables', langs);
  const focusLast = () => { const all = ed.pane.querySelectorAll('.qe-rubric .qe-choice input[type=text]'); if (all.length) all[all.length - 1].focus(); };

  const pick = async (to) => {
    const s = split(q);
    if (to === s.mode) return;
    const mine = q.rubric.filter((r) => !isAuto(r));
    if (to === 'tests') {
      const said = mine.filter((r) => String(r.text || '').trim()).length;
      if (said && !(await window.BQAsk.confirm({ title: `Remove ${said === 1 ? 'your rubric item' : `your ${said} rubric items`}?`, text: 'The tests grade all of it.', ok: 'Remove', danger: true }))) return;
      q.rubric = q.rubric.filter(isAuto);
    } else if (to === 'hand') {
      if (s.tests <= 0) return;
      q.rubric.push({ text: 'Works correctly', points: s.tests });
    } else if (s.mode === 'tests') {
      q.rubric.push({ text: '', points: Math.min(1, half(s.tests / 2) || 0.5) });
    } else {
      // from Me: your items share half of what the checks leave, the tests the other half
      const target = Math.max(0.5, Math.floor(s.P - s.auto) / 2);
      for (const r of mine) r.points = Math.max(0.5, half((Number(r.points) || 0) * target / s.hand));
    }
    touch(q);
    renderPane();
    if (to === 'both' && s.mode === 'tests') focusLast();
  };

  const btns = MODES.map(([m, text]) => h('button', { type: 'button', text, 'aria-pressed': 'false', onclick: () => pick(m) }));
  const bar = h('div', { class: 'qe-split', 'aria-hidden': 'true' });
  const key = h('div', { class: 'qe-split-key t-small' });
  const hint = h('p', { class: 't-small t-muted qe-split-hint', text: 'Code that fails a sample test comes to you.' });
  const box = h('div', { class: 'qe-stack qe-split-box' }, bar, key);
  const node = h('section', { class: 'qe-card qe-graded' },
    h('div', { class: 'qe-line' }, h('h2', { class: 'qe-card-title', id: 'qe-graded-t', text: 'Graded by' }),
      h('div', { class: 'qe-seg', role: 'group', 'aria-labelledby': 'qe-graded-t' }, btns)),
    box,
    rubric.node, hint);

  const tick = () => {
    const s = split(q);
    MODES.forEach(([m], i) => btns[i].setAttribute('aria-pressed', String(m === s.mode)));
    const parts = [['tests', 'Tests', s.tests], ['auto', 'Code checks', s.auto], ['you', 'You', s.hand]];
    const whole = Math.max(s.P, s.tests + s.auto + s.hand) || 1;
    bar.replaceChildren(...parts.filter((p) => p[2] > 0).map(([c, , n]) => h('i', { class: c, style: `flex-grow: ${n / whole}` })));
    key.replaceChildren(...parts.filter(([, , n]) => n > 0).map(([c, t, n]) => h('span', { class: c, text: `${t} ${plural(n, 'point')}` })));
    box.hidden = parts.filter((p) => p[2] > 0).length < 2; // one side has all of it: the buttons say so
    rubric.node.hidden = s.mode === 'tests' && !q.rubric.length;
    hint.hidden = s.mode !== 'tests';
  };
  tick();
  return { node, tick };
}

export { gradedBy };
