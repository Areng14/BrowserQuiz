// Diagrams (SVG) in quizzes: an assets/ file or a ```svg block in the text. Shared by the server (the check
// on upload) and the browser (drawing them).
//
// A diagram is always shown as an image (<img>), never put into the page, so nothing in it can run or load
// anything. Its colors come from a preset palette: drawn with these exact colors, a diagram follows the
// page's light and dark theme, each color swapped for its dark-mode partner. Black and white swap too, so a
// plain black-on-white diagram works in both. Any other color is worked out for the dark theme (darkColors).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BQSvg = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // name: [light, dark] (the app's own colors)
  const PALETTE = {
    ink: ['#16191d', '#b4bac2'], // dark: softer than the page's text, so lines don't glare
    muted: ['#5b6470', '#9aa3ad'],
    line: ['#d9dde2', '#2e333b'],
    paper: ['#ffffff', '#16181d'],
    soft: ['#f4f5f7', '#1f2329'],
    blue: ['#2257d6', '#7ea3ff'],
    green: ['#1b7f45', '#5ccb8a'],
    red: ['#c0352d', '#ff7a70'],
    orange: ['#9a5b00', '#e2a64a'],
    purple: ['#6f42c1', '#b39cf7'],
    yellow: ['#fff2b3', '#3a3300'],
    'light blue': ['#cfe2ff', '#13305a'],
    'light green': ['#c8f0d2', '#0f3a20'],
    pink: ['#ffd6e8', '#47162f'],
    'light purple': ['#ebe5ff', '#32245a'],
  };
  const DARK = new Map(Object.values(PALETTE));
  const NAMED = { black: '#000000', white: '#ffffff' };
  DARK.set('#000000', PALETTE.ink[1]);
  const MAX = 300000;

  // ---------- colors for the dark theme ----------
  // A palette color takes its partner. Any other color is worked out, its hue kept (in OKLCH): lines and
  // text keep about the contrast they had with the white page, so dark ones turn light and pale ones dark,
  // the way the palette's do. A fill turns dark under dark text and light under light text (which one the
  // diagram's own text says), so what's written on it stays readable.
  const NAMES = new Map();
  (
    'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc bisque ' +
    'ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a burlywood ' +
    'deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue 6495ed ' +
    'cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod b8860b ' +
    'darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b darkolivegreen ' +
    '556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a darkseagreen 8fbc8f ' +
    'darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise 00ced1 darkviolet ' +
    '9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 dodgerblue 1e90ff firebrick ' +
    'b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff gainsboro dcdcdc ghostwhite f8f8ff gold ' +
    'ffd700 goldenrod daa520 gray 808080 green 008000 greenyellow adff2f grey 808080 honeydew f0fff0 ' +
    'hotpink ff69b4 indianred cd5c5c indigo 4b0082 ivory fffff0 khaki f0e68c lavender e6e6fa ' +
    'lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon fffacd lightblue add8e6 lightcoral f08080 ' +
    'lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray d3d3d3 lightgreen 90ee90 lightgrey d3d3d3 ' +
    'lightpink ffb6c1 lightsalmon ffa07a lightseagreen 20b2aa lightskyblue 87cefa lightslategray 778899 ' +
    'lightslategrey 778899 lightsteelblue b0c4de lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen ' +
    'faf0e6 magenta ff00ff maroon 800000 mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 ' +
    'mediumpurple 9370db mediumseagreen 3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a ' +
    'mediumturquoise 48d1cc mediumvioletred c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 ' +
    'moccasin ffe4b5 navajowhite ffdead navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ' +
    'ffa500 orangered ff4500 orchid da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee ' +
    'palevioletred db7093 papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd ' +
    'powderblue b0e0e6 purple 800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 ' +
    'saddlebrown 8b4513 salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d ' +
    'silver c0c0c0 skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa ' +
    'springgreen 00ff7f steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise ' +
    '40e0d0 violet ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32').replace(/(\w+) (\w{6})/g, (m, k, v) => NAMES.set(k, v));
  const clamp = (x) => Math.min(1, Math.max(0, x));
  const num = (s, whole) => (s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s) / whole);
  // A CSS color as [r, g, b, alpha], each 0 to 1, or null (none, currentColor, url(#...), a typo)
  function parse(tok) {
    const t = tok.toLowerCase();
    let m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);
    const hex = m ? m[1] : NAMES.get(t);
    if (hex) {
      const v = (hex.length < 5 ? hex.replace(/./g, '$&$&') : hex).match(/../g).map((x) => parseInt(x, 16) / 255);
      return v.length === 3 ? v.concat(1) : v;
    }
    m = /^(rgb|hsl)a?\(([^()]*)\)$/.exec(t);
    const p = m ? m[2].trim().split(/\s*[,/]\s*|\s+/) : [];
    if (p.length < 3 || p.length > 4) return null;
    const a = p.length === 4 ? clamp(num(p[3], 1)) : 1;
    let c;
    if (m[1] === 'rgb') c = p.slice(0, 3).map((x) => clamp(num(x, 255)));
    else {
      const h = parseFloat(p[0]) * ({ grad: 0.9, rad: 180 / Math.PI, turn: 360 }[/[a-z]*$/.exec(p[0])[0]] || 1);
      const sat = clamp(parseFloat(p[1]) / 100), l = clamp(parseFloat(p[2]) / 100);
      const f = (n) => { const k = (((n + h / 30) % 12) + 12) % 12; return l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
      c = [f(0), f(8), f(4)];
    }
    c.push(a);
    return c.some((x) => Number.isNaN(x)) ? null : c;
  }
  const hex2 = (x) => Math.round(clamp(x) * 255).toString(16).padStart(2, '0');
  const toHex = (c) => '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
  const css = (c, a) => (a >= 1 ? toHex(c) : `rgba(${c.slice(0, 3).map((x) => Math.round(clamp(x) * 255)).join(', ')}, ${+a.toFixed(3)})`);
  const lin = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); // as contrast ratios use it
  const contrast = (y1, y2) => (Math.max(y1, y2) + 0.05) / (Math.min(y1, y2) + 0.05);
  function oklch(c) {
    const [r, g, b] = c.map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, Math.hypot(A, B), Math.atan2(B, A)];
  }
  function srgb(L, C, h) {
    const A = C * Math.cos(h), B = C * Math.sin(h);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s]
      .map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));
  }
  // The color at lightness L, with as much of its chroma as the screen can show
  function at(L, C, h) {
    const fits = (c) => c.every((x) => x >= -1e-4 && x <= 1.0001);
    if (fits(srgb(L, C, h))) return srgb(L, C, h).map(clamp);
    let lo = 0, hi = C;
    for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (fits(srgb(L, mid, h))) lo = mid; else hi = mid; }
    return srgb(L, lo, h).map(clamp);
  }
  // Contrast with the white page -> contrast with the dark one. Lines and text as the palette's do (its
  // colors and ink, softer than black); a fill under dark text stays dark enough for the ink to read on it,
  // and one under both dark and light text sits halfway, where both read.
  const LINES = [[1, 1], [1.36, 1.4], [2, 2.3], [3, 3.8], [4.5, 6], [5.5, 7.2], [7, 8], [10, 8.6], [21, 9.2]];
  const UNDER = [[1, 1], [1.1, 1.15], [1.3, 1.35], [2, 1.7], [3, 2]];
  const along = (t, x) => {
    for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][1] + ((t[i][1] - t[i - 1][1]) * (x - t[i - 1][0])) / (t[i][0] - t[i - 1][0]);
    return t[t.length - 1][1];
  };
  const PAGE = lum(parse(PALETTE.paper[1])) + 0.05;
  const BOTH = [[1, Math.sqrt((lum(parse(PALETTE.ink[1])) + 0.05) / PAGE)]];
  const made = new Map();
  function darkOf(c, kind) {
    const key = toHex(c) + kind;
    if (!made.has(key)) {
      const want = along({ line: LINES, under: UNDER, both: BOTH }[kind], contrast(lum(c), 1)) * PAGE - 0.05;
      let [, C, h] = oklch(c);
      if (C < 0.015) { C = 0.012; h = 4.5; } // grays take the page's own cool gray (hue 258 degrees)
      let lo = 0, hi = 1, out = c;
      for (let i = 0; i < 20; i++) { const L = (lo + hi) / 2; out = at(L, C, h); if (lum(out) < want) lo = L; else hi = L; }
      made.set(key, out);
    }
    return made.get(key);
  }

  // Every color property in an SVG's tags and <style>: fn(property, value, inText) gives its new value. Only
  // these change, never the diagram's text.
  const PARTS = /(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<([a-z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|<\/([a-z][\w:.-]*)\s*>/gi;
  const PROPS = /(^|[\s;{])(fill|stroke|stop-color|flood-color|lighting-color|color|background-color|background)(\s*:\s*)([^;}!]*)/gi;
  const ATTRS = /(\s)(fill|stroke|stop-color|flood-color|lighting-color|color)(\s*=\s*)("[^"]*"|'[^']*')/gi;
  const STYLE = /(\sstyle\s*=\s*)("[^"]*"|'[^']*')/gi;
  const FONT = /(?:^|[\s;{"'])(?:font|font-family|font-size|font-weight|text-anchor|dominant-baseline)\s*[:=]/i;
  const TEXT = /^(?:text|tspan|textpath)$/i;
  function eachColor(svg, fn) {
    const decls = (s, inText) => s.replace(PROPS, (m, pre, prop, sep, v) => pre + prop + sep + fn(prop.toLowerCase(), v, inText));
    return svg.replace(PARTS, (m, open, rules, close, tag, attrs) => {
      if (open) return open + rules.replace(/([^{}]*)\{([^{}]*)\}/g, (r, sel, body) => `${sel}{${decls(body, /\b(?:text|tspan|textpath)\b/i.test(sel) || FONT.test(body))}}`) + close;
      if (!tag) return m; // a comment or an end tag
      const inText = TEXT.test(tag) || FONT.test(attrs);
      return '<' + tag + attrs.replace(ATTRS, (a, sp, prop, eq, q) => sp + prop + eq + q[0] + fn(prop.toLowerCase(), q.slice(1, -1), inText) + q[0])
        .replace(STYLE, (a, pre, q) => pre + q[0] + decls(q.slice(1, -1), inText) + q[0]) + '>';
    });
  }
  const TOKEN = /url\([^)]*\)|#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\([^()]*\)|[a-z]+/gi;
  const colorsIn = (v) => (v.match(TOKEN) || []).map(parse).filter(Boolean);
  // What the diagram's text is drawn in (its own fill, or the one it inherits: black if none), as luminances,
  // and every line and text color.
  function survey(svg) {
    const texts = [], inks = new Set(), fills = [];
    let base = 'black'; // text's fill when nothing sets one: black, or a <style> rule's for text
    const add = (v, text) => { for (const c of colorsIn(v)) { inks.add(toHex(c)); if (text) texts.push(lum(c)); } };
    svg.replace(PARTS, (m, open, rules, close, tag, attrs, end) => {
      if (open) {
        rules.replace(/([^{}]*)\{([^{}]*)\}/g, (r, sel, body) => body.replace(PROPS, (d, pre, prop, sep, v) => {
          const text = /\b(?:text|tspan|textpath)\b/i.test(sel) || FONT.test(body), fill = /^fill$/i.test(prop);
          if (text && fill) base = v;
          if (text || /^(?:stroke|color)$/i.test(prop)) add(v, text && fill);
          return d;
        }));
      } else if (end) fills.pop();
      else if (tag) {
        let fill = fills.length ? fills[fills.length - 1] : null;
        const each = (prop, v) => { if (/^fill$/i.test(prop)) fill = v; else if (/^(?:stroke|color)$/i.test(prop)) add(v); };
        attrs.replace(ATTRS, (a, sp, prop, eq, q) => each(prop, q.slice(1, -1)));
        attrs.replace(STYLE, (a, pre, q) => q.slice(1, -1).replace(PROPS, (d, p0, prop, sep, v) => each(prop, v)));
        if (TEXT.test(tag)) add(fill == null ? base : fill, true);
        if (!/\/\s*$/.test(attrs)) fills.push(fill);
      }
      return m;
    });
    return { texts, inks };
  }
  function darkColors(svg) {
    // What the text and lines are drawn in, to tell which fills carry dark text and which light.
    const { texts, inks } = survey(svg);
    // A fill that's also a line or text color (an arrowhead, a dot) is drawn like one. Otherwise it's taken
    // to be under the diagram's text that reads best on it: dark text (which turns light) or light text
    // (which turns dark), or both when they read about as well.
    const kind = (c) => {
      if (inks.has(toHex(c))) return 'line';
      const y = lum(c);
      const best = (dark) => Math.max(0, ...texts.filter((t) => (t < 0.4) === dark).map((t) => contrast(t, y)));
      const d = best(true), l = best(false);
      if (Math.min(d, l) >= 2 && Math.max(d, l) / Math.min(d, l) < 1.5) return 'both';
      if (Math.max(d, l) < 2) return y > 0.18 ? 'under' : 'line';
      return d > l ? 'under' : 'line';
    };
    return eachColor(svg, (prop, v, inText) => v.replace(TOKEN, (tok) => {
      if (/^currentcolor$/i.test(tok)) return PALETTE.ink[1];
      const c = parse(tok);
      if (!c || /^url/i.test(tok)) return tok;
      const pal = DARK.get(toHex(c));
      if (pal) return css(parse(pal), c[3]);
      const fill = (prop === 'fill' && !inText) || /^(?:stop|flood|lighting)-color$|^background/.test(prop);
      return css(darkOf(c, fill ? kind(c) : 'line'), c[3]);
    }));
  }

  // What's wrong with an SVG for a quiz, or null. Diagrams are pictures: no script, nothing loaded from
  // elsewhere, no HTML inside.
  function problem(text) {
    const t = String(text || '');
    if (t.length > MAX) return 'is bigger than 300 KB.';
    if (!/<svg[\s>]/i.test(t)) return "isn't an SVG (it needs an <svg> element).";
    if (/<!DOCTYPE|<!ENTITY/i.test(t)) return 'has a DOCTYPE or ENTITY. Take it out.';
    if (/<script[\s>]/i.test(t)) return 'has a <script>. Diagrams can\'t run code.';
    if (/<foreignObject[\s>]/i.test(t)) return 'has a <foreignObject>. Use SVG shapes and text only.';
    if (/\son[a-z]+\s*=/i.test(t)) return 'has an event handler (onclick, onload, ...). Take it out.';
    if (/(?:href|src)\s*=\s*["']\s*(?!#)[^"']/i.test(t) || /url\(\s*["']?\s*(?!#)/i.test(t) || /@import/i.test(t)) return 'links to something outside the diagram. Draw everything inside it.';
    return null;
  }

  // The SVG in the theme's colors: as drawn in light (only currentColor, which an image can't inherit, is
  // set), and in dark through darkColors. Only colors in fill, stroke and the like change, so a label that
  // says "#ffffff" stays as it is.
  const COLOR = /((?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*(?:=\s*["']\s*|:\s*))(#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|black\b|white\b|currentColor\b)/gi;
  const full = (c) => {
    const low = c.toLowerCase();
    if (NAMED[low]) return NAMED[low];
    if (low === 'currentcolor') return 'currentcolor';
    return low.length === 4 ? '#' + low[1] + low[1] + low[2] + low[2] + low[3] + low[3] : low;
  };
  function themed(text, dark) {
    if (dark) return darkColors(String(text));
    return String(text).replace(COLOR, (m, before, c) => (full(c) === 'currentcolor' ? before + PALETTE.ink[0] : m));
  }
  const OURS = 'data:image/svg+xml;charset=utf-8,';
  const dataUrl = (text) => OURS + encodeURIComponent(text);
  const titleOf = (text) => { const m = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(String(text)); return m ? m[1].trim() : ''; };

  const api = { PALETTE, problem, themed, dataUrl, titleOf, parse };
  if (typeof document === 'undefined') return api;

  // ---------- in the page ----------
  // Every SVG image on the page is redrawn from its source in the current theme: quiz files (an address
  // ending in .svg, or a data: SVG the quiz maker made) and ```svg blocks (made by block() below).
  const sources = new WeakMap(); // img -> its SVG source text
  const dark = () => {
    const t = document.documentElement.dataset.theme;
    if (t) return t === 'dark';
    if (getComputedStyle(document.documentElement).colorScheme === 'light') return false; // a page that's always light (the report)
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  };
  const paint = (img) => { const s = sources.get(img); if (s != null) img.src = dataUrl(themed(s, dark())); };
  // A quiz's own svg (an assets/ file, or one the quiz maker just added), never the app's own icons
  const isSvgUrl = (src) => {
    if (!src || src.startsWith(OURS)) return false; // drawn here already
    if (/^data:image\/svg\+xml/i.test(src)) return true;
    let path = src;
    try { const u = new URL(src, location.href); path = decodeURIComponent(u.pathname) + '?' + decodeURIComponent(u.search); } catch (e) { /* as is */ }
    return /(?:^|[/=])assets\/[^?#&]*\.svg(?:$|[?&#])/i.test(path);
  };
  function adopt(img) {
    if (sources.has(img) || img.dataset.bqSvg === 'loading') return;
    const src = img.getAttribute('src');
    if (!isSvgUrl(src)) return;
    img.dataset.bqSvg = 'loading';
    img.removeAttribute('src'); // drawn once it's themed, so dark mode doesn't flash the light one
    const body = src.slice(src.indexOf(',') + 1);
    const got = src.startsWith('data:') ? Promise.resolve(src.includes(';base64,') ? decodeURIComponent(escape(atob(body))) : decodeURIComponent(body))
      : fetch(src, { credentials: 'same-origin' }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));
    got.then((text) => {
      img.dataset.bqSvg = '';
      if (problem(text)) { img.alt = img.alt || 'Diagram'; return; } // not one to show
      sources.set(img, text);
      paint(img);
    }).catch(() => { img.dataset.bqSvg = ''; img.alt = img.alt || 'Diagram'; });
  }
  // A ```svg block in the text, as an image.
  function block(text) {
    const img = document.createElement('img');
    img.className = 'md-svg';
    const why = problem(text);
    if (why) {
      const p = document.createElement('p');
      p.className = 'md-svg-problem';
      p.textContent = `This diagram ${why}`;
      return p;
    }
    img.alt = titleOf(text) || 'Diagram';
    sources.set(img, String(text));
    img.dataset.bqSvg = '';
    paint(img);
    return img;
  }
  function repaintAll() {
    for (const img of document.querySelectorAll('img[data-bq-svg]')) paint(img);
  }
  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.tagName === 'IMG') adopt(node);
    else for (const img of node.querySelectorAll('img')) adopt(img);
  }
  const start = () => {
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') {
          // a new address on an image (not one drawn here): read it again
          const src = m.target.getAttribute('src');
          if (m.target.tagName === 'IMG' && m.target.dataset.bqSvg !== 'loading' && src && !src.startsWith(OURS)) { sources.delete(m.target); adopt(m.target); }
          continue;
        }
        for (const n of m.addedNodes) scan(n);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    new MutationObserver(repaintAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaintAll);
    scan(document.documentElement);
  };
  if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start);
  return Object.assign(api, { block, repaintAll });
}));
