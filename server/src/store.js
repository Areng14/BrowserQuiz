'use strict';
// Quizzes, runs and attempts. Active attempts live in memory and write through to SQLite.
// The strike rules live here too, so every path (events, heartbeats, the sweeper) scores the same way.
const crypto = require('node:crypto');
const { q } = require('./db');
const V = require('./vault');
const P = require('./people');
const { putVars, normOutput } = require('./quizfile');
const Pools = require('./pools');

// ---------- quizzes ----------
// Quizzes and their images are sealed with their teacher's key (vault.js). Reading one needs that key:
// without it this throws "locked" (503), and the teacher signing in unlocks it.
// The quizzes read lately, opened: up to CACHE_BYTES of them (the least recently read go first), so a
// teacher with a great many quizzes can't fill the server's memory.
const quizCache = new Map();
const cacheSize = new Map();
const CACHE_BYTES = 64 * 1024 * 1024;
let cached = 0;
function getQuiz(id) {
  if (quizCache.has(id)) { const quiz = quizCache.get(id); quizCache.delete(id); quizCache.set(id, quiz); return quiz; }
  const row = q('SELECT json, enc, owner_id FROM quizzes WHERE id = ?').get(id);
  if (!row) return null;
  const quiz = JSON.parse(row.enc ? V.openText(V.needKey(row.owner_id), row.json, V.quizAad(id)) : row.json);
  for (const [k] of quizCache) { if (cached + row.json.length <= CACHE_BYTES) break; forgetQuiz(k); }
  quizCache.set(id, quiz);
  cacheSize.set(id, row.json.length);
  cached += row.json.length;
  return quiz;
}
function forgetQuiz(id) {
  cached -= cacheSize.get(id) || 0;
  cacheSize.delete(id);
  quizCache.delete(id);
}
function plainAsset(quizId, row, ownerId) {
  return { path: row.path, mime: row.mime, bytes: row.enc ? V.open(V.needKey(ownerId), row.bytes, V.assetAad(quizId, row.path)) : Buffer.from(row.bytes) };
}
function getAsset(quizId, path) {
  const row = q('SELECT a.path, a.mime, a.bytes, a.enc, z.owner_id FROM assets a JOIN quizzes z ON z.id = a.quiz_id WHERE a.quiz_id = ? AND a.path = ?').get(quizId, path);
  return row ? plainAsset(quizId, row, row.owner_id) : null;
}
function listAssets(quizId) {
  return q('SELECT a.path, a.mime, a.bytes, a.enc, z.owner_id FROM assets a JOIN quizzes z ON z.id = a.quiz_id WHERE a.quiz_id = ?').all(quizId)
    .map((row) => plainAsset(quizId, row, row.owner_id));
}
// Stored results keep pass/fail and what the student's code returned, not the hidden tests' inputs and
// expected values: those are part of the quiz, which is encrypted.
function storedResult(result) {
  if (!result || !result.code) return result;
  const code = {};
  for (const [id, c] of Object.entries(result.code)) {
    code[id] = Array.isArray(c.tests) ? Object.assign({}, c, { tests: c.tests.map((t) => ({ pass: t.pass, got: t.got, error: t.error, crash: t.crash })) }) : c;
  }
  return Object.assign({}, result, { code });
}

