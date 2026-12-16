'use strict';
// Running a quiz: starting one, AI grading, and what a teacher does to a run.

const { readJson, HttpError, clientIp, json } = require('../http');
const { q, tx } = require('../db');
const crypto = require('node:crypto');
const { makeConfig: makeSebConfig } = require('../seb');
const store = require('../store');
const AI = require('../aigrade');
const G = require('../grade');
const { totals, gradeAttempt } = require('../grade');
const { fillTemplate: fillT } = require('../quizfile');
const V = require('../vault');
const AICSV = require('../aicsv');
const { submit } = require('../student');
const P = require('../people');
const Pause = require('../pause');
const EndAt = require('../endat');
const { addTime, aiJobs, aiKeyAad, aiKeyOf, audit, getAttemptRun, getRun, joinOrigin, keyChecks, keyState, newJoinCode, notWhileOpen, requireTeacher } = require('./common');

// An end time from the dashboard: later than now, and today or early tomorrow.
function endTime(v) {
  const at = Math.round(Number(v));
  if (!Number.isFinite(at)) throw new HttpError(400, 'bad_request');
  if (at <= Date.now() + 30000) throw new HttpError(400, 'end_passed', 'Pick a time later than now.');
  if (at > Date.now() + 24 * 3600000) throw new HttpError(400, 'end_far', 'Pick a time in the next 24 hours.');
  return at;
}

