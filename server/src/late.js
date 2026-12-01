'use strict';
// Answers typed offline before time ran out. A student whose connection drops keeps working, and the page
// keeps their answers. If time runs out meanwhile (the sweeper turns the attempt in), a timed part locks, or
// the teacher ends the quiz, the server has older answers than the ones typed in time. When the page comes
// back, the answers it changed before that end are taken, and the rest are dropped. The teacher's log says
// which (an info event, never a strike), and the student's page is answered the same whatever was kept.
//
// The page's word about when it changed an answer can't be trusted on its own, so:
// - Each change comes with its time on the page's steady clock (performance.now, which setting the
//   computer's clock doesn't move), and the request with that clock against the server's (api.js): the
//   server's time and the steady time of the page's last good exchange, and the steady time it was sent.
//   A change's time is the later of what those two say (a computer that slept reads later, never earlier).
//   The server's time it gives can't be later than the server's last word from it, and its steady clock
//   can't have run further since than the server's: otherwise nothing it sent late counts.
// - Only when the attempt went quiet before the end: the server's last heartbeat or saved answers from it
//   (quietFrom) came before the end.
// - A change counts if it falls after that and by the end (to within SLACK_MS), after its part opened, and
//   not while the quiz was paused. Nothing earlier than what the server already has.
// - Only within LATE_MS of the end, from the tab that has the attempt (tabs.js; not a request without a tab
//   id), for this attempt's own questions (with locked parts, the one they were on), in bodies capped like
//   the rest.
// - Once: the first late request with answers is the server's word from the page, so a later one can't
//   change them again (a heartbeat and the turn-in carry the same answers: nothing new in the second).
// - Not once the answers were shown: an exam whose corrections opened, a practice quiz whose review was seen.
// A page changed to lie about its times can still claim any time in that stretch, but nothing past it, and
// the teacher sees how long it was offline (and its lost heartbeat, as before).
const { q } = require('./db');
const store = require('./store');
const Parts = require('./parts');
const Pause = require('./pause');
const { cleanAnswers, gradeAttempt } = require('./grade');
const { limiter } = require('./http');
const Tabs = require('./tabs');

// 15 minutes: enough for a dropped wifi to come back, a router restart, or walking to where there's signal,
// and over before a teacher usually starts grading (results open once the quiz is closed). The longer the
// stretch, the more a student who cut their connection on purpose could get away with.
const LATE_MS = 15 * 60000;
// Silent for less than this is a heartbeat on its way (a beat every 1 to 3 seconds), not a lost connection:
// what it carried counts as usual, with no note for the teacher. The sweeper calls a heartbeat lost after 10s too.
const QUIET_MS = 10000;
// The page's reading of the server's clock is off by about a round trip.
const SLACK_MS = 1000;
// A turned-in attempt is graded again for each late answer taken: a few times at most (a heartbeat and the
// turn-in carry the same ones), so a page can't keep the code runner busy.
const regrades = limiter(5, LATE_MS);

// The server's last word from the attempt: its last heartbeat, or the last answers it took.
const heard = (a) => Math.max(a.lastBeat || 0, a.answersAt || 0);

// When a change happened, on the server's clock, from the page's steady clock: or null when it doesn't add up.
// clock: { s: the server's time at the page's last good exchange, p: the steady time then, n: the steady time
// it sent this }. That exchange was by the server's last word (quietFrom), and the steady clock can't have
// run further since than the server's has (a computer asleep runs it less, never more).
function clockOf(body, now, quietFrom) {
  const c = body && body.clock;
  if (!c || typeof c !== 'object') return null;
  const s = Number(c.s);
  const sp = Number(c.p);
  const n = Number(c.n);
  if (![s, sp, n].every(Number.isFinite) || sp < 0 || sp > n + SLACK_MS || s > quietFrom + SLACK_MS || n - sp > now - s + SLACK_MS) return null;
  return (p) => {
    p = Number(p);
    if (!Number.isFinite(p) || p < 0 || p > n + SLACK_MS) return null;
    return Math.max(s + (p - sp), now - (n - p));
  };
}

