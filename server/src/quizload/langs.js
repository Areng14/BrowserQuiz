'use strict';
// Whether each language can run a code question (code.js).
const T = require('../../../public/teacher/types.js');
const B = require('../bans');
const { langName } = require('./common');

// Names each language can't use for a function, parameter, class or field (its keywords, and names the
// harness or the language's standard library already has where students' code lives).
const words = (t) => new Set(t.split(/\s+/));
const C_WORDS = 'auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false NULL main';
const LANG_RESERVED = {
  javascript: words('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await arguments eval undefined NaN Infinity module exports require globalThis process console'),
  c: words(C_WORDS + ' abs labs printf scanf puts malloc calloc realloc free exit strlen strcmp strcpy strcat memcpy memset index rindex time pow sqrt floor ceil round log exp sin cos tan fabs rand srand qsort bsearch atoi atof y0 y1 j0 j1'),
  cpp: words(C_WORDS + ' alignas alignof and and_eq asm bitand bitor catch char8_t char16_t char32_t class compl concept consteval constexpr constinit const_cast co_await co_return co_yield decltype delete dynamic_cast explicit export friend mutable namespace new noexcept not not_eq nullptr operator or or_eq private protected public reinterpret_cast requires static_assert static_cast template this thread_local throw try typeid typename using virtual wchar_t xor xor_eq std'),
};
LANG_RESERVED.typescript = LANG_RESERVED.javascript;
LANG_RESERVED.go = words('break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var main init this nil true false iota');
LANG_RESERVED.rust = words('as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while abstract become box do final macro override priv typeof unsized virtual yield try union main new bq sol');
LANG_RESERVED.csharp = words('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while var dynamic await async yield value Main BQ BQMain');
// Types a declared class would hide in C#.
const OTHER_TAKEN = {
  csharp: words('Console Exception Convert Tuple Array List Dictionary HashSet Queue Stack Math String Object Action Func Task Solution BQ BQMain'),
};
// Rust's own types, which a declared class would hide.
const RUST_TAKEN = words('Vec String Option Box Some None Ok Err Result HashMap HashSet BTreeMap BTreeSet VecDeque BinaryHeap Rc RefCell Self Solution');
// JavaScript's own classes, which a declared class would hide from the harness.
const JS_TAKEN = words('Array Map Set WeakMap WeakSet Object Function Promise Error Date JSON Math Number String Boolean Symbol RegExp BigInt Reflect Proxy Buffer Intl Atomics');