module.exports = function runRoutes(r) {
  r.post('/api/t/runs', async (req, res) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 4096);
    if (!q('SELECT 1 FROM quizzes WHERE id = ? AND owner_id = ? AND archived = 0').get(String(body.quizId || ''), me.id)) throw new HttpError(400, 'bad_quiz', "That quiz isn't here any more. Reload the page.");
    if (!q('SELECT 1 FROM rosters WHERE id = ? AND owner_id = ? AND archived = 0').get(String(body.rosterId || ''), me.id)) throw new HttpError(400, 'bad_roster', "That class isn't here any more. Reload the page.");
    // corrections show the right answers when turned in: an exam of the same quiz while they're open (a make-up
    // for students who missed it) only once the teacher says so
    if (!body.practice && !body.anyway && q("SELECT 1 FROM runs WHERE quiz_id = ? AND owner_id = ? AND corrects IS NOT NULL AND status = 'open'").get(String(body.quizId), me.id)) {
      throw new HttpError(409, 'corrections_open', 'Corrections for this quiz are open.');
    }
    // Safe Exam Browser: settings BrowserQuiz makes (seb), or the Config Key of the teacher's own .seb
    // file from SEB Config Tool (sebKey, 64 hex digits).
    let sebKey = body.sebKey ? String(body.sebKey).trim().toLowerCase() : null;
    if (sebKey && !/^[0-9a-f]{64}$/.test(sebKey)) throw new HttpError(400, 'bad_seb_key', "The Config Key is 64 letters and digits. Copy it from SEB Config Tool's Exam tab.");
    const id = crypto.randomUUID();
    const code = newJoinCode();
    let sebConfig = null;
    let sebQuit = null;
    if (body.seb && !sebKey) {
      // SEB opens the quiz where students join (on localhost: this computer's network address).
      const origin = joinOrigin(req);
      if (!origin) throw new HttpError(400, 'bad_host', "Students can't reach localhost. Start BrowserQuiz with the setup script, or open the dashboard at this computer's network address, then start the quiz again.");
      const made = makeSebConfig(origin, code, undefined, { mute: body.sebMute !== false });
      sebKey = made.key;
      sebConfig = made.xml;
      sebQuit = made.quitPassword;
    }
    // Locked from the start: keep the name the teacher used too, as the lock action does, so a page on another
    // site pointed at this server (DNS rebinding) can't drive a student's browser through the lock.
    const lockHost = body.ipLock ? String(req.headers.host || '').toLowerCase().slice(0, 200) : null;
    const endAt = body.endAt == null ? null : endTime(body.endAt);
    q("INSERT INTO runs (id, quiz_id, roster_id, code, status, ip_lock, lock_host, mode, created_at, owner_id, seb_key, seb_config, seb_quit, end_at) VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, body.quizId, body.rosterId, code, body.ipLock ? clientIp(req) : null, lockHost, body.practice ? 'practice' : 'exam', Date.now(), me.id, sebKey, sebConfig, sebQuit, endAt);
    audit(me, 'open-run', null, code);
    json(res, 200, { id, code });
  });

  // Deletes a run and everything in it: attempts, events, mouse trails, typing replays. A deleted quiz
  // or class that was only kept for this run's results goes too. Anyone still taking it is signed out.
  r.post('/api/t/runs/:id/delete', async (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    const quiz = store.getQuiz(run.quiz_id);
    // an exam's corrections go with it: they share its code and page, and are nothing without it
    const ids = [run.id, ...q('SELECT id FROM runs WHERE corrects = ? AND owner_id = ?').all(run.id, me.id).map((x) => x.id)];
    for (const id of ids) for (const x of q('SELECT id FROM attempts WHERE run_id = ?').all(id)) store.forget(x.id);
    tx(() => {
      for (const id of ids) {
        q('DELETE FROM failed_ids WHERE run_id = ?').run(id);
        q('DELETE FROM runs WHERE id = ?').run(id);
      }
      if (!q('SELECT 1 FROM runs WHERE quiz_id = ? LIMIT 1').get(run.quiz_id)) q('DELETE FROM quizzes WHERE id = ? AND archived = 1').run(run.quiz_id);
      if (!q('SELECT 1 FROM runs WHERE roster_id = ? LIMIT 1').get(run.roster_id)) q('DELETE FROM rosters WHERE id = ? AND archived = 1').run(run.roster_id);
    });
    store.quizCache.delete(run.quiz_id);
    audit(me, 'delete-run', null, `${run.code} ${quiz ? quiz.title : ''}`);
    json(res, 200, { ok: true });
  });

  // AI grading (aigrade.js): every answer that waits for the teacher in this run, or in one attempt.
  // Runs in the background; the live page shows how far it's got.
  // One question's id from a request (Grade by question), or null for all of them.
  function oneQuestion(quiz, v) {
    if (v == null || v === '') return null;
    if (typeof v !== 'string' || !quiz.questions.some((x) => x.id === v)) throw new HttpError(400, 'bad_request');
    return v;
  }
  function startAi(me, run, quiz, attempts, only) {
    const k = aiKeyOf(me);
    if (!k) throw new HttpError(409, 'ai_off', 'Grading here needs an API key: add yours in Grade with AI, or copy and paste instead.');
    const was = aiJobs.get(run.id);
    if (was && was.running) throw new HttpError(409, 'ai_busy', 'AI grading is already running for this quiz.');
    const job = { total: 0, graded: 0, failed: 0, errors: [], running: true, started: Date.now() };
    aiJobs.set(run.id, job);
    const sub = attempts.filter((x) => x && x.status === 'submitted' && x.result);
    AI.gradeAttempts(quiz, sub, { questionScore: G.questionScore, autoMarks: G.autoMarks, isRun: G.isRun, fillTemplate: fillT, only }, store, (o) => Object.assign(job, o, { running: true }), k)
      .then((o) => Object.assign(job, o, { running: false, ended: Date.now() }))
      .catch((e) => Object.assign(job, { running: false, ended: Date.now(), errors: [String(e.message || e)] }));
    return job;
  }
  // A teacher's own key for grading here (Anthropic, OpenAI or Google): whether there is one (its last four
  // characters, never the key), saving one (checked with its provider first), and removing it.
  r.get('/api/t/ai-key', (req, res) => {
    const me = requireTeacher(req);
    json(res, 200, keyState(me));
  });
  r.post('/api/t/ai-key', async (req, res) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 8 * 1024);
    if (body.key === null) {
      q('UPDATE teachers SET ai_key = NULL WHERE id = ?').run(me.id);
      audit(me, 'ai-key-removed', null, null);
      return json(res, 200, keyState(me));
    }
    const key = String(body.key || '').trim();
    const provider = AI.providerOf(key);
    if (!provider) throw new HttpError(400, 'bad_key', "That doesn't look like an API key from Anthropic (sk-ant-…), OpenAI (sk-…) or Google (AIza…).");
    // ten checks per teacher per 10 minutes, so this isn't a way to test keys against the providers
    const now = Date.now();
    const tries = (keyChecks.get(me.id) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (tries.length >= 10) throw new HttpError(429, 'slow_down', 'Too many keys tried. Wait a few minutes.');
    keyChecks.set(me.id, [...tries, now]);
    const company = AI.PROVIDERS[provider].company;
    const ok = await AI.checkKey({ provider, key });
    if (ok === false) throw new HttpError(400, 'bad_key', `${company} refused that key. Check it where you made it.`);
    if (ok === null) throw new HttpError(502, 'unreachable', `Couldn't check the key with ${company}. Try again in a moment.`);
    q('UPDATE teachers SET ai_key = ? WHERE id = ?').run(V.sealText(V.needKey(me.id), key, aiKeyAad(me.id)), me.id);
    audit(me, 'ai-key-saved', null, company);
    json(res, 200, keyState(me));
  });

  // Grading with any AI chat (aicsv.js): the prompt to copy, and the CSV it answers with, pasted back.
  // ?attempt= narrows both to one student, and ?q= to one question.
  function pasteWork(run, quiz, attemptId, only) {
    const ids = attemptId ? [attemptId] : q('SELECT id FROM attempts WHERE run_id = ? AND archived = 0').all(run.id).map((x) => x.id);
    const work = [];
    const Gx = { questionScore: G.questionScore, autoMarks: G.autoMarks, isRun: G.isRun, fillTemplate: fillT, only };
    for (const id of ids) {
      const a = store.getAttempt(id);
      if (!a || a.runId !== run.id || a.status !== 'submitted' || !a.result) continue;
      const tok = AICSV.token(run.id, a.id);
      for (const w of AI.jobsFor(quiz, a, Gx)) work.push({ tok, a, qq: w.qq, job: w.job });
    }
    return work;
  }
  r.get('/api/t/runs/:id/ai-prompt', (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    notWhileOpen(run);
    const quiz = store.getQuiz(run.quiz_id);
    const sp = new URL(req.url, 'http://x').searchParams;
    const work = pasteWork(run, quiz, sp.get('attempt'), oneQuestion(quiz, sp.get('q')));
    json(res, 200, { answers: work.length, students: new Set(work.map((w) => w.tok)).size, prompt: work.length ? AICSV.buildPrompt(work) : '' });
  });
  r.post('/api/t/runs/:id/ai-csv', async (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    notWhileOpen(run);
    const body = await readJson(req, 2 * 1024 * 1024);
    const quiz = store.getQuiz(run.quiz_id);
    const work = pasteWork(run, quiz, typeof body.attempt === 'string' ? body.attempt : null, oneQuestion(quiz, body.question));
    const answers = new Map(work.map((w) => [`${w.tok}.${w.qq.id}`, w]));
    const { grades, skipped, rows } = AICSV.readCsv(typeof body.csv === 'string' ? body.csv : '', answers);
    let applied = 0;
    if (body.apply === true) {
      const touched = new Set();
      for (const [id, g] of grades) {
        const { a, qq, job } = answers.get(id);
        a.result.manual = Object.assign({}, a.result.manual, { [qq.id]: AICSV.toManual(qq, job, g, job.auto) });
        store.logEvent(a, 'ai-grade', 'info', `${store.qNumber(quiz, qq)} (pasted)`);
        touched.add(a);
        applied++;
      }
      for (const a of touched) store.save(a);
      audit(me, 'ai-paste', run.id, `${applied} answers`);
    }
    // Before applying: what each grade would be, by student and question (names are for the teacher only).
    let preview;
    if (body.apply !== true) {
      const names = new Map();
      const nameOf = (a) => {
        if (!names.has(a.studentId)) { const st = q('SELECT bq_name(name, id, roster_id) AS name FROM roster_students WHERE id = ?').get(a.studentId); names.set(a.studentId, st ? st.name : '?'); }
        return names.get(a.studentId);
      };
      preview = [...grades].slice(0, 300).map(([id, g]) => {
        const { a, qq, job } = answers.get(id);
        const n = quiz.questions.indexOf(qq) + 1;
        if (!job.items.length) return { name: nameOf(a), n, qname: qq.name || '', got: g.points, of: qq.points, items: [] };
        const of = job.items.reduce((t, r) => t + r.points, 0);
        const got = job.items.reduce((t, r) => t + (g.items[r.id].met ? r.points : 0), 0);
        return { name: nameOf(a), n, qname: qq.name || '', got, of, items: job.items.map((r) => ({ text: r.text, met: g.items[r.id].met })) };
      }).sort((x, y) => x.name.localeCompare(y.name) || x.n - y.n);
    }
    json(res, 200, { rows, found: grades.size, waiting: work.length, skipped: skipped.slice(0, 20), applied, preview });
  });

  // body.question: one question (Grade by question), else all of them
  r.post('/api/t/runs/:id/ai-grade', async (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    notWhileOpen(run);
    const body = await readJson(req, 1024);
    const quiz = store.getQuiz(run.quiz_id);
    const only = oneQuestion(quiz, body.question);
    const attempts = q('SELECT id FROM attempts WHERE run_id = ? AND archived = 0').all(run.id).map((x) => store.getAttempt(x.id));
    const job = startAi(me, run, quiz, attempts, only);
    audit(me, 'ai-grade', run.id, only ? store.qNumber(quiz, quiz.questions.find((x) => x.id === only)) : null);
    json(res, 200, { ok: true, job });
  });
  r.post('/api/t/attempts/:id/ai-grade', (req, res, p) => {
    const me = requireTeacher(req);
    const { a, run } = getAttemptRun(me, p.id);
    notWhileOpen(run);
    const quiz = store.getQuiz(run.quiz_id);
    const job = startAi(me, run, quiz, [a]);
    audit(me, 'ai-grade', a.id, null);
    json(res, 200, { ok: true, job });
  });

  // Corrections for an exam: a new practice run (no lockdown) where each student redoes what they missed.
  r.post('/api/t/runs/:id/corrections', async (req, res, p) => {
    const me = requireTeacher(req);
    const exam = getRun(me, p.id);
    if (exam.mode === 'practice' || exam.corrects) throw new HttpError(400, 'not_an_exam', 'Corrections are for a quiz given as an exam.');
    // students doing corrections see the right answers afterwards: never while anyone can still take the exam
    if (exam.status === 'open') throw new HttpError(409, 'quiz_open', 'Close the quiz first.');
    const body = await readJson(req, 4096);
    // while another class (or a make-up) is taking the same quiz as an exam: only once the teacher says so
    if (!body.anyway && q("SELECT 1 FROM runs WHERE quiz_id = ? AND owner_id = ? AND status = 'open' AND mode != 'practice' AND corrects IS NULL").get(exam.quiz_id, me.id)) {
      throw new HttpError(409, 'other_open', 'Someone else is taking this quiz right now.');
    }
    // the share of lost points a fixed answer earns back, 0 to 1, in whole percents
    const eb = Number(body.earnBack);
    if (body.earnBack != null && body.earnBack !== '' && !(Number.isFinite(eb) && eb >= 0 && eb <= 1)) throw new HttpError(400, 'bad_earn_back', 'Earn back is a percentage from 0 to 100.');
    const earnBack = body.earnBack == null || body.earnBack === '' ? 0.5 : Math.round(eb * 100) / 100;
    if (q('SELECT 1 FROM runs WHERE corrects = ? AND owner_id = ?').get(exam.id, me.id)) throw new HttpError(409, 'has_corrections', 'This quiz already has corrections.');
    const id = crypto.randomUUID();
    // the exam's code: students join corrections, and later see their scores, with the code they already have
    // (codes are only unique among open runs, and the exam is closed; another open run could have drawn it)
    const code = q("SELECT 1 FROM runs WHERE code = ? AND status = 'open'").get(exam.code) ? newJoinCode() : exam.code;
    q("INSERT INTO runs (id, quiz_id, roster_id, code, status, ip_lock, mode, created_at, owner_id, corrects, earn_back, ask_why) VALUES (?, ?, ?, ?, 'open', NULL, 'practice', ?, ?, ?, ?, ?)")
      .run(id, exam.quiz_id, exam.roster_id, code, Date.now(), me.id, exam.id, earnBack, body.why ? 1 : 0);
    // had: for good, even if they're deleted. Corrections come with the scores: students see theirs, and what they
    // earn back, as they go (student.js runInfo). Already released: when stays as it was.
    q('UPDATE runs SET had_corrections = 1, released = CASE WHEN released > 1 THEN released ELSE ? END WHERE id = ?').run(Date.now(), exam.id);
    audit(me, 'open-corrections', exam.id, code);
    json(res, 200, { id, code });
  });

  // Wrong PINs typed for a student's name: clears the count and the lock, so the real student can sign in.
  r.post('/api/t/runs/:id/clear-pins', async (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    const body = await readJson(req, 4096);
    const s = q('SELECT id FROM roster_students WHERE id = ? AND roster_id = ?').get(String(body.studentId || ''), run.roster_id);
    if (!s) throw new HttpError(404, 'not_found');
    q('DELETE FROM failed_ids WHERE run_id = ? AND student_id = ?').run(run.id, s.id);
    audit(me, 'clear-pins', run.id, null);
    json(res, 200, { ok: true });
  });

  r.post('/api/t/runs/:id/:action', async (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    const quiz = store.getQuiz(run.quiz_id);
    if (p.action === 'close') {
      // one write to disk for the whole class, not a few for each student
      tx(() => {
        // a network lock holds the class's network addresses, in the clear: it goes with the quiz closing
        q("UPDATE runs SET status = 'closed', closed_at = ?, paused_at = NULL, ip_lock = NULL, lock_host = NULL WHERE id = ?").run(Date.now(), run.id);
        // a make-up given while its corrections were open had a code of its own: the exam takes back the class's,
        // which students see their scores with
        const corr = !run.corrects && q('SELECT code FROM runs WHERE corrects = ? AND owner_id = ? ORDER BY created_at DESC').get(run.id, me.id);
        if (corr && corr.code !== run.code) q('UPDATE runs SET code = ? WHERE id = ?').run(corr.code, run.id);
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'active'").all(run.id)) {
          const a = store.getAttempt(row.id);
          submit(a, quiz, null, 'quiz closed');
          // cut off, not finished: if the quiz opens again, Let back in picks up where they were (teacher/attempts.js)
          if (a.status === 'submitted' && a.layout) { a.layout.cutOff = true; store.save(a); }
        }
      });
    } else if (p.action === 'open') {
      // A reopened exam is for whoever didn't take it (a make-up): everyone else has turned it in, and Let back
      // in skips anyone who did corrections (teacher/attempts.js). It can run while its corrections are open: they
      // keep the class's code and the make-up gets a new one (below), until it closes.
      if (run.corrects && q("SELECT 1 FROM runs WHERE id = ? AND owner_id = ? AND status = 'open'").get(run.corrects, me.id)) throw new HttpError(409, 'quiz_open', 'Close the quiz first.');
      const corrOpen = !run.corrects && q("SELECT 1 FROM runs WHERE corrects = ? AND owner_id = ? AND status = 'open'").get(run.id, me.id);
      // its code is free again once it closes (codes are unique among open runs): one that's taken gets a new one
      const taken = q("SELECT 1 FROM runs WHERE code = ? AND status = 'open' AND id != ?").get(run.code, run.id);
      // open corrections show the scores as students go (student.js runInfo): they stay released
      q("UPDATE runs SET status = 'open', closed_at = NULL, released = ?, code = ? WHERE id = ?").run(corrOpen ? run.released : 0, taken ? newJoinCode() : run.code, run.id);
      // corrections again: with the scores, as when they began
      if (run.corrects) q('UPDATE runs SET released = CASE WHEN released > 1 THEN released ELSE ? END WHERE id = ? AND owner_id = ?').run(Date.now(), run.corrects, me.id);
    } else if (p.action === 'release' || p.action === 'hide') {
      // Release scores: students sign in with the join code and their PIN and see their own score (student.js /api/scores)
      if (p.action === 'release' && (run.status !== 'closed' || run.mode === 'practice' || run.corrects)) throw new HttpError(409, 'not_closed', 'Close the quiz first.');
      q('UPDATE runs SET released = ? WHERE id = ?').run(p.action === 'release' ? Date.now() : 0, run.id);
    } else if (p.action === 'admit-all') {
      // The dashboard sends the students it showed when the teacher checked them in; anyone who joined
      // after that keeps waiting. Without a list (an API caller), everyone waiting.
      const body = await readJson(req, 64 * 1024);
      const only = Array.isArray(body.ids) ? new Set(body.ids.filter((x) => typeof x === 'string').slice(0, 2000)) : null;
      tx(() => {
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'waiting'").all(run.id)) {
          if (only && !only.has(row.id)) continue;
          const a = store.getAttempt(row.id);
          a.status = 'admitted';
          a.admittedAt = Date.now(); // the moment the teacher started them (student.js /api/start)
          store.logEvent(a, 'admit', 'info', null);
          store.save(a);
        }
      });
    } else if (p.action === 'message') {
      const body = await readJson(req, 8192);
      const text = String(body.text || '').trim().slice(0, 500);
      if (text) store.notices.set(run.id, { id: Date.now(), text }); else store.notices.delete(run.id);
      audit(me, 'message', run.id, text.slice(0, 100));
    } else if (p.action === 'lock') {
      // Your network, and every network your students are already on (the teacher's laptop can be on staff
      // wifi or a hotspot while the class is on the student network): locking never kicks the class out.
      const nets = new Set([clientIp(req)]);
      for (const row of q('SELECT id, ip, pin_ip FROM attempts WHERE run_id = ? AND archived = 0').all(run.id)) {
        for (const f of ['ip', 'pin_ip']) { const x = P.tryField(run.id, row.id, f, row[f]); if (x) nets.add(String(x)); }
      }
      q('UPDATE runs SET ip_lock = ?, lock_host = ? WHERE id = ?').run([...nets].filter(Boolean).slice(0, 50).join(','), String(req.headers.host || '').toLowerCase().slice(0, 200), run.id);
    } else if (p.action === 'unlock') {
      q('UPDATE runs SET ip_lock = NULL, lock_host = NULL WHERE id = ?').run(run.id);
    } else if (p.action === 'pause' || p.action === 'resume') {
      // A fire drill, a question for the whole class: every clock stops, and the questions are hidden
      // (pause.js). Resumed, everyone has the time they had left.
      const now = Date.now();
      if (p.action === 'pause' && run.status !== 'open') throw new HttpError(409, 'run_closed');
      if ((p.action === 'pause') === !!run.paused_at) return json(res, 200, { ok: true }); // already so
      tx(() => {
        q('UPDATE runs SET paused_at = ? WHERE id = ?').run(p.action === 'pause' ? now : null, run.id);
        // End at a set time: the end moves on by the pause too, like everyone's clock
        if (p.action === 'resume' && run.end_at && run.end_at > run.paused_at) q('UPDATE runs SET end_at = ? WHERE id = ?').run(run.end_at + Math.max(0, now - run.paused_at), run.id);
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'active'").all(run.id)) {
          const a = store.getAttempt(row.id);
          if (p.action === 'pause') {
            a.pausedAt = now;
            store.logEvent(a, 'pause', 'info', null);
          } else {
            const d = Pause.shift(a, run.paused_at, now);
            a.pausedAt = 0;
            store.logEvent(a, 'unpause', 'info', d ? `paused ${Math.floor(d / 60000)}:${String(Math.floor(d / 1000) % 60).padStart(2, '0')}` : null);
            store.save(a);
          }
        }
      });
      // waiting and turned-in attempts in memory pick it up too (student.js current sets it on each request)
      for (const a of store.attempts.values()) if (a.runId === run.id) a.pausedAt = p.action === 'pause' ? now : 0;
    } else if (p.action === 'extend') {
      // a fire drill, the wifi down, a late start: more time for everyone still working
      const body = await readJson(req, 1024);
      const mins = Math.round(Number(body.minutes));
      if (!(mins >= 1 && mins <= 120)) throw new HttpError(400, 'bad_request');
      const lockIn = body.lockIn === true; // can't turn in until the new end (else: once the normal time is up)
      tx(() => {
        if (run.end_at) q('UPDATE runs SET end_at = ? WHERE id = ?').run(run.end_at + mins * 60000, run.id); // the end moves along
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'active'").all(run.id)) addTime(store.getAttempt(row.id), mins, run, lockIn, true);
      });
    } else if (p.action === 'end') {
      // End at a set time (endat.js): set, change or take away the time the quiz ends. Everyone still working
      // gets their clock again from it.
      const body = await readJson(req, 1024);
      if (run.status !== 'open') throw new HttpError(409, 'run_closed');
      const at = body.at == null ? null : endTime(body.at);
      tx(() => {
        q('UPDATE runs SET end_at = ? WHERE id = ?').run(at, run.id);
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'active'").all(run.id)) {
          const a = store.getAttempt(row.id);
          if (!at && !(a.layout && a.layout.full)) continue; // no end before, none now
          EndAt.apply(a, at, EndAt.timeX(a.studentId));
          store.logEvent(a, 'end-time', 'info', at ? null : 'taken away');
          store.save(a);
        }
      });
    } else if (p.action === 'regrade-failed') {
      // Retry now: code the runner couldn't grade, in this quiz and its corrections (whose page shows both)
      for (const r of [run, ...q('SELECT * FROM runs WHERE corrects = ? AND owner_id = ?').all(run.id, me.id)]) {
        const rq = r === run ? quiz : store.getQuiz(r.quiz_id);
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'submitted'").all(r.id)) {
          const a = store.getAttempt(row.id);
          const t = totals(a.result, rq, a.answers, a.layout);
          if (!a.result || (t && t.failed)) gradeAttempt(a, rq).catch(() => {});
        }
      }
    } else if (p.action === 'regrade') {
      // Regrade everyone: every answer turned in, graded again against the version of the quiz each run was
      // given with (run.quiz_id), in this exam and its corrections. A fixed answer key in a newer version counts
      // only through Update past scores (rekey.js). The teacher's own grades stay, unless they say not to, and
      // on code only while its tests find the same as before (grade.js regradeStart).
      const keepHand = (await readJson(req, 1024)).keepHand !== false; // the dialog's checkbox, on by default
      const runs = [run, ...q('SELECT * FROM runs WHERE corrects = ? AND owner_id = ?').all(run.id, me.id)];
      let n = 0;
      for (const r of runs) {
        const rq = r === run ? quiz : store.getQuiz(r.quiz_id);
        for (const row of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'submitted'").all(r.id)) {
          const a = store.getAttempt(row.id);
          G.regradeStart(rq, a, keepHand);
          store.save(a);
          gradeAttempt(a, rq, true).catch(() => {});
          n++;
        }
      }
      audit(me, 'regrade-run', null, run.code);
      return json(res, 200, { ok: true, regraded: n });
    } else throw new HttpError(404, 'not_found');
    audit(me, p.action + '-run', null, run.code);
    json(res, 200, { ok: true });
  });
};
