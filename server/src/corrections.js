'use strict';
// Corrections: after an exam, each student redoes the questions they lost points on, in a practice run of
// its own (no lockdown, no flags: students can ask around). Each is the very question they missed, a pool's
// included, as they had it, with their answer from the exam filled in. Getting it right earns back a share of the
// points they lost (the run's earn_back, 0 to 1: the teacher's percentage), on top of the exam score. Only the teacher sees the
// exam score and the total: an invalidated exam stays at 0, and the student can't tell.

const { q } = require('./db');
const store = require('./store');
const { isRun, questionScore, totals } = require('./grade');

// The exam attempt a student's corrections are for: theirs in the exam run, turned in.
function examAttemptFor(run, studentId) {
  if (!run.corrects) return null;
  const row = q("SELECT id FROM attempts WHERE run_id = ? AND student_id = ? AND archived = 0 AND status = 'submitted'").get(run.corrects, studentId);
  return row ? store.getAttempt(row.id) : null;
}

// What a student corrects: the questions they lost points on (graded ones; anything still waiting for the
// teacher is left out), in quiz order. Returns { layout, answers } or null when there's nothing to correct.
function plan(quiz, exam, askWhy) {
  if (!exam || !exam.result || !exam.layout) return null;
  const mine = store.quizFor(quiz, exam.layout).questions;
  const order = [];
  const perms = {};
  const vars = {};
  const fix = {};
  const answers = {};
  for (const qq of mine) {
    const sc = questionScore(qq, exam.result, exam.answers);
    if (sc.state !== 'done' || sc.review || sc.points >= qq.points) continue; // still waiting for the teacher, or full marks
    const id = qq.id;
    order.push(id);
    // the same question, as they had it: same choice order and values, their answer filled in
    if (exam.layout.perms && exam.layout.perms[id]) perms[id] = exam.layout.perms[id];
    if (exam.layout.vars && exam.layout.vars[id] != null) vars[id] = exam.layout.vars[id];
    if (exam.answers && exam.answers[id] != null) answers[id] = exam.answers[id];
    fix[id] = { from: qq.id, old: sc.points, max: qq.points };
  }
  if (!order.length) return null;
  return { layout: Object.assign({ order, perms, subset: true, fix, why: !!askWhy, exam: exam.id }, Object.keys(vars).length ? { vars } : {}), answers };
}

// For the start screen: their score on the quiz, and how many questions and points they have to correct.
// The score is the raw one, as their reports show it: an invalidated exam's 0 is the teacher's alone.
// Shown only if the teacher said so (run.corr_scores; before the setting, the start screen showed it).
function preview(run, quiz, studentId) {
  const exam = examAttemptFor(run, studentId);
  const t = exam && run.corr_scores !== 0 ? totals(exam.result, quiz, exam.answers, exam.layout) : null;
  const score = t ? { score: t.score, max: t.max, pending: t.pending + t.review > 0 } : null;
  const p = plan(quiz, exam, false);
  const after = run.corr_scores === 1 || undefined; // their new score when they turn them in (after below)
  if (!p) return { questionCount: 0, points: 0, exam: score, after };
  const pts = p.layout.order.reduce((t2, id) => t2 + quiz.questions.find((x) => x.id === id).points, 0);
  return { questionCount: p.layout.order.length, points: Math.round(pts * 100) / 100, exam: score, after };
}

// What they wrote under "What went wrong?" for a question: anything but blanks
const hasWhy = (answers, id) => !!answers && typeof answers[id + '~why'] === 'string' && !!answers[id + '~why'].trim();

// An answer left as it was in the exam (filled in when corrections began) isn't a fix, nor is one without
// what went wrong when that's asked: neither can earn anything back, so neither waits for the teacher.
// Marked when corrections are turned in (student.js submit), on the questions a person could have to grade:
// graded with the exam's points (kept: 'same' or 'why'). A grade the teacher gave stays; marks from an earlier
// turn-in (let back in) are worked out again.
const canWait = (qq) => qq.type === 'essay' || isRun(qq) || (qq.rubric || []).some((r) => r.points > 0);
const norm = (v) => JSON.stringify(v === undefined ? null : v, (k, x) => (typeof x === 'string' ? x.trim() : x));
function markKept(quiz, a) {
  const L = a.layout;
  if (!L || !L.fix || !L.startAnswers) return;
  const manual = Object.assign({}, a.result && a.result.manual);
  for (const [id, f] of Object.entries(L.fix)) {
    const qq = quiz.questions.find((x) => x.id === id);
    const m = manual[id];
    if (!qq || !canWait(qq) || (m && !m.kept)) continue;
    const was = L.startAnswers[id] == null ? null : JSON.parse(L.startAnswers[id]);
    const kept = norm(a.answers && a.answers[id]) === norm(was) ? 'same' : L.why && !hasWhy(a.answers, id) ? 'why' : null;
    if (kept) manual[id] = { kept, override: Math.min(qq.points, Math.round((f.max ? (f.old / f.max) * qq.points : f.old) * 100) / 100), reviewed: true };
    else delete manual[id];
  }
  a.result = Object.assign({}, a.result, { manual });
}

