'use strict';
// Quizzes: the overview, uploads, the quiz maker's saves, downloads, previews and images.

const { q } = require('../db');
const store = require('../store');
const { json, readBody, readJson, send, HttpError } = require('../http');
const { normalizeQuiz, loadQuizFile, ASSET_TYPES, QuizError, fillTemplate, imageProblem, imageMime } = require('../quizfile');
const Rekey = require('../rekey');
const { gradeAttempt, isRun, cleanAnswers, gradeAuto } = require('../grade');
const { writeZip } = require('../zip');
const { quizJsonText } = require('../quiztext');
const { publicQuiz } = require('../student');
const { asOwner, runSamples, gradeCode, checkSolutions, runJob, runnerConfigured, runnerLanguages } = require('../coderun');
const { findGaps } = require('../mutants');
const { audit, requireTeacher } = require('./common');
const Retention = require('../retention');
const { checkQuiz, getQuizRow, imagePaths, parseQuizJson, previewLayout, questionPrompt, quizError, quizPrompt, quizSource, retireQuiz, saveQuiz, staleRuns } = require('./library');

// A teacher's own use of the code runner (previews, checks, uploads) goes through asOwner, which keeps it to a
// share of the runner's slots (coderun.js), and these keep how many of their previews are under way at once.
const mine = (me) => 't:' + me.id;
const previewRuns = new Map(); // teacher id -> Runs under way
const previewGrades = new Set(); // teachers with a preview being graded
const PREVIEW_RUNS = 2;

