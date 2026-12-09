// Real server API. Every student response is shaped the same whatever the integrity state:
// the server never tells the client about strikes or invalidation.
(function () {
  'use strict';
  const BQ = (window.BQ = window.BQ || {});

  // Safe Exam Browser's newer engine (SEB for iPad, newer Macs) can't add its Config Key header to
  // requests. It gives the page the hash for the page's own address instead ("security.configKey", ':'
  // until it's ready), and that address and hash go with every request (server: requireSeb).
  // The address can change after load (the app drops ?code=), so the first one goes along too.
  const firstPage = location.href;
  let seb = null;
  const sebReady = new Promise((done) => {
    const api = window.SafeExamBrowser && window.SafeExamBrowser.security;
    if (!api) return done();
    const take = () => {
      const k = api.configKey;
      if (typeof k === 'string' && /^[0-9a-f]{64}$/i.test(k)) seb = { page: location.href, first: firstPage, key: k };
    };
    take();
    if (seb || typeof api.updateKeys !== 'function') return done();
    let over = false;
    const finish = () => { if (!over) { over = true; take(); done(); } };
    try { api.updateKeys(finish); } catch (e) { finish(); }
    setTimeout(finish, 3000);
  });

  // This page load's own id: the newest tab to open the quiz has it, older ones are refused (server tabs.js)
  const tab = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  BQ.tab = tab;

  // The server's clock against this page's steady one (performance.now, which setting the computer's clock
  // doesn't move), from the last answer that said the time: halfway through its round trip. Answers and
  // typing carry their steady times, and the request this clock, so the server can tell what was typed before
  // time ran out when it arrives after (server: late.js).
  let sync = null;
  const steady = () => Math.round(performance.now());
  BQ.steady = steady;

  async function post(path, body, keepalive) {
    await sebReady;
    if (body && (body.changed || body.edits) && sync) body.clock = { s: sync.s, p: sync.p, n: steady() };
    const sent = performance.now();
    let res;
    try {
      res = await fetch(path, {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json', 'X-BQ-Tab': tab }, seb ? { 'X-BQ-SEB-Page': seb.page, 'X-BQ-SEB-First': seb.first, 'X-BQ-SEB-Key': seb.key } : {}),
        credentials: 'same-origin',
        body: JSON.stringify(body || {}),
        keepalive: !!keepalive,
      });
    } catch (e) {
      const err = new Error('network');
      err.code = 'network';
      throw err;
    }
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty body */ }
    const back = performance.now();
    // (off by up to half the round trip: a slow one is used only until a quick one comes)
    if (res.ok && data && Number.isFinite(data.now) && back - sent < (sync ? 2000 : 10000)) sync = { s: data.now, p: Math.round((sent + back) / 2) };
    if (!res.ok) {
      const err = new Error((data && data.error) || 'network');
      err.code = (data && data.error) || 'network';
      throw err;
    }
    return data;
  }

  BQ.api = {
    join: (code) => post('/api/join', { code }),
    // Typeahead: only names matching what the student typed come back, never the whole roster.
    findNames: (body) => post('/api/names', body),
    attempt: (body) => post('/api/attempt', body),
    scores: (body) => post('/api/scores', body), // released scores: the student's own
    correctionsScore: () => post('/api/corrections-score'), // corrections turned in: their score with what they earned back
    admitStatus: () => post('/api/admit-status'),
    ready: () => post('/api/ready'),
    start: (claim) => post('/api/start', claim ? { claim: true } : {}), // claim: this tab takes the quiz over
    event: (type, detail, idle) => post('/api/event', idle == null ? { type, detail } : { type, detail, idle: Math.round(idle) }, true),
    beat: (payload) => post('/api/beat', payload),
    run: (body) => post('/api/run', body),
    // keepalive lets a submit survive the page closing, but browsers cap keepalive bodies at 64 KB, in
    // bytes: a character of Chinese is 3 of them, an emoji 4. Over that the browser refuses the request.
    // changed: when each answer the server may not have changed, on the steady clock
    partDone: (part, answers, changed) => post('/api/part-done', { part, answers, changed }),
    submit: (answers, edits, late, changed) => { const body = { answers, edits: edits && edits.length ? edits : undefined, late: late && late.length ? late : undefined, changed }; return post('/api/submit', body, new TextEncoder().encode(JSON.stringify(body)).length < 60000); },
    resume: () => post('/api/resume'),
    // the page is going (pagehide): sent at once, without waiting on anything, so it leaves before the page does
    tabGone: () => { try { fetch('/api/tab-gone', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BQ-Tab': tab }, credentials: 'same-origin', body: '{}', keepalive: true }).catch(() => {}); } catch (e) { /* gone anyway */ } },
    practiceRetry: () => post('/api/practice-retry'),
    sebTab: (tag) => post('/api/seb-tab', { tag }),
    assetUrl: (p) => '/asset/' + String(p).split('/').map(encodeURIComponent).join('/') + (seb ? `?seb=${encodeURIComponent(seb.page)}&sebfirst=${encodeURIComponent(seb.first)}&sebkey=${seb.key}` : ''),
  };
})();
