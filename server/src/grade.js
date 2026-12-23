'use strict';
// Grading: multiple choice and text right away, code questions through the runner in the background.
const store = require('./store');
const { gradeCode, studentLanguages } = require('./coderun');
const H = require('./harness');
const { normOutput, normBlank, normCell, fillTemplate } = require('./quizfile');

// Questions graded by running code: code, and fill-in-the-blanks that have tests.
const isRun = (qq) => qq.type === 'code' || (qq.type === 'fill' && !!qq.run);
const strArray = (v, n, max) => (Array.isArray(v) ? v.slice(0, n).map((x) => (typeof x === 'string' ? x.slice(0, max) : '')) : null);
const isGiven = (qq, r, c) => qq.given.some((g) => g[0] === r && g[1] === c);

const norm = (s, cs) => { const t = String(s).trim().replace(/\s+/g, ' '); return cs ? t : t.toLowerCase(); };
const R = require('./rubric');
const M = require('../../public/student/mathexpr.js');

// A short answer against the accepted ones. Spacing, capitals (unless caseSensitive) and a trailing period
// don't matter; numbers match by value (3.5, 3.50, 7/2); an accepted answer written /like this/ is a
// pattern, for answers with many phrasings. A blank answer never matches.
const NUM = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
const FRAC = /^([+-]?\d+)\s*\/\s*(\d+)$/;
const asNumber = (s) => { if (NUM.test(s)) return Number(s); const f = FRAC.exec(s); return f && Number(f[2]) ? Number(f[1]) / Number(f[2]) : null; };
const isPattern = (x) => /^\/.+\/$/s.test(String(x).trim());
function textMatches(qq, a) {
  if (typeof a !== 'string') return false;
  const got = norm(a, qq.caseSensitive).replace(/[.!;]+$/, '');
  if (!got) return false;
  const gotNum = asNumber(got);
  return qq.answer.some((x) => {
    if (isPattern(x)) return R.matches(String(x).trim().slice(1, -1), got, qq.caseSensitive ? '' : 'i') === true;
    const want = norm(x, qq.caseSensitive).replace(/[.!;]+$/, '');
    if (want === got) return true;
    const wantNum = asNumber(want);
    return wantNum != null && gotNum != null && Math.abs(wantNum - gotNum) <= 1e-9 * Math.max(1, Math.abs(wantNum));
  });
}

// A math answer against the accepted ones (mathexpr.js): by value, in the form the question asks for.
const mathMatches = (qq, a) => typeof a === 'string' && a.trim() !== '' && M.matches(qq.answer, a, { tolerance: qq.tolerance, form: qq.form });
// What a student drew on a graph question, kept only as far as it makes sense: the question's tools,
// points as numbers inside the grid's window (rounded off), at most 20 shapes.
function cleanShapes(qq, v) {
  const [x0, x1, y0, y1] = qq.window;
  const pad = qq.step;
  const num = (x, lo, hi) => typeof x === 'number' && Number.isFinite(x) && x >= lo - pad && x <= hi + pad;
  const round = (x) => Math.round(x * 1e6) / 1e6;
  const out = [];
  for (const d of v.slice(0, 20)) {
    if (!d || typeof d !== 'object' || !qq.tools.includes(d.kind) || !Array.isArray(d.p) || d.p.length !== M.shapes.HANDLES[d.kind]) continue;
    if (!d.p.every((pt) => Array.isArray(pt) && pt.length === 2 && num(pt[0], x0, x1) && num(pt[1], y0, y1))) continue;
    const s = { kind: d.kind, p: d.p.map((pt) => [round(pt[0]), round(pt[1])]) };
    if (d.kind === 'exp') { if (!num(d.k, y0, y1)) continue; s.k = round(d.k); }
    if (d.kind !== 'point') {
      if (d.side === 1 || d.side === -1) s.side = d.side;
      if (d.dash === true) s.dash = true;
    }
    out.push(s);
  }
  return out;
}