// Points a corrections attempt earns back: the share of what each question gained over the exam.
function earned(quiz, corr, earnBack) {
  if (!corr || !corr.result || !corr.layout || !corr.layout.fix || !earnBack) return 0;
  let gain = 0;
  for (const [id, f] of Object.entries(corr.layout.fix)) {
    const qq = quiz.questions.find((x) => x.id === id);
    if (!qq) continue;
    if (corr.layout.why && !hasWhy(corr.answers, id)) continue; // asked what went wrong, and they didn't say
    const sc = questionScore(qq, corr.result, corr.answers);
    if (sc.state !== 'done') continue;
    gain += Math.max(0, (sc.points / qq.points) * f.max - f.old);
  }
  return Math.round(earnBack * gain * 100) / 100;
}

// How many of a corrections attempt's questions came out better than on the exam (once it's turned in), and
// with what went wrong written, when asked.
function fixedCount(quiz, corr) {
  if (!corr || !corr.result || !corr.layout || !corr.layout.fix) return null;
  let n = 0;
  for (const [id, f] of Object.entries(corr.layout.fix)) {
    const qq = quiz.questions.find((x) => x.id === id);
    if (!qq || (corr.layout.why && !hasWhy(corr.answers, id))) continue; // as earned: no reason given, not a fix
    const sc = questionScore(qq, corr.result, corr.answers);
    if (sc.state === 'done' && (sc.points / qq.points) * f.max > f.old) n++;
  }
  return n;
}

// The teacher's view of a corrections attempt: the exam score, what corrections add, and the total, and how
// many questions they had to fix (of) and fixed (fixed: once turned in). An invalidated exam counts as 0.
function standing(quiz, run, corr) {
  const exam = corr && corr.layout && corr.layout.exam ? store.getAttempt(corr.layout.exam) : null;
  const t = exam ? totals(exam.result, quiz, exam.answers, exam.layout) : null;
  if (!t) return null;
  const invalid = exam.integrity === 'invalidated';
  const base = invalid ? 0 : t.score;
  const bonus = invalid || corr.status !== 'submitted' ? 0 : earned(quiz, corr, run.earn_back);
  return { exam: base, bonus, final: Math.min(t.max, Math.round((base + bonus) * 100) / 100), max: t.max,
    of: corr.layout.fix ? Object.keys(corr.layout.fix).length : 0, fixed: corr.status === 'submitted' ? fixedCount(quiz, corr) : null };
}

// The same for a student who hasn't started corrections: their exam score and how much there is to fix.
// null when they didn't turn in the exam.
function standingBefore(quiz, run, studentId) {
  const exam = examAttemptFor(run, studentId);
  const t = exam ? totals(exam.result, quiz, exam.answers, exam.layout) : null;
  if (!t) return null;
  const base = exam.integrity === 'invalidated' ? 0 : t.score;
  const p = plan(quiz, exam, false);
  return { exam: base, bonus: 0, final: base, max: t.max, of: p ? p.layout.order.length : 0, fixed: null };
}

// What a student sees once they turn in corrections, when the teacher shows scores: their quiz score and that
// plus what they earned back. Raw, as the start screen and their reports show it: an invalidated exam's 0 is
// the teacher's alone (standing). pending: some of it is still being graded, so it's the score so far.
function after(quiz, run, corr) {
  const exam = corr.layout && corr.layout.exam ? store.getAttempt(corr.layout.exam) : null;
  const t = exam ? totals(exam.result, quiz, exam.answers, exam.layout) : null;
  if (!t) return null;
  const c = totals(corr.result, quiz, corr.answers, corr.layout);
  const now = Math.min(t.max, Math.round((t.score + earned(quiz, corr, run.earn_back)) * 100) / 100);
  return { before: t.score, after: now, max: t.max, pending: t.pending + t.review + (c ? c.pending + c.review : 1) > 0 };
}

module.exports = { examAttemptFor, plan, preview, markKept, earned, standing, standingBefore, after };