module.exports = function quizRoutes(r) {
  r.get('/api/t/overview', (req, res) => {
    const me = requireTeacher(req);
    // practiced: a student has turned it in as practice, so they've seen its answers
    const quizzes = q(`SELECT id, title, created_at, EXISTS(SELECT 1 FROM runs JOIN attempts ON attempts.run_id = runs.id
        WHERE runs.quiz_id = quizzes.id AND runs.mode = 'practice' AND attempts.status = 'submitted') AS practiced
      FROM quizzes WHERE archived = 0 AND owner_id = ? ORDER BY created_at DESC`).all(me.id).map((x) => {
      const quiz = store.getQuiz(x.id);
      return { id: x.id, title: x.title, questions: quiz.questions.length, timeLimitMin: quiz.timeLimitMin, createdAt: x.created_at, practiced: !!x.practiced };
    });
    const rosters = q('SELECT r.id, r.name, r.created_at, COUNT(s.id) AS n FROM rosters r LEFT JOIN roster_students s ON s.roster_id = r.id AND s.removed = 0 WHERE r.archived = 0 AND r.owner_id = ? GROUP BY r.id ORDER BY r.created_at DESC').all(me.id)
      .map((x) => ({ id: x.id, name: x.name, students: x.n, createdAt: x.created_at }));
    // when each run's results are deleted (retention.js), and the ones that go within the month, for the notice
    const dates = Retention.runDates(me.id);
    const deletes = new Map(dates.map((x) => [x.id, x.deletesAt]));
    const runs = q(`SELECT runs.*, quizzes.title AS quiz_title, rosters.name AS roster_name,
        (SELECT COUNT(*) FROM attempts WHERE attempts.run_id = runs.id AND archived = 0) AS joined,
        (SELECT c.status FROM runs c WHERE c.corrects = runs.id AND c.owner_id = runs.owner_id LIMIT 1) AS corr_status,
        (SELECT e.released FROM runs e WHERE e.id = runs.corrects AND e.owner_id = runs.owner_id) AS exam_released
      FROM runs JOIN quizzes ON quizzes.id = runs.quiz_id JOIN rosters ON rosters.id = runs.roster_id WHERE runs.owner_id = ? ORDER BY runs.created_at DESC LIMIT 50`).all(me.id)
      .map((x) => ({ id: x.id, code: x.code, status: x.status, quiz: x.quiz_title, roster: x.roster_name, rosterId: x.roster_id, joined: x.joined, ipLock: !!x.ip_lock, practice: x.mode === 'practice', corrections: !!x.corrects, corrects: x.corrects || null, hasCorrections: !!x.corr_status, corrOpen: x.corr_status === 'open', released: (x.corrects ? x.exam_released : x.released) > 1 /* corrections: their exam's scores */, seb: !!x.seb_key, createdAt: x.created_at, deletesAt: deletes.get(x.id) || null }));
    const expiring = Retention.expiring(me.id, dates).map((x) => {
      const names = q('SELECT z.title, r.name FROM quizzes z, rosters r WHERE z.id = ? AND r.id = ?').get(x.quiz_id, x.roster_id) || {};
      return { id: x.id, code: x.code, status: x.status, quiz: names.title || '', roster: names.name || '', deletesAt: x.deletesAt };
    });
    json(res, 200, { quizzes, rosters, runs, expiring });
  });

  r.post('/api/t/quizzes', async (req, res) => {
    const me = requireTeacher(req);
    const buf = await readBody(req, 26 * 1024 * 1024);
    let parsed;
    try {
      const text = quizJsonText(buf); // a quiz.json, in UTF-8 or UTF-16; null: a .quiz
      parsed = text != null ? { quiz: normalizeQuiz(parseQuizJson(text), new Set()), assets: new Map() } : loadQuizFile(buf);
      await asOwner(mine(me), () => checkQuiz(parsed.quiz));
    } catch (e) { return quizError(res, e); }
    const id = saveQuiz(me, parsed.quiz, [...parsed.assets].map(([path, a]) => ({ path, mime: a.mime, bytes: a.bytes })), null);
    audit(me, 'upload-quiz', null, parsed.quiz.title);
    json(res, 200, { id, title: parsed.quiz.title, questions: parsed.quiz.questions.length });
  });

  // Quiz maker: save quiz.json from the editor. Editing saves a new copy and retires the old one
  // (images carry over), so runs that used the old version keep grading the same way.
  r.post('/api/t/quizzes/json', async (req, res) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 32 * 1024 * 1024);
    const old = body.replaces ? getQuizRow(me, body.replaces) : null;
    const assets = old ? store.listAssets(old.id) : [];
    let quiz;
    try {
      // Images added in the quiz maker arrive as base64, keyed by their assets/ path.
      for (const [p2, b64] of Object.entries(body.assets && typeof body.assets === 'object' ? body.assets : {})) {
        const ext = (p2.match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
        if (!/^assets\/[A-Za-z0-9 _.-]{1,100}$/.test(p2) || p2.includes('..') || !ASSET_TYPES[ext]) throw new QuizError(`${p2}: images must be png, jpg, gif, webp or svg.`);
        const bytes = Buffer.from(String(b64), 'base64');
        if (!bytes.length || bytes.length > 5 * 1024 * 1024) throw new QuizError(`${p2}: images can be up to 5 MB.`);
        const i = assets.findIndex((a) => a.path === p2);
        if (i >= 0) assets.splice(i, 1);
        const why = imageProblem(ext, bytes);
        if (why) throw new QuizError(`${p2} ${why}`);
        assets.push({ path: p2, mime: imageMime(ext, bytes), bytes });
      }
      quiz = normalizeQuiz(body.quiz, new Set(assets.map((a) => a.path)));
      await asOwner(mine(me), () => checkQuiz(quiz));
    } catch (e) { return quizError(res, e); }
    const id = saveQuiz(me, quiz, assets, old && old.id);
    audit(me, old ? 'edit-quiz' : 'create-quiz', null, quiz.title);
    // answers changed on a quiz already given: the classes it was given to, and how many questions
    const stale = old ? staleRuns(me, id) : [];
    const past = stale.length ? { classes: [...new Set(stale.map((r) => r.roster))], questions: new Set(stale.flatMap((r) => r.changed)).size } : undefined;
    json(res, 200, { id, title: quiz.title, past });
  });

  // "Update past scores?": runs given with an earlier version get this version's answers (rekey.js), each
  // on a copy of the quiz it was given with, and are graded again. Grades the teacher gave by hand stay.
  r.post('/api/t/quizzes/:id/rekey', async (req, res, p) => {
    const me = requireTeacher(req);
    const row = getQuizRow(me, p.id);
    const head = store.getQuiz(row.id);
    const stale = staleRuns(me, row.id);
    let regraded = 0;
    for (const oldId of [...new Set(stale.map((r) => r.quizId))]) {
      const m = Rekey.merge(store.getQuiz(oldId), head);
      if (!m.changed.length) continue;
      const fixed = saveQuiz(me, m.quiz, store.listAssets(oldId), null);
      q('UPDATE quizzes SET archived = 1, replaced_by = ? WHERE id = ?').run(row.id, fixed);
      q('UPDATE runs SET quiz_id = ? WHERE quiz_id = ? AND owner_id = ?').run(fixed, oldId, me.id);
      retireQuiz(oldId); // nothing uses it now
      const quiz = store.getQuiz(fixed);
      const runIds = q('SELECT id FROM runs WHERE quiz_id = ? AND owner_id = ?').all(fixed, me.id).map((x) => x.id);
      for (const runId of runIds) {
        for (const a of q("SELECT id FROM attempts WHERE run_id = ? AND archived = 0 AND status = 'submitted'").all(runId)) {
          const att = store.getAttempt(a.id);
          // code answers whose tests changed run again; the rest is scored from the new answers
          if (att.result && att.result.code) for (const qid of m.changed) delete att.result.code[qid];
          gradeAttempt(att, quiz, true).catch((e) => console.error('regrading failed', att.id, e));
          regraded++;
        }
      }
    }
    audit(me, 'rekey-quiz', null, row.title);
    json(res, 200, { ok: true, regraded });
  });

  // Pasted quiz.json -> the quiz maker. Validates without checking references or saving; images it
  // names come back as missing so they can be added in the editor.
  r.post('/api/t/quizzes/normalize', async (req, res) => {
    requireTeacher(req);
    const body = await readJson(req, 4 * 1024 * 1024);
    try {
      const raw = typeof body.json === 'string' ? parseQuizJson(body.json) : body.quiz;
      const images = imagePaths(raw);
      const quiz = normalizeQuiz(raw, images);
      json(res, 200, { quiz: quizSource(quiz), missingImages: [...images] });
    } catch (e) { return quizError(res, e); }
  });

  // A code question as it's being written (or a fill question graded by running), checked: nothing is saved.
  // check-code runs its solutions against its tests; check-tests, once they all pass, looks for a wrong
  // solution the tests would pass (mutants.js), which takes longer. One of each at a time per teacher (the
  // maker sends the next when this one answers).
  const checkRoute = (path, busy, work, onBusy) => r.post(path, async (req, res) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 512 * 1024);
    if (!runnerConfigured()) return json(res, 200, { status: 'offline' });
    if (busy.has(me.id)) { if (onBusy) onBusy(me); return json(res, 200, { status: 'busy' }); }
    let quiz;
    try {
      quiz = normalizeQuiz({ title: 'Check', questions: [body.question] }, new Set());
    } catch (e) {
      if (e instanceof QuizError) return json(res, 200, { status: 'invalid', message: e.message });
      throw e;
    }
    const qq = quiz.questions[0];
    if (!(qq.type === 'code' || (qq.type === 'fill' && qq.run))) throw new HttpError(400, 'bad_request');
    busy.add(me.id);
    try {
      json(res, 200, Object.assign({ status: 'ok' }, await asOwner(mine(me), () => work(qq, me))));
    } catch (e) {
      json(res, 200, { status: 'offline' });
    } finally { busy.delete(me.id); }
  });
  checkRoute('/api/t/check-code', new Set(), async (qq) => ({ results: await checkSolutions(qq) }));
  // The languages code questions can be in here (the standard runner's four, or all of them): null when not known
  r.get('/api/t/runner', async (req, res) => {
    requireTeacher(req);
    json(res, 200, { languages: await runnerLanguages() });
  });
  // A search the teacher has moved on from (they've asked again) skips the jobs it hasn't started.
  const asked = new Map();
  checkRoute('/api/t/check-tests', new Set(), async (qq, me) => {
    const at = {};
    asked.set(me.id, at);
    try { return { gaps: await findGaps(qq, runJob, () => asked.get(me.id) !== at) }; } finally { if (asked.get(me.id) === at) asked.delete(me.id); }
  }, (me) => asked.set(me.id, {}));

  r.get('/api/t/quiz-prompt', (req, res) => {
    requireTeacher(req);
    send(res, 200, quizPrompt(), {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename="BrowserQuiz quiz prompt.txt"',
    });
  });
  // the same for one question, added to the quiz being made (the quiz maker's "From an AI")
  r.get('/api/t/question-prompt', (req, res) => {
    requireTeacher(req);
    send(res, 200, questionPrompt(), {
      'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Disposition': 'attachment; filename="BrowserQuiz question prompt.txt"',
    });
  });

  r.get('/api/t/quizzes/:id/source', (req, res, p) => {
    const me = requireTeacher(req);
    const row = getQuizRow(me, p.id);
    const assets = q('SELECT path FROM assets WHERE quiz_id = ?').all(row.id).map((a) => a.path);
    json(res, 200, { id: row.id, quiz: quizSource(store.getQuiz(row.id)), assets });
  });

  r.get('/api/t/quizzes/:id/download', (req, res, p) => {
    const me = requireTeacher(req);
    const row = getQuizRow(me, p.id);
    const entries = [{ name: 'quiz.json', data: Buffer.from(JSON.stringify(quizSource(store.getQuiz(row.id)), null, 2)) }];
    for (const a of store.listAssets(row.id)) entries.push({ name: a.path, data: a.bytes });
    send(res, 200, writeZip(entries), {
      // A .quiz is a zip, but sent as one Safari may unzip it into a folder or add ".zip" to the name.
      'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="${row.title.replace(/[^\w -]/g, '').slice(0, 60) || 'quiz'}.quiz"`,
    });
  });

  // A copy to change (a version B, next year's): its own quiz, images and all, with no past runs.
  r.post('/api/t/quizzes/:id/duplicate', async (req, res, p) => {
    const me = requireTeacher(req);
    const row = getQuizRow(me, p.id);
    const quiz = Object.assign({}, store.getQuiz(row.id));
    quiz.title = `${quiz.title} (copy)`.slice(0, 120);
    const id = saveQuiz(me, quiz, store.listAssets(row.id), null);
    audit(me, 'duplicate-quiz', null, quiz.title);
    json(res, 200, { id, title: quiz.title });
  });

  r.post('/api/t/quizzes/:id/delete', async (req, res, p) => {
    const me = requireTeacher(req);
    const row = getQuizRow(me, p.id);
    retireQuiz(row.id);
    audit(me, 'delete-quiz', null, row.title);
    json(res, 200, { ok: true });
  });

  // Preview: the quiz exactly as students see it (unshuffled), with Run and a score, nothing saved.
  r.get('/api/t/quizzes/:id/preview', (req, res, p) => {
    const me = requireTeacher(req);
    const quiz = store.getQuiz(getQuizRow(me, p.id).id);
    json(res, 200, { quiz: publicQuiz(quiz, previewLayout(quiz)), deadline: null, now: Date.now(), saved: {} });
  });

  r.post('/api/t/quizzes/:id/run', async (req, res, p) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 128 * 1024);
    const quiz = store.getQuiz(getQuizRow(me, p.id).id);
    const qq = quiz.questions.find((x) => x.id === body.questionId && isRun(x));
    const code = qq && qq.type === 'fill' ? (Array.isArray(body.blanks) ? fillTemplate(qq.code, body.blanks.map((b) => String(b || '').slice(0, 500))) : null) : body.code;
    if (!qq || !qq.languages.includes(body.language) || typeof code !== 'string') throw new HttpError(400, 'bad_request');
    const going = previewRuns.get(me.id) || 0;
    if (going >= PREVIEW_RUNS) throw new HttpError(429, 'too_many');
    previewRuns.set(me.id, going + 1);
    try {
      json(res, 200, await asOwner(mine(me), () => runSamples(qq, body.language, code.slice(0, 50000))));
    } catch (e) {
      json(res, 200, { status: 'error', message: 'Code runner offline.' });
    } finally {
      const n = (previewRuns.get(me.id) || 1) - 1;
      if (n > 0) previewRuns.set(me.id, n); else previewRuns.delete(me.id);
    }
  });

  r.post('/api/t/quizzes/:id/grade', async (req, res, p) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 1024 * 1024);
    const quiz = store.getQuiz(getQuizRow(me, p.id).id);
    const answers = cleanAnswers(quiz, null, body.answers);
    const auto = gradeAuto(quiz, previewLayout(quiz), answers); // random values: the first row, as the preview shows
    if (previewGrades.has(me.id)) throw new HttpError(429, 'too_many');
    previewGrades.add(me.id);
    let questions;
    try {
      questions = await asOwner(mine(me), () => gradePreview(quiz, answers, auto));
    } finally { previewGrades.delete(me.id); }
    const score = Math.round(questions.reduce((sum, x) => sum + (x.points || 0), 0) * 100) / 100;
    json(res, 200, { ok: true, score, max: quiz.questions.reduce((sum, qq) => sum + qq.points, 0), questions });
  });
};