// Answers arrive in the student's positional order; map them back to the quiz's original indexes.
function cleanAnswers(quiz, layout, answers) {
  const out = {};
  if (!answers || typeof answers !== 'object') return out;
  for (const qq of store.quizFor(quiz, layout).questions) { // with pools, only the student's own questions
    // corrections: what the student says went wrong, beside their answer
    const why = layout && layout.why ? answers[qq.id + '~why'] : null;
    if (typeof why === 'string' && why.trim()) out[qq.id + '~why'] = why.slice(0, 2000);
    const v = answers[qq.id];
    if (v == null) continue;
    const n = qq.choices ? qq.choices.length : 0;
    if (qq.type === 'single' && Number.isInteger(v) && v >= 0 && v < n) out[qq.id] = v;
    else if (qq.type === 'multi' && Array.isArray(v)) out[qq.id] = [...new Set(v.filter((x) => Number.isInteger(x) && x >= 0 && x < n))].sort((a, b) => a - b);
    else if (qq.type === 'text' && typeof v === 'string') out[qq.id] = v.slice(0, 500);
    else if (qq.type === 'math' && typeof v === 'string') out[qq.id] = v.slice(0, 1000);
    else if (qq.type === 'graph' && Array.isArray(v)) { const sh = cleanShapes(qq, v); if (sh.length) out[qq.id] = sh; }
    else if (qq.type === 'code' && v && typeof v === 'object' && studentLanguages(qq).includes(v.language) && typeof v.code === 'string') {
      out[qq.id] = { language: v.language, code: v.code.slice(0, 50000) };
    } else if ((qq.type === 'output' || qq.type === 'essay') && typeof v === 'string') {
      out[qq.id] = v.slice(0, qq.type === 'essay' ? 50000 : 5000);
    } else if (qq.type === 'trace' && Array.isArray(v)) {
      out[qq.id] = qq.rows.map((row, r) => row.map((_, c) => (isGiven(qq, r, c) ? '' : String((Array.isArray(v[r]) && typeof v[r][c] === 'string' ? v[r][c] : '')).slice(0, 200))));
    } else if (qq.type === 'fill' && Array.isArray(v)) {
      out[qq.id] = strArray(v, qq.answer.length, 500);
    }
  }
  return out;
}

function gradeAuto(quiz, layout, answers) {
  let score = 0;
  let max = 0;
  const detail = {};
  for (const qq of store.quizFor(quiz, layout).questions) {
    if (isRun(qq)) continue;
    max += qq.points;
    const a = answers[qq.id];
    const perm = layout && layout.perms ? layout.perms[qq.id] : null;
    const orig = (i) => (perm ? perm[i] : i);
    let ok = false;
    if (qq.type === 'single') ok = Number.isInteger(a) && orig(a) === qq.answer;
    else if (qq.type === 'multi') {
      const got = new Set((Array.isArray(a) ? a : []).map(orig));
      ok = got.size === qq.answer.length && qq.answer.every((x) => got.has(x));
    } else if (qq.type === 'text') ok = textMatches(qq, a);
    else if (qq.type === 'math') ok = mathMatches(qq, a);
    else if (qq.type === 'output') ok = typeof a === 'string' && normOutput(a) === qq.answer;
    // Partial credit: each trace cell and each blank counts the same.
    let share = ok ? 1 : 0;
    // Select-all with partial credit: each right pick earns a share, each wrong one takes one back.
    if (qq.type === 'multi' && qq.partialCredit) {
      const got = new Set((Array.isArray(a) ? a : []).map(orig));
      const right = qq.answer.filter((x) => got.has(x)).length;
      share = Math.max(0, (right - (got.size - right)) / qq.answer.length);
    }
    if (qq.type === 'trace') {
      let right = 0;
      let cells = 0;
      qq.rows.forEach((row, r) => row.forEach((want, c) => {
        if (isGiven(qq, r, c)) return;
        cells++;
        if (Array.isArray(a) && Array.isArray(a[r]) && normCell(a[r][c]) !== '' && normCell(a[r][c]) === normCell(want)) right++;
      }));
      share = cells ? right / cells : 0;
    } else if (qq.type === 'fill') {
      const right = qq.answer.filter((acc, i) => Array.isArray(a) && normBlank(a[i]) !== '' && acc.some((x) => normBlank(x) === normBlank(a[i]))).length;
      share = right / qq.answer.length;
    } else if (qq.type === 'graph') {
      // every shape drawn right and nothing else; with partial credit, each right one counts, and each
      // shape drawn beyond how many there should be takes one back
      const g = M.shapes.gradeShapes(qq.shapes, a);
      const n = qq.shapes.length;
      share = qq.partialCredit ? Math.max(0, (g.right - Math.max(0, g.drawn - n)) / n) : g.right === n && g.extra === 0 ? 1 : 0;
    } else if (qq.type === 'essay') share = 0; // the teacher grades it
    const pts = Math.round(qq.points * share * 100) / 100;
    score += pts;
    detail[qq.id] = { correct: share === 1, points: pts, max: qq.points };
  }
  return { score, max, detail };
}

