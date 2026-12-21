// A copy button on each block of code a code question shows. The code goes in the student's editor with a
// normal paste, in Safe Exam Browser too (monitor.js keeps what was copied in the quiz).

import { S, cfg } from './state.js';
import { h, toast } from './dom.js';
import { icon } from './theme.js';

// Without the clipboard API (a school server on plain http), the browser copies a selected box instead. It
// stays inside the quiz: an element added to <body> reads as an extension's.
function copyByBox(text, near) {
  const box = h('textarea', { class: 'copy-box', 'aria-hidden': 'true', tabindex: '-1', readonly: true });
  box.value = text;
  near.after(box);
  box.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { /* not allowed */ }
  box.remove();
  near.focus({ preventScroll: true });
  return ok;
}
async function copyText(text, near) {
  const m = S.monitor;
  if (m) m.remember(text);
  if (m && m.opts.seb) return true; // SEB empties the computer's clipboard: the quiz's own does it
  try { await navigator.clipboard.writeText(text); return true; } catch (e) { return copyByBox(text, near); }
}

function copyButtons(scope) {
  if (cfg.watch) return; // the student's screen, on the teacher's
  scope.classList.add('copies');
  for (const pre of scope.querySelectorAll('.prompt pre.md-code')) {
    if (pre.closest('.copy-code, .pc')) continue; // the prompt is kept between questions; pseudocode isn't code to paste
    const paint = (done) => {
      btn.replaceChildren(icon(done ? 'check' : 'copy', 16));
      btn.title = done ? 'Copied' : 'Copy';
      btn.setAttribute('aria-label', done ? 'Copied' : 'Copy code');
    };
    let timer = 0;
    // no words in it: highlights count the prompt's characters (marks.js marksIn)
    const btn = h('button', { class: 'icon-btn copy-btn', type: 'button', onclick: async () => {
      if (!(await copyText(pre.textContent, btn))) { toast("That didn't copy. Select the code and copy it instead."); return; }
      paint(true);
      clearTimeout(timer);
      timer = setTimeout(() => paint(false), 1500);
    } });
    paint(false);
    const box = h('div', { class: 'copy-code' });
    pre.replaceWith(box);
    box.append(pre, btn);
  }
}

export { copyButtons };