// Each question's end (and when its part opened), or null while nothing has ended for it: the time limit, a
// timed part's own end, or the moment the attempt was turned in (the teacher ended it), whichever is first.
// With locked parts that have no clocks of their own, only the part they were on: one they finished is final
// as the server has it, and one after hasn't opened.
function endsOf(quiz, a) {
  const locks = Parts.locks(quiz, a.layout);
  const timed = locks && Parts.timed(quiz, a.layout) && Array.isArray(a.layout.partEnds);
  const part = locks ? Parts.partsOf(quiz, a.layout).part : null;
  const turnedIn = a.status === 'submitted' && a.submittedAt ? a.submittedAt : 0;
  return (id) => {
    if (part && !timed && part.get(id) !== (a.layout.locked || 0) + 1) return null;
    let end = a.deadline || Infinity;
    let from = a.startedAt || 0;
    let kind = 'time';
    if (timed && part.has(id)) {
      const n = part.get(id);
      const e = a.layout.partEnds[n - 1];
      if (e < end) { end = e; kind = 'part'; }
      if (n > 1) from = a.layout.partEnds[n - 2];
    }
    if (turnedIn && turnedIn < end) { end = turnedIn; kind = 'ended'; }
    return Number.isFinite(end) ? { end, from, kind } : null;
  };
}

// When the quiz was paused (the teacher's pause and resume, logged on the attempt), as [from, to] pairs.
function pausesOf(a, now) {
  const out = [];
  let from = 0;
  for (const e of q("SELECT t, type FROM events WHERE attempt_id = ? AND type IN ('pause', 'unpause') ORDER BY id").all(a.id)) {
    if (e.type === 'pause') from = from || e.t;
    else if (from) { out.push([from, e.t]); from = 0; }
  }
  if (from || a.pausedAt) out.push([from || a.pausedAt, now]);
  return out;
}

// The answers have been shown: an exam whose corrections opened, or a practice quiz's review.
function answersShown(a) {
  if (a.practice) return !!a.reviewSeen;
  return !!q('SELECT 1 FROM runs WHERE (id = ? AND had_corrections = 1) OR corrects = ? LIMIT 1').get(a.runId, a.runId);
}

const ago = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
};
const ENDS = { time: 'time ran out', part: "the part's time ran out", ended: 'the quiz was ended' };
const WHY = { after: 'changed after', late: 'sent too late', online: 'not offline then', shown: 'answers already shown', fit: "times don't fit" };

// What the page sent that the route didn't take (its answers to questions whose end has passed), checked as
// above. Called after the route has taken what it would anyway, so a.answers holds that. Returns the typing
// replay's edits to keep: for questions past their end, only what was typed by then.
// body: { answers, changed: { question id: steady time }, clock, edits }. quietFrom: the server's last word
// from the attempt before this request (heard). req: the request, for its tab.
function take(a, quiz, body, quietFrom, now, req) {
  const edits = body && Array.isArray(body.edits) ? body.edits : undefined;
  if (!body || !a.layout || (a.status === 'active' && !Pause.taking(a.pausedAt, now))) return { edits }; // paused: held for after
  const clk = a.status === 'active' ? Pause.clock(a, a.pausedAt, now) : now;
  const endOf = endsOf(quiz, a);
  const when = clockOf(body, now, quietFrom);
  let shown = null; // looked up once, when it matters
  const isShown = () => (shown === null ? (shown = answersShown(a)) : shown);
  let pauses = null;
  const paused = (t) => (pauses || (pauses = pausesOf(a, now))).some(([f, u]) => t > f && t < u);
  // why a change to a question that's ended can't count, or null when it can
  const refuse = (e, p) => {
    if (clk > e.end + LATE_MS) return 'late';
    if (quietFrom >= e.end) return 'online';
    if (isShown()) return 'shown';
    const t = when ? when(p) : null;
    if (t == null) return 'fit';
    if (t > e.end + SLACK_MS) return 'after';
    return t <= quietFrom - SLACK_MS || t < e.from || paused(t) ? 'fit' : null;
  };

  const changed = body.changed && typeof body.changed === 'object' && !Array.isArray(body.changed) ? body.changed : null;
  const kept = [];
  const dropped = {};
  let ends = null;
  const sentAnswers = !!body.answers && typeof body.answers === 'object' && Tabs.owns(a, req);
  if (changed && sentAnswers) {
    const sent = cleanAnswers(quiz, a.layout, body.answers);
    const mine = store.quizFor(quiz, a.layout).questions;
    const ids = new Set(mine.map((qq) => qq.id));
    const same = (k) => JSON.stringify(sent[k]) === JSON.stringify(a.answers ? a.answers[k] : undefined);
    for (const id of Object.keys(changed).slice(0, mine.length)) {
      if (!ids.has(id) || (same(id) && same(id + '~why'))) continue; // not theirs, or the server has it
      const e = endOf(id);
      if (!e || clk <= e.end) continue; // not over: the route decides (held while paused, say)
      const why = refuse(e, changed[id]) || (a.status === 'submitted' && !kept.length && !regrades(a.id) ? 'fit' : null);
      if (why) { (dropped[why] = dropped[why] || []).push(id); continue; }
      if (!a.answers) a.answers = {};
      for (const k of [id, id + '~why']) {
        if (Object.hasOwn(sent, k)) a.answers[k] = sent[k];
        else delete a.answers[k];
      }
      kept.push(id);
      ends = ends || e.kind;
    }
  }
  // The typing replay, past a question's end: what was typed by then. (Not held to the server's last word:
  // a heartbeat carries 300 edits at most, so typing from before it can still be on its way.)
  const keptEdits = edits && edits.filter((x) => {
    const e = x && typeof x.q === 'string' ? endOf(x.q) : null;
    if (!e || clk <= e.end) return true;
    if (clk > e.end + LATE_MS || isShown()) return false;
    const t = when ? when(x.p) : null;
    return t != null && t <= e.end + SLACK_MS;
  });

  const cleared = kept.length && a.status === 'submitted' ? regrade(a, quiz, kept) : [];
  const offline = Object.keys(dropped).length === 1 && dropped.online ? 0 : now - quietFrom; // (not offline: no time to give)
  if ((kept.length || Object.keys(dropped).length) && now - quietFrom > QUIET_MS) note(a, quiz, kept, dropped, cleared, ends, offline);
  // The server has this page's answers now: anything sent after can't claim the time before.
  if (sentAnswers) a.answersAt = Math.max(a.answersAt || 0, now);
  return { edits: keptEdits, kept };
}

