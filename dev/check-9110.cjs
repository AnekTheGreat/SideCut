// 91.1 gate - THE WHOLE ROW IS HIT, word by word.
//
// The owner: "lyrics should hit all of the words not just a few then switch to a new
// row, everything like Spotify dude".
//
// WHAT WAS WRONG. The pacer has marked the letters of every word the singer has passed
// as `lit` since 80.3.2 (the fill), and `#lyricsText.ll-on .lyric-word.current
// .lyric-letter.lit` was the only rule that painted them - scoped to `.current`. So the
// gold died on the frame a word stopped being the one being sung, and a word the 50 ms
// poll stepped over never showed at all. On screen: one gold word at a time, the rest of
// the row dim, then the next row. Exactly the report.
//
// THE FIX, in two halves:
//   * the pacer marks every word before the sung one as `sung`, so the row fills left to
//     right and a stepped-over word is shown as sung instead of staying dark;
//   * the stylesheet paints those marks: `lit` letters keep their gold wherever they sit
//     in the row, and a `sung` word is gold.
//
// The shipped `scPaceWords` is cut out of the page by name and brace and DRIVEN, at the
// page's own 50 ms poll, over three rows: an ordinary line, a fast line the poll has to
// step through, and a stamped line whose words are 20 ms apart. The stylesheet and the
// two clear loops are read where they sit.
//
//   node dev/check-9110.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function sliceFn(startKey, name) {
  const start = page.indexOf(startKey);
  if (start < 0) throw new Error('missing ' + startKey);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + startKey.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + name);
}
const grab = (n) => sliceFn('function ' + n + '(', n);

// ─── the fakes: just enough DOM for the pacer ────────────────────────────────
function cls() {
  const s = new Set();
  return {
    add: (c) => s.add(c),
    remove: (c) => s.delete(c),
    contains: (c) => s.has(c),
    toggle: (c, on) => { if (on === undefined) on = !s.has(c); on ? s.add(c) : s.delete(c); },
    _set: s
  };
}
function word(text, at) {
  const ds = {};
  if (at != null) ds.wordAt = String(at);
  return { textContent: text, dataset: ds, classList: cls(), querySelectorAll: () => [] };
}
function lineOf(words) {
  return {
    dataset: { wordwrap: '1' },
    classList: cls(),
    textContent: words.map((w) => w.textContent).join(' '),
    querySelectorAll: (sel) => (sel === '.lyric-word' ? words : [])
  };
}
function makePacer() {
  const ctx = {
    console: console, Math: Math, String: String, Number: Number, Array: Array,
    Object: Object, RegExp: RegExp, isFinite: isFinite, parseInt: parseInt,
    lyricsWordByWord: true,
    currentLyricsText: '',
    SC_LRC_TAG_SRC: "\\[\\s*\\d{1,3}\\s*[:：]\\s*\\d{1,2}(?:\\s*[.:．]\\s*\\d{1,3})?\\s*\\]",
    escapeHtml: (s) => String(s),
    lettersOn: () => false,                 // the word marks are what this gate drives
    scWordMeasureKick: () => {},
    scWordTrackId: () => null,
    scWordTimes: {},
    scWordEnv: null
  };
  vm.createContext(ctx);
  vm.runInContext('var SC_LRC_TAG_SRC = ' + JSON.stringify(ctx.SC_LRC_TAG_SRC) + ';', ctx);
  vm.runInContext([
    grab('scLrcTagRe'), grab('scPaceSegments'), grab('scSyllableCount'),
    grab('scEnsureWordSpans'), grab('scPickLitIdx'), grab('scWordSungTo'),
    grab('scSheetWordStarts'), grab('scMeasuredWordStarts'), grab('scLineWordsKey'),
    grab('scWordStartsForWindow'), grab('clearLetters')
  ].join('\n'), ctx);
  // scPaceWords reads SC_WORD_TAIL / SC_WORD_SPAN_MAX / scWordTimes, all declared near it.
  const tail = page.match(/var SC_WORD_TAIL = [0-9.]+;/);
  const spanMax = page.match(/var SC_WORD_SPAN_MAX = [0-9.]+;/);
  if (tail) vm.runInContext(tail[0], ctx);
  if (spanMax) vm.runInContext(spanMax[0], ctx);
  vm.runInContext(grab('scPaceWords') + '\n;globalThis.__pace = scPaceWords;', ctx);
  return ctx;
}

// Walk a row the way the page's 50 ms poll does, and keep what the sheet showed.
function drive(ctx, text, from, to, step, stamped) {
  const texts = String(text).split(/\s+/).filter(Boolean);
  const items = texts.map((t, i) => word(t, stamped ? from + i * stamped : null));
  const lineEl = lineOf(items);
  const seen = items.map(() => ({ current: false, sung: false }));
  let prefixOk = true;
  for (let now = from - 0.4; now <= to + 0.4 + 1e-9; now += (step || 0.05)) {
    ctx.__pace(lineEl, from, to, now);
    items.forEach((w, i) => {
      if (w.classList.contains('current')) seen[i].current = true;
      if (w.classList.contains('sung')) seen[i].sung = true;
    });
    // Left to right: no word may be marked while the one before it is not.
    let gap = false;
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1].classList.contains('current') || items[i - 1].classList.contains('sung');
      const cur = items[i].classList.contains('current') || items[i].classList.contains('sung');
      if (cur && !prev) gap = true;
    }
    if (gap) prefixOk = false;
  }
  return { lineEl: lineEl, items: items, seen: seen, prefixOk: prefixOk };
}

