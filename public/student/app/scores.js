// Released scores: after the teacher's Release scores, the join code and PIN show the student their own
// score and which questions they got right (server scores.js). Points only: no answers.

import { h, mount, plural } from './dom.js';
import { entry } from './entry.js';
import { confetti } from './done.js';
import { markIcon } from './theme.js';

// a good score gets the turn-in confetti; a low one doesn't get cheered
const CHEER_PCT = 80;

const pts = (n) => String(Math.round(n * 100) / 100);
// named the way the quiz names them: "Question 3: Loop count"
const qName = (x) => `Question ${x.n}${x.name ? `: ${x.name}` : ''}`;
const kind = (x) => (x.points >= x.max ? 'right' : x.points <= 0 ? 'wrong' : 'some');

function cell(x) {
  const k = kind(x);
  const said = k === 'right' ? 'right' : k === 'wrong' ? 'wrong' : `part credit, ${pts(x.points)} of ${pts(x.max)}`;
  const tip = `${qName(x)}${k === 'some' ? `\nPart credit, ${pts(x.points)} of ${plural(Number(pts(x.max)), 'point')}.` : ''}`;
  return h('li', { class: `sc-cell ${k}`, 'aria-label': `Question ${x.n}${x.name ? ` (${x.name})` : ''}: ${said}`, title: tip },
    h('span', { text: String(x.n) }),
    // the app's check and x icons (theme.js markIcon), like run results; part credit shows its points
    k === 'some' ? h('b', { class: 'sc-some', text: pts(x.points) }) : h('b', { class: `sc-${k}` }, markIcon(k === 'right')));
}

function row(x) {
  const k = kind(x);
  const label = qName(x);
  return h('li', { class: 'sc-row' }, h('span', { text: label, title: label }),
    h('b', { class: `sc-${k}` }, k === 'some' ? null : markIcon(k === 'right'), `${pts(x.points)} / ${pts(x.max)}`));
}

function screenScores(r) {
  const panel = h('div', { class: 'panel' }, h('p', { class: 'eyebrow', text: r.title || '' }));
  if (r.state !== 'scored') {
    panel.setAttribute('role', 'status');
    panel.append(h('div', { class: 'heading' }, ...(r.state === 'grading'
      ? [h('h1', { text: 'Still being graded' }), h('p', { text: 'Check back later.' })]
      : [h('h1', { text: 'Nothing turned in' })])));
    mount(entry(panel));
    return;
  }
  panel.classList.add('scores');
  const pct = r.max ? Math.round((r.score / r.max) * 100) : 0;
  panel.append(
    h('div', { class: 'heading' }, h('h1', { text: 'Your score' })),
    h('div', { class: 'sc-total' },
      h('b', { text: `${pts(r.score)} / ${pts(r.max)}` }),
      h('span', { class: 'sc-pct', text: `(${pct}%)` }),
      r.was != null ? h('span', { class: 'sc-was', text: `Corrected from ${pts(r.was)} / ${pts(r.max)}` }) : null),
    ...r.parts.map((p) => h('section', { class: 'sc-part' },
      h('div', { class: 'sc-head' }, h('h2', { text: p.title }), h('span', { text: `${pts(p.points)} / ${pts(p.max)}` })),
      p.cells.length ? h('ul', { class: 'sc-grid' }, p.cells.map(cell)) : null,
      p.rows.length ? h('ul', { class: 'sc-rows' }, p.rows.map(row)) : null)));
  const screen = entry(panel);
  if (pct >= CHEER_PCT) screen.prepend(confetti());
  mount(screen);
}

export { screenScores };
