// How long student data is kept (server/src/retention.js): the admin's card on the Server page, and the notice a
// teacher gets on the dashboard a month before a quiz's results are deleted.

import { ICONS, ask, date, day, h, icon, plural, post, timeZone, tip } from './core.js';

const RESULTS = [[182, '6 months'], [365, '1 year'], [730, '2 years'], [1095, '3 years'], [1825, '5 years'], [null, 'Never']];
const MONITORING = [[30, '30 days'], [90, '90 days'], [182, '6 months'], [365, '1 year'], [null, 'Never']];
const MONTH = 30 * 86400e3;
const days = (v) => (v == null ? Infinity : v);
const quizzes = (n) => `${n} ${n === 1 ? 'quiz' : 'quizzes'}`;

function windowSelect(id, choices, value) {
  // a value set some other way (the API) is shown as it is
  const all = choices.some(([v]) => v === value) ? choices : [[value, plural(value, 'day')], ...choices];
  return h('select', { class: 'input', id }, all.map(([v, t]) => h('option', { value: v == null ? 'never' : String(v), text: t, selected: v === value })));
}
const picked = (sel) => (sel.value === 'never' ? null : Number(sel.value));

function lastFacts(last) {
  const fact = (label, value) => [h('dt', { text: label }), h('dd', { text: value })];
  if (!last) return h('dl', { class: 't-facts' }, ...fact('Last checked', 'Not yet'));
  const gone = [last.runs && `results of ${quizzes(last.runs)}`, last.monitored && `monitoring data of ${plural(last.monitored, 'attempt')}`,
    last.backups && plural(last.backups, 'backup')].filter(Boolean);
  const text = gone.length ? gone.join(', ') : 'Nothing';
  return h('dl', { class: 't-facts' }, ...fact('Last checked', date(last.at)), ...fact('Deleted', text[0].toUpperCase() + text.slice(1)));
}

// The Server page (admin): the two windows, and what the last nightly check deleted
function keepCard(r) {
  let now = { results: r.results, monitoring: r.monitoring };
  const results = windowSelect('set-keep-results', RESULTS, r.results);
  const monitoring = windowSelect('set-keep-mon', MONITORING, r.monitoring);
  const field = (id, label, input) => h('label', { class: 'field', for: id }, h('span', { class: 'field-label', text: label }), input);
  const msg = h('p', { class: 't-small t-set-msg', role: 'status' });
  const say = (text, bad) => { msg.className = `t-small t-set-msg ${bad ? 't-error' : 'st-good'}`; msg.textContent = text; };
  const save = h('button', { class: 'btn primary', type: 'submit', text: 'Save' });
  const facts = h('div', {}, lastFacts(r.last));
  const form = h('form', { class: 't-set-card', 'aria-labelledby': 'set-keep' }, h('h2', { id: 'set-keep', text: 'Keeping student data' }),
    h('div', { class: 't-set-grid' },
      tip(field('set-keep-results', 'Results', results), results, "A quiz's answers, scores and grades are deleted this long after it closes. Its teacher is told a month before."),
      tip(field('set-keep-mon', 'Monitoring', monitoring), monitoring, 'Network addresses, browsers, activity logs, mouse trails and typing replays are deleted this long after a quiz closes. Scores and invalidations stay.')),
    h('div', { class: 't-row t-set-foot' }, save, msg),
    facts);
  form.addEventListener('input', () => { msg.textContent = ''; }); // "Saved." is about the last save, not this change
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = { results: picked(results), monitoring: picked(monitoring) };
    msg.textContent = '';
    const shorter = days(next.results) < days(now.results) || days(next.monitoring) < days(now.monitoring);
    if (shorter && !(await ask.confirm({ title: 'Keep data for less time?', text: `What's older is deleted from ${day(Date.now() + MONTH)}, backups too. Teachers are told now.`, ok: 'Save' }))) return;
    save.disabled = true;
    try {
      const out = (await post('/api/t/server/retention', next)).retention;
      now = { results: out.results, monitoring: out.monitoring };
      facts.replaceChildren(lastFacts(out.last));
      say('Saved.');
    } catch (ex) { if (ex.message !== 'login') say(ex.message, true); }
    save.disabled = false;
  });
  return form;
}

// The dashboard's notice: quizzes whose results are deleted within the month. Dismissed, it stays away on this
// browser until another quiz comes due.
const SEEN = 'bq-expiring-seen';
// A closed run's grades as a spreadsheet, its times in Settings' time zone or this browser's (as dash/run.js)
function gradesHref(id) {
  let tz = timeZone();
  if (!tz) { try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; } }
  return `/api/t/runs/${encodeURIComponent(id)}/export.csv${tz ? '?tz=' + encodeURIComponent(tz) : ''}`;
}
function expiringNotice(list) {
  if (!list || !list.length) return null;
  const ids = list.map((r) => r.id).sort().join(' ');
  let seen = '';
  try { seen = localStorage.getItem(SEEN) || ''; } catch (e) { /* shown */ }
  const was = new Set(seen.split(' '));
  if (list.every((r) => was.has(r.id))) return null;
  const first = list[0];
  const words = list.length === 1
    ? `The results of ${first.quiz}, ${first.roster}, are deleted on ${day(first.deletesAt)}.`
    : `The results of ${quizzes(list.length)} are deleted soon, the first on ${day(first.deletesAt)}.`;
  // one: its grades (an open one's are on its page once it's closed); more: the list, with their dates
  const go = list.length > 1 ? h('a', { class: 'btn small', href: '#recent', text: 'See which' })
    : first.status === 'open' ? h('a', { class: 'btn small', href: `#run/${encodeURIComponent(first.id)}`, text: 'Open it' })
      : h('a', { class: 'btn small t-ib', href: gradesHref(first.id), download: true }, icon(ICONS.download, 16), 'Download grades');
  const bar = h('div', { class: 't-banner', role: 'status' },
    h('p', { class: 't-banner-what' }, icon(ICONS.warn, 18), h('span', { text: words })), go);
  const x = h('button', { class: 'btn small ghost t-icon-only', type: 'button', 'aria-label': 'Dismiss' }, icon(ICONS.x, 16));
  x.addEventListener('click', () => { try { localStorage.setItem(SEEN, ids); } catch (e) { /* gone till the next page */ } bar.remove(); });
  bar.append(x);
  return bar;
}

export { expiringNotice, gradesHref, keepCard };