// ---------- integrity ----------
// Client-reportable event types and how bad they are. Anything else from a client is ignored.
const CLIENT_EVENTS = {
  'blur': 'violation', 'hidden': 'violation', 'fullscreen-exit': 'violation', 'extended-display': 'violation',
  'mouse-left': 'warning', 'copy': 'warning', 'paste': 'warning', 'contextmenu': 'warning', 'blocked-key': 'warning',
  'print-screen': 'warning', 'resize': 'warning', 'bulk-insert': 'warning', 'inhuman-typing': 'warning',
  'return': 'info', 'exit': 'violation',
  // Evidence only, never strikes: each has an honest explanation often enough (a spelling helper, a
  // read-aloud toolbar), and the teacher is the one who can ask.
  'extension': 'warning', 'spoofed-checks': 'warning', 'no-frames': 'warning', 'scripted-input': 'warning', 'viewport': 'warning',
  'setup': 'info',
  // also evidence only: a scripted browser, or the quiz running in a virtual machine or remote desktop
  'automation': 'warning', 'virtual-machine': 'warning', 'software-graphics': 'info',
  // evidence: an answer changed within seconds of coming back from somewhere else
  'answer-after-return': 'warning',
};
// Events only the server records.
// A lost heartbeat is only a warning: school wifi drops, and actually leaving the window is caught by
// blur/hidden, which the client queues while offline and delivers when it reconnects.
const SERVER_EVENTS = {
  'reload': 'violation', 'unfocused-beat': 'violation',
  'heartbeat-lost': 'warning', 'late-submit': 'warning', 'other-network': 'warning', 'other-device': 'warning', 'left-network': 'warning',
  // evidence: another student signed in from this browser; a network this student hasn't used before
  'same-browser': 'warning', 'new-network': 'warning',
  'join': 'info', 'admit': 'info', 'start': 'info', 'submit': 'info', 'run': 'info', 'reconnect': 'info', 'resume': 'info',
  'restore': 'info', 'invalidate': 'info', 'let-in': 'info', 'extend': 'info', 'end-time': 'info', 'grade': 'info', 'pause': 'info', 'unpause': 'info',
};
// In Safe Exam Browser with BrowserQuiz's own settings, SEB blocks every other app, so the page losing focus
// is SEB's own doing (its toolbar, a system dialog, an iPad's notifications): only logged, no strike. The SEB
// check can be faked from a normal browser, though, so losing focus still runs the away clock: the teacher
// sees the time, and gone longer than any of SEB's own dialogs takes (SEB_AWAY_LIMIT_MS) invalidates (back()). SEB isn't full screen through
// the browser, and its window can't be left with the mouse or resized, so those are only logged too.
// Quitting SEB to leave still counts, as the reload after.
const SEB_QUIET = new Set(['fullscreen-exit', 'mouse-left', 'resize']);
const SEB_SOFT = new Set(['blur', 'hidden', 'unfocused-beat']);
const MERGE_MS = 2000;
const AWAY_LIMIT_MS = 10000; // away longer than this invalidates the attempt
const SEB_AWAY_LIMIT_MS = 60000; // in Safe Exam Browser, where losing focus is usually SEB's own doing
// Asleep, not gone: leaving after this long without a key, click or mouse move on the page is the screen
// locking or the computer going to sleep, not a student switching windows (that takes a key or the mouse).
// No strike and no invalidation for it: the teacher gets an idle-away flag and decides.
// Leaving after this long with no input on the page reads as a screen that locked or a student asleep:
// no strike, the teacher is told. Answering within IDLE_ANSWER_S of coming back from that reads as having
// gone to look it up instead, and counts like any leave.
const IDLE_LEAVE_MS = 120000;
const IDLE_ANSWER_S = 5;
const IDLE_LEAVES = new Set(['blur', 'hidden', 'fullscreen-exit', 'unfocused-beat']);
const mmss = (ms) => { const s = Math.round(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`; };
// A message from the teacher to everyone in a run: run id -> { id, text }. Kept in memory, so a restart drops it.
const notices = new Map();
// A message to one student: attempt id -> { id, text }. In memory, like notices.
const notes = new Map();
const MAX_EVENTS = 3000;
const WARN_PER_TYPE_PER_MIN = 20;

const attempts = new Map(); // id -> live attempt

// A layout is mostly the student's order, readable like counts. What corrections carry over from the exam
// (their answers, as filled in, and how each question went) is theirs, so it's sealed like the answers.
const { SEALED_LAYOUT } = P;
function layoutOut(a) {
  if (!a.layout) return null;
  const out = {};
  const priv = {};
  for (const [k, v] of Object.entries(a.layout)) (SEALED_LAYOUT.includes(k) ? priv : out)[k] = v;
  if (Object.keys(priv).length) out.sealed = P.sealField(a.runId, a.id, 'layout', JSON.stringify(priv));
  return JSON.stringify(out);
}
function layoutIn(r) {
  if (!r.layout) return null;
  const l = JSON.parse(r.layout);
  if (typeof l.sealed === 'string') {
    for (const [k, v] of Object.entries(JSON.parse(P.openField(r.run_id, r.id, 'layout', l.sealed)))) if (SEALED_LAYOUT.includes(k)) l[k] = v;
    delete l.sealed;
  }
  return l;
}

// The sealed fields (people.js) open with the run's teacher's key: "locked" until they've signed in.
function fromRow(r) {
  const open = (f) => P.openField(r.run_id, r.id, f, r[f]);
  const answers = open('answers');
  const result = open('result');
  return {
    id: r.id, runId: r.run_id, studentId: r.student_id, tokenHash: r.token_hash, status: r.status,
    integrity: r.integrity, strikes: r.strikes, warnings: r.warnings, reason: r.reason, invalidatedAt: r.invalidated_at,
    startedAt: r.started_at, deadline: r.deadline, submittedAt: r.submitted_at, lastBeat: r.last_beat,
    layout: layoutIn(r), answers: answers ? JSON.parse(answers) : {},
    result: result ? JSON.parse(result) : null, ip: open('ip'), userAgent: open('user_agent'), edits: r.edits,
    archived: !!r.archived, createdAt: r.created_at,
    awayMs: r.away_ms || 0, awayMax: r.away_max || 0, restoreStrikes: r.restore_strikes, pinIp: open('pin_ip') || null,
    qTime: r.q_time ? JSON.parse(r.q_time) : {}, device: r.device || null, readyAt: r.ready_at || null, mark: r.mark ? open('mark') : null,
    // runtime only
    awaySince: 0, away: false, awayIdle: false, idleBack: 0, burstStart: 0, beatLost: false, eventCount: null, warnWindow: new Map(), flagged: new Set(), viewQ: null, viewAt: 0,
  };
}
function getAttempt(id) {
  if (!id) return null;
  if (attempts.has(id)) return attempts.get(id);
  const row = q('SELECT * FROM attempts WHERE id = ?').get(id);
  if (!row) return null;
  const a = fromRow(row);
  attempts.set(id, a);
  return a;
}
function attemptByToken(token) {
  if (!token) return null;
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const row = q('SELECT id FROM attempts WHERE token_hash = ? AND archived = 0').get(hash);
  return row ? getAttempt(row.id) : null;
}
// What save last sealed for each field, by a keyed digest of the key and the text (never the text itself).
// An unchanged field keeps its exact bytes, so the row stays the same size and SQLite rewrites only the pages
// that changed: a heartbeat no longer rewrites every page a long answer fills.
const DIGEST_KEY = crypto.randomBytes(32);
const lastSealed = new WeakMap(); // attempt -> { field: { digest, sealed } }
function sealedField(a, f, text) {
  if (text == null) return null;
  const key = V.keyFor(P.ownerOfRun(a.runId));
  if (!key) return P.sealField(a.runId, a.id, f, text); // locked: kept as it is, for the next sign-in to seal
  const digest = crypto.createHmac('sha256', DIGEST_KEY).update(key).update(text).digest('base64');
  let seen = lastSealed.get(a);
  if (!seen) lastSealed.set(a, seen = {});
  if (seen[f] && seen[f].digest === digest) return seen[f].sealed;
  const sealed = P.sealField(a.runId, a.id, f, text);
  seen[f] = { digest, sealed };
  return sealed;
}
function save(a) {
  const sealed = (f, text) => sealedField(a, f, text);
  const result = a.result ? JSON.stringify(storedResult(a.result)) : null;
  // where grading is, in the clear (the result itself is sealed), so a restart knows what to finish
  const grading = !result ? null : result.includes('"pending"') ? 'pending' : result.includes('"error"') ? 'error' : 'done';
  q(`UPDATE attempts SET status = ?, integrity = ?, strikes = ?, warnings = ?, reason = ?, invalidated_at = ?, started_at = ?,
     deadline = ?, submitted_at = ?, last_beat = ?, layout = ?, answers = ?, result = ?, edits = ?, archived = ?,
     away_ms = ?, away_max = ?, restore_strikes = ?, pin_ip = ?, q_time = ?, ready_at = ?, grading = ? WHERE id = ?`).run(
    a.status, a.integrity, a.strikes, a.warnings, a.reason, a.invalidatedAt, a.startedAt, a.deadline, a.submittedAt,
    a.lastBeat, layoutOut(a), sealed('answers', JSON.stringify(a.answers || {})), sealed('result', result),
    a.edits || 0, a.archived ? 1 : 0, a.awayMs || 0, a.awayMax || 0, a.restoreStrikes == null ? null : a.restoreStrikes, sealed('pin_ip', a.pinIp || null),
    a.qTime && Object.keys(a.qTime).length ? JSON.stringify(a.qTime) : null, a.readyAt || null, grading, a.id,
  );
}
function forget(id) { attempts.delete(id); }

// A question as the teacher knows it in logs, Q1, Q2, ... by its place in the quiz (its id can be anything)
const qNumber = (quiz, qq) => `Q${quiz.questions.findIndex((x) => x.id === qq.id) + 1}`;
function logEvent(a, type, severity, detail) {
  if (a.eventCount === null) a.eventCount = q('SELECT COUNT(*) AS n FROM events WHERE attempt_id = ?').get(a.id).n;
  // Violations are kept past the cap (spam can't push evidence out), up to a much higher one for disk.
  if (a.eventCount >= (severity === 'violation' ? MAX_EVENTS * 5 : MAX_EVENTS)) return false;
  q('INSERT INTO events (attempt_id, t, type, severity, detail) VALUES (?, ?, ?, ?, ?)').run(
    a.id, Date.now(), type, severity, detail == null ? null : P.sealEvent(a.runId, a.id, String(detail).slice(0, 200)),
  );
  a.eventCount++;
  return true;
}

// The student is back (they said so, or a heartbeat came in focused): add up how long they were gone.
// A strike says that they left; this says for how long, which is what tells a stray popup from a search.
function back(a, t) {
  if (a.away && a.awaySince) {
    const ms = Math.max(0, t - a.awaySince);
    a.awayMs = (a.awayMs || 0) + ms;
    a.awayMax = Math.max(a.awayMax || 0, ms);
    // Gone longer than a stray popup takes: cheating, whatever the grace strikes. Quietly, like any invalidation.
    // In Safe Exam Browser with our settings, only after longer (SEB_SOFT above).
    // (gone after sitting idle: the teacher was told, and decides)
    if (ms > (a.lockedSeb ? SEB_AWAY_LIMIT_MS : AWAY_LIMIT_MS) && !a.awayIdle && !a.practice && a.integrity === 'clean' && watched(a)) {
      a.integrity = 'invalidated';
      a.reason = 'away-long';
      a.invalidatedAt = t;
      logEvent(a, 'away-long', 'violation', Math.round(ms / 1000) + 's away' + (a.lockedSeb ? ' in Safe Exam Browser' : ''));
    }
  }
  if (a.away) a.idleBack = a.awayIdle ? t : 0; // back from sitting idle: answering at once says otherwise (record)
  a.away = false;
  a.awaySince = 0;
  a.awayIdle = false;
}
// Time away so far, counting an absence that is still going on.
const awayNow = (a, now) => (a.status === 'active' && a.away && a.awaySince ? Math.max(0, now - a.awaySince) : 0);

// A strike is a move from "present" to "away". Everything that fires while already away (blur + hidden +
// fullscreen-exit together, unfocused heartbeats) is logged but doesn't stack. The merge window is anchored
// to the first event of a burst, so leaving every 1.9s still counts every time. `at` is when it happened, for
// events the client queued while offline: they arrive together but still count one strike per departure.
// Monitored: taking the quiz, or agreed and waiting in lockdown for the teacher to start it.
const watched = (a) => a.status === 'active' || (!!a.readyAt && (a.status === 'waiting' || a.status === 'admitted'));

// idleMs: for a leave, how long the page had gone without input before it (the page says; IDLE_LEAVE_MS)
function record(a, type, detail, quiz, at, idleMs) {
  let severity = (Object.hasOwn(CLIENT_EVENTS, type) && CLIENT_EVENTS[type]) || (Object.hasOwn(SERVER_EVENTS, type) && SERVER_EVENTS[type]);
  if (!severity) return;
  let soft = false;
  if (a.lockedSeb && SEB_QUIET.has(type)) severity = 'info';
  else if (a.lockedSeb && SEB_SOFT.has(type) && severity === 'violation') { severity = 'info'; soft = true; }
  if (a.lockedSeb && (soft || SEB_QUIET.has(type))) detail = [detail, 'in Safe Exam Browser'].filter(Boolean).join(', ');
  // Before the quiz starts (in lockdown, waiting for the teacher's Start), leaving doesn't count: the page
  // tells them they left, and the teacher's log has it, without a strike.
  if (a.status !== 'active' && severity === 'violation') { severity = 'info'; soft = false; detail = [detail, 'before the start'].filter(Boolean).join(', '); }
  const now = Date.now();
  const t = at == null ? now : at;
  // Nor while the teacher has the quiz paused (pause.js): the questions are hidden, and a fire drill
  // shouldn't leave everyone with lost connections.
  if (a.pausedAt && t >= a.pausedAt && (severity !== 'info' || soft)) { severity = 'info'; soft = false; detail = [detail, 'while paused'].filter(Boolean).join(', '); }
  if (a.practice && severity !== 'info') return; // practice runs aren't monitored
  const idle = Math.min(Number(idleMs) || 0, 86400000);
  if (severity === 'violation' && a.status === 'active' && IDLE_LEAVES.has(type) && idle >= IDLE_LEAVE_MS) {
    severity = 'info';
    detail = [detail, `after ${mmss(idle)} idle`].filter(Boolean).join(', ');
    if (!a.away) { // the first sign of it: one flag for the teacher, and the away clock runs without a strike
      a.away = true;
      a.awaySince = t;
      a.awayIdle = true;
      logEvent(a, 'idle-away', 'warning', `${mmss(idle)} idle`);
      a.warnings++;
    }
  }
  if (soft && watched(a) && !a.away) { a.away = true; a.awaySince = t; } // the away clock, without a strike
  // An answer changed seconds after coming back from an idle leave (eventDetail words it "…, 3s after 2:10
  // away"): they came back with it. The leave counts after all, quietly, like any other.
  const soon = type === 'answer-after-return' && a.idleBack && /, (\d+)s after /.exec(detail || '');
  if (soon && Number(soon[1]) <= IDLE_ANSWER_S && now - a.idleBack < 60000 && a.status === 'active') {
    a.idleBack = 0;
    logEvent(a, 'idle-answer', 'violation', detail);
    a.strikes++;
    if (a.integrity === 'clean') { a.integrity = 'invalidated'; a.reason = 'idle-answer'; a.invalidatedAt = now; }
  }
  if (severity === 'warning') {
    const n = (a.warnWindow.get(type) || []).filter((t) => now - t < 60000);
    if (n.length >= WARN_PER_TYPE_PER_MIN) { if (soft) save(a); return; }
    n.push(now);
    a.warnWindow.set(type, n);
  }
  logEvent(a, type, severity, detail);
  if (type === 'return') back(a, t);
  if (severity === 'warning') a.warnings++;
  if (severity === 'violation' && watched(a)) {
    const merged = a.away || (a.burstStart && Math.abs(t - a.burstStart) < MERGE_MS);
    if (!a.away) a.awaySince = t;
    a.away = true;
    if (!merged) {
      a.burstStart = t;
      a.strikes++;
      // the first time they leave invalidates the attempt (quizzes' old graceStrikes setting is ignored)
      if (a.integrity === 'clean') {
        a.integrity = 'invalidated';
        a.reason = type;
        a.invalidatedAt = now;
      }
    }
  }
  save(a);
}

// ---------- layout (per-student order) ----------
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Shuffle questions only within each part (same-type run) so the directions still line up. Questions
// next to each other that use the same shared material move together, in their order, and so do a group's.
// With question pools, each pool's picks are made first (pools.js): the questions left out aren't in this
// student's quiz at all. A pool with groups is shuffled on its own, pick by pick (a group, or a question on its
// own), so its groups stay where the pool sits.
function makeLayout(quiz) {
  const skip = Pools.leftOut(quiz, shuffle);
  const order = [];
  let run = [];
  const keyOf = new Map(quiz.questions.map((qq) => [qq.id, Pools.blockKey(qq)]));
  const flush = () => {
    const blocks = [];
    for (const id of run) {
      const last = blocks[blocks.length - 1];
      if (keyOf.get(id) && last && last.key === keyOf.get(id)) last.ids.push(id);
      else blocks.push({ key: keyOf.get(id), ids: [id] });
    }
    order.push(...(quiz.shuffleQuestions ? shuffle(blocks) : blocks).flatMap((b) => b.ids));
    run = [];
  };
  const casePool = Pools.groupedPoolOf(quiz);
  const sectionStart = new Set((quiz.sections || []).map((sec) => sec.before));
  let prev = null; // the last question this student has
  let newSection = false; // a section started since it (maybe on a question a pool left out)
  for (const qq of quiz.questions) {
    if (sectionStart.has(qq.id)) newSection = true;
    if (skip.has(qq.id)) continue;
    // shuffling stays inside a section; a pool with groups shuffles its picks, whatever their questions' types
    const sameCases = casePool(qq) && casePool(prev) === casePool(qq);
    if (run.length && ((prev.type !== qq.type && !sameCases) || newSection || casePool(prev) !== casePool(qq))) flush();
    run.push(qq.id);
    prev = qq;
    newSection = false;
  }
  flush();
  const perms = {};
  for (const qq of quiz.questions) {
    if (!qq.choices) continue;
    const idx = qq.choices.map((_, i) => i);
    perms[qq.id] = quiz.shuffleChoices && qq.shuffleChoices !== false ? shuffle(idx) : idx;
  }
  // Random values: which row of each question's vars this student gets.
  const vars = {};
  for (const qq of quiz.questions) if (qq.vars) vars[qq.id] = crypto.randomInt(qq.vars.length);
  return Object.keys(vars).length ? { order, perms, vars } : { order, perms };
}
// A question with random values, as the student with row `r` of them sees it (the first row without one).
function withVars(qq, r) {
  const i = qq.vars[r] ? r : 0;
  const out = putVars(qq, qq.vars[i]);
  if (out.type === 'output') out.answer = normOutput(out.answer);
  if (out.rowShapes) { out.shapes = out.rowShapes[i] || out.rowShapes[0]; delete out.rowShapes; } // a graph: this row's drawing
  return out;
}

// What one student was given. With question pools their layout picks some of each pool's questions, and
// the rest aren't theirs to answer, grade or report; corrections give them only what they missed.
// Otherwise (or before they start): the whole quiz.
function quizFor(quiz, layout) {
  if (!quiz || !layout || !Array.isArray(layout.order)) return quiz;
  const vars = quiz.questions.some((qq) => qq.vars);
  if (!quiz.pools && !layout.subset && !vars) return quiz; // subset: corrections
  const mine = quiz.pools || layout.subset ? new Set(layout.order) : null;
  const rows = layout.vars || {};
  const questions = [];
  for (const qq of quiz.questions) {
    if (mine && !mine.has(qq.id)) continue;
    questions.push(qq.vars ? withVars(qq, rows[qq.id]) : qq);
  }
  return Object.assign({}, quiz, { questions });
}
// How many questions, and points, each student gets: all of them, less what the pools leave out.
const perStudent = Pools.perStudent;

module.exports = {
  watched,
  notices, notes, getQuiz, getAsset, listAssets, storedResult, getAttempt, attemptByToken, save, forget, record, back, awayNow, logEvent, qNumber, makeLayout, quizFor, perStudent, attempts,
  CLIENT_EVENTS, SERVER_EVENTS, quizCache: { delete: forgetQuiz, clear: () => { for (const k of [...quizCache.keys()]) forgetQuiz(k); }, has: (id) => quizCache.has(id) },
};