const rubricMax = (qq) => (qq.rubric || []).reduce((sum, r) => sum + r.points, 0);

// Rubric items the server checked on this answer: { itemId: met }. Once the teacher grades the
// question, their ticks replace these.
const autoMarks = (qq, result) => {
  const c = isRun(qq) && result.code ? result.code[qq.id] : null;
  return (c && c.status === 'done' && c.rubric) || {};
};
const rubricMet = (r, m, auto) => (m.reviewed ? !!(m.rubric && m.rubric[r.id]) : !!auto[r.id]);
const rubricGraded = (r, m, auto) => !!m.reviewed || m.override != null || r.id in auto;

// One question's points: auto or runner score, plus rubric items that are met (checked by the server
// or ticked by the teacher), unless the teacher typed an override. state: done | pending | failed.
// A code answer that's blank or untouched starter code has nothing for the teacher to review.
function codeAnswered(qq, ans) {
  if (qq.type === 'fill') return Array.isArray(ans) && ans.some((x) => String(x || '').trim());
  if (!ans || typeof ans.code !== 'string' || !ans.code.trim()) return false;
  return ans.code.trim() !== String(H.starterCode(qq, ans.language) || '').trim();
}

// Why an answer's code goes to the teacher rather than the tests: 'compile' (didn't), 'crash' (never got to an
// answer on any test), 'sample' (failed an example, a test students could run), or, on a question with no
// examples (or graded before examples were checked), 'none' (passed no test). null: the tests grade it.
function brokenCode(qq, result, answered) {
  const c = isRun(qq) && answered && result.code ? result.code[qq.id] : null;
  if (!c || c.status !== 'done' || c.banned || !Array.isArray(c.tests) || !c.tests.length) return null;
  if (c.compileError) return 'compile';
  if (c.tests.every((t) => t.crash)) return 'crash';
  if (c.sample) return c.sample.failed > 0 ? 'sample' : null;
  return c.tests.every((t) => !t.pass) ? 'none' : null;
}

function questionScore(qq, result, answers) {
  const m = (result.manual || {})[qq.id] || {};
  let points = 0;
  let state = 'done';
  if (isRun(qq)) {
    const c = (result.code || {})[qq.id];
    if (!c || c.status === 'pending') state = 'pending';
    else if (c.status === 'error') state = 'failed';
    else points = c.score;
  } else {
    const d = result.auto && result.auto.detail[qq.id];
    points = d ? d.points : 0;
  }
  const auto = autoMarks(qq, result);
  for (const r of qq.rubric || []) if (rubricMet(r, m, auto)) points += r.points;
  const ans = answers ? answers[qq.id] : undefined;
  const answered = isRun(qq) ? codeAnswered(qq, ans)
    : qq.type === 'essay' ? typeof ans === 'string' && ans.trim() !== '' : answers ? ans != null : true;
  // Written answers always need the teacher; others only when a rubric item isn't checked automatically.
  const byHand = (qq.rubric || []).some((r) => r.points > 0 && !(r.id in auto));
  // Code that didn't run (no compile, or every test crashed or ran out of time), or failed an example, goes to
  // the teacher too, who can give points for what's there. A banned method scores 0 by the question's own rule.
  const broken = brokenCode(qq, result, answered);
  const review = state !== 'pending' && (byHand || qq.type === 'essay' || !!broken) && answered && !m.reviewed && m.override == null;
  if (m.override != null) { points = m.override; state = 'done'; }
  return { points: Math.round(points * 100) / 100, max: qq.points, state, review, override: m.override != null, broken };
}

// layout: the attempt's, so a quiz with question pools counts only that student's questions.
function totals(result, quiz, answers, layout) {
  if (!result) return null;
  let score = 0;
  let max = 0;
  let pending = 0;
  let failed = 0;
  let review = 0;
  for (const qq of store.quizFor(quiz, layout).questions) {
    const s = questionScore(qq, result, answers);
    score += s.points;
    max += s.max;
    if (s.state === 'pending') pending++;
    if (s.state === 'failed') failed++;
    if (s.review) review++;
  }
  return { score: Math.round(score * 100) / 100, max, pending, failed, review };
}

