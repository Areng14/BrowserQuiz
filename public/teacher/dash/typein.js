// Opening a code answer on the Grade page plays how it was typed, from the real recording (replay.js),
// squeezed into a few seconds in the answer's own box, colored as it goes, with what was just typed
// marked. Any click or key jumps to the finished code. It only plays when the recording ends at the answer
// they turned in, never when motion is turned down, and the box keeps its final size the whole time so
// nothing below it moves.

const PLAY_MS = 4000;

function typeIn(card, attemptId, questionId, answer) {
  if (!window.BQReplay || !window.BQReplay.timeline || answer == null) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = card.querySelector('.r-side pre.r-code');
  if (!box) return;
  let done = false;
  let finish = () => { done = true; };
  const skip = () => finish();
  document.addEventListener('pointerdown', skip, true);
  document.addEventListener('keydown', skip, true);
  const unhook = () => { document.removeEventListener('pointerdown', skip, true); document.removeEventListener('keydown', skip, true); };

  // the editor's tokenizer for the colors (the page has it already for the code boxes); plain if it can't load
  const monacoP = window.BQReport && window.BQReport.loadMonaco ? window.BQReport.loadMonaco().catch(() => null) : Promise.resolve(null);
  Promise.all([window.BQReplay.timeline(attemptId, questionId, answer), monacoP]).then(([tl, M]) => {
    if (!tl || done || !box.isConnected) { unhook(); return; }
    const colored = [...box.childNodes]; // the finished code, with its colors
    const tall = box.getBoundingClientRect().height;
    const code = document.createElement('code');
    box.style.minHeight = `${tall}px`;
    box.classList.add('t-typing');
    box.setAttribute('aria-busy', 'true');
    box.replaceChildren(code);
    finish = () => {
      if (done) return;
      done = true;
      unhook();
      box.replaceChildren(...colored);
      box.style.minHeight = '';
      box.classList.remove('t-typing');
      box.removeAttribute('aria-busy');
    };
    const t0 = performance.now();
    let i = -1;
    const frame = (now) => {
      if (done) return;
      if (!box.isConnected) { finish(); return; }
      const p = (now - t0) / PLAY_MS;
      if (p >= 1) { finish(); return; }
      let k = i < 0 ? 0 : i;
      while (k + 1 < tl.at.length && tl.at[k + 1] <= p) k++;
      if (k !== i) { i = k; tl.paint(code, k, M); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }).catch(unhook);
}

export { typeIn };