// The preview's turned-in quiz, each question's points (code questions graded by running them).
function gradePreview(quiz, answers, auto) {
  return Promise.all(quiz.questions.map(async (qq, i) => {
    if (qq.type === 'essay') return { n: i + 1, id: qq.id, points: null, max: qq.points, manual: true };
    if (!isRun(qq)) return { n: i + 1, id: qq.id, points: auto.detail[qq.id].points, max: qq.points };
    // rubric: points only the teacher can give (items the server can't check)
    let rubric = qq.rubric.reduce((sum, r2) => sum + r2.points, 0);
    try {
      const ans = qq.type === 'fill' ? { language: qq.language, code: fillTemplate(qq.code, answers[qq.id] || []) } : answers[qq.id];
      const c = await gradeCode(qq, ans);
      const marks = c.rubric || {};
      const checked = qq.rubric.filter((r2) => r2.id in marks);
      rubric -= checked.reduce((sum, r2) => sum + r2.points, 0);
      const points = c.status === 'done' ? c.score + checked.reduce((sum, r2) => sum + (marks[r2.id] ? r2.points : 0), 0) : null;
      return { n: i + 1, id: qq.id, points: points == null ? null : Math.round(points * 100) / 100, max: qq.points, rubric };
    } catch (e) {
      return { n: i + 1, id: qq.id, points: null, max: qq.points, rubric };
    }
  }));
}