const running = new Set();
// A regrade asked for while a grading is under way (the teacher's Regrade, or a fixed key) runs once that
// one ends, with the newest quiz it was asked with: queue it with again = true. Other callers (the sweep's
// retries) just leave the one under way to finish.
const queued = new Map(); // attempt id -> quiz
// An answer the runner couldn't grade (status 'error': usually the runner was down) is tried again by the
// sweep, but less and less often (1, 2, 4 ... minutes apart, then every 30), so one that fails every time
// can't keep a runner slot busy for good. A teacher's regrade tries it at once.
const retryWait = (tries) => Math.min(30, 2 ** Math.max(0, (tries || 1) - 1)) * 60000;
const waitsToRetry = (c, now) => !!c && c.status === 'error' && now - (c.at || 0) < retryWait(c.tries);
// sweep: the sweeper's retry (and a restart's), which waits for an answer's turn to be tried again
// What a code answer's tests found, to tell whether a regrade changed it. null: not graded (yet).
const testPrint = (c) => (c && c.status === 'done' ? JSON.stringify([!!c.compileError, !!c.banned, (c.tests || []).map((t) => !!t.pass), c.sample ? c.sample.failed : null]) : null);

// Before a regrade: what stays of the teacher's grading. keepHand false: nothing they gave (only corrections'
// kept marks, which aren't theirs). keepHand: all of it, except that a code answer's grade stays only while
// its tests come out the same: `was` is what they found, checked as each answer's new result lands (gradeAttempt).
function regradeStart(quiz, a, keepHand) {
  const old = a.result || {};
  const manual = {};
  for (const [id, m] of Object.entries(old.manual || {})) if (m.kept || keepHand) manual[id] = m;
  a.result = Object.keys(manual).length ? { manual, code: old.code } : null;
  if (a.result) { markWas(quiz, a, Object.keys(manual)); delete a.result.code; }
}
// The teacher's grades on these code answers stay only if the tests find the same when they run again.
function markWas(quiz, a, ids) {
  const res = a.result || {};
  for (const id of ids) {
    const m = (res.manual || {})[id];
    const qq = quiz.questions.find((x) => x.id === id);
    if (m && !m.kept && !('was' in m) && qq && isRun(qq)) m.was = testPrint((res.code || {})[id]);
  }
}

async function gradeAttempt(a, quiz, again, sweep) {
  if (running.has(a.id)) { if (again) queued.set(a.id, quiz); return; }
  const now = Date.now();
  const prev = a.result && a.result.code ? a.result.code : {};
  const codeQs = store.quizFor(quiz, a.layout).questions.filter(isRun);
  const keep = (c) => !!c && (c.status === 'done' || (sweep && waitsToRetry(c, now)));
  if (sweep && a.result && codeQs.every((qq) => keep(prev[qq.id]))) return; // nothing due yet
  running.add(a.id);
  try {
    const auto = gradeAuto(quiz, a.layout, a.answers);
    const res = { auto, code: {}, manual: (a.result && a.result.manual) || {} };
    a.result = res;
    for (const qq of codeQs) {
      res.code[qq.id] = keep(prev[qq.id]) ? prev[qq.id] : { status: 'pending', max: qq.points - rubricMax(qq) };
    }
    store.save(a);
    // All the code questions at once, so an attempt's runner jobs queue together and a class's attempts come
    // back graded in the order they were turned in (one at a time, everyone's last question waited behind the
    // whole class's first). Settled together, so a grading counts as under way until every one is back.
    const graded = await Promise.allSettled(codeQs.map(async (qq) => {
      // a regrade replaced the result, or dropped this answer's: the regrade's own pass grades them
      const cur = res.code[qq.id];
      if (a.result !== res) return;
      if (!cur || cur.status === 'done') return;
      const max = cur.max;
      let out;
      try {
        // Blank or untouched starter code: nothing to run.
        const ans = a.answers[qq.id];
        if (!codeAnswered(qq, ans)) out = { status: 'done', score: 0, max, note: 'No answer', tests: [] };
        else if (qq.type === 'fill') out = await gradeCode(qq, { language: qq.language, code: fillTemplate(qq.code, ans) });
        else out = await gradeCode(qq, ans);
      } catch (e) {
        out = { status: 'error', score: 0, max, message: e.message };
      }
      if (a.result !== res || !res.code[qq.id]) return;
      if (out.status === 'error') {
        const was = prev[qq.id];
        out = { ...out, tries: (was && was.status === 'error' ? was.tries || 1 : 0) + 1, at: Date.now() };
      }
      res.code[qq.id] = out;
      // a regrade (regradeStart): the teacher's grade goes if the tests found something else this time
      const m = res.manual[qq.id];
      if (m && 'was' in m && out.status === 'done') {
        if (m.was != null && m.was !== testPrint(out)) delete res.manual[qq.id];
        else { const { was, ...rest } = m; res.manual[qq.id] = rest; }
      }
      store.save(a);
    }));
    const failed = graded.find((g) => g.status === 'rejected');
    if (failed) throw failed.reason;
  } finally {
    running.delete(a.id);
    if (queued.has(a.id)) {
      const next = queued.get(a.id);
      queued.delete(a.id);
      gradeAttempt(a, next, true).catch((e) => console.error('grading failed', a.id, e));
    }
  }
}

