'use strict';
// Students' typing, kept for the teacher's replay (teacher/attempts.js), sealed like the rest of their data.
const { q } = require('./db');
const P = require('./people');

// The typing replay (teacher/attempts.js replay): whole edits only, so a big paste can't cut the JSON short.
// Only edits of the shape the page sends are kept, and an attempt keeps at most EDIT_BYTES of them: a
// whole exam's typing is far less, so a script can't fill the disk.
const EDIT_BYTES = 4 * 1024 * 1024;
const EDIT_TEXT = 64 * 1024; // one edit's text: a starting point (init) or a change
const editBytes = new Map(); // attempt id -> bytes of edits stored so far
function cleanEdit(e) {
  if (!e || typeof e !== 'object' || typeof e.q !== 'string' || e.q.length > 64 || !Number.isFinite(e.t)) return null;
  const out = { q: e.q, t: e.t };
  if (typeof e.l === 'string') out.l = e.l.slice(0, 20);
  if (typeof e.init === 'string') {
    if (e.init.length > EDIT_TEXT) return null;
    out.init = e.init;
  } else if (Array.isArray(e.ch) && e.ch.length <= 200) {
    out.ch = e.ch.filter((c) => Array.isArray(c) && Number.isInteger(c[0]) && Number.isInteger(c[1]) && typeof c[2] === 'string' && c[2].length <= EDIT_TEXT).map((c) => [c[0], c[1], c[2]]);
  } else return null;
  return out;
}
function storeEdits(a, list, now) {
  if (!Array.isArray(list) || !list.length || a.edits >= 20000) return;
  let used = editBytes.get(a.id);
  if (used == null) used = (q('SELECT SUM(LENGTH(deltas)) AS n FROM code_edits WHERE attempt_id = ?').get(a.id).n || 0) * 3 / 4; // sealed is base64
  if (used >= EDIT_BYTES) return;
  const edits = list.slice(0, 300).map(cleanEdit).filter(Boolean);
  let text = JSON.stringify(edits);
  while (edits.length && (text.length > 400000 || used + text.length > EDIT_BYTES)) { edits.pop(); text = JSON.stringify(edits); }
  if (!edits.length) return;
  q('INSERT INTO code_edits (attempt_id, t, deltas) VALUES (?, ?, ?)').run(a.id, now, P.sealEdits(a.runId, a.id, text));
  a.edits += edits.length;
  editBytes.set(a.id, used + text.length);
  if (editBytes.size > 20000) editBytes.delete(editBytes.keys().next().value);
}

module.exports = { storeEdits, cleanEdit };
