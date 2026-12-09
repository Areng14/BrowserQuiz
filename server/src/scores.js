'use strict';
// Released scores (teacher/runs.js Release scores): what a student sees of their own exam once it's closed.
// Points per question and the total, and nothing else: no prompts, answers, keys or tests. An invalidated
// exam shows its points like any other (the teacher's gradebook has it at 0): students never learn their
// integrity status.
const { q } = require('./db');
const store = require('./store');
const { totals, questionScore } = require('./grade');
const C = require('./corrections');
const Parts = require('./parts');
const { HttpError } = require('./http');

// An exam whose scores the teacher released (teacher/runs.js): closed, so no network lock or SEB to check.
// released holds when, and an old version stored 1 there, which doesn't count.
const RELEASED = "status = 'closed' AND released > 1 AND mode != 'practice' AND corrects IS NULL";
function releasedRun(runId) {
  const run = q(`SELECT * FROM runs WHERE id = ? AND ${RELEASED}`).get(String(runId || ''));
  if (!run) throw new HttpError(403, 'run_closed');
  return run;
}

const round = (n) => Math.round(n * 100) / 100;
// Rows with a name (code and written answers, worth a few points each); the rest are cells in a grid.
const ROW_TYPES = new Set(['code', 'essay']);

// Points earned back with the latest corrections they turned in, like the gradebook (teacher/grades.js),
// whatever the exam's integrity status, and which questions they fixed.
function bonus(run, quiz, studentId) {
  const c = q(`SELECT a.id, r.id AS run_id FROM attempts a JOIN runs r ON r.id = a.run_id
    WHERE r.corrects = ? AND a.student_id = ? AND a.archived = 0 AND a.status = 'submitted' ORDER BY r.created_at DESC`).get(run.id, studentId);
  if (!c) return { extra: 0, fixed: new Map(), share: 0 };
  const corrRun = q('SELECT * FROM runs WHERE id = ?').get(c.run_id);
  const corr = store.getAttempt(c.id);
  return { extra: C.earned(quiz, corr, corrRun.earn_back), fixed: C.fixedIds(quiz, corr), share: corrRun.earn_back };
}

function scoreFor(run, studentId) {
  const quiz = store.getQuiz(run.quiz_id);
  const title = quiz.title;
  const row = q("SELECT id FROM attempts WHERE run_id = ? AND student_id = ? AND archived = 0 AND status = 'submitted'").get(run.id, studentId);
  const a = row ? store.getAttempt(row.id) : null;
  if (!a || !a.layout) return { title, state: 'none' };
  const t = totals(a.result, quiz, a.answers, a.layout);
  if (!t || t.pending || t.failed || t.review) return { title, state: 'grading' };
  const mine = store.quizFor(quiz, a.layout);
  const byId = new Map(mine.questions.map((qq) => [qq.id, qq]));
  const { part } = Parts.partsOf(quiz, a.layout);
  const named = new Map(Parts.sectionStarts(quiz, a.layout).map((s) => [s.start, s.title]));
  const parts = [];
  const { extra, fixed, share } = bonus(run, quiz, studentId);
  a.layout.order.forEach((id, i) => {
    const qq = byId.get(id);
    if (!qq) return;
    const n = part.get(id);
    if (!parts[n - 1]) parts[n - 1] = { title: named.get(i) || `Part ${n}`, points: 0, max: 0, cells: [], rows: [] };
    const p = parts[n - 1];
    const s = questionScore(qq, a.result, a.answers);
    p.points += s.points + (fixed.get(id) || 0) * share; // with what fixing it earned back
    p.max += s.max;
    const x = { n: i + 1, points: s.points, max: s.max };
    if (fixed.has(id)) x.fixed = true; // fixed in corrections (the points are still the quiz's)
    if (qq.name) x.name = String(qq.name).slice(0, 80); // on the row, or on a cell's hover
    (ROW_TYPES.has(qq.type) ? p.rows : p.cells).push(x);
  });
  const out = { title, state: 'scored', score: t.score, max: t.max, parts: parts.filter(Boolean).map((p) => Object.assign(p, { points: round(p.points) })) };
  if (extra > 0) Object.assign(out, { was: t.score, score: Math.min(t.max, round(t.score + extra)) });
  return out;
}

module.exports = { RELEASED, releasedRun, scoreFor };
