// End at a set time (server/src/endat.js): the switch on Give a quiz, and the live page's end time.
// Times are the teacher's own clock: the time zone in Settings, else the browser's.
import { ask, h, timeZone, tip } from './core.js';

const fmt = (opts) => { try { return new Intl.DateTimeFormat([], Object.assign({ timeZone: timeZone() }, opts)); } catch (e) { return new Intl.DateTimeFormat([], opts); } };
// "10:40 AM", as this teacher writes times
const endClock = (ms) => fmt({ hour: 'numeric', minute: '2-digit' }).format(ms);
// seconds since midnight on the teacher's clock
function wallSecs(ms) {
  const p = Object.fromEntries(fmt({ hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(ms).map((x) => [x.type, x.value]));
  return (Number(p.hour) % 24) * 3600 + Number(p.minute) * 60 + Number(p.second);
}
// for <input type="time">: "14:30"
const hhmm = (ms) => { const s = wallSecs(ms); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`; };
// "14:30" -> the next 14:30: today, or tomorrow when it's long past (a quiz running over midnight)
function fromInput(v, now = Date.now()) {
  const m = /^(\d{1,2}):(\d{2})/.exec(v || '');
  if (!m) return null;
  let t = now - wallSecs(now) * 1000 - (now % 1000) + (Number(m[1]) * 3600 + Number(m[2]) * 60) * 1000;
  if (t <= now && now - t > 12 * 3600000) t += 24 * 3600000;
  return t;
}
// a round time this many minutes from now
const suggest = (mins) => Math.ceil((Date.now() + mins * 60000) / 300000) * 300000;
const why = (t) => (!t ? 'Pick an end time.' : t <= Date.now() + 30000 ? 'Pick an end time later than now.' : null);

// The switch and its time. mins(): the picked quiz's time limit, for the time it starts with.
function endField(mins) {
  const on = h('input', { type: 'checkbox', id: 'end-on', class: 't-switch', role: 'switch' });
  const time = h('input', { class: 'input t-end-time', type: 'time', id: 'end-time', 'aria-label': 'End at', hidden: true });
  on.addEventListener('change', () => {
    time.hidden = !on.checked;
    if (on.checked) { if (!time.value) time.value = hhmm(suggest(mins() || 45)); time.focus(); }
  });
  const label = tip(h('label', { class: 't-check t-switch-row', for: 'end-on' }, on, h('span', { text: 'End at a set time' })), on,
    "Timers run until this time, in place of the quiz's time limit. Extra time still gets its share.");
  return {
    node: h('div', { class: 't-end-row' }, label, time),
    // null: no end time. Throws with what to fix.
    read() {
      if (!on.checked) return null;
      const t = fromInput(time.value);
      const bad = why(t);
      if (bad) { time.focus(); throw new Error(bad); }
      return t;
    },
  };
}

// Set or change it on the live page: the time, or null when cancelled.
async function askEnd(run) {
  let value = hhmm(run.endAt || suggest(run.timeLimitMin || 30));
  let text = null;
  for (;;) {
    const got = await ask.ask({ title: run.endAt ? 'Change end time' : 'End at a set time', text, label: 'End at', value, ok: 'Save', type: 'time' });
    if (got == null) return null;
    const t = fromInput(got);
    text = why(t);
    if (!text) return t;
    value = got;
  }
}

export { askEnd, endClock, endField };
