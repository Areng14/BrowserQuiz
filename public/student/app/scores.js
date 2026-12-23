// Released scores: after the teacher's Release scores, the join code and PIN show the student their own
// score and which questions they got right (server scores.js). Points only: no answers.

import { S } from './state.js';
import { h, mount, plural } from './dom.js';
import { confetti } from './done.js';
import { markIcon, themeButton } from './theme.js';

// a good score gets the turn-in confetti; a low one doesn't get cheered
const CHEER_PCT = 80;

const pts = (n) => String(Math.round(n * 100) / 100);
// named the way the quiz names them: "Question 3: Loop count"
const qName = (x) => `Question ${x.n}${x.name ? `: ${x.name}` : ''}`;
// fixed in corrections: shown as right, said as fixed
const kind = (x) => (x.points >= x.max || x.fixed ? 'right' : x.points <= 0 ? 'wrong' : 'some');

function cell(x) {
  const k = kind(x);
  const said = x.fixed ? 'fixed in corrections' : k === 'right' ? 'right' : k === 'wrong' ? 'wrong' : `part credit, ${pts(x.points)} of ${pts(x.max)}`;
  const tip = `${qName(x)}${x.fixed ? '\nFixed in corrections.' : k === 'some' ? `\nPart credit, ${pts(x.points)} of ${plural(Number(pts(x.max)), 'point')}.` : ''}`;
  return h('li', { class: `sc-cell ${k}${x.fixed ? ' fixed' : ''}`, 'aria-label': `Question ${x.n}${x.name ? ` (${x.name})` : ''}: ${said}`, title: tip },
    h('span', { text: String(x.n) }),
    // the app's check and x icons (theme.js markIcon), like run results; part credit shows its points
    k === 'some' ? h('b', { class: 'sc-some', text: pts(x.points) }) : h('b', { class: `sc-${k}` }, markIcon(k === 'right')));
}

function row(x) {
  const k = kind(x);
  const label = qName(x);
  return h('li', { class: 'sc-row' }, h('span', { text: label, title: label }),
    x.fixed ? h('b', { class: 'sc-right' }, markIcon(true), 'Fixed')
      : h('b', { class: `sc-${k}` }, k === 'some' ? null : markIcon(k === 'right'), `${pts(x.points)} / ${pts(x.max)}`));
}

// The score card and the questions: released scores, corrections' start and end. The frame's top bar has the title.
// and their end (r.pending: fixes still being graded, so it's the score so far).
function scorePanel(r) {
  const pct = r.max ? Math.round((r.score / r.max) * 100) : 0;
  const up = r.was != null ? r.score - r.was : 0;
  // what corrections changed: only once they've turned them in (r.was, or r.corrected from the turned-in screen)
  const corrLine = up > 0 ? h('span', { class: 'sc-was' }, h('b', { class: 'sc-up', text: `+${pts(up)}` }), ` from corrections, was ${pts(r.was)} / ${pts(r.max)}${r.pending ? ' so far' : ''}`)
    : r.corrected ? h('span', { class: 'sc-was', text: r.pending ? 'Your fixes are still being graded.' : 'Nothing earned back.' }) : null;
  return h('div', { class: 'panel scores' },
    h('div', { class: 'heading' }, h('h1', { text: 'Your score' })),
    h('div', { class: 'sc-total' },
      h('b', { text: `${pts(r.score)} / ${pts(r.max)}` }),
      h('span', { class: 'sc-pct', text: `(${pct}%)` }),
      corrLine),
    ...r.parts.map((p) => h('section', { class: 'sc-part' },
      h('div', { class: 'sc-head' }, h('h2', { text: p.title }), h('span', { text: `${pts(p.points)} / ${pts(p.max)}` })),
      p.cells.length ? h('ul', { class: 'sc-grid' }, p.cells.map(cell)) : null,
      p.rows.length ? h('ul', { class: 'sc-rows' }, p.rows.map(row)) : null)));
}
const cheers = (r) => r.max && (r.score / r.max) * 100 >= CHEER_PCT;

// Every score screen sits in the quiz's frame, so it reads as the quiz carrying on: its top bar (title, name,
// theme), and its bottom bar only when there's something to do there (foot: corrections' Start, entry.js).
function scoreFrame(title, body, foot) {
  const who = S.me && S.me.name;
  return h('div', { class: 'quiz sc-frame' },
    h('header', { class: 'qbar' },
      h('div', { class: 'qbar-side' }, h('span', { class: 'qbar-name' }, h('span', { class: 'qbar-title', text: title || '' }),
        who ? h('span', { class: 'qbar-who', title: 'Signed in as', text: who }) : null)),
      h('span'),
      h('div', { class: 'qbar-side qbar-end' }, themeButton())),
    h('main', { class: 'qmain' }, h('p', { class: 'eyebrow sc-title', text: title || '' }), body),
    foot ? h('footer', { class: 'qnav' }, h('span'), h('span'), foot) : null);
}

function screenScores(r) {
  if (r.state !== 'scored') {
    mount(scoreFrame(r.title, h('div', { class: 'panel scores', role: 'status' }, h('div', { class: 'heading' }, ...(r.state === 'grading'
      ? [h('h1', { text: 'Still being graded' }), h('p', { text: 'Check back later.' })]
      : [h('h1', { text: 'Nothing turned in' })])))));
    return;
  }
  const screen = scoreFrame(r.title, scorePanel(r));
  if (cheers(r)) screen.prepend(confetti());
  mount(screen);
}

export { cheers, scoreFrame, scorePanel, screenScores };
