'use strict';
// One tab per attempt. Each page load of the quiz has its own random tab id (X-BQ-Tab, api.js), and the
// newest tab to open the attempt (Continue, Start, I agree, Use this tab) takes it over. Anything else that
// changes the attempt (heartbeats with answers, events, Run, part done, turning in) is refused from an older
// tab before it changes anything (409 other_tab), so a stale copy in a forgotten tab can't overwrite newer
// answers. The page shows "open in another tab" with a button to take it back (app/tabs.js).
// In memory only: after a restart the first tab to send a request has it again.
const store = require('./store');
const { HttpError, json } = require('./http');

const ALIVE_MS = 15000; // heard from this lately: still open (heartbeats come every 1 to 3 seconds)
const OLD = 5; // earlier tabs remembered per attempt, to tell taking one back from opening a new one
const tabs = new Map(); // attempt id -> { tab, seen, gone, old: [earlier tab ids], noted }

// (a page from before this check, still open across an update, sends none: it goes on unchecked)
const tabOf = (req) => {
  const t = String(req.headers['x-bq-tab'] || '');
  return /^[A-Za-z0-9_-]{16,64}$/.test(t) ? t : null;
};

// For the teacher: an info event, never a strike. Leaving the first tab for the second is caught as
// leaving (blur, hidden), as before. Practice isn't monitored.
function note(a, detail) {
  if (!a.practice) store.logEvent(a, 'other-tab', 'info', detail || null);
}

// The tab opening the attempt now. Returns true when it's an earlier tab of this attempt taking it back
// (so not a reopened page: the caller doesn't count that as a reload).
function claim(a, req) {
  const tab = tabOf(req);
  if (!tab) return false;
  const now = Date.now();
  const e = tabs.get(a.id);
  if (e && e.tab === tab) { e.seen = now; e.gone = false; return false; }
  const back = !!e && e.old.includes(tab);
  // Only when the tab it takes over was still open: a reload says it's going first (gone), and is no news.
  const alive = !!e && !e.gone && now - e.seen < ALIVE_MS;
  if (alive) note(a, back ? 'back to the earlier tab' : null);
  const old = e ? [e.tab, ...e.old.filter((t) => t !== tab && t !== e.tab)].slice(0, OLD) : [];
  tabs.set(a.id, { tab, seen: now, gone: false, old, noted: alive });
  return back;
}

// Any other request that changes the attempt: only from the tab that has it.
function check(a, req) {
  const tab = tabOf(req);
  if (!tab) return;
  const now = Date.now();
  const e = tabs.get(a.id);
  // (still gone if it said so: what a closing page sends last, like its leaving event, comes after that)
  if (e && e.tab === tab) { e.seen = now; return; }
  // nobody has it (a restart, or its tab closed): the first one asking does
  if (!e || e.gone) { tabs.set(a.id, { tab, seen: now, gone: false, old: e ? [e.tab, ...e.old].slice(0, OLD) : [], noted: false }); return; }
  // The tab it was taken from is still going: the teacher hears of it once, if the takeover didn't say so
  if (!e.noted && e.old[0] === tab) { e.noted = true; note(a, null); }
  throw new HttpError(409, 'other_tab');
}

// Sent by the tab that has the attempt (after check), not by a request without a tab id: for what only it
// may do (answers sent late, late.js).
function owns(a, req) {
  const tab = tabOf(req);
  const e = tab && tabs.get(a.id);
  return !!e && e.tab === tab;
}

// The page is going: its tab no longer has the attempt.
function release(a, req) {
  const tab = tabOf(req);
  const e = tab && tabs.get(a.id);
  if (e && e.tab === tab) e.gone = true;
}

// Signed in again on another computer (the teacher let them back in): that browser starts afresh.
const drop = (id) => tabs.delete(id);

// The page is going (closed or reloading, app/tabs.js): its tab gives the attempt up, so the page that
// opens next takes it without a note for the teacher. attemptOf: the attempt behind the request's cookie.
function routes(r, attemptOf) {
  r.post('/api/tab-gone', async (req, res) => {
    let a = null;
    try { a = attemptOf(req); } catch (e) { /* its teacher's key isn't in memory: nothing to give up */ }
    if (a) release(a, req);
    json(res, 200, { ok: true });
  });
}

setInterval(() => {
  const old = Date.now() - 13 * 3600 * 1000; // the attempt cookie lasts 12 hours
  for (const [id, e] of tabs) if (e.seen < old) tabs.delete(id);
}, 10 * 60 * 1000).unref();

module.exports = { claim, check, owns, release, drop, routes };
