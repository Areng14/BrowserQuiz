'use strict';
// What every part of loading a quiz uses (quizfile.js and the rest of quizload/): its limits and errors,
// the languages, names and ids it accepts, and how outputs, blanks and trace cells compare.
const T = require('../../../public/teacher/types.js');
const PK = require('../pseudo/keys');

// mathChars: the math and graph answers a quiz has checked when it's saved, counted once per row of random
// values. Checking runs on the one server thread, at up to about 2 seconds per million characters.
const LIMITS = { uploadBytes: 25 * 1024 * 1024, files: 500, questions: 300, arrayLen: 1000, mathChars: 1000000 };
const LANGS = T.LANGS;
// Languages a question's code can be read in (output, trace and fill): the runner's, and AP CSP pseudocode,
// which runs here (pseudo/), for students to read and never to write.
const READ_LANGS = [...LANGS, PK.LANG];
const readLang = (l) => (PK.isPseudo(l) ? PK.LANG : READ_LANGS.includes(l) ? l : null);
const langName = (l) => T.LANG_NAMES[l] || l;
const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const QID = /^[A-Za-z0-9_-]{1,40}$/;
const RESERVED = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if implements import instanceof int interface long native new package private protected public return short static strictfp super switch synchronized this throw throws transient try void volatile while true false null var record yield sealed permits '
  + 'and as async await def del elif except from global in is lambda nonlocal not or pass raise with None True False print '
  + '__proto__ constructor prototype Main BQJ bqh solution support').split(/\s+/));
const PART_TYPES = ['single', 'multi', 'text', 'math', 'graph', 'code', 'output', 'trace', 'fill', 'essay'];
const BLANK = /_{3,}/g;

// Program output, compared ignoring trailing spaces on each line and blank lines at the start and end.
// (trimEnd and a loop, not patterns that could take long on a crafted answer)
const normOutput = (s) => {
  const t = String(s == null ? '' : s).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n');
  let a = 0;
  let b = t.length;
  while (a < b && t[a] === '\n') a++;
  while (b > a && t[b - 1] === '\n') b--;
  return t.slice(a, b);
};
// A fill-in blank or a trace cell: spacing doesn't matter. Cells also accept "abc" for abc.
const normBlank = (s) => String(s == null ? '' : s).replace(/\s+/g, '');
const normCell = (s) => String(s == null ? '' : s).trim().replace(/\s+/g, ' ').replace(/^"(.*)"$/, '$1');
const fillTemplate = (code, blanks) => { let i = 0; return code.replace(BLANK, () => String(blanks[i++] == null ? '' : blanks[i - 1])); };

class QuizError extends Error {}
const fail = (msg) => { throw new QuizError(msg); };

module.exports = { LIMITS, LANGS, READ_LANGS, readLang, langName, IDENT, QID, RESERVED, PART_TYPES, BLANK, normOutput, normBlank, normCell, fillTemplate, QuizError, fail };
