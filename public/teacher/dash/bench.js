// Running a student's code from the Grade page, inside their answer's card: Edit a copy turns their code
// into an editor in its place, and the tests (what grading found, until Run tests runs them all again,
// hidden ones too) sit where the card had them, with Try it under them for one call the teacher types.
// Nothing here changes their answer or score; the server runs it (runcode.js) and the teacher grades with
// what it showed.

import { h, labeled, post } from './core.js';
import { colored } from '../maker/colors.js';
import { codeKeys, grow } from '../maker/editing.js';
import { parseValues } from '../maker/formats.js';

const R = () => window.BQReport;
const BLANKS = /_{3,}/g;

// The code as the student turned it in: a code answer's, or a fill question's code with their blanks in it
function theirCode(rq, x) {
  if (rq.type === 'fill') { let i = 0; return String(rq.code || '').replace(BLANKS, () => { const b = rq.blanks[i++]; return b ? b.value : ''; }); }
  return x.answer || '';
}

// One run's results. how: 'graded' (as grading left them), 'run' or 'edited' (just now, on their code or a copy)
function results(out, how) {
  if (out.status === 'empty') return [h('p', { class: 't-muted', text: 'Nothing to run.' })];
  if (out.status === 'error') return [h('p', { class: 't-error', text: out.message || 'The code runner had a problem.' })];
  const where = how === 'graded' ? ' when they turned it in' : how === 'edited' ? ' on your edited copy' : '';
  if (out.status === 'compile_error') {
    return [h('p', { class: 't-bench-sum bad', text: `Didn't compile${where}.` }), h('pre', { class: 'r-err', text: out.message })];
  }
  const n = out.tests.length;
  const pass = out.tests.filter((t) => t.pass).length;
  const what = how === 'graded' ? 'hidden tests passed' : n === 1 ? 'test passes' : 'tests pass';
  const mixed = out.tests.some((t) => t.hidden) && out.tests.some((t) => !t.hidden);
  const mark = (t) => R().markSpan(t.pass ? 'yes' : 'no', t.pass ? 'Passed' : 'Failed');
  return [
    h('p', { class: 't-bench-sum' + (pass === n ? ' ok' : '') }, h('b', { text: `${pass} of ${n} ${what}` }), `${where}.`),
    out.banned ? h('p', { class: 'r-err-line', text: `Uses ${out.banned.join(', ')}, which the question doesn't allow, so it scores 0.` }) : null,
    h('div', { class: 'r-tests' }, h('div', { class: 'r-tests-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { 'aria-label': 'Result' }), h('th', { text: 'Call' }), h('th', { text: 'Expected' }), h('th', { text: 'Got' }))),
      h('tbody', {}, out.tests.map((t) => h('tr', { class: t.pass ? 'ok' : 'no' },
        h('td', { class: 'r-mark-cell' }, mark(t)),
        h('td', {}, h('code', { text: t.call || '' }), t.speed ? R().speedMark() : null, mixed && t.hidden ? h('span', { class: 't-bench-tag', text: 'hidden' }) : null),
        h('td', {}, t.expected != null ? h('code', { text: t.expected }) : null),
        h('td', {}, t.error ? h('span', { class: 'r-err-line', text: t.error }) : t.got != null ? h('code', { text: t.got }) : null))))))),
  ].filter(Boolean);
}

