// Light and dark.

import { S, THEME_KEY, root } from './state.js';
import { h } from './dom.js';
import { editorTheme } from './monaco.js';
import { renderQuestion } from './quiz.js';

// ---------- light / dark ----------
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function isDark() {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark' || t === 'light') return t === 'dark';
  return darkQuery.matches;
}
// The page's address: ?code=ABC123, and in Safe Exam Browser maybe the dark mode they picked before it
// opened (screenSebLaunch), which SEB for Mac and iPad add with a second "?" instead of "&".
function pageParams() {
  try { return new URLSearchParams(location.search.slice(1).replace(/\?/g, '&')); } catch (e) { return new URLSearchParams(); }
}
const askedTheme = pageParams().get('theme');
// In SEB, the tag of the browser tab it was opened from (screenSebLaunch), taken before main.js tidies the
// address, and kept for a reload. Sent when the student signs in, so that tab can tell they've turned in.
let sebTabTag = pageParams().get('tab');
try { if (sebTabTag) sessionStorage.setItem('bq-seb-tab', sebTabTag); else sebTabTag = sessionStorage.getItem('bq-seb-tab'); } catch (e) { /* this page only */ }
if (askedTheme === 'dark' || askedTheme === 'light') {
  document.documentElement.dataset.theme = askedTheme;
  try { localStorage.setItem(THEME_KEY, askedTheme); } catch (e) { /* this page only */ }
} else {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved;
  } catch (e) { /* storage blocked: follow the system */ }
}

const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}
// Line icons (Lucide, from /icons.js): icon('lock', 16). The names are in scripts/build-icons.mjs.
function icon(name, size, attrs) { return window.BQIcons.svg(name, size, attrs); }
// A pass/fail mark as a drawn icon, so phones don't swap in their own emoji.
const markIcon = (pass) => icon(pass ? 'check' : 'x', 16, { 'stroke-width': 3 });
function paintThemeButton(b) {
  const dark = isDark();
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.replaceChildren(icon(dark ? 'sun' : 'moon', 18));
}
function themeButton() {
  const b = h('button', { type: 'button', class: 'theme-btn' });
  paintThemeButton(b);
  b.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* not remembered, still switched */ }
    onThemeChange();
  });
  return b;
}
function onThemeChange() {
  if (root) root.querySelectorAll('.theme-btn').forEach(paintThemeButton);
  if (window.monaco) window.monaco.editor.setTheme(editorTheme());
  // the question on screen again, for what's drawn in the theme's colors (code is colored by CSS)
  if (S && S.el && S.quiz && !S.done) renderQuestion();
}
darkQuery.addEventListener('change', onThemeChange);
new MutationObserver(onThemeChange).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

export { icon, isDark, markIcon, onThemeChange, pageParams, sebTabTag, svgEl, themeButton };
