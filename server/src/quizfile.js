'use strict';
// Loads and validates a .quiz upload: a zip with quiz.json at the root and images under assets/.
// Everything that reaches the database has passed through here.
// The checking is in quizload/: quiz.js (the quiz and its questions), code.js and langs.js (code questions),
// newtypes.js (output, trace, fill, essay), math.js (math and graph), vars.js, values.js, markdown.js, common.js.
const { readZip, MAX_UNPACKED } = require('./zip');
const { textOf } = require('./quiztext');
const SVG = require('../../public/student/svg.js');
const Kind = require('../../public/teacher/imagekind.js');
const { LIMITS, QuizError, fail, normOutput, normBlank, normCell, fillTemplate } = require('./quizload/common');
const { checkValue, elementType, isRange, rangeLength } = require('./quizload/values');
const { putVars } = require('./quizload/vars');
const { markdownImages } = require('./quizload/markdown');
const { normalizeQuiz, calculatorOf } = require('./quizload/quiz');

const ASSET_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

function loadQuizFile(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) fail('The upload was empty.');
  if (buf.length > LIMITS.uploadBytes) fail('The .quiz file is bigger than 25 MB.');
  let files;
  try { files = readZip(buf); } catch (e) {
    if (e.code === 'too_big') fail(`The .quiz is too big: over ${MAX_UNPACKED / 1024 / 1024} MB once unzipped.`);
    if (e.code === 'too_many') fail(`The .quiz has more than ${LIMITS.files} files.`);
    fail("That isn't a .quiz file. Pick a .quiz from BrowserQuiz, or a quiz.json.");
  }
  for (const name of [...files.keys()]) {
    if (name.startsWith('__MACOSX/') || /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(name)) files.delete(name);
    else if (name.startsWith('/') || name.split('/').some((s) => s === '..' || s === '')) fail(`Bad file name in the zip: ${name}`);
  }
  if (files.size > LIMITS.files) fail(`The .quiz has more than ${LIMITS.files} files.`);

  let prefix = '';
  if (!files.has('quiz.json')) {
    const hits = [...files.keys()].filter((n) => /^[^/]+\/quiz\.json$/.test(n));
    if (hits.length !== 1) fail('quiz.json must be at the root of the .quiz file.');
    prefix = hits[0].slice(0, -'quiz.json'.length);
  }
  let raw;
  try { raw = JSON.parse(textOf(files.get(prefix + 'quiz.json'))); } catch (e) { fail('quiz.json is not valid JSON: ' + e.message); }

  const assets = new Map();
  for (const [name, data] of files) {
    if (!name.startsWith(prefix + 'assets/')) continue;
    const rel = name.slice(prefix.length);
    const ext = (rel.match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
    if (!ASSET_TYPES[ext]) fail(`${rel}: only png, jpg, gif, webp and svg images are allowed in assets/.`);
    const why = imageProblem(ext, data);
    if (why) fail(`${rel} ${why}`);
    assets.set(rel, { mime: imageMime(ext, data), bytes: data });
  }
  return { quiz: normalizeQuiz(raw, new Set(assets.keys())), assets };
}

// A diagram (svg.js): shown as an image, so it can't run anything, but checked all the same. Any other image
// has to really be a png, jpg, gif or webp (imagekind.js), and is served as what it is, whatever its name says.
const imageProblem = (ext, bytes) => (ext === '.svg' ? SVG.problem(bytes.toString('utf8')) : Kind.mime(bytes) ? null : Kind.NOT_IMAGE);
const imageMime = (ext, bytes) => (ext === '.svg' ? ASSET_TYPES[ext] : Kind.mime(bytes));

module.exports = { imageProblem, imageMime, loadQuizFile, normalizeQuiz, calculatorOf, putVars, markdownImages, checkValue, elementType, isRange, rangeLength, QuizError, LIMITS, ASSET_TYPES, normOutput, normBlank, normCell, fillTemplate };
