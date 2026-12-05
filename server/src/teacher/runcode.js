'use strict';
// Running a student's code from the Grade page: their answer (or the teacher's edited copy of it, never
// saved) against every test, hidden ones too, or one call the teacher typed. Teachers only, their own
// attempts only, and only once the quiz is closed (as the Grade page).

const store = require('../store');
const { json, HttpError, readJson } = require('../http');
const { isRun } = require('../grade');
const { asOwner, runForTeacher } = require('../coderun');
const { fillTemplate } = require('../quizfile');
const { checkArgs } = require('../quizload/values');
const { audit, getAttemptRun, notWhileOpen, requireTeacher, teacherRun } = require('./common');

const mine = (me) => 't:' + me.id;

module.exports = function runCodeRoutes(r) {
  r.post('/api/t/attempts/:id/run', async (req, res, p) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 128 * 1024);
    const { a, run } = getAttemptRun(me, p.id);
    notWhileOpen(run);
    const quiz = store.getQuiz(run.quiz_id);
    // the question as this student got it (pools, random values)
    const qq = store.quizFor(quiz, a.layout).questions.find((x) => x.id === body.questionId && isRun(x));
    if (!qq) throw new HttpError(400, 'bad_request');
    const ans = (a.answers || {})[qq.id];
    const lang = qq.type === 'fill' ? qq.language
      : ans && qq.languages.includes(ans.language) ? ans.language : qq.languages[0];
    let code;
    if (typeof body.code === 'string') code = body.code;
    else if (qq.type === 'fill') code = fillTemplate(qq.code, Array.isArray(ans) ? ans.map((b) => String(b || '').slice(0, 500)) : []);
    else code = ans && typeof ans.code === 'string' ? ans.code : '';
    code = code.slice(0, 50000);
    if (!code.trim()) return json(res, 200, { status: 'empty' });

    let tests;
    let tryIt = false;
    if (body.args !== undefined) {
      // Try it: one call, no expected value; the reference solution's answer comes back beside it
      if (qq.type !== 'code' || qq.mode !== 'method') throw new HttpError(400, 'bad_request');
      let args;
      try { args = checkArgs('Try it', qq.signature.params, body.args, qq.types); } catch (e) { throw new HttpError(400, 'bad_args', String(e.message || "Those values don't fit.").replace(/^Try it: /, '')); }
      tests = [{ args, weight: 1 }];
      tryIt = true;
    } else {
      tests = [...qq.tests.sample, ...qq.tests.hidden];
    }
    if (!tests.length) return json(res, 200, { status: 'ok', tests: [] });

    const out = await teacherRun(me, async () => {
      try {
        const got = await asOwner(mine(me), () => runForTeacher(qq, lang, code, tests));
        if (got.status === 'ok' && !tryIt) got.tests.forEach((t, i) => { t.hidden = i >= qq.tests.sample.length; });
        if (tryIt && got.status === 'ok') {
          const ref = (qq.reference || {})[lang];
          if (ref) {
            const r2 = await asOwner(mine(me), () => runForTeacher(qq, lang, ref, tests)).catch(() => null);
            got.reference = r2 && r2.status === 'ok' && r2.tests[0] ? (r2.tests[0].error ? { error: r2.tests[0].error } : { got: r2.tests[0].got }) : null;
          }
        }
        return got;
      } catch (e) {
        return { status: 'error', message: 'Code runner offline.' };
      }
    });
    audit(me, 'run-answer', a.id, null);
    json(res, 200, { ...out, language: lang });
  });
};