// Turned in already: what changed goes into a fresh grading. A question whose answer changed loses its code
// results and the teacher's (or the AI's) grade on it, which was for the old answer, so it's graded again and
// back in the queue to review; every other question keeps its grade as it was.
function regrade(a, quiz, ids) {
  const cleared = [];
  if (a.result) {
    for (const id of ids) {
      if (a.result.code) delete a.result.code[id];
      const m = a.result.manual && a.result.manual[id];
      if (m) {
        delete a.result.manual[id];
        if (m.reviewed || m.override != null) cleared.push(id);
      }
    }
  }
  store.save(a);
  gradeAttempt(a, quiz, true).catch((e) => console.error('grading failed', a.id, e));
  return cleared;
}

// For the teacher: what came in late and what happened to it. Once per outcome (a heartbeat and the turn-in
// can carry the same answers).
function note(a, quiz, kept, dropped, cleared, kind, gone) {
  const num = (id) => `Q${quiz.questions.findIndex((x) => x.id === id) + 1}`;
  const list = (ids) => (ids.length > 6 ? `${ids.slice(0, 6).map(num).join(', ')} and ${ids.length - 6} more` : ids.map(num).join(', '));
  const parts = [];
  if (kept.length) parts.push(`${list(kept)} typed before ${ENDS[kind] || ENDS.time}`);
  for (const [why, ids] of Object.entries(dropped)) parts.push(`${list(ids)} dropped, ${WHY[why]}`);
  if (cleared.length) parts.push(`grade cleared on ${list(cleared)}`);
  if (gone) parts.push(`offline ${ago(gone)}`);
  const detail = parts.join('; ');
  if (a.lateNoted === detail) return;
  a.lateNoted = detail;
  store.logEvent(a, 'late-answers', 'info', detail);
}

// A request to an attempt that's been turned in (by the sweeper or the teacher), from the tab that has it:
// its late answers, the typing that goes with them, and what it couldn't report before the end (leaving the
// quiz while offline counts as it would have). takeEvents(upTo): the route's own late-event handling.
// The student's own turn-in moved quietFrom to it, so nothing is taken after that. (The events go by the last
// heartbeat alone: a heartbeat with the answers can come in just before the turn-in that has the events.)
function afterTurnIn(a, quiz, body, now, req, takeEvents, storeEdits) {
  if (a.status !== 'submitted' || !body || typeof body !== 'object') return;
  const quietFrom = heard(a);
  const end = Math.min(a.deadline || Infinity, a.submittedAt || Infinity);
  if (Array.isArray(body.late) && body.late.length && Number.isFinite(end) && now <= end + LATE_MS && (a.lastBeat || 0) < end && !a.practice && Tabs.owns(a, req)) {
    a.status = 'active'; // as if they'd arrived in time (store.record counts strikes only then)
    try { takeEvents(end); store.back(a, Math.min(now, end)); } finally { a.status = 'submitted'; }
  }
  const r = take(a, quiz, body, quietFrom, now, req);
  storeEdits(a, r.edits, now);
  store.save(a);
}

module.exports = { take, afterTurnIn, heard, LATE_MS, QUIET_MS };
