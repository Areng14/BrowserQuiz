// Screen marks: each attempt in an exam (not practice) gets a short code that the quiz screen paints, faintly, into
// its lines. A photo of the screen read back (Trace a photo, in the dashboard) gives the code, and the code
// the attempt. The code is sealed with the teacher's key like the rest of the attempt (people.js).
const crypto = require('crypto');
const { q } = require('./db');
const P = require('./people');

const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford's base 32: no I, L, O or U
// How many of their 32 bits any two of a teacher's codes differ in, at least. A photo's lines name the code they
// read within 3 bits of (teacher/trace/reader.js), so with 7 no read is ever that close to two of them.
const APART = 7;
const TRIES = 500; // codes drawn before settling for one that's merely new (a teacher with many thousands given)

function crc7(bits) { // x^7 + x^3 + 1, as teacher/trace/marks.js
  let r = 0;
  for (const b of bits) { const top = ((r >> 6) & 1) ^ b; r = (r << 1) & 0x7f; if (top) r ^= 0x09; }
  return Array.from({ length: 7 }, (_, i) => (r >> (6 - i)) & 1);
}
// A code's 32 bits as the screen paints them, its 25 and their 7 check bits, as one number (the screen also
// whitens them with a fixed mask, which leaves the bits two codes differ in as they are)
function word(code) {
  const data = [];
  for (const ch of code) { const v = ALPHA.indexOf(ch); for (let i = 4; i >= 0; i--) data.push((v >> i) & 1); }
  return data.concat(crc7(data)).reduce((w, b) => ((w << 1) | b) >>> 0, 0);
}
function apart(a, b) { // the bits two words differ in
  let x = (a ^ b) >>> 0;
  x -= (x >>> 1) & 0x55555555; x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

// Every code a teacher's students have been given, by attempt, as words. Kept between joins, so a class joining
// at once doesn't each open every sealed code again: an attempt's code is opened once.
const given = new Map(); // owner id -> Map(attempt id -> word)
const markOf = () => q('SELECT run_id, mark FROM attempts WHERE id = ?');
function teacherCodes(ownerId) {
  let mine = given.get(ownerId);
  if (!mine) { mine = new Map(); given.set(ownerId, mine); }
  const ids = q('SELECT attempts.id FROM attempts JOIN runs ON runs.id = attempts.run_id WHERE runs.owner_id = ? AND attempts.mark IS NOT NULL').all(ownerId);
  for (const { id } of ids) {
    if (mine.has(id)) continue;
    const r = markOf().get(id), code = r && P.tryField(r.run_id, id, 'mark', r.mark);
    mine.set(id, code ? word(code) : null);
  }
  return mine;
}

// A new code for an attempt, sealed for storing; null for practice. One this teacher has never given, so a photo
// names one student, and at least APART bits from every one they have.
function newMark(run, attemptId) {
  if (run.mode === 'practice') return null;
  const mine = teacherCodes(run.owner_id), words = [...mine.values()].filter((w) => w != null), taken = new Set(words);
  let code, w;
  for (let i = 0; ; i++) {
    code = Array.from(crypto.randomBytes(5), (b) => ALPHA[b & 31]).join(''); w = word(code);
    if (taken.has(w)) continue;
    if (i >= TRIES || words.every((x) => apart(x, w) >= APART)) break;
  }
  mine.set(attemptId, w);
  return P.sealField(run.id, attemptId, 'mark', code);
}

module.exports = { ALPHA, newMark, word, apart };
