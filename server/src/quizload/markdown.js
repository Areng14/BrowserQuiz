'use strict';
// Images and diagrams written into a quiz's text.

// Every assets/ image a quiz's text shows as Markdown: prompts, choices, explanations, shared material
// and directions. Works on a raw quiz.json too.
const MD_IMAGE = /!\[[^\]\n]{0,1000}\]\((?:\.\/)?(assets\/[A-Za-z0-9_.-]{1,100}\.(?:png|jpe?g|gif|webp|svg))\)/gi;
function markdownImages(quiz) {
  const texts = [];
  const qs = quiz && Array.isArray(quiz.questions) ? quiz.questions : [];
  for (const q of qs) if (q && typeof q === 'object') texts.push(q.prompt, q.explanation, ...(Array.isArray(q.choices) ? q.choices : []));
  for (const m of quiz && Array.isArray(quiz.shared) ? quiz.shared : []) if (m) texts.push(m.text);
  if (quiz && quiz.directions && typeof quiz.directions === 'object') texts.push(...Object.values(quiz.directions));
  for (const sec of quiz && Array.isArray(quiz.sections) ? quiz.sections : []) if (sec) texts.push(sec.directions);
  const out = new Set();
  for (const t of texts) if (typeof t === 'string') for (const m of t.matchAll(MD_IMAGE)) out.add(m[1]);
  return out;
}

// The ```svg blocks in a quiz's text, with where each is.
function svgBlocks(quiz) {
  const texts = [];
  (quiz.questions || []).forEach((q, i) => { for (const t of [q.prompt, q.explanation, ...(q.choices || [])]) texts.push([`Question ${i + 1}`, t]); });
  for (const m of quiz.shared || []) texts.push([`Shared material ${m.id}`, m.text]);
  for (const t of Object.values(quiz.directions || {})) texts.push(['Directions', t]);
  for (const sec of quiz.sections || []) texts.push([`Section "${sec.title}"`, sec.directions]);
  const out = [];
  for (const [where, t] of texts) {
    if (typeof t !== 'string') continue;
    // line by line: a pattern over the whole text could take long with many unclosed ```svg lines
    let open = null;
    for (const line of t.split('\n')) {
      if (open) { if (/^```\s*$/.test(line)) { out.push({ where, svg: open.join('\n') }); open = null; } else open.push(line); }
      else if (/^```[ \t]*svg[ \t]*$/i.test(line)) open = [];
    }
  }
  return out;
}

module.exports = { markdownImages, svgBlocks };
