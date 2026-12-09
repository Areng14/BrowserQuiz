'use strict';
// A lockdown quiz opened from an ordinary browser tab (the student app's launch screen): the tab makes a random
// tag and puts it in the link that starts Safe Exam Browser, and SEB's page sends it when the student signs in.
// The tab then asks whether that attempt is turned in, to say so instead of offering to open the quiz again.
// It learns only that: no name, score or anything else, and nothing about integrity (a turned-in attempt is
// turned in either way). Kept in memory for 12 hours; after a restart the tab just never hears.

const { q } = require('./db');

const TTL = 12 * 3600e3;
const MAX = 50000;
const tags = new Map(); // tag -> { id: attempt id, at }
const fine = (t) => typeof t === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(t);

function link(tag, attemptId) {
  if (!fine(tag)) return;
  tags.delete(tag); // newest last, so the oldest go first when it's full
  tags.set(tag, { id: attemptId, at: Date.now() });
  while (tags.size > MAX) tags.delete(tags.keys().next().value);
}

// true once turned in; false before, or for a tag nobody signed in with
function done(tag) {
  const e = fine(tag) ? tags.get(tag) : null;
  if (!e) return false;
  if (Date.now() - e.at > TTL) { tags.delete(tag); return false; }
  const row = q('SELECT status FROM attempts WHERE id = ? AND archived = 0').get(e.id);
  return !!row && row.status === 'submitted';
}

module.exports = { link, done };