// What the teacher sees for each answer.
function answerReport(quiz, a) {
  const res = a.result || {};
  return store.quizFor(quiz, a.layout).questions.map((qq) => {
    const ans = a.answers ? a.answers[qq.id] : undefined;
    const perm = a.layout && a.layout.perms ? a.layout.perms[qq.id] : null;
    const row = { id: qq.id, type: qq.type, prompt: qq.prompt.slice(0, 200), points: null, max: qq.points };
    if (qq.type === 'single' || qq.type === 'multi') {
      const picked = ans == null ? [] : [].concat(ans).map((i) => (perm ? perm[i] : i));
      row.answer = picked.map((i) => qq.choices[i]).join(' | ') || null;
      row.correctAnswer = [].concat(qq.answer).map((i) => qq.choices[i]).join(' | ');
    } else if (qq.type === 'text' || qq.type === 'math') {
      row.answer = ans == null ? null : ans;
      row.correctAnswer = qq.answer.join(' | ');
    } else if (qq.type === 'graph') {
      row.answer = Array.isArray(ans) && ans.length ? ans.map((d) => { const sh = M.shapes.fromHandles(d); return sh ? M.shapes.shapeText(sh) : '?'; }).join(' | ') : null;
      row.correctAnswer = qq.answer.join(' | ');
    } else if (qq.type !== 'code') {
      row.answer = ans == null ? null : ans;
      if (isRun(qq)) row.code = res.code ? res.code[qq.id] : null;
    } else {
      row.answer = ans ? ans.code : null;
      row.language = ans ? ans.language : null;
      row.code = res.code ? res.code[qq.id] : null;
      row.samples = qq.tests.hidden.length;
      // Try it on the Grade page: the method's name and its parameters' names
      if (qq.mode === 'method' && qq.signature) row.call = { name: qq.signature.name, params: qq.signature.params.map((p) => p.name) };
      row.starter = ans ? H.starterCode(qq, ans.language) : null;
    }
    if (res.auto && res.auto.detail[qq.id]) row.correct = res.auto.detail[qq.id].correct;
    if (a.result) {
      const sc = questionScore(qq, res, a.answers);
      row.points = sc.state === 'done' ? sc.points : null;
      row.state = sc.state;
      row.override = sc.override;
      row.review = sc.review;
      row.broken = sc.broken;
      const mm = (res.manual || {})[qq.id];
      if (mm && mm.ai) row.ai = mm.ai; // the AI's grade and reasons (teacher only)
      if (mm && mm.kept) row.kept = mm.kept; // corrections: left as it was, or no reason given (corrections.js markKept)
    }
    const m = (res.manual || {})[qq.id] || {};
    const auto = autoMarks(qq, res);
    row.rubric = (qq.rubric || []).map((r) => ({ id: r.id, text: r.text, points: r.points, checked: rubricMet(r, m, auto), auto: r.id in auto && !m.reviewed }));
    row.overridePoints = m.override != null ? m.override : null;
    // nothing for a person to grade on this question: the tests (or the answer key) decide
    row.byTests = qq.type !== 'essay' && !(qq.rubric || []).some((r) => r.points > 0 && !(r.id in auto));
    return row;
  });
}