// Why one language can't run the question, or null: names it reserves, types or values it doesn't have
// (C has no classes to write or maps; C++, Go and Rust no null string; C, C++ and Go only ASCII chars),
// overloads, bans and speed tests where it has none, a speed test without its reference solution.
// ctx: { overloaded: a method name used twice, or null; reference: { lang: code } }.
function languageProblem(where, out, lang, D, ctx) {
  const name = langName(lang);
  const names = [];
  if (out.mode === 'method') names.push(out.signature.name, ...out.signature.params.map((p) => p.name));
  else names.push(out.class.name, ...out.class.constructor.map((p) => p.name), ...out.class.methods.flatMap((m) => [m.name, ...m.params.map((p) => p.name)]));
  const fields = [];
  for (const [n, fs] of Object.entries(D || {})) { names.push(n); fields.push(...fs.map((f) => f.name)); }
  const bad = [...names, ...fields].find((n) => LANG_RESERVED[lang] && LANG_RESERVED[lang].has(n));
  if (bad) return `${where}: "${bad}" can't be a name in ${name}. Pick another, or leave ${name} out.`;
  const classes = [...Object.keys(D || {}), ...(out.mode === 'class' ? [out.class.name] : [])];
  const taken = T.isJs(lang) ? JS_TAKEN : lang === 'rust' ? RUST_TAKEN : OTHER_TAKEN[lang];
  const t = taken && classes.find((n) => taken.has(n));
  if (t) return `${where}: "${t}" is already a ${T.isJs(lang) ? 'JavaScript' : name} class. Pick another name.`;
  if (ctx.overloaded && (['python', 'go', 'rust'].includes(lang) || T.isJs(lang))) {
    return `${where}: there are two methods named ${ctx.overloaded}. Overloads only work in Java, C++ and C# (${name} can't have two methods with one name).`;
  }
  if (out.ban && B.bansFor(out.ban, lang).length) {
    if (!B.BAN_LANGS.includes(lang)) return `${where}: "ban" doesn't work in ${name}. Give it per language, like { "java": [...] }, and leave ${name} out.`;
    // One list for several languages: "Arrays.sort" is Java's; in C++, Go or C# that class means something else.
    const qualified = Array.isArray(out.ban) && ctx.languages.length > 1 && !B.LIST_QUALIFIED.includes(lang) && out.ban.find((e) => e.includes('.'));
    if (qualified) return `${where}: "ban" lists "${qualified}", which doesn't name the same thing in ${name}. Give it per language, like { "java": ["${qualified}"], "${lang}": [...] }.`;
    // JavaScript's are tripwires on its builtins, so each has to be one (a list for several languages can
    // have other languages' names in it).
    if (T.isJs(lang) && (!Array.isArray(out.ban) || ctx.languages.length === 1)) {
      const unknown = B.bansFor(out.ban, lang).find((e) => !B.jsKnows(e));
      if (unknown) return `${where}: "${unknown}" isn't in ${name}'s library. Use a method ("sort"), a class ("Map") or Class.method ("Math.max", "Array.sort").`;
    }
  }
  const tests = [...out.tests.sample.map((x, i) => [`tests.sample[${i}]`, x]), ...out.tests.hidden.map((x, i) => [`tests.hidden[${i}]`, x])];
  if (tests.some(([, x]) => x.speed)) {
    if (!T.hasSpeed(lang)) return `${where}: speed tests only work in Java, Python, JavaScript and TypeScript, so take them out or leave ${name} out.`;
    if (!ctx.reference[lang]) return `${where}: speed tests are timed against the reference solution, so add one for ${name}.`;
  }
  if (lang === 'c') {
    if (out.mode === 'class') return `${where}: C has no classes, so a "write a class" question can't include C.`;
    for (const ty of [out.signature.returns, ...out.signature.params.map((p) => p.type)]) {
      const why = T.unsupported('c', ty, D);
      if (why) return `${where}: ${ty} doesn't work in C (${why}). Leave C out.`;
    }
    for (const [n, fs] of Object.entries(D || {})) {
      const f = fs.find((x) => T.elementType(x.type) || T.mapTypes(x.type));
      if (f) return `${where}.types.${n}: in C a class can only hold numbers, booleans, chars, strings and other classes, not ${f.type}. Leave C out.`;
    }
  }
  if (!T.isNative(lang)) return null;
  const check = (w, ty, v) => { const why = T.fits(lang, ty, v, D); return why ? `${where}.${w}: ${why}, so this test can't run in ${name}.` : null; };
  for (const [w, x] of tests) {
    if (out.mode === 'method') {
      for (let k = 0; k < x.args.length; k++) { const p = check(`${w} argument ${k + 1}`, out.signature.params[k].type, x.args[k]); if (p) return p; }
      if (x.expected !== undefined) { const p = check(`${w} expected`, out.signature.returns, x.expected); if (p) return p; }
      continue;
    }
    for (let k = 0; k < x.steps.length; k++) {
      const st = x.steps[k];
      if (st.new) { for (let j = 0; j < st.new.length; j++) { const p = check(`${w}.steps[${k}]`, out.class.constructor[j].type, st.new[j]); if (p) return p; } continue; }
      const m = (st.m != null && out.class.methods[st.m]) || out.class.methods.find((y) => y.name === st.call);
      for (let j = 0; j < st.args.length; j++) { const p = check(`${w}.steps[${k}]`, m.params[j].type, st.args[j]); if (p) return p; }
      if (st.expect !== undefined) { const p = check(`${w}.steps[${k}] expect`, m.returns, st.expect); if (p) return p; }
    }
  }
  return null;
}

module.exports = { languageProblem };
