'use strict';
// Classes: from a CSV or a pasted list, edited, archived.

const { readJson, json, HttpError } = require('../http');
const crypto = require('node:crypto');
const { tx, q } = require('../db');
const P = require('../people');
const { hashSid } = require('../student');
const { audit, getRoster, getRun, parseCsv, requireTeacher } = require('./common');
const { parseRosterRows, parseRosterText, parseTimeX, retireRoster } = require('./library');

// A random 6-digit PIN (no leading zero, which sign-in would also read without) that's not in `taken`, a set
// of PIN hashes: each one signs in only its own student.
function newPin(taken) {
  for (;;) {
    const pin = String(crypto.randomInt(100000, 1000000));
    const hash = hashSid(pin);
    if (!taken.has(hash)) { taken.add(hash); return pin; }
  }
}
// Students listed without a PIN get one. taken: the hashes of PINs already in the class. Returns how many.
function fillPins(students, taken) {
  for (const s of students) if (s.sid) taken.add(hashSid(s.sid));
  let made = 0;
  for (const s of students) if (!s.sid) { s.sid = newPin(taken); made++; }
  return made;
}
// Two students with the same name look the same in the sign-in list, so each could pick the other's row: refused
// until the teacher says to save it anyway. before: the names staying in the class (those are left be).
function sameNames(students, before, anyway) {
  if (anyway) return;
  const fold = (n) => P.foldName(n).trim();
  const seen = new Set(before.map(fold));
  const twice = new Map();
  for (const s of students) { const k = fold(s.name); if (seen.has(k)) twice.set(k, s.name); else seen.add(k); }
  if (!twice.size) return;
  const names = [...twice.values()];
  const more = names.length > 3 ? ` and ${names.length - 3} more` : '';
  throw new HttpError(409, 'same_names', `More than one student is named ${names.slice(0, 3).join(', ')}${more}. Add a middle initial so they can pick the right one when they sign in.`);
}