// Printable report for one student: every question with their answer and the correct one.
// Nothing about integrity goes in here, so a teacher can hand it to the student. Code questions show
// the reference solution, not the hidden tests.
// opts.forStudent: the practice review, which shows answers and references but never rubrics.
// Each hidden test, with what the student's code returned. Teachers only: stored results keep no inputs or
// expected values (store.storedResult), so those come from the quiz. Long values are cut short.
function testRows(qq, c, lang) {
  const hidden = qq.tests && qq.tests.hidden;
  if (!c || c.status !== 'done' || c.compileError || !Array.isArray(c.tests) || !hidden || c.tests.length !== hidden.length) return null;
  const cut = (s) => (s == null ? null : String(s).length > 400 ? String(s).slice(0, 400) + '…' : String(s));
  return c.tests.map((t, i) => ({
    pass: !!t.pass,
    call: cut(H.callText(qq, hidden[i], lang)),
    expected: cut(H.expectedText(qq, hidden[i], lang)),
    got: cut(t.got),
    speed: !!hidden[i].speed,
  }));
}

function studentReport(fullQuiz, a, name, opts = {}) {
  const quiz = store.quizFor(fullQuiz, a.layout); // with pools, the questions this student got
  const at = new Map(fullQuiz.questions.map((qq, i) => [qq.id, i + 1]));
  const t = a.result ? totals(a.result, quiz, a.answers) : null;
  const res = a.result || {};
  return {
    name,
    attemptId: opts.forStudent ? undefined : a.id, // the teacher's: for the typing replay
    submittedAt: a.submittedAt,
    score: t ? t.score : null,
    max: quiz.questions.reduce((sum, qq) => sum + qq.points, 0),
    unfinished: t ? t.pending + t.failed + t.review : quiz.questions.length, // still being graded, or waiting for the teacher: the score is so far
    questions: quiz.questions.map((qq) => {
      const ans = a.answers ? a.answers[qq.id] : undefined;
      const sc = a.result ? questionScore(qq, res, a.answers) : null;
      const row = {
        id: qq.id, type: qq.type, mode: qq.mode || null, prompt: qq.prompt, image: qq.image || null, imageAlt: qq.imageAlt || '', shared: qq.shared || null,
        points: sc && sc.state === 'done' ? sc.points : null, max: qq.points, review: !!(sc && sc.review),
      };
      // nothing left to grade (a blank answer needs no teacher): its rubric is settled too, met or not
      const settled = !!sc && sc.state === 'done' && !sc.review;
      // Why the answer is right: teachers' reports, and a student's own practice review once it's turned in
      if (qq.explanation) row.explanation = qq.explanation;
      // Corrections: how it went on the exam, and what the student says went wrong
      const fx = a.layout && a.layout.fix ? a.layout.fix[qq.id] : null;
      if (fx) row.was = { points: fx.old, max: fx.max, fresh: !!fx.fresh };
      if (fx && a.layout.why) row.askWhy = true; // with no answer to it, nothing is earned back (corrections.js)
      if (a.answers && typeof a.answers[qq.id + '~why'] === 'string') row.why = a.answers[qq.id + '~why'];
      // For the teacher's class report: where it is in the whole quiz, and its pool
      if (!opts.forStudent) {
        row.qn = at.get(qq.id);
        if (qq.pool) row.pool = qq.pool;
        if (a.qTime && a.qTime[qq.id] > 0) row.time = Math.round(a.qTime[qq.id]); // time on it (fast.js)
      }
      if (qq.type === 'single' || qq.type === 'multi') {
        const perm = a.layout && a.layout.perms ? a.layout.perms[qq.id] : null;
        row.choices = qq.choices;
        row.picked = (ans == null ? [] : [].concat(ans)).map((i) => (perm ? perm[i] : i));
        row.correct = [].concat(qq.answer);
      } else if (qq.type === 'text') {
        row.answer = ans == null || String(ans).trim() === '' ? null : String(ans);
        row.accepted = opts.forStudent ? qq.answer.filter((x) => !isPattern(x)) : qq.answer; // patterns are the teacher's
      } else if (qq.type === 'math') {
        row.answer = typeof ans === 'string' && ans.trim() ? ans : null; // LaTeX, from the math box
        row.accepted = qq.answer;
        if (qq.form) row.form = qq.form;
        if (qq.tolerance) row.tolerance = qq.tolerance;
      } else if (qq.type === 'graph') {
        Object.assign(row, { window: qq.window, step: qq.step, drawn: Array.isArray(ans) ? ans : [], accepted: qq.answer, shapes: qq.shapes });
      } else if (qq.type === 'output') {
        Object.assign(row, { code: qq.code, codeLang: qq.language, answer: typeof ans === 'string' && ans.trim() ? ans : null, correct: qq.answer });
      } else if (qq.type === 'trace') {
        Object.assign(row, {
          code: qq.code, codeLang: qq.language, columns: qq.columns,
          cells: qq.rows.map((r, ri) => r.map((want, ci) => {
            if (isGiven(qq, ri, ci)) return { given: true, value: want };
            const got = Array.isArray(ans) && Array.isArray(ans[ri]) ? ans[ri][ci] : '';
            return { value: got || '', correct: want, ok: normCell(got) !== '' && normCell(got) === normCell(want) };
          })),
        });
      } else if (qq.type === 'fill') {
        const c = (res.code || {})[qq.id];
        Object.assign(row, {
          code: qq.code, codeLang: qq.language, run: !!qq.run,
          blanks: qq.answer.map((acc, i) => {
            const got = Array.isArray(ans) ? String(ans[i] || '') : '';
            return { value: got, accepted: acc, ok: normBlank(got) !== '' && acc.some((x) => normBlank(x) === normBlank(got)) };
          }),
          compileError: qq.run && c && c.compileError ? c.compileError : null,
          tests: qq.run && !opts.forStudent ? testRows(qq, c, qq.language) : null,
        });
      } else if (qq.type === 'essay') {
        const m = (res.manual || {})[qq.id] || {};
        Object.assign(row, {
          answer: typeof ans === 'string' && ans.trim() ? ans : null, codeLang: qq.language,
          rubric: (qq.rubric || []).map((r) => ({ text: r.text, points: r.points, met: rubricMet(r, m, {}), graded: settled || rubricGraded(r, m, {}) })),
        });
      } else {
        const lang = ans && qq.languages.includes(ans.language) ? ans.language : qq.languages[0];
        const c = (res.code || {})[qq.id];
        const m = (res.manual || {})[qq.id] || {};
        row.language = lang;
        row.answer = codeAnswered(qq, ans) ? ans.code : null;
        row.compileError = row.answer && c && c.compileError ? c.compileError : null;
        row.banned = row.answer && c && c.banned ? c.banned : null; // used a method the question doesn't allow: 0
        row.tests = row.answer && !opts.forStudent ? testRows(qq, c, lang) : null;
        const refs = qq.reference || {};
        row.referenceLanguage = refs[lang] ? lang : Object.keys(refs)[0] || null;
        row.reference = row.referenceLanguage ? refs[row.referenceLanguage] : null;
        const auto = autoMarks(qq, res);
        row.rubric = (qq.rubric || []).map((r) => ({ text: r.text, points: r.points, met: rubricMet(r, m, auto), graded: settled || rubricGraded(r, m, auto) }));
      }
      if (opts.forStudent && row.rubric) row.rubric = [];
      // the teacher's feedback on this answer (grading by question): on the student's report too
      const fb = ((res.manual || {})[qq.id] || {}).feedback;
      if (fb) row.feedback = fb;
      return row;
    }),
  };
}
// layout: a student's, for their own practice review (with pools, only the shared material their questions use)
const reportQuiz = (fullQuiz, quizId, layout) => {
  const quiz = store.quizFor(fullQuiz, layout);
  return {
    id: quizId, title: quiz.title, language: quiz.language || null,
    // only what a question uses, as students get it (student.js publicQuiz)
    shared: Object.fromEntries((quiz.shared || []).filter((m) => quiz.questions.some((qq) => [].concat(qq.shared || []).includes(m.id))).map((m) => [m.id, { title: m.title, text: m.text, image: m.image || null, imageAlt: m.imageAlt || '' }])),
  };
};

module.exports = { cleanAnswers, gradeAuto, gradeAttempt, regradeStart, markWas, totals, questionScore, autoMarks, codeAnswered, answerReport, studentReport, reportQuiz, grading: running, isRun, textMatches, mathMatches };