// card: the answer's card (report-view.js question(), part 'answer'), changed in place
function bench(q, s, card) {
  const rq = s.rq;
  const x = s.x;
  const lang = rq.type === 'fill' ? rq.codeLang : x.language || rq.language;
  const theirs = theirCode(rq, x);
  const url = `/api/t/attempts/${encodeURIComponent(s.attemptId)}/run`;

  // ---------- Edit a copy: an editor where their code is ----------
  const shown = card.querySelector('.r-side pre.r-code, pre.r-fill');
  const ta = h('textarea', { class: 'input qe-code t-bench-code', spellcheck: 'false', 'aria-label': 'Your copy of their code', rows: '8' });
  ta.value = theirs;
  codeKeys(ta);
  const editor = h('div', { class: 't-bench-ed', hidden: true }, colored(ta, () => lang));
  const editBtn = h('button', { class: 'r-diff-btn', type: 'button', text: 'Edit a copy', 'aria-pressed': 'false' });
  const edited = h('span', { class: 't-bench-edited', text: 'Edited, not saved', hidden: true });
  const undo = h('button', { class: 'r-diff-btn', type: 'button', text: 'Put theirs back', hidden: true });
  const isEdited = () => !editor.hidden && ta.value !== theirs;
  const paintEdit = () => { const e = isEdited(); edited.hidden = !e; undo.hidden = !e; };
  ta.addEventListener('input', () => { paintEdit(); grow(ta); });
  editBtn.addEventListener('click', () => {
    const on = editor.hidden;
    editor.hidden = !on;
    if (shown) shown.hidden = on;
    editBtn.setAttribute('aria-pressed', String(on));
    paintEdit();
    if (on) { grow(ta); ta.focus(); }
  });
  undo.addEventListener('click', () => { ta.value = theirs; ta.dispatchEvent(new Event('input')); ta.focus(); });
  if (shown) shown.after(editor);
  // the card's head: time and Replay typing on the right, these before them
  let head = card.querySelector('.r-qhead');
  if (!head) { head = h('div', { class: 'r-qhead' }); card.prepend(head); }
  head.prepend(h('span', { class: 't-bench-grow' }), edited, undo, editBtn);

  // ---------- the tests: what grading found, then each run ----------
  const out = h('div', { class: 't-bench-out', role: 'status' });
  const graded = rq.compileError ? { status: 'compile_error', message: rq.compileError }
    : Array.isArray(rq.tests) && rq.tests.length ? { status: 'ok', tests: rq.tests } : null;
  if (graded) out.replaceChildren(...results(graded, 'graded'));
  const runBtn = labeled(h('button', { class: 'btn small', type: 'button' }), 'play', 'Run tests');
  const run = async () => {
    if (runBtn.disabled) return;
    const mine = isEdited();
    runBtn.disabled = true;
    labeled(runBtn, 'play', 'Running…');
    try {
      const got = await post(url, Object.assign({ questionId: q.id }, mine ? { code: ta.value } : {}));
      out.replaceChildren(...results(got, mine ? 'edited' : 'run'));
      R().highlight(out);
    } catch (e) {
      if (e.message !== 'login') out.replaceChildren(h('p', { class: 't-error', text: e.message }));
    } finally {
      runBtn.disabled = false;
      labeled(runBtn, 'play', 'Run tests');
    }
  };
  runBtn.addEventListener('click', run);
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } });

  // Try it: one call with values the teacher types, beside what the solution returns (a method's questions)
  let tryRow = null;
  if (x.call) {
    const args = h('input', { class: 'input t-bench-args', id: 'gq-try', spellcheck: 'false', autocomplete: 'off', placeholder: x.call.params.join(', ') });
    const said = h('p', { class: 't-bench-try-out', role: 'status' });
    const go = labeled(h('button', { class: 'btn small', type: 'button' }), 'play', 'Run');
    const tryIt = async () => {
      if (go.disabled) return;
      let vals;
      try { vals = parseValues(args.value); } catch (e) { said.className = 't-bench-try-out t-error'; said.textContent = `Can't read that. Write values like "text", 3, 2.5, true, [1, 2].`; return; }
      go.disabled = true;
      said.className = 't-bench-try-out t-muted';
      said.textContent = 'Running…';
      try {
        const mine = isEdited();
        const got = await post(url, Object.assign({ questionId: q.id, args: vals }, mine ? { code: ta.value } : {}));
        said.className = 't-bench-try-out';
        if (got.status === 'compile_error') { said.classList.add('t-error'); said.textContent = "Didn't compile."; return; }
        if (got.status !== 'ok') { said.classList.add('t-error'); said.textContent = got.message || 'The code runner had a problem.'; return; }
        const t = got.tests[0];
        const ref = got.reference;
        said.replaceChildren(
          t.error ? h('span', { class: 'r-err-line', text: t.error }) : h('span', {}, 'Returned ', h('code', { text: t.got })),
          ref ? h('span', { class: 't-muted' }, '. Your solution: ', ref.error ? ref.error : h('code', { text: ref.got }), '.') : null);
      } catch (e) {
        if (e.message !== 'login') { said.className = 't-bench-try-out t-error'; said.textContent = e.message; }
      } finally { go.disabled = false; }
    };
    go.addEventListener('click', tryIt);
    args.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); tryIt(); } });
    tryRow = h('div', { class: 't-bench-try' },
      h('div', { class: 't-bench-call' }, h('label', { for: args.id, text: 'Try it' }), h('code', { class: 't-bench-fn', text: `${x.call.name}(` }), args, h('code', { class: 't-bench-fn', text: ')' }), go),
      said);
  }

  const node = h('section', { class: 't-bench', 'aria-label': 'Tests' },
    h('div', { class: 't-bench-bar' }, h('p', { class: 'r-label', text: 'Tests' }), h('span', { class: 't-bench-grow' }), runBtn),
    out, tryRow);
  // in place of the card's own test table and compile error, which this shows instead
  const err = card.querySelector('pre.r-err');
  if (err && rq.compileError) { const lab = err.previousElementSibling; if (lab && lab.classList.contains('r-label')) lab.remove(); err.remove(); }
  const old = card.querySelector('.r-tests');
  if (old) old.replaceWith(node); else card.append(node);
}

export { bench };
