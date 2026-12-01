// The Format button over a code box, and Alt+Shift+F in it. tidy.js does the work, loaded the first time.

import { ICONS, h, icon } from '../dash/core.js';
import { ALT, insert } from './editing.js';

let tidyP = null;
const load = () => {
  if (!tidyP) { tidyP = import('./tidy.js'); tidyP.catch(() => { tidyP = null; }); }
  return tidyP;
};

// Types the new text over just the part that changed, so one Undo puts the code back. The caret stays on
// its line, at the same place in the line's code.
function replaceText(ta, text) {
  const old = ta.value;
  let a = 0;
  while (a < old.length && a < text.length && old[a] === text[a]) a++;
  let b = 0;
  while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
  const oldLines = old.split('\n');
  const newLines = text.split('\n');
  const before = old.slice(0, ta.selectionStart).split('\n');
  const line = before.length - 1;
  const lead = (s) => /^[ \t]*/.exec(s || '')[0].length;
  const inBody = Math.max(0, before[line].length - lead(oldLines[line]));
  const y = window.scrollY;
  const { scrollTop, scrollLeft } = ta;
  ta.focus();
  ta.setSelectionRange(a, old.length - b);
  insert(ta, text.slice(a, text.length - b));
  let at = text.length;
  if (oldLines.length === newLines.length) {
    at = newLines.slice(0, line).reduce((n, l) => n + l.length + 1, 0) + Math.min(newLines[line].length, lead(newLines[line]) + inBody);
  } else at = Math.min(a, text.length);
  ta.setSelectionRange(at, at);
  ta.scrollTop = scrollTop;
  ta.scrollLeft = scrollLeft;
  if (window.scrollY !== y) window.scrollTo(0, y);
}

// boxOf(): the code box it formats now; langOf(): its language. Returns the button, the line under the box
// that says why nothing changed, bind(box) for the keyboard shortcut, and clear() for that line.
function formatTool(boxOf, langOf) {
  const note = h('p', { class: 't-small qe-fmt-note', role: 'status', hidden: true });
  const btn = h('button', { class: 'qe-tool qe-ftool', type: 'button', title: `Format the code (${ALT}Shift+F)`, 'aria-keyshortcuts': 'Alt+Shift+F' }, icon(ICONS.format, 14), 'Format');
  const say = (text, bad) => { note.textContent = text || ''; note.hidden = !text; note.classList.toggle('qe-fmt-bad', !!bad); };
  let busy = false;
  async function run() {
    const ta = boxOf();
    if (!ta || busy) return;
    if (!ta.value.trim()) { say(''); return; }
    busy = true;
    try {
      const { tidy } = await load();
      const was = ta.value;
      const r = await tidy(was, langOf());
      if (ta.value !== was) return; // typed in meanwhile
      if (r.error) say(r.error, true);
      else if (r.text === was) say('Nothing to change.');
      else { replaceText(ta, r.text); say(''); }
    } catch (e) {
      say("Format didn't load. Try again.", true);
    } finally { busy = false; }
  }
  btn.addEventListener('click', run);
  const bind = (ta) => {
    ta.addEventListener('keydown', (e) => {
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyF') { e.preventDefault(); run(); }
    });
    ta.addEventListener('input', () => { if (!note.hidden) say(''); });
  };
  return { btn, note, bind, clear: () => say('') };
}

export { formatTool };
