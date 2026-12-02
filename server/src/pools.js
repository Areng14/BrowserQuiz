'use strict';
// Question pools: each student gets some of a pool's picks, chosen at random. A pick is one question, or a whole
// group: questions with the same "group" go together, in order, so a student gets every question of each group
// picked, or none of them. A pool can have both. A pool's "units" are its picks. Every unit in a pool has as many
// questions and is worth as much, so everyone's quiz is out of the same points.

// pool name -> its units, in quiz order: [{ group, ids, points }]
function unitsOf(quiz) {
  const pools = new Map();
  for (const qq of quiz.questions) {
    if (!qq.pool) continue;
    if (!pools.has(qq.pool)) pools.set(qq.pool, []);
    const units = pools.get(qq.pool);
    const last = units[units.length - 1];
    if (qq.group && last && last.group === qq.group) { last.ids.push(qq.id); last.points += qq.points; } else units.push({ group: qq.group || null, ids: [qq.id], points: qq.points });
  }
  return pools;
}

const round = (x) => Math.round(x * 100) / 100;

// A unit's name in a message: its group's, or its question's id
const unitName = (u) => (u.group ? `group "${u.group}"` : `question "${u.ids[0]}"`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
// The value most of a pool's units have (the first unit's on a tie), and the first unit that has it
function usual(units, of) {
  const tally = new Map();
  for (const u of units) tally.set(of(u), (tally.get(of(u)) || 0) + 1);
  let best = of(units[0]);
  for (const [v, n] of tally) if (n > tally.get(best)) best = v;
  return units.find((u) => of(u) === best);
}

// quizfile.js: the pools and groups of a quiz being loaded (quiz.questions already normalized, each with its
// pool and group), and quiz.pools from raw.pools: how many units each student gets. fail(message) throws.
function checkPools(quiz, raw, fail) {
  if (raw.pools != null && (typeof raw.pools !== 'object' || Array.isArray(raw.pools))) fail('"pools" must be an object, like { "loops": 2 }.');
  quiz.questions.forEach((qq, i) => {
    if (qq.group && !qq.pool) fail(`Question ${i + 1}: group "${qq.group}" needs a "pool". A pool picks whole groups; questions outside a pool all go to everyone.`);
  });
  // a group's questions are written next to each other, in one pool
  const seen = new Map(); // group -> pool
  let prev = null;
  quiz.questions.forEach((qq, i) => {
    if (qq.group) {
      if (seen.has(qq.group) && (!prev || prev.group !== qq.group)) fail(`Question ${i + 1}: write group "${qq.group}"'s questions next to each other.`);
      if (seen.has(qq.group) && seen.get(qq.group) !== qq.pool) fail(`Question ${i + 1}: group "${qq.group}" is in two pools. A group's questions are all in one pool.`);
      seen.set(qq.group, qq.pool);
    }
    prev = qq;
  });
  const pools = unitsOf(quiz);
  if (!pools.size) return;
  quiz.pools = {};
  for (const [name, units] of pools) {
    const want = raw.pools && raw.pools[name] != null ? Number(raw.pools[name]) : 1;
    if (!Number.isInteger(want) || want < 1) fail(`pools.${name} must be a whole number, 1 or more.`);
    // every pick the same size, then the same points, as most of them are
    const size = usual(units, (u) => u.ids.length);
    const off = units.find((u) => u.ids.length !== size.ids.length);
    if (off) fail(`Pool "${name}": ${unitName(off)} has ${plural(off.ids.length, 'question')} and ${unitName(size)} has ${size.ids.length}. Every pick in a pool (a question on its own, or a group) needs the same number of questions, so every student gets as many.`);
    const worth = usual(units, (u) => round(u.points));
    const bad = units.find((u) => round(u.points) !== round(worth.points));
    if (bad) fail(`Pool "${name}": ${unitName(bad)} is worth ${plural(round(bad.points), 'point')} and ${unitName(worth)} ${round(worth.points)}. Every pick in a pool needs the same points, so every student's quiz is out of the same points.`);
    quiz.pools[name] = Math.min(want, units.length);
  }
}
// quizfile.js, once sections are read: a section can't start inside a group, which would split it in two.
function checkSections(quiz, fail) {
  const at = new Map(quiz.questions.map((qq, i) => [qq.id, i]));
  for (const sec of quiz.sections || []) {
    const i = at.get(sec.before);
    const qq = quiz.questions[i];
    if (qq && qq.group && i > 0 && quiz.questions[i - 1].group === qq.group) fail(`The section "${sec.title || sec.before}" starts inside group "${qq.group}". Start it at the group's first question, so the group stays together.`);
  }
}

// store.makeLayout: the questions the pools leave out of one student's quiz (shuffle: a shuffled copy of a list).
function leftOut(quiz, shuffle) {
  const skip = new Set();
  if (!quiz.pools) return skip;
  for (const [name, units] of unitsOf(quiz)) {
    for (const u of shuffle(units).slice(quiz.pools[name] || 1)) for (const id of u.ids) skip.add(id);
  }
  return skip;
}

// How many questions, and points, each student gets: all of them, less what the pools leave out.
function perStudent(quiz) {
  let count = 0;
  let points = 0;
  for (const qq of quiz.questions) if (!qq.pool || !quiz.pools) { count++; points += qq.points; }
  if (quiz.pools) {
    for (const [name, units] of unitsOf(quiz)) {
      const k = Math.min(units.length, quiz.pools[name] || 1);
      count += k * units[0].ids.length;
      points += k * units[0].points;
    }
  }
  return { count, points: round(points) };
}

// store.makeLayout: for each question, its pool when that pool has groups (else null). Such a pool shuffles its picks
// on their own, whatever their questions' types, so its groups stay where the pool sits.
function groupedPoolOf(quiz) {
  const pools = new Set(quiz.questions.filter((qq) => qq.group).map((qq) => qq.pool));
  return (qq) => (qq && pools.has(qq.pool) ? qq.pool : null);
}

// The key that keeps questions together when shuffled: a group's, or else the shared material they use (all of it,
// in order). null: a question on its own.
const blockKey = (qq) => (qq.group ? `group:${qq.pool}/${qq.group}` : [].concat(qq.shared || []).join('+') || null);

module.exports = { unitsOf, checkPools, checkSections, leftOut, perStudent, blockKey, groupedPoolOf };
