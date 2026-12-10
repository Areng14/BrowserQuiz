'use strict';
// End at a set time (runs.end_at): the quiz stops at a clock time, like the bell at the end of class.
//
// The end time takes the place of the quiz's time limit: someone who starts at 10:00 with an end at 10:40
// gets 40 minutes, whether the quiz's own limit is 30 or 45. Extra time multiplies it, so a student with
// 1.5× time gets 60 and works on past the bell, and the bell is the class's normal time (turnInAt). Timed
// parts keep their own clocks: the end only cuts them short.
//
// a.deadline, a.layout.partEnds and a.layout.turnInAt hold the capped clock, as everything else reads them.
// a.layout.full keeps what they would be without the end time, so it can be changed or taken away mid-quiz,
// and a.layout.added the time given to this student alone (kept even without an end), which goes on past the
// cap. Pausing and Add time move both (pause.js shift, teacher/common.js addTime).
const { q } = require('./db');

// Extra time for this student (roster_students.time_x).
function timeX(studentId) {
  const s = q('SELECT time_x FROM roster_students WHERE id = ?').get(studentId);
  const x = s ? Number(s.time_x) : 1;
  return Number.isFinite(x) && x >= 1 && x <= 3 ? x : 1;
}

// The time is up: no one new can start.
const over = (run, now = Date.now()) => !!(run && run.end_at && now >= run.end_at);

// Sets this student's clock from the end time (end: ms, or null to take it away). x: their extra time.
function apply(a, end, x) {
  if (a.status !== 'active' || !a.layout) return;
  const L = a.layout;
  if (!L.full) {
    L.full = { deadline: a.deadline || null, partEnds: Array.isArray(L.partEnds) ? L.partEnds.slice() : null, turnInAt: L.turnInAt || null };
  }
  const f = L.full;
  if (!end) {
    a.deadline = f.deadline;
    if (f.partEnds) L.partEnds = f.partEnds.slice();
    if (f.turnInAt) L.turnInAt = f.turnInAt; else delete L.turnInAt;
    delete L.full;
    return;
  }
  const from = a.startedAt || Date.now();
  const cap = from + Math.round(Math.max(0, end - from) * x) + (L.added || 0);
  a.deadline = cap;
  if (f.partEnds) {
    L.partEnds = f.partEnds.map((e) => Math.min(e, cap));
    a.deadline = L.partEnds[L.partEnds.length - 1];
  }
  // the class's normal time, after which extra time can be turned in: the bell (with timed parts, the parts'
  // own end if that's sooner). Without a time limit, any time.
  L.turnInAt = !f.turnInAt ? from : f.partEnds ? Math.min(f.turnInAt, Math.max(end, from)) : Math.max(end, from);
}

// Moves the clock without the end time along with the real one (a pause, Add time).
function shiftFull(a, fn) {
  const f = a.layout && a.layout.full;
  if (!f) return;
  if (f.deadline) f.deadline = fn(f.deadline, 'deadline');
  if (f.partEnds) f.partEnds = fn(f.partEnds, 'parts');
  if (f.turnInAt) f.turnInAt = fn(f.turnInAt, 'turnIn');
}

module.exports = { timeX, over, apply, shiftFull };