module.exports = function rosterRoutes(r) {
  // New class from a CSV file ({ csv }) or the roster maker's pasted list ({ text }).
  r.post('/api/t/rosters', async (req, res) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 2 * 1024 * 1024);
    const name = String(body.name || '').trim().slice(0, 80) || 'Class';
    let students = [];
    let problems = [];
    if (typeof body.text === 'string') {
      ({ students, problems } = parseRosterText(body.text));
      if (!students.length && !problems.length) problems.push('Add at least one student.');
    } else {
      // Excel's "CSV" has semicolons where a comma is the decimal mark (much of Europe), and its "Unicode
      // Text" has tabs: whichever the header row has most of
      const head = String(body.csv || '').split(/[\r\n]/, 1)[0];
      const sep = [';', '\t'].reduce((a, c) => (head.split(c).length > head.split(a).length ? c : a), ',');
      // Read like a pasted list, so the same headers work (Name, or First and Last; Student ID, ID, Number)
      const rows = parseCsv(body.csv || '', sep).map((cells, i) => [cells.map((c) => c.trim()), i]).filter(([cells]) => cells.some(Boolean));
      ({ students, problems } = parseRosterRows(rows));
      if (!students.length && !problems.length) problems.push('The CSV needs at least one student.');
    }
    if (problems.length) return json(res, 400, { error: 'bad_roster', message: problems.slice(0, 5).join(' ') });
    if (students.length > 500) return json(res, 400, { error: 'bad_roster', message: 'A class can have at most 500 students.' });
    sameNames(students, [], body.anyway);
    const made = fillPins(students, new Set());
    const id = crypto.randomUUID();
    tx(() => {
      q('INSERT INTO rosters (id, name, created_at, owner_id) VALUES (?, ?, ?, ?)').run(id, name, Date.now(), me.id);
      for (const s of students) {
        const sid = crypto.randomUUID();
        q('INSERT INTO roster_students (id, roster_id, name, sid_hash, sid_seal, time_x) VALUES (?, ?, ?, ?, ?, ?)').run(sid, id, P.sealName(me.id, sid, s.name), hashSid(s.sid), P.sealSid(me.id, sid, s.sid), s.timeX || 1);
      }
    });
    audit(me, 'create-roster', null, `${name} (${students.length})`);
    json(res, 200, { id, name, students: students.length, made });
  });

  // Roster maker: a class can be renamed and students added or removed. Their IDs aren't in this: they
  // come from /ids below, only when the teacher asks to see them.
  r.get('/api/t/rosters/:id', (req, res, p) => {
    const me = requireTeacher(req);
    const roster = getRoster(me, p.id);
    const students = q(`SELECT s.id, bq_name(s.name, s.id, s.roster_id) AS name, s.time_x, EXISTS(SELECT 1 FROM attempts a WHERE a.student_id = s.id) AS results
      FROM roster_students s WHERE s.roster_id = ? AND s.removed = 0 ORDER BY name`).all(roster.id)
      .map((x) => ({ id: x.id, name: x.name, results: !!x.results, timeX: x.time_x || 1 }));
    json(res, 200, { id: roster.id, name: roster.name, students });
  });

  // The IDs students sign in with, sealed with their teacher's key: null for a student added before IDs
  // were kept (or while the key was locked).
  r.get('/api/t/rosters/:id/ids', (req, res, p) => {
    const me = requireTeacher(req);
    const roster = getRoster(me, p.id);
    const ids = {};
    for (const s of q('SELECT id, sid_seal FROM roster_students WHERE roster_id = ? AND removed = 0').all(roster.id)) ids[s.id] = P.openSid(me.id, s.id, s.sid_seal);
    audit(me, 'show-ids', null, roster.name); // IDs sign students in: who looked at them is on record
    json(res, 200, { ids });
  });

  // One student's PIN, for a student who forgot theirs: from the class page, or from a quiz's live table
  // (the student is on that quiz's class). Recorded like showing them all.
  const onePin = (me, rosterId, sid, runId) => {
    const s = q('SELECT id, sid_seal FROM roster_students WHERE id = ? AND roster_id = ?').get(String(sid || ''), rosterId);
    if (!s) throw new HttpError(404, 'not_found');
    audit(me, 'show-id', runId, null);
    return { pin: P.openSid(me.id, s.id, s.sid_seal) };
  };
  r.get('/api/t/rosters/:id/ids/:sid', (req, res, p) => {
    const me = requireTeacher(req);
    json(res, 200, onePin(me, getRoster(me, p.id).id, p.sid, null));
  });
  r.get('/api/t/runs/:id/pin/:sid', (req, res, p) => {
    const me = requireTeacher(req);
    const run = getRun(me, p.id);
    json(res, 200, onePin(me, run.roster_id, p.sid, run.id));
  });

  r.post('/api/t/rosters/:id/edit', async (req, res, p) => {
    const me = requireTeacher(req);
    const body = await readJson(req, 2 * 1024 * 1024);
    const roster = getRoster(me, p.id);
    const { students, problems } = parseRosterText(body.add || '');
    const remove = Array.isArray(body.remove) ? body.remove.map(String) : [];
    // An ID already in the class (and staying in it): two students with one ID could sign in as each other
    let made = 0;
    if (students.length) {
      const taken = new Set(q('SELECT id, sid_hash FROM roster_students WHERE roster_id = ? AND removed = 0').all(roster.id).filter((x) => !remove.includes(x.id)).map((x) => x.sid_hash));
      for (const s of students) if (s.sid && taken.has(hashSid(s.sid))) problems.push(`${s.name}: that PIN is already in this class.`);
      if (!problems.length) made = fillPins(students, taken);
    }
    if (problems.length) return json(res, 400, { error: 'bad_roster', message: problems.slice(0, 5).join(' ') });
    // the same cap as a new class
    const has = q('SELECT COUNT(*) AS n FROM roster_students WHERE roster_id = ? AND removed = 0').get(roster.id).n;
    const going = remove.filter((sid) => q('SELECT 1 FROM roster_students WHERE id = ? AND roster_id = ? AND removed = 0').get(sid, roster.id)).length;
    if (students.length && has - going + students.length > 500) return json(res, 400, { error: 'bad_roster', message: 'A class can have at most 500 students.' });
    if (students.length) sameNames(students, q('SELECT id, bq_name(name, id, roster_id) AS name FROM roster_students WHERE roster_id = ? AND removed = 0').all(roster.id).filter((x) => !remove.includes(x.id)).map((x) => x.name), body.anyway);
    tx(() => {
      const name = String(body.name || '').trim().slice(0, 80);
      if (name) q('UPDATE rosters SET name = ? WHERE id = ?').run(name, roster.id);
      for (const s of students) {
        const sid = crypto.randomUUID();
        q('INSERT INTO roster_students (id, roster_id, name, sid_hash, sid_seal, time_x) VALUES (?, ?, ?, ?, ?, ?)').run(sid, roster.id, P.sealName(me.id, sid, s.name), hashSid(s.sid), P.sealSid(me.id, sid, s.sid), s.timeX || 1);
      }
      // extra time per student: { roster student id: 1 | 1.25 | 1.5 | 2 }; a quiz already started keeps its clock
      if (body.time && typeof body.time === 'object') {
        for (const [sid, v] of Object.entries(body.time).slice(0, 500)) q('UPDATE roster_students SET time_x = ? WHERE id = ? AND roster_id = ?').run(parseTimeX(v), String(sid), roster.id);
      }
      for (const sid of remove) {
        // Students with quiz results stay in the database (hidden) so old results keep their names.
        if (q('SELECT 1 FROM attempts WHERE student_id = ? LIMIT 1').get(sid)) q('UPDATE roster_students SET removed = 1 WHERE id = ? AND roster_id = ?').run(sid, roster.id);
        else q('DELETE FROM roster_students WHERE id = ? AND roster_id = ?').run(sid, roster.id);
      }
    });
    audit(me, 'edit-roster', null, `${roster.name}: +${students.length} -${remove.length}`);
    json(res, 200, { ok: true, made });
  });

  // New PINs for the whole class: each student's old one stops signing in (a quiz already started goes on).
  // The new ones come back, as /ids gives them.
  r.post('/api/t/rosters/:id/new-pins', async (req, res, p) => {
    const me = requireTeacher(req);
    const roster = getRoster(me, p.id);
    const ids = {};
    tx(() => {
      const taken = new Set();
      for (const s of q('SELECT id FROM roster_students WHERE roster_id = ? AND removed = 0').all(roster.id)) {
        const pin = newPin(taken);
        q('UPDATE roster_students SET sid_hash = ?, sid_seal = ? WHERE id = ?').run(hashSid(pin), P.sealSid(me.id, s.id, pin), s.id);
        ids[s.id] = pin;
      }
    });
    audit(me, 'new-pins', null, roster.name);
    json(res, 200, { ids });
  });

  r.post('/api/t/rosters/:id/delete', async (req, res, p) => {
    const me = requireTeacher(req);
    const roster = getRoster(me, p.id, true);
    retireRoster(roster.id);
    audit(me, 'delete-roster', null, roster.name);
    json(res, 200, { ok: true });
  });
};
