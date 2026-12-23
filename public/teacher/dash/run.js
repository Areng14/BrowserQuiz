// One running quiz: its live table, and everything a teacher does from it.

import { dash } from './state.js';
import { actionsHead, api, ask, clock, EVENT_TIP, glyph, h, icon, iconButton, ICONS, LABEL, labeled, mmss, mount, plural, post, root, scoreText, sortHeads, sortRows, timeZone, tip } from './core.js';
import { copyText, noteRuns, runTab, sebButtons, setHash, shell } from './home.js';
import { CORR_TIP, LIVE_SORT, beforeAdmit, browserName, drawTrail, grading, integrityCell, moreMenu, noSignal, phone, progressCell, projector, scoresDialog, statusCell, strikesCell, tick, ticks, watchLink, whyInvalid } from './cells.js';
import { aiDialog, checkWhy } from './ai.js';
import { askEnd, endClock } from './endtime.js';
import { POINTS_TIP, badPoints, livePoints, showGrade } from './grade.js';
import { CLOSED_COLS, CORR_COLS, FLOW_NUMS, FLOW_SORT, absentCell, corrCells, pageFor, phase, tableFor, toGradeCell, track } from './flow.js';

// replace: in place of the page in the browser's history (an exam's page that's now its corrections')
async function showRun(runId, replace) {
  setHash('#run/' + encodeURIComponent(runId), replace);
  dash.menuOpen = false; // a menu left open on the page before went with it
  ++dash.navSeq;
  dash.selected = null;
  // the table's data, asked for now, alongside everything else the page waits on
  let first = api(`/api/t/runs/${runId}/live`);
  first.catch(() => {});
  // The join code: click it to show it big, for a projector
  const code = h('button', { class: 't-joincode', type: 'button', title: 'Show it big' });
  code.addEventListener('click', () => projector(code.textContent, title.textContent, lastRun && lastRun.joinUrl));
  const title = h('h1');
  const meta = h('p', { class: 't-muted' });
  const tbody = h('tbody');
  const detail = h('div');
  const toggle = h('button', { class: 'btn', type: 'button' });
  // Release scores, once an exam is closed: students see their own score with the join code and their PIN
  const releaseBtn = h('button', { class: 'btn', type: 'button', hidden: true });
  const releasedNote = h('span', { class: 't-released', text: ' Scores released.' });
  // a fire drill, a question for the whole class: every clock stops and the questions are hidden, at once
  const pauseBtn = iconButton(h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => act(`/api/t/runs/${runId}/pause`) }), 'pause', 'Pause quiz',
    "Every student's clock stops and the questions are hidden until you resume. Leaving the quiz while it's paused doesn't count.");
  const lockBtn = h('button', { class: 'btn', type: 'button' });
  const howTo = h('p', { class: 't-muted t-small' });
  const steps = h('div', { class: 't-steps-host' }); // Quiz, Grade, Scores (flow.js)
  // The join link: opening it joins with the code already in (the student app reads ?code=), to post in a
  // class's page or a chat. Not on localhost: students can't open that.
  let joinLink = '', copyReset = 0;
  const copyLink = labeled(h('button', { class: 'btn small', type: 'button', hidden: true }), 'copy', 'Copy join link');
  copyLink.addEventListener('click', async () => {
    if (!(await copyText(joinLink))) { ask.ask({ title: 'Copy this link', value: joinLink, copy: true, ok: 'Done' }); return; }
    labeled(copyLink, 'check', 'Copied');
    clearTimeout(copyReset);
    copyReset = setTimeout(() => labeled(copyLink, 'copy', 'Copy join link'), 2000);
  });
  // A stuck student can only leave Safe Exam Browser with this; it's also what locks an iPad.
  const quitPw = h('p', { class: 't-small', hidden: true });
  let sebParts = null; // Download .seb and Copy SEB link, made once the run says it has a file
  const failedBox = h('div');
  let lastDetail = '';
  let working = 0; // still working, as of the last refresh (the Close quiz dialog says how many)
  let cutOff = []; // attempts Close quiz turned in, now the quiz is open again (Let everyone back in)
  let backTo = 0; // where the list was scrolled when a student was opened below it
  let lastRun = null; // the run as of the last refresh (for Corrections)
  let waitingIds = [];
  let waitingFlagged = []; // waiting students whose sign-in needs a look (beforeAdmit)
  let waitingReading = 0; // and how many of them haven't agreed to the rules yet
  let begun = false; // anyone started yet (rows get their own Start only after)
  // only the students waiting when the checklist opens: anyone who joins while it's up waits for the next round
  const admitAll = h('button', { class: 'btn primary', type: 'button', text: 'Start quiz', onclick: () => {
    const ids = waitingIds.slice();
    beforeAdmit(runId, ids.length, null, async () => {
      await act(`/api/t/runs/${runId}/admit-all`, { ids });
      // the button turns off once nobody's waiting: keep keyboard focus in the table, not lost on the page
      const lost = !document.activeElement || document.activeElement === document.body || document.activeElement === admitAll;
      const first = tbody.querySelector('.t-rowhead .t-link');
      if (admitAll.disabled && lost && first) first.focus({ preventScroll: true });
    }, waitingFlagged.slice(), waitingReading);
  } });
  // Answers waiting for the teacher: graded one question at a time, across the class (showGrade)
  const gradeBtn = h('button', { class: 'btn primary', type: 'button', hidden: true, onclick: () => showGrade(gradeTarget) });
  let gradeTarget = runId; // this run, or from corrections, the quiz's own answers
  // corrections closed with the quiz's own answers to grade as well: those first (gradeBtn), the fixes beside
  const fixBtn = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => showGrade(runId) });
  // AI grading for the whole class is on the Grade page (grade.js); one student's, in their panel
  const aiMsg = h('p', { class: 't-small t-muted', role: 'status', hidden: true });
  let aiWaiting = 0;
  let turnedIn = false; // anyone has turned in: something to grade by question
  const aiDone = (text) => { if (text) { aiMsg.hidden = false; aiMsg.className = 't-small t-muted'; aiMsg.textContent = text; } lastDetail = ''; refresh(); };
  // How many are ready, working and so on, over the table while it's open. Read out when the counts change, not
  // on every 2-second refresh.
  const summary = h('p', { class: 't-muted t-run-count', 'aria-live': 'polite' });
  // a spreadsheet of the grades, its times in this computer's time zone
  const tz = timeZone() || (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })(); // Settings' time zone, or this browser's
  const exportLink = h('a', { class: 'btn', href: `/api/t/runs/${runId}/export.csv${tz ? '?tz=' + encodeURIComponent(tz) : ''}`, download: true, text: 'Download grades' });
  const classReport = h('a', { class: 'btn', href: `/teacher/report.html?run=${encodeURIComponent(runId)}`, target: '_blank', rel: 'noopener', text: 'Class report' });
  for (const a of [exportLink, classReport]) {
    a.style.display = 'inline-flex';
    a.style.alignItems = 'center';
    a.style.textDecoration = 'none';
  }

  // Release (or hide) an exam's scores: from its page, or its corrections'. Never had corrections: the dialog that
  // can start them with the release (cells.js scoresDialog). Otherwise asks first, saying who isn't graded yet.
  async function releaseScores(run) {
    const f = run.flow;
    if (f.released) { act(`/api/t/runs/${f.exam}/hide`); return; }
    if (!f.corr) { scoresDialog(runId, run, { done: refresh }); return; }
    const left = f.toGrade + (f.grading || 0) + f.corr.toGrade + (f.corr.grading || 0); // the teacher's, and code still grading
    const text = `Students see their total and which questions they got right when they join with this code.${left ? ` ${plural(left, 'answer')} still ${left === 1 ? 'needs' : 'need'} grading.` : ''}`;
    if (!(await ask.confirm({ title: 'Release scores?', text, ok: 'Release scores' }))) return;
    act(`/api/t/runs/${f.exam}/release`);
  }
  // Reopen the exam, e.g. for someone who missed it. After corrections or released scores, asks first.
  async function reopenQuiz(f) {
    // while corrections are open, they keep this code and the quiz gets its own until it closes (teacher/runs.js)
    const corrOpen = f.corr && f.corr.status === 'open';
    const said = [f.had ? 'Students who did corrections have seen what they got wrong.' : '', corrOpen ? 'It gets a new code while corrections are open.' : f.released ? 'Scores are hidden until you release them again.' : ''].filter(Boolean).join(' ');
    if (said && !(await ask.confirm({ title: 'Reopen the quiz?', text: said, ok: 'Reopen quiz' }))) return;
    act(`/api/t/runs/${f.exam}/open`);
  }
  // Corrections again, e.g. for a make-up: with the scores, as when they began (teacher/runs.js)
  const reopenCorrections = (f) => act(`/api/t/runs/${f.corr.id}/open`);
  // Regrade everyone: the exam's answers and its corrections', against the version of the quiz they took (a
  // fixed answer key in a newer version counts through Update past scores, when it's saved)
  const REGRADE = 'Every answer is graded again with the version of the quiz they took. Points you gave code are dropped if its tests now come out different.';
  async function regradeAll(f) {
    const got = await ask.confirm({ title: 'Regrade everyone?', text: REGRADE, ok: 'Regrade', check: { label: 'Keep points you gave by hand', checked: true } });
    if (!got) return;
    try { const r = await post(`/api/t/runs/${f.exam}/regrade`, { keepHand: got.checked }); aiDone(`Regrading ${plural(r.regraded, 'student')}.`); } catch (e) { alertBox(e.message); }
  }
  // What the less obvious actions do (shown on hover, beside the menu)
  const LET_IN = "For 10 minutes, the student can sign in again on any computer and continue with the same answers and clock.";
  const INVALIDATE = "Their score counts as 0. They can keep working and aren't told. Un-invalidate restores the score.";
  async function act(path, body) {
    try { await post(path, body); } catch (e) { alertBox(e.message); }
    return refresh();
  }
  // Column headers that sort the table (kept while the page is open, and across quizzes)
  const LIVE_COLS = ['Student', 'Status', 'Integrity', 'Strikes', 'Progress', 'Time left', 'Score'];
  const LIVE_NUMS = ['Strikes', 'Progress', 'Time left', 'Score'];
  const liveHead = h('tr', {});
  const LIVE_TIPS = {
    Status: "Ready means the student agreed to the rules and is waiting for you to start them. Check first means something about their sign-in looks off, written under it, so look before you start them. No signal means their computer stopped checking in. Idle means they haven't done anything for 2 minutes.",
    Integrity: "Invalidated means the student left the quiz or you invalidated it. Students aren't told.",
    Strikes: "The number of times the student left the quiz for another tab, window or app, and their total time away.",
    'To grade': "Answers graded by hand, and AI suggestions you haven't saved yet.",
    Fixed: "Questions they got more points on than in the quiz, out of the ones they lost points on.",
    'Earned back': "Points their fixed answers won back. The total adds them to the quiz score.",
    Progress: "Questions answered out of the total. The bar is green if they answered in the last 30 seconds, blue while they're reading, and gray after 2 minutes idle.",
  };
  // Score only when there can be one: an open exam keeps scores from the teacher's screen (teacher/common.js
  // sealed), so not until it's closed; practice once someone has turned in
  let showScore = false;
  // which columns: an open quiz's, a closed exam's, or corrections' (flow.js tableFor)
  let table = 'live';
  const liveCols = () => (table === 'corr' ? CORR_COLS : table === 'closed' ? CLOSED_COLS : showScore ? LIVE_COLS : LIVE_COLS.filter((c) => c !== 'Score'));
  const drawLiveHead = () => liveHead.replaceChildren(...sortHeads(liveCols(), [...LIVE_NUMS, ...FLOW_NUMS], dash.liveSort, (next) => {
    dash.liveSort = next;
    drawLiveHead();
    const b = liveHead.querySelector(`th:nth-child(${liveCols().indexOf((next || { by: '' }).by) + 1}) .t-sort`);
    (b || liveHead.querySelector('.t-sort')).focus();
    refresh();
  }, LIVE_TIPS), actionsHead());
  drawLiveHead();
  // Paused (the run's ⋯ menu): a bar across the top, how long it's been, and the way back
  const pausedFor = h('span', { class: 't-paused-for' });
  const resumeBtn = labeled(h('button', { class: 'btn primary', type: 'button', onclick: () => act(`/api/t/runs/${runId}/resume`) }), 'play', 'Resume quiz');
  // (not a live region: its clock ticks; the summary below says "3 paused")
  const pausedBar = h('div', { class: 't-paused', hidden: true },
    h('span', { class: 't-paused-what' }, glyph('pause', 18), h('span', { class: 't-paused-line' }, 'Quiz paused', pausedFor)), resumeBtn);
  function alertBox(msg) { detail.prepend(h('p', { class: 't-error', text: msg })); }
  // How much more time (for one student, or everyone still working): 5 minutes unless they say otherwise.
  // "10 min" counts as 10; anything else asks again, with what was typed still there.
  // check: a checkbox under the minutes ({ label, checked }); then it resolves to { mins, checked }
  async function askMinutes(title, check, hint) {
    let value = '5';
    let text = null;
    for (;;) {
      const got = await ask.ask({ title, text, label: 'Minutes', value, ok: 'Add time', check, hint });
      if (got == null) return null;
      const v = check ? got.value : got;
      const mins = Math.round(parseFloat(v));
      if (mins >= 1 && mins <= 120) return check ? { mins, checked: got.checked } : mins;
      if (check) check = { ...check, checked: got.checked };
      value = v;
      text = 'Add 1 to 120 minutes.';
    }
  }
  // Ends one student's quiz: their answers are turned in and they see "Your teacher ended your quiz".
  async function unInvalidate(id, name) {
    if (await ask.confirm({ title: `Un-invalidate ${name}?`, ok: 'Un-invalidate' })) act(`/api/t/attempts/${id}/restore`);
  }
  async function invalidate(id, name) {
    const note = await ask.ask({ title: `Invalidate ${name}?`, text: INVALIDATE, label: 'Reason (optional)', max: 300, ok: 'Invalidate', danger: true });
    if (note !== null) act(`/api/t/attempts/${id}/invalidate`, { note });
  }
  // A message to one student: it pops up on their screen at their next heartbeat.
  async function messageStudent(id, name) {
    const text = await ask.ask({ title: `Message ${name}`, label: 'Message', max: 500, lines: 4, ok: 'Send' });
    if (text == null || !text.trim()) return;
    try { await post(`/api/t/attempts/${id}/message`, { text }); } catch (e) { alertBox(e.message); return; }
    showToast(id, 'sent', `Sent to ${name}`, text.trim());
  }
  // One student's PIN, for a student who forgot theirs; only once the teacher asks (a projector).
  async function showPin(s) {
    let r;
    try { r = await api(`/api/t/runs/${runId}/pin/${encodeURIComponent(s.rosterId)}`); } catch (e) { if (e.message !== 'login') ask.notice({ title: "Couldn't show the PIN", text: e.message }); return; }
    if (r.pin == null) ask.notice({ title: `${s.name}'s PIN`, text: "This PIN wasn't kept (it was added before PINs were), so it can't be shown." });
    else ask.notice({ title: `${s.name}'s PIN`, big: r.pin });
  }
  async function resetAttempt(id, name, before) {
    if (!(await ask.confirm({ title: `Kick ${name}?`, text: 'Whoever is signed in as them is signed out and their answers are deleted, so the right student can sign in. Crashed computer? Use Let back in instead.', ok: 'Kick', danger: true }))) return;
    if (before) before();
    act(`/api/t/attempts/${id}/reset`);
  }
  // What closing does to whoever is still going
  const closing = (corr) => (!working ? 'Nobody is working right now.'
    : `${plural(working, 'student')} still ${corr ? 'fixing answers' : 'working'} ${working === 1 ? 'gets' : 'get'} turned in.`);
  // Closed by mistake, then reopened: everyone Close quiz turned in goes on, as each row's Let back in does
  async function letAllIn() {
    const ids = cutOff.slice();
    if (!(await ask.confirm({ title: `Let ${plural(ids.length, 'student')} back in?`, text: 'Closing the quiz turned them in. They continue with the time they had left.', ok: 'Let back in' }))) return;
    try { for (const id of ids) await post(`/api/t/attempts/${id}/let-in`); } catch (e) { alertBox(e.message); }
    refresh();
  }
  // Why it was invalidated: what they did, or the reason the teacher typed (in their activity)
  function invalidLine(d) {
    const by = d.reason === 'teacher';
    const typed = by ? (d.events.filter((e) => e.type === 'invalidate').sort((x, y) => y.t - x.t)[0] || {}).detail : '';
    const why = by ? typed : whyInvalid(d.reason).toLowerCase();
    return `Invalidated${by ? ' by you' : ''} at ${endClock(d.invalidatedAt)}${why ? `: ${why}` : ''}`;
  }
  async function endQuiz(id, name) {
    if (!(await ask.confirm({ title: `End ${name}'s quiz?`, text: "Their answers are turned in and they can't continue.", ok: 'End quiz', danger: true }))) return;
    lastDetail = '';
    act(`/api/t/attempts/${id}/end`);
  }

  // false: the run isn't there (deleted, here or in another tab, or an old link), and the page says so
  async function refresh() {
    let data;
    try { const pre = first; first = null; data = await (pre || api(`/api/t/runs/${runId}/live`)); } catch (e) {
      if (!['not_found', 'bad_request'].includes(e.code) || !tbody.isConnected) return true;
      mount(shell('recent', h('section', { class: 't-section' }, h('p', { class: 't-error', text: e.message }))));
      return false;
    }
    const run = data.run;
    // an exam with corrections: its page is theirs, on the same code (flow.js)
    // (in place of it in the history, so Back doesn't land on the exam and come straight back)
    if (pageFor(run) !== runId) { if (tbody.isConnected) showRun(pageFor(run), true); return false; }
    lastRun = run;
    const scores = run.status !== 'open' || (run.practice && data.students.some((x) => x.attempt && x.attempt.status === 'submitted'));
    const nextTable = tableFor(run);
    if (scores !== showScore || nextTable !== table) { showScore = scores; table = nextTable; drawLiveHead(); }
    const ph = run.flow ? phase(run.flow) : -1;
    const tr = run.flow ? track(run.flow, run.joinUrl ? run.joinUrl.replace(/^https?:\/\//, '') : '') : null;
    if ((tr ? tr.outerHTML : '') !== steps.innerHTML) steps.replaceChildren(tr || ''); // redrawn only when it changes
    // paused: the bar, and every row still working says so
    const paused = run.status === 'open' && run.pausedMs != null;
    if (pausedBar.hidden === paused) {
      pausedBar.hidden = !paused;
      // focus follows: from Pause to Resume, and back
      if (paused && document.activeElement === pauseBtn) requestAnimationFrame(() => resumeBtn.focus({ preventScroll: true }));
      if (!paused && document.activeElement === resumeBtn) requestAnimationFrame(() => pauseBtn.focus({ preventScroll: true }));
    }
    if (paused) { pausedFor.dataset.tick = 'since'; pausedFor.dataset.at = String(Date.now() - run.pausedMs); pausedFor.textContent = mmss(run.pausedMs); } else delete pausedFor.dataset.tick;
    for (const x of data.students) if (x.attempt && x.attempt.status === 'active') x.attempt.paused = paused;
    // closed before they started: they didn't take it, like a classmate who never joined
    if (run.status !== 'open') for (const x of data.students) if (x.attempt && ['waiting', 'admitted'].includes(x.attempt.status)) x.attempt.never = true;
    notice(data.students);
    // on the row: Announce while it's open
    msgBtn.hidden = run.status !== 'open';
    code.textContent = run.code;
    document.title = `${run.code} - ${run.title} - BrowserQuiz`;
    const count = (f) => data.students.filter((x) => x.attempt && f(x.attempt)).length;
    const here = (st, f = () => true) => count((a) => a.status === st && !a.never && !noSignal(a) && f(a));
    working = count((a) => a.status === 'active');
    cutOff = data.students.filter((x) => x.attempt && x.attempt.cutOff).map((x) => x.attempt.id);
    // in corrections, only those with something to fix are expected
    const missing = run.status !== 'open' ? 0 : data.students.filter((x) => !x.attempt && (!run.corrections || (x.corrections && x.corrections.of))).length;
    const counts = [[here('waiting', (a) => a.ready), 'ready'], [here('waiting', (a) => !a.ready), 'reading the rules'], [here('admitted'), 'starting'], [here('active'), paused ? 'paused' : 'working'], [count(noSignal), 'no signal'],
      [here('submitted'), 'turned in'], [count((a) => a.integrity === 'invalidated'), 'invalidated']].filter(([n]) => n);
    const said = counts.length ? [...counts, ...(missing ? [[missing, 'not joined']] : [])].map(([n, w]) => `${n} ${w}`.replace(/ /g, '\u00a0')).join(', ') : run.status === 'open' ? 'Nobody has joined yet' : '';
    if (summary.textContent !== said) summary.textContent = said;
    summary.classList.toggle('sr-only', run.status !== 'open');
    waitingIds = data.students.filter((x) => x.attempt && x.attempt.status === 'waiting').map((x) => x.attempt.id);
    waitingFlagged = data.students.filter((x) => x.attempt && x.attempt.status === 'waiting' && x.attempt.checks).map((x) => ({ name: x.name, checks: x.attempt.checks }));
    waitingReading = data.students.filter((x) => x.attempt && x.attempt.status === 'waiting' && !x.attempt.ready).length;
    // stays in its place, off while nobody's waiting, so the bar doesn't shift; gone once the quiz is closed,
    // and in practice (and corrections), where students go straight in and nobody ever waits
    admitAll.hidden = run.status !== 'open' || run.practice;
    admitAll.disabled = !waitingIds.length;
    // before anyone's started it starts the quiz; after, it starts the students who came late, and each
    // late student's row has its own Start
    begun = count((a) => a.status === 'admitted' || a.status === 'active' || a.status === 'submitted') > 0;
    labeled(admitAll, 'play', begun ? 'Start everyone waiting' : 'Start quiz');
    // Grade: shown while there's something waiting for the teacher
    aiWaiting = data.students.reduce((n, x) => n + (x.attempt && x.attempt.status === 'submitted' ? x.attempt.review || 0 : 0), 0);
    turnedIn = data.students.some((x) => x.attempt && x.attempt.status === 'submitted');
    // corrections with the quiz's own answers still to grade: those come first, as the steps say (flow.js)
    const quizLeft = run.corrections && run.flow && [3, 4, 5].includes(ph) ? run.flow.toGrade : 0;
    const fixes = `Grade ${aiWaiting} ${aiWaiting === 1 ? 'fix' : 'fixes'}`;
    gradeTarget = quizLeft ? run.flow.exam : runId;
    gradeBtn.hidden = !aiWaiting && !quizLeft;
    labeled(gradeBtn, 'check', quizLeft ? `Grade ${plural(quizLeft, 'answer')}` : run.corrections ? fixes : `Grade ${plural(aiWaiting, 'answer')}`);
    fixBtn.hidden = !(quizLeft && aiWaiting);
    if (!fixBtn.hidden) labeled(fixBtn, 'check', fixes);
    const job = data.ai && data.ai.job;
    if (job && !job.running) {
      aiMsg.hidden = false;
      aiMsg.className = job.failed ? 't-small t-error' : 't-small t-muted';
      aiMsg.textContent = `AI graded ${plural(job.graded, 'answer')}${job.failed ? `; ${job.failed} didn't work: ${job.errors.join(' ')}` : '.'}`;
    }
    // This run's place in the Open tab.
    if (dash.openRuns && (run.status === 'open') !== dash.openRuns.some((r) => r.id === runId)) {
      api('/api/t/overview').then((o) => {
        noteRuns(o.runs);
        const nav = root.querySelector('.t-side');
        if (nav && root.contains(tbody)) nav.replaceWith(shell(runTab(runId)).querySelector('.t-side'));
      }).catch(() => {});
    }
    title.textContent = run.title;
    code.setAttribute('aria-label', `Join code ${run.code}. Show it big`);
    // with steps (flow.js), open or closed is theirs to say
    const says = [run.flow ? '' : run.status === 'open' ? 'Open' : 'Closed', run.practice && !run.corrections ? 'practice' : '', run.status === 'open' && run.ipLock ? 'only your network' : '', run.status === 'open' && run.seb ? 'Safe Exam Browser only' : ''].filter(Boolean); // the lock and SEB are for taking it, not for released scores
    const how = says.length ? ` ${says[0][0].toUpperCase()}${says.join(', ').slice(1)}.` : '';
    meta.textContent = `${run.roster}. ` + (run.corrections
      // each student has their own questions and no clock, so just what it's worth
      ? `Fixed answers earn back ${Math.round(run.corrections.earnBack * 100)}%.${run.flow ? '' : ` Corrections, ${run.status === 'open' ? 'open' : 'closed'}.`}`
      : `${plural(run.questions, 'question')}${run.timedParts ? ` in ${run.timedParts} parts` : ''}${run.timeLimitMin && !(run.status === 'open' && run.endAt && !run.timedParts) ? `, ${plural(run.timeLimitMin, 'minute')}` : ''}${run.status === 'open' && run.endAt ? `, ${Date.now() >= run.endAt ? 'ended' : 'ends'} at ${endClock(run.endAt)}` : ''}.${how}`);
    const released = run.flow ? run.flow.released : run.released;
    // where students go: on localhost, this computer's network address (server: joinOrigin)
    const joinAt = run.joinUrl || "this computer's network address, not localhost";
    // Closed: the code only shows released scores, in any browser (student.js /api/join), else nothing
    // with steps, the Scores step says where (flow.js track), so nothing above it moves
    howTo.textContent = run.status !== 'open' ? (released && !run.flow ? `Scores at ${joinAt}` : '')
      : run.sebFile ? `Join at ${joinAt}, which opens Safe Exam Browser` : `Join at ${joinAt}`;
    howTo.hidden = !howTo.textContent;
    joinLink = run.joinUrl ? `${run.joinUrl}/?code=${encodeURIComponent(run.code)}` : '';
    copyLink.hidden = !joinLink || run.status !== 'open';
    quitPw.hidden = !run.sebQuit || run.released; // kept after it closes, for a laptop stuck in SEB, until scores are out
    if (run.sebQuit && !quitPw.childNodes.length) quitPw.append('SEB quit password: ', h('code', { class: 't-temp t-reveal', tabindex: '0', title: 'Hover to show', text: run.sebQuit }));
    if (run.sebFile && !sebParts) sebParts = sebButtons(run.code, run.joinUrl);
    const what = run.corrections ? 'corrections' : 'quiz';
    labeled(toggle, run.status === 'open' ? 'stop' : 'reopen', run.status === 'open' ? `Close ${what}` : `Reopen ${what}`);
    toggle.classList.toggle('outline-danger', run.status === 'open'); // closing turns everyone in: red, like its confirm
    const hadFocus = document.activeElement === toggle;
    toggle.hidden = run.status !== 'open' && !!run.flow; // with steps, Reopen is under ⋯: the next step is what's on the row
    pauseBtn.hidden = run.status !== 'open' || run.pausedMs != null;
    toggle.onclick = async () => {
      if (run.status === 'open' && !(await ask.confirm({ title: `Close the ${what}?`, text: closing(!!run.corrections), ok: `Close ${what}`, danger: true }))) return;
      act(`/api/t/runs/${runId}/${run.status === 'open' ? 'close' : 'open'}`);
    };
    // Release scores: the exam's, also from its corrections' page (a student's score then counts what they earned
    // back). The next step once graded; Hide scores after, beside Reopen. Corrections open: Close corrections is
    // the row's, and Hide scores waits under ⋯.
    releaseBtn.hidden = ![2, 4, 5].includes(ph) && !(ph === 3 && !released);
    if (!releaseBtn.hidden) {
      labeled(releaseBtn, released ? 'eye-off' : 'eye', released ? 'Hide scores' : 'Release scores');
      releaseBtn.classList.toggle('primary', !released && gradeBtn.hidden);
      releaseBtn.onclick = () => releaseScores(run);
    }
    // Close quiz just went (closed, with steps): keyboard focus goes on to the next step's button, not lost
    if (hadFocus && toggle.hidden) ([gradeBtn, fixBtn, releaseBtn].find((b) => !b.hidden) || runMenu[0]).focus({ preventScroll: true });
    if (run.released && !run.flow && run.status !== 'open') meta.append(releasedNote);
    lockBtn.textContent = run.ipLock ? 'Network lock: on' : 'Network lock: off';
    lockBtn.dataset.tip = run.ipLock ? "Only students on your network, or on a network a student has already used in this quiz, can join."
      : "Students can join from any network. Turning the lock on limits joining to your network and the networks students have already used in this quiz.";
    lockBtn.onclick = () => act(`/api/t/runs/${runId}/${run.ipLock ? 'unlock' : 'lock'}`);
    // on a corrections page, the exam's too (its own page is this one): Retry now does both
    const examFailed = new Set((run.flow && run.flow.failed) || []);
    const failed = data.students.filter((x) => (x.attempt && x.attempt.failed) || examFailed.has(x.rosterId)).length;
    failedBox.replaceChildren(failed ? h('p', { class: 't-error' }, `Code grading failed for ${plural(failed, 'student')}. `,
      h('button', { class: 'btn small', type: 'button', text: 'Retry now', onclick: () => act(`/api/t/runs/${run.flow ? run.flow.exam : runId}/regrade-failed`) })) : '');
    const order = (s) => (s.attempt && !s.attempt.never ? (s.attempt.integrity === 'invalidated' || s.attempt.leftAgain ? 0 : s.attempt.status === 'waiting' ? 1 : 2) : 3);
    // the teacher's sort (a column header); it opens on Status: flagged first, then waiting, then everyone else
    const rows = sortRows(data.students.slice().sort((x, y) => order(x) - order(y) || x.name.localeCompare(y.name)), dash.liveSort, Object.assign({}, LIVE_SORT, FLOW_SORT), (s) => s.name);
    const focusKey = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    // not while a menu is open, or a row's tip is being read (a redraw would take it away)
    const reading = !!tbody.querySelector('.t-tip-host:hover, .t-tip-host:focus-within');
    if (!dash.menuOpen && !reading) tbody.replaceChildren(...rows.map((s) => {
      const a = s.attempt;
      const actions = h('td', { class: 't-actions' });
      const btn = (text, key, onclick, extra) => h('button', Object.assign({ class: 'btn small', type: 'button', text, onclick, 'data-key': `${a.id}:${key}`, 'aria-label': `${text} ${s.name}` }, extra || {}));
      // In the row: what needs deciding now. The rest is under ⋯.
      const more = [];
      const bad = a && a.integrity === 'invalidated';
      // late and flagged: they wait for the teacher (the rest go straight in once it's begun: student.js /api/ready)
      if (a && a.status === 'waiting' && begun && a.checks) actions.append(btn('Start', 'admit', () => beforeAdmit(runId, 1, s.name, () => act(`/api/t/attempts/${a.id}/admit`), a.checks ? [{ name: s.name, checks: a.checks }] : [], a.ready ? 0 : 1), { class: 'btn small primary' }));
      // no room for a second button beside the pinned ⋯ without covering Time left: it goes under ⋯
      const tight = window.matchMedia('(min-width: 1101px) and (max-width: 1335px)').matches;
      if (bad && tight && a.status === 'active') more.push({ text: 'Un-invalidate', onclick: () => unInvalidate(a.id, s.name) });
      else if (bad) actions.append(btn('Un-invalidate', 'restore', () => unInvalidate(a.id, s.name)));
      // Flagged and still working: ending their quiz is one click away (never automatic, so a stray
      // popup doesn't end anyone's quiz without the teacher looking).
      if (bad && a.status === 'active') actions.append(btn('End quiz', 'end', () => endQuiz(a.id, s.name), { class: 'btn small outline-danger' }));
      // Practice and corrections aren't monitored: no watching, network pins or invalidating there.
      const sec = !(lastRun && lastRun.practice);
      // Their screen, live, in a new tab (watch.html).
      if (sec && a && a.status === 'active') (bad || (tight && a.letIn) ? more.push(watchLink(a.id, s.name)) : actions.append(watchLink(a.id, s.name)));
      if (a && a.status === 'active' && a.deadline) more.push({ text: 'Add time', onclick: () => addTimeFor(s.name, a.id) });
      if (a && a.status !== 'submitted') more.push({ text: 'Message', onclick: () => messageStudent(a.id, s.name) });
      if (sec && a && a.cutOff) actions.append(btn('Let back in', 'let-in', () => act(`/api/t/attempts/${a.id}/let-in`)));
      if (sec && a && (a.status === 'active' || a.status === 'admitted') && !a.letIn) more.push({ text: 'Let back in', tip: LET_IN, onclick: () => act(`/api/t/attempts/${a.id}/let-in`) });
      if (a && (a.status === 'active' || a.status === 'admitted') && a.letIn) actions.append(h('span', { class: 't-muted t-small', text: 'Can sign in again' }));
      if (a) more.push({ text: 'Kick', danger: true, onclick: () => resetAttempt(a.id, s.name) });
      if (s.wrongIds) {
        const clear = () => act(`/api/t/runs/${runId}/clear-pins`, { studentId: s.rosterId });
        if (a) more.push({ text: 'Clear wrong PINs', onclick: clear });
        else actions.append(h('button', { class: 'btn small', type: 'button', text: 'Clear wrong PINs', onclick: clear, 'data-key': `${s.rosterId}:pins`, 'aria-label': `Clear wrong PINs for ${s.name}` }));
      }
      more.push({ text: 'Show PIN', onclick: () => showPin(s) });
      if (more.length) actions.append(...moreMenu(`More for ${s.name}`, `${a ? a.id : s.rosterId}:more`, more, () => refresh()));
      // On a phone a row shows only what needs doing now (Admit, End quiz); the rest is one tap away, on the student.
      for (const b of actions.children) if (!/:(admit|end|pins)$/.test(b.dataset.key || '')) b.classList.add('t-row-extra');
      if (![...actions.children].some((b) => !b.classList.contains('t-row-extra'))) actions.classList.add('t-only-extra');
      let score = '';
      if (a && a.score != null) {
        score = scoreText(a.score, a.max);
        if (a.pending) score += ' (grading)';
        else if (a.failed) score += ' (grading failed)';
        else if (a.review) score += ' so far'; // answers still to grade
        if (a.corrections && table !== 'corr') score += `, total ${a.corrections.final} / ${a.corrections.max}`; // exam, plus what corrections earned back
      }
      const open = () => { backTo = window.scrollY; dash.selected = a.id; lastDetail = ''; showDetail(a.id); refresh(); };
      return h('tr', { class: a && dash.selected === a.id ? 'sel' : null, onclick: a ? (e) => { if (!e.target.closest('a, button, input') && phone()) open(); } : null },
        h('td', { role: 'rowheader', class: 't-rowhead t-name' }, a ? h('button', { class: 't-link', type: 'button', text: s.name, title: s.name, 'data-key': `${a.id}:name`, 'aria-expanded': String(dash.selected === a.id), onclick: open }) : h('span', { title: s.name, text: s.name })),
        a || table === 'live' ? statusCell(s) : absentCell(s, table),
        ...(table === 'corr' ? corrCells(s) : [integrityCell(a), strikesCell(a)]),
        table === 'live' ? progressCell(a) : null,
        // extra time (the class's settings) shows next to the clock, and on it in words for screen readers
        table === 'live' ? h('td', { class: 'num', 'data-label': 'Time left', title: s.timeX && !(a && a.status === 'submitted') ? `${s.timeX}× time` : null },
          h('span', Object.assign({ text: a && a.timeLeft != null ? mmss(a.timeLeft) : '' }, a && a.timeLeft != null && a.status === 'active' && !a.paused ? ticks('left', a.timeLeft) : {})),
          s.timeX && !(a && a.status === 'submitted') ? h('span', { class: 't-muted t-xtime', text: ` ${s.timeX}×`, 'aria-label': `, ${s.timeX} times the time` }) : null) : null,
        table === 'closed' ? toGradeCell(a) : null,
        table !== 'corr' && showScore ? h('td', { class: 'num' + (a && (a.failed || a.review) ? ' st-waiting' : ''), 'data-label': 'Score', text: score }) : null,
        actions);
    }));
    // Keep keyboard focus on the same button after the redraw, without scrolling the page back to it. If
    // that button is gone (say, Admit after admitting), go to the next Admit, or to the student's name.
    if (focusKey && !dash.menuOpen) {
      const [fid, what] = focusKey.split(':');
      const again = tbody.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)
        || (what === 'admit' && (tbody.querySelector('[data-key$=":admit"]') || (admitAll.isConnected && admitAll)))
        || tbody.querySelector(`[data-key="${CSS.escape(fid)}:name"]`);
      if (again) again.focus({ preventScroll: true });
    }
    if (dash.selected && !dash.menuOpen) showDetail(dash.selected, true);
  }

  async function showDetail(id, quiet) {
    let d;
    try { d = await api(`/api/t/attempts/${id}`); } catch (e) { return; }
    if (dash.selected !== id) return;
    // The poll re-renders every 2s: don't wipe what the teacher is typing, selecting, reading or has open.
    const snapshot = JSON.stringify(Object.assign({}, d, { timeLeft: null, awayMs: null, awayMax: null })); // clocks that tick: not a reason to redraw
    const typing = detail.contains(document.activeElement) && document.activeElement.matches('input, textarea, select');
    if (quiet && (snapshot === lastDetail || typing || dash.menuOpen || String(window.getSelection() || '') !== '')) return;
    lastDetail = snapshot;
    const keep = detail.contains(document.activeElement) && document.activeElement.dataset ? document.activeElement.dataset.key : null;
    const dk = (key) => ({ 'data-key': `detail:${key}` });
    // an entry's name, and what it means when the name doesn't say: the newest of each kind is a tab stop
    const tabbed = new Set();
    const eventName = (e) => {
      if (!EVENT_TIP[e.type]) return h('b', { text: LABEL[e.type] || e.type });
      const b = h('b', { class: 't-term', text: LABEL[e.type] || e.type });
      if (!tabbed.has(e.type)) { tabbed.add(e.type); b.tabIndex = 0; }
      return tip(h('span', { class: 't-event-name' }, b), b, EVENT_TIP[e.type]);
    };
    const canvas = h('canvas', { class: 't-trail', width: 640, height: 360, 'aria-label': 'Mouse trail' });
    // Each question as it looked in the quiz, with this student's answer and the correct one,
    // plus what only the teacher sees: grading state, hidden test results, and the grading controls.
    const sharedSeen = new Set();
    // an exam still open: proctoring only, the answers come with the results
    const answers = d.sealed ? h('p', { class: 't-muted', text: 'Answers show once the quiz is closed.' }) : h('div', { class: 't-answers r-view' }, d.report.questions.map((rq, i) => {
      const x = d.answers[i];
      const sec = window.BQReport.question(d.quiz, rq, i, { teacher: true, sharedSeen, attemptId: id });
      const notes = [];
      if (x.state === 'pending') notes.push('Grading…');
      if (x.state === 'failed') notes.push(`Grading failed (${(x.code && x.code.message) || 'runner offline'})`);
      const sg = x.review && x.ai && x.ai.suggest; // the AI's grade, waiting for the teacher's Save
      if (sg) notes.push('Graded by AI. Save to count it');
      else if (x.ai && !x.ai.changed) notes.push('Graded by AI');
      else if (x.ai) notes.push('Graded by AI, then changed by you');
      else if (x.override) notes.push('Points set by you');
      if (notes.length) sec.append(h('p', { class: 't-small t-muted t-q-note', text: notes.join('. ') + '.' }));
      // The AI's reasons, to check before trusting the grade.
      // With a rubric, its reasons sit on each item below; the box only holds a note, if there is one.
      if (x.ai && (!x.ai.items || x.ai.note)) {
        sec.append(h('div', { class: 't-ai' }, x.ai.items
          ? h('p', {}, h('b', { text: 'AI: ' }), x.ai.note)
          : [h('p', {}, h('b', { text: sg ? `AI gave ${sg.points} / ${x.max} points. ` : x.ai.changed || x.points == null ? 'AI: ' : `AI gave ${x.points} / ${x.max} points. ` }), x.ai.why || ''),
            x.ai.note ? h('p', { class: 't-muted', text: x.ai.note }) : null]));
      }
      if (d.status === 'submitted') sec.append(gradeControls(id, x));
      return sec;
    }));
    const closeDetail = () => {
      dash.selected = null;
      detail.replaceChildren();
      detail.parentElement.classList.remove('t-grading');
      document.documentElement.classList.remove('t-sheet-open');
      detail.removeAttribute('role');
      detail.removeAttribute('aria-modal');
      refresh().then(() => {
        const n = tbody.querySelector(`[data-key="${CSS.escape(id)}:name"]`);
        if (n) n.focus({ preventScroll: true });
        // the student opened below the list: back to where the teacher was in it
        if (!phone() && !grading()) window.scrollTo(0, backTo);
        if (n) n.scrollIntoView({ block: 'nearest' }); // their row may have moved meanwhile
      });
    };
    detail.onkeydown = (e) => { if (e.key === 'Escape' && document.documentElement.classList.contains('t-sheet-open')) closeDetail(); };
    detail.replaceChildren(h('section', { class: d.status === 'submitted' ? 't-detail t-done' : 't-detail' },
      h('div', { class: 't-row t-detail-head' },
        h('h2', { style: 'flex:1', tabindex: '-1', class: 't-detail-name', id: 't-detail-name', text: d.name }),
        h('button', Object.assign({ class: 'btn small', type: 'button', text: 'Close', onclick: closeDetail }, dk('close')))),
      // what's for now in the row; the rest under ⋯
      h('div', { class: 't-row t-detail-acts' },
        d.status === 'active' && !(lastRun && lastRun.practice) ? watchLink(id, d.name) : null,
        d.integrity === 'invalidated' ? h('button', Object.assign({ class: 'btn small', type: 'button', text: 'Un-invalidate', onclick: () => unInvalidate(id, d.name) }, dk('restore'))) : null,
        d.status === 'active' ? h('button', Object.assign({ class: 'btn small outline-danger', type: 'button', text: 'End quiz', onclick: () => endQuiz(id, d.name) }, dk('end'))) : null,
        d.status === 'active' && d.deadline ? h('span', Object.assign({ class: 't-muted t-small', text: `${mmss(d.timeLeft || 0)} left` }, d.paused ? {} : ticks('left-label', d.timeLeft || 0))) : null,
        d.timeX ? h('span', { class: 't-muted t-small', text: `${d.timeX}× time` }) : null,
        d.status === 'submitted' && !d.sealed ? h('a', { class: 'btn small', href: `/teacher/report.html?attempt=${encodeURIComponent(id)}`, target: '_blank', rel: 'noopener', text: 'Report', style: 'display:inline-flex;align-items:center;text-decoration:none' }) : null,
        d.status === 'submitted' && d.totals && d.totals.review ? h('button', Object.assign({ class: 'btn small', type: 'button', text: 'Grade with AI', title: 'Send the answers waiting for you to an AI. Names and IDs stay here.',
          onclick: () => aiDialog(runId, id, aiDone) }, dk('ai'))) : null,
        moreMenu(`More for ${d.name}`, 'detail:more', [
          d.status === 'active' && d.deadline ? { text: 'Add time', onclick: async () => { if (await addTimeFor(d.name, id)) lastDetail = ''; } } : null,
          d.status !== 'submitted' ? { text: 'Message', onclick: () => messageStudent(id, d.name) } : null,
          d.integrity !== 'invalidated' && !(lastRun && lastRun.practice) ? { text: 'Invalidate', tip: INVALIDATE, onclick: () => invalidate(id, d.name) } : null,
          d.status === 'submitted' && !d.sealed ? { text: 'Regrade', tip: "Grades their answers again. Points you gave by hand stay, except on code whose tests now come out different.", onclick: () => act(`/api/t/attempts/${id}/regrade`) } : null,
          (d.status === 'active' || d.status === 'admitted' || d.cutOff) && !(lastRun && lastRun.practice) ? { text: 'Let back in', tip: LET_IN, onclick: () => act(`/api/t/attempts/${id}/let-in`) } : null,
          { text: 'Kick', danger: true, onclick: () => resetAttempt(id, d.name, closeDetail) },
        ], () => refresh())),
      d.integrity === 'invalidated' ? h('p', { class: 'st-bad', text: invalidLine(d) }) : null,
      d.strikes ? h('p', { class: 't-small t-away', text: `Left ${d.strikes === 1 ? 'once' : d.strikes + ' times'}. Away ${mmss(d.awayMs)} in all${d.strikes > 1 ? `, ${mmss(d.awayMax)} at the longest` : ''}.` }) : null,
      h('div', { class: 't-detail-grid' },
        h('div', { class: 't-section' }, h('h3', { text: 'Activity' }),
          h('ul', { class: 't-events' }, d.events.map((e) => h('li', { class: e.severity }, h('time', { text: clock(e.t) }), h('span', {}, eventName(e), e.detail ? h('span', { class: 't-muted', text: ` ${e.detail}` }) : null))))),
        h('div', { class: 't-section' }, h('h3', { text: 'Mouse trail' }), canvas,
          d.userAgent ? h('p', { class: 't-muted t-small', title: d.userAgent, text: browserName(d.userAgent) }) : null)),
      h('div', { class: 't-section' }, h('h3', { text: d.sealed ? 'Answers' : d.totals ? `Answers: ${scoreText(d.totals.score, d.totals.max)}${d.totals.pending ? ', code still grading' : d.totals.failed ? ', grading failed' : d.totals.review ? ' so far' : ''}` : 'Answers so far' }), answers)));
    drawTrail(canvas, d.mouse);
    if (!d.sealed) window.BQReport.highlight(answers);
    if (keep) { const again = detail.querySelector(`[data-key="${CSS.escape(keep)}"]`); if (again) again.focus({ preventScroll: true }); }
    if (!quiet) {
      // A phone: the student's page covers the list, and closing it is back where they were.
      const sheet = phone();
      document.documentElement.classList.toggle('t-sheet-open', sheet);
      if (sheet) { detail.setAttribute('role', 'dialog'); detail.setAttribute('aria-modal', 'true'); } else { detail.removeAttribute('role'); detail.removeAttribute('aria-modal'); }
      // Side by side (grading mode, on wide screens) it's already in view; otherwise it's below the list.
      const grid = detail.parentElement;
      grid.classList.add('t-grading');
      if (!sheet && !grading()) detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Side by side: scroll just far enough that the student's side fills the screen (never back up,
      // so a student picked further down the list stays in view).
      const gap = grid.getBoundingClientRect().top - 16;
      if (!sheet && grading() && gap > 0) window.scrollBy({ top: gap, behavior: 'smooth' });
      detail.querySelector('.t-detail-name').focus({ preventScroll: true });
    }
  }

  // Rubric checkboxes and a points override for one answer.
  function gradeControls(id, x) {
    const sg = x.review && x.ai && x.ai.suggest; // filled in from the AI, for the teacher to check and save
    const boxes = x.rubric.map((r) => {
      const cb = h('input', { type: 'checkbox', id: `rb-${x.id}-${r.id}`, checked: sg && sg.override == null ? !!sg.rubric[r.id] : r.checked });
      return { r, cb, el: h('label', { class: 't-check', for: cb.id }, cb, h('span', { text: `${r.text} (${plural(r.points, 'point')})` }),
        r.auto ? h('span', { class: 't-auto', text: 'Auto', title: 'Checked by the server. Change it and press Save to grade it yourself.' }) : null,
        x.ai && x.ai.items && x.ai.items[r.id] ? h('span', { class: 't-ai-why' }, h('b', { text: 'AI: ' }), x.ai.items[r.id].why) : null) };
    });
    const over = h('input', { class: 'input t-points', type: 'number', min: '0', max: String(x.max), step: '0.5', id: `ov-${x.id}`, value: x.overridePoints != null ? String(x.overridePoints) : sg && sg.override != null ? String(sg.override) : '' });
    if (boxes.length) livePoints(over, boxes, x); else over.placeholder = 'auto';
    const msg = h('span', { class: 't-small t-muted', role: 'status', id: `msg-${x.id}` });
    const save = h('button', { class: 'btn small', type: 'button', text: 'Save' });
    const wrong = (text) => { msg.className = `t-small ${text ? 't-error' : 't-muted'}`; msg.textContent = text; };
    over.addEventListener('input', () => { if (over.hasAttribute('aria-invalid')) { badPoints(over, msg, false); wrong(''); } });
    save.addEventListener('click', async () => {
      save.disabled = true; wrong('');
      const rubric = Object.fromEntries(boxes.map((b) => [b.r.id, b.cb.checked]));
      try {
        await post(`/api/t/attempts/${id}/grade`, { questionId: x.id, rubric, override: over.value === '' ? null : Number(over.value) });
        msg.textContent = 'Saved';
        lastDetail = '';
        save.blur();
        refresh();
      } catch (e) {
        wrong(e.message);
        save.disabled = false;
        if (e.code === 'bad_points') badPoints(over, msg, true);
      }
    });
    const pointsRow = h('div', { class: 't-row' },
      h('label', { class: 't-small', for: over.id, text: `Points (0–${x.max})` }), over, save, msg);
    if (boxes.length) tip(pointsRow, over, POINTS_TIP);
    if (!boxes.length) {
      // Most answers never need this: keep it folded away unless it's in use.
      return h('details', { class: 't-adjust', open: x.overridePoints != null || !!sg }, h('summary', { class: 't-small', text: 'Adjust points' }), pointsRow);
    }
    return h('div', { class: 't-grade' },
      h('div', { class: 't-rubric' }, h('p', { class: 't-small', text: 'Rubric' }), boxes.map((b) => b.el)),
      pointsRow);
  }


  // Notifications: a strike, an invalidation, or a sign-in to look at, as it happens. On this page always
  // (a toast; clicking it opens the student). As the computer's own notification too, and a buzz on a
  // phone, once the teacher turns them on (⋯ menu), for when this tab isn't in front.
  const toasts = h('div', { class: 't-toasts', 'aria-live': 'polite' });
  const openStudent = (id) => { if (!dash.selected) backTo = window.scrollY; dash.selected = id; lastDetail = ''; showDetail(id); refresh(); };
  const notifyKey = 'bq-notify';
  // On unless the teacher turned them off. The browser asks first, and only after a click on the page.
  const notifyWanted = () => { try { return localStorage.getItem(notifyKey) !== '0'; } catch (e) { return true; } };
  const notifyOn = () => notifyWanted() && 'Notification' in window && Notification.permission === 'granted';
  if (notifyWanted() && 'Notification' in window && Notification.permission === 'default') {
    const askOnce = () => {
      if (!toasts.isConnected) { document.removeEventListener('pointerdown', askOnce, true); return; } // left the quiz's page
      if (!lastRun || lastRun.status !== 'open') return; // an open quiz is when they matter
      document.removeEventListener('pointerdown', askOnce, true);
      Notification.requestPermission().then(paintNotify, () => {});
    };
    document.addEventListener('pointerdown', askOnce, true);
  }
  const notifyBtn = h('button', { class: 'btn', type: 'button' });
  const paintNotify = () => { notifyBtn.textContent = notifyOn() ? 'Notifications: on' : 'Notifications: off'; };
  notifyBtn.addEventListener('click', async () => {
    if (notifyOn()) { try { localStorage.setItem(notifyKey, '0'); } catch (e) { /* off for this page */ } paintNotify(); return; }
    if (!('Notification' in window)) { ask.notice({ title: "This browser can't show notifications" }); return; }
    if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') {
      ask.notice({ title: 'Notifications are blocked', text: "Allow them for this site in the browser's settings, then turn them on here." });
      return;
    }
    try { localStorage.setItem(notifyKey, '1'); } catch (e) { /* not remembered */ }
    paintNotify();
  });
  paintNotify();
  function showToast(id, kind, title, text) {
    const card = h('div', { class: `t-toast ${kind}` });
    const go = h('button', { class: 't-toast-main', type: 'button', onclick: () => { card.remove(); openStudent(id); } }, h('b', { text: title }), h('span', { text }));
    const x = h('button', { class: 'btn small ghost t-toast-x', type: 'button', 'aria-label': 'Dismiss', onclick: () => card.remove() }, icon(ICONS.x, 16));
    card.append(go, x);
    toasts.append(card);
    while (toasts.childElementCount > 4) toasts.firstChild.remove();
    setTimeout(() => card.remove(), kind === 'sent' ? 4000 : 12000);
  }
  function toast(id, kind, title, text) {
    showToast(id, kind, title, text);
    if (!notifyOn()) return;
    if (navigator.vibrate) navigator.vibrate(200);
    if (!document.hidden && document.hasFocus()) return; // in front: the toast is enough
    try {
      const n = new Notification(title, { body: text, tag: `${id}:${kind}`, icon: '/icon-180.png' });
      n.onclick = () => { window.focus(); n.close(); openStudent(id); };
    } catch (e) { /* phones want a service worker for these: the buzz and the toast still came */ }
  }
  const seen = new Map(); // attempt id -> { strikes, bad, checks }, as of the last poll
  let firstLook = true;
  function notice(students) {
    for (const s of students) {
      const a = s.attempt;
      if (!a) continue;
      const was = seen.get(a.id);
      const now = { strikes: a.strikes || 0, bad: a.integrity === 'invalidated', checks: (a.checks || []).length, idle: a.idle ? a.idle.n : 0 };
      now.stillAway = was ? was.stillAway : a.awayIdle && a.awayNow > 10000 && now.idle; // told about this idle leave's absence
      seen.set(a.id, now);
      if (firstLook) continue; // what was already there when the page opened isn't news
      if (now.bad && !(was && was.bad)) toast(a.id, 'bad', `${s.name} was invalidated`, whyInvalid(a.reason));
      else if (was && now.strikes > was.strikes) toast(a.id, 'bad', `${s.name}: ${LABEL[a.lastStrike] || 'Left the quiz'}`, `Strike ${now.strikes}`);
      if (now.idle > (was ? was.idle : 0)) toast(a.id, 'check', `${s.name}: ${LABEL['idle-away']}`, a.idle.detail || '');
      // still gone after sitting idle, past the 10 seconds that would invalidate anyone else: once per time
      if (a.idle && a.awayIdle && a.awayNow > 10000 && now.stillAway !== now.idle) {
        now.stillAway = now.idle;
        toast(a.id, 'check', `${s.name}: still away`, `${mmss(a.awayNow)} after sitting idle`);
      }
      if (now.checks > (was ? was.checks : 0)) {
        const c = a.checks[a.checks.length - 1];
        toast(a.id, 'check', `${s.name}: check their computer`, checkWhy(c));
      }
    }
    firstLook = false;
  }
  // Start, Announce, Pause, Corrections and Close quiz stay out; the rest is under ⋯.
  // A message to everyone taking the quiz: it pops up on their screens at the next heartbeat.
  const msgBtn = labeled(h('button', { class: 'btn', type: 'button' }), 'megaphone', 'Announce');
  let sentReset = 0;
  msgBtn.addEventListener('click', async () => {
    const text = await ask.ask({ title: 'Announce', label: 'Announcement', max: 500, lines: 4, ok: 'Send' }); // what students are shown at most (teacher/runs.js)
    if (text == null || !text.trim()) return;
    try { await post(`/api/t/runs/${runId}/message`, { text }); } catch (e) { alertBox(e.message); return; }
    msgBtn.style.minWidth = `${msgBtn.offsetWidth}px`; // the buttons after it stay put
    labeled(msgBtn, 'check', 'Sent');
    clearTimeout(sentReset);
    sentReset = setTimeout(() => labeled(msgBtn, 'megaphone', 'Announce'), 2000);
  });
  // Add time for one student, with the same choice as for everyone: turn in once the original time is up, or not
  // until the new end. A quiz they can turn in any time has nothing to keep them in for.
  async function addTimeFor(name, attemptId) {
    const keep = lastRun && !lastRun.turnInEarly && lastRun.timeLimitMin ? { label: 'Can turn in when the original time is up', checked: true } : null;
    const got = await askMinutes(`Add time for ${name}`, keep);
    if (!got) return false;
    act(`/api/t/attempts/${attemptId}/extend`, keep ? { minutes: got.mins, lockIn: !got.checked } : { minutes: got });
    return true;
  }
  const runMenu = moreMenu('More for this quiz', 'run:more', () => [
    // a fire drill, the wifi down, a late start: everyone still working gets the same
    lastRun && lastRun.status === 'open' && (lastRun.timeLimitMin || lastRun.endAt) ? { text: 'Add time for everyone', onclick: async () => {
      // a quiz that can be turned in any time has nothing to keep them in for
      const keep = lastRun.turnInEarly || !lastRun.timeLimitMin ? null : { label: 'Can turn in when the original time is up', checked: true };
      // with an end time, it moves too
      const endAt = lastRun.endAt;
      const hint = endAt ? (v) => { const m = Math.round(parseFloat(v)); return m >= 1 && m <= 120 ? `Ends at ${endClock(endAt + m * 60000)} instead of ${endClock(endAt)}.` : ''; } : null;
      const got = await askMinutes('Add time for everyone', keep, hint);
      if (!got) return;
      if (keep) act(`/api/t/runs/${lastRun.id}/extend`, { minutes: got.mins, lockIn: !got.checked });
      else act(`/api/t/runs/${lastRun.id}/extend`, { minutes: got });
    } } : null,
    // End at a set time (endtime.js): set, change or take away
    lastRun && lastRun.status === 'open' ? { text: lastRun.endAt ? 'Change end time' : 'End at a set time', onclick: async () => {
      const at = await askEnd(lastRun);
      if (at) act(`/api/t/runs/${lastRun.id}/end`, { at });
    } } : null,
    // closed by mistake and open again: each row's Let back in, for all of them
    lastRun && lastRun.status === 'open' && !lastRun.practice && cutOff.length > 1 ? { text: 'Let everyone back in', onclick: letAllIn } : null,
    lastRun && lastRun.status === 'open' && lastRun.endAt ? { text: 'Remove end time', onclick: () => act(`/api/t/runs/${lastRun.id}/end`, { at: null }) } : null,
    // grading by question, once something's turned in (not when the row's Grade button goes there already);
    // on a corrections page, the quiz's own answers too, named apart
    lastRun && lastRun.corrections && lastRun.flow && lastRun.flow.quiz !== 'open' && gradeTarget !== lastRun.flow.exam && (lastRun.byHand || lastRun.flow.toGrade)
      ? { text: 'Grade the quiz by question', onclick: () => showGrade(lastRun.flow.exam) } : null,
    lastRun && !aiWaiting && lastRun.byHand && (lastRun.status !== 'open' || lastRun.practice) && turnedIn
      ? { text: lastRun.corrections && lastRun.flow ? 'Grade corrections by question' : 'Grade by question', onclick: () => showGrade(runId) } : null,
    // the steps (flow.js) that aren't next: skipping ahead, going back, and the exam's grading from corrections
    ...(() => {
      const f = lastRun && lastRun.flow;
      if (!f) return [];
      const ph = phase(f);
      return [
        ph === 1 ? { text: 'Release scores now', onclick: () => releaseScores(lastRun) } : null,
        // scores released without corrections: they can still come
        ph === 5 && !f.corr ? { text: 'Start corrections', tip: CORR_TIP, onclick: () => scoresDialog(runId, lastRun, { release: false }) } : null,
        // corrections open: their scores show as they go; hiding them is rare, so it waits here
        ph === 3 && f.released ? { text: 'Hide scores', onclick: () => releaseScores(lastRun) } : null,
        // a make-up for whoever missed it, also while corrections are open (it gets its own code then)
        f.quiz === 'closed' ? { text: 'Reopen quiz', onclick: () => reopenQuiz(f) } : null,
        lastRun.status === 'closed' && lastRun.corrections && f.quiz !== 'open' ? { text: 'Reopen corrections', onclick: () => reopenCorrections(f) } : null,
        // a wrong answer key: fix it in the quiz (saving asks to update past scores), or grade again as it is
        lastRun.editQuiz ? { text: 'Edit quiz', onclick: () => { location.hash = `#quiz/${encodeURIComponent(lastRun.editQuiz)}`; } } : null,
        f.quiz === 'closed' ? { text: 'Regrade everyone', tip: REGRADE, onclick: () => regradeAll(f) } : null,
      ];
    })(),
    // the lock also while it's closed: set before a make-up opens
    lockBtn, lastRun && lastRun.status === 'open' ? notifyBtn : null,
    ...(lastRun && lastRun.sebFile && lastRun.status === 'open' && sebParts ? sebParts : []),
    // results (export, class report) once an exam is closed: while it's open it's proctoring only
    ...(lastRun && !lastRun.practice && lastRun.status === 'open' ? [] : [exportLink, classReport])], () => refresh());
  detail.className = 't-detail-host';
  detail.setAttribute('aria-labelledby', 't-detail-name');
  if (dash.openRuns === null) { try { noteRuns((await api('/api/t/overview')).runs); } catch (e) { /* the tab can wait */ } }
  // shown once the first data is in, not as an empty frame before it
  const top = h('section', { class: 't-section', style: 'visibility: hidden' },
    h('div', { class: 't-code' }, code, h('div', {}, title, meta)),
    h('div', { class: 't-joinline' }, howTo, copyLink), quitPw, steps,
    h('div', { class: 't-row t-run-acts' }, admitAll, gradeBtn, fixBtn, msgBtn, pauseBtn, releaseBtn, toggle, runMenu), aiMsg,
    failedBox, summary, toasts);
  const grid = h('div', { class: 't-livegrid', style: 'visibility: hidden' }, h('div', { class: 't-table-wrap' }, h('table', { class: 't-table t-run' },
    h('thead', {}, liveHead),
    tbody)),
  detail);
  mount(shell(runTab(runId),
      pausedBar,
      top,
      grid));
  if ((await refresh()) === false) return;
  top.style.visibility = grid.style.visibility = '';
  // what mount() would have done, now that there's a heading to land on
  if (!root.contains(document.activeElement) || document.activeElement === document.body) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  dash.pollTimer = setInterval(refresh, 2000);
  dash.tickTimer = setInterval(tick, 1000);
}

export { showRun };