console.log('1. An ordinary row: every word is hit, and the row fills left to right');
{
  const ctx = makePacer();
  const r = drive(ctx, 'I got my head out the sunroof', 10, 14.5, 0.05, 0);
  const n = r.items.length;
  ok('the row has seven words', n === 7, n);
  ok('every word of the row was the sung word at some point',
    r.seen.every((s) => s.current), JSON.stringify(r.seen.map((s) => s.current)));
  ok('every word before the last was marked sung',
    r.seen.slice(0, n - 1).every((s) => s.sung), JSON.stringify(r.seen.map((s) => s.sung)));
  ok('the marks are always a prefix of the row (left to right)', r.prefixOk);
  ok('the last word is never marked sung while it is still being sung',
    !r.seen[n - 1].sung || r.seen[n - 1].current);
}

console.log('2. A fast row the poll steps through: no word is left dark');
{
  const ctx = makePacer();
  // Seven words in 600 ms: a 50 ms poll lands on three or four of them at most.
  const r = drive(ctx, 'one two three four five six seven', 20, 20.6, 0.05, 0);
  const n = r.items.length;
  const marked = r.seen.filter((s) => s.current || s.sung).length;
  ok('all seven words are shown as sung or being sung', marked === n, marked + '/' + n);
  ok('a word the poll stepped over carries the sung mark',
    r.seen.slice(0, n - 1).every((s) => s.sung || s.current), JSON.stringify(r.seen));
}

console.log('3. A stamped row (words 20 ms apart): the fill covers what the poll misses');
{
  const ctx = makePacer();
  const r = drive(ctx, 'hold me close and never let me go', 30, 34, 0.05, 0.02);
  const n = r.items.length;
  const marked = r.seen.filter((s) => s.current || s.sung).length;
  ok('every stamped word is shown', marked === n, marked + '/' + n);
  ok('the row still fills in order', r.prefixOk);
}

console.log('4. The stylesheet paints the marks the pacer sets');
{
  const css = page.slice(page.indexOf('<!-- Lyrics styles -->'), page.indexOf('<!-- Song info -->'));
  ok('sung letters keep their gold wherever they sit in the row',
    /#lyricsText\.ll-on \.lyric-word \.lyric-letter\.lit\{[^}]*color: var\(--gold\)/.test(css.replace(/\s+/g, ' ')));
  ok('the old .current-only rule is still there',
    /#lyricsText\.ll-on \.lyric-word\.current \.lyric-letter\.lit\{/.test(css));
  ok('a sung word is gold',
    /#lyricsText \.lyric-line \.lyric-word\.sung\s*\{[^}]*color: var\(--gold\)/.test(css.replace(/\s+/g, ' ')));
  ok('nothing in the sheet hides the sung mark again',
    !/\.lyric-word\.sung[^{]*\{[^}]*opacity/.test(css));
}

console.log('5. The pacer and the row change keep the marks honest');
{
  ok('the pacer sets both marks from one pass',
    /classList\.toggle\('current', wi === litIdx\)/.test(page) &&
    /classList\.toggle\('sung', wi < litIdx\)/.test(page));
  const tick = page.slice(page.indexOf('function startLyricsAutoScroll'), page.indexOf('let lastLyricsScrollTarget = -1;'));
  const clears = (tick.match(/w\.classList\.remove\('current'\); w\.classList\.remove\('sung'\);/g) || []).length;
  ok('both row-change clear loops take the sung mark off with the current one', clears === 2, clears);
  const wipe = page.slice(page.indexOf('function scLettersWipeOthers'), page.indexOf('function scLettersWipeOthers') + 700);
  ok('a finished row takes its fill with it',
    /classList\.remove\('sung'\)/.test(wipe));
}

console.log('6. Release facts');
{
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok('the page is 91.1', page.includes("const APP_VERSION = '91.1';"));
  ok('the shell cache is 91.1', /sidecut-shell-v91\.1/.test(sw));
  ok('the notes carry a 91.1 entry',
    /version: '91\.1', date: '[^']+', title: '[^']*[Ll]yrics/.test(page));
  ok('the version is two numbers, no third', /const APP_VERSION = '\d+\.\d+';/.test(page));
  const scripts = (page.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g) || [])
    .filter((s) => !/application\/ld\+json/.test(s));
  let bad = 0;
  scripts.forEach((s) => {
    const body = s.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    if (!body.trim()) return;
    try { new Function(body); } catch (e) { bad++; }
  });
  ok('all inline scripts parse', bad === 0, bad + ' broken');
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
