// 91.6 gate - THE LYRICS FILL IS ONE CONTINUOUS WIPE, AND EVERY WORD FINISHES.
//
// The owner: "FIX THE LYRICS IT SHOULD NICE AND SMOOTH REACHING THE ENDS OF EVERY WORD
// AS AMAZING AS SPOTIFY".
//
// WHAT WAS STILL WRONG AFTER 91.1. 91.1 made the row fill and keep its gold, but the fill
// was still a `lit` class flipped once per 50 ms poll. Two things followed from that:
//   * the gold moved in steps of up to five letters, so it read as a switch, not a wipe;
//   * a word whose own seconds ran past the poll that saw it, and especially one the line
//     change caught, was left part lit - the row switched away in the middle of a word.
//
// THE FIX. Every letter of the sung word is given its own pair of seconds (scFillTimes,
// from the recording's letter timing when it has one, from the letters' weights when it
// does not), the last pair always ends exactly on the word's own end, and a
// requestAnimationFrame runner (scSweepTick) fills each letter from those seconds through
// the CSS variable `--lf`. The row that leaves is filled to its end before it is left
// behind, and it keeps that fill while the new row is sung.
//
// The two pure functions are cut out of the page by name and brace and DRIVEN; the pacer,
// the runner, the row change, the stylesheet and the Wrap are read where they sit.
//
//   node dev/check-9160.cjs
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
function sliceFn(startKey) {
  const start = page.indexOf(startKey);
  if (start < 0) throw new Error('missing ' + startKey);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + startKey.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + startKey);
}
const grab = (n) => sliceFn('function ' + n + '(');

function makeFill() {
  const ctx = {
    console: console, Math: Math, String: String, Number: Number, Array: Array,
    Object: Object, isFinite: isFinite, parseInt: parseInt
  };
  vm.createContext(ctx);
  vm.runInContext([
    grab('scFillAt'), grab('scFillTimes'),
    ';globalThis.__fillAt = scFillAt; globalThis.__fillTimes = scFillTimes;'
  ].join('\n'), ctx);
  return ctx;
}
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
// How much of a whole word is gold at `t`: every letter's own fill, added up.
function wordFill(ctx, pairs, t) {
  return sum(pairs.map((p) => ctx.__fillAt(t, p.t0, p.t1)));
}

console.log('1. One pair of seconds per letter, in order, ending on the word');
{
  const ctx = makeFill();
  const pairs = ctx.__fillTimes(null, 10, 11, [1, 1, 1, 1]);
  ok('a four-letter word has four pairs', pairs.length === 4, pairs.length);
  ok('the last pair ends exactly on the word\'s end', pairs[3].t1 === 11, pairs[3].t1);
  ok('the first pair starts at the word\'s start', pairs[0].t0 === 10, pairs[0].t0);
  const ordered = pairs.every((p, i) => i === 0 || (p.t0 >= pairs[i - 1].t0 && p.t0 >= pairs[i - 1].t1 - 1e-9));
  ok('a letter never starts before the one before it has begun', ordered, JSON.stringify(pairs));
  ok('a pair is never inside out', pairs.every((p) => p.t1 > p.t0));

  const one = ctx.__fillTimes(null, 20, 20.6, [1]);
  ok('a one-letter word is one pair', one.length === 1 && one[0].t1 === 20.6, JSON.stringify(one));

  const times = ctx.__fillTimes([10.0, 10.2, 10.35, 10.5], 10, 11, [1, 1, 1, 1]);
  ok('the recording\'s own letter times are used as they are', times[0].t0 === 10 && times[1].t0 === 10.2,
    JSON.stringify(times));
  ok('...and a letter is full exactly when the next one begins',
    times[0].t1 === times[1].t0 && times[1].t1 === times[2].t0, JSON.stringify(times));
  ok('...so the word still ends on its own end, not on the last measured letter',
    times[3].t1 === 11, times[3].t1);
}

console.log('2. The fill reaches the end of every word, and it never goes backwards');
{
  const ctx = makeFill();
  [[null, [1, 2, 1, 3, 1]], [[10.0, 10.05, 10.4, 10.42], null]].forEach(([times, weights], round) => {
    const pairs = ctx.__fillTimes(times || null, 10, 11, weights || null);
    const label = round ? 'measured ' : 'weighted ';
    ok(label + 'word: every letter is dark at the word\'s start',
      pairs.every((p) => ctx.__fillAt(10, p.t0, p.t1) <= 0.001 || p.t0 === 10));
    ok(label + 'word: every letter is full at the word\'s end',
      pairs.every((p) => ctx.__fillAt(11, p.t0, p.t1) === 1));
    let prev = -1, mono = true, jump = 0;
    for (let t = 9.9; t <= 11.1001; t += 0.01) {
      const now = wordFill(ctx, pairs, t);
      if (now < prev - 1e-9) mono = false;
      if (prev >= 0) jump = Math.max(jump, now - prev);
      prev = now;
    }
    ok(label + 'word: the fill only grows, never falls back', mono);
    // 10 ms of one letter at most, plus a hair for two letters starting together.
    ok(label + 'word: the wipe is continuous, not a jump of a whole word', jump <= 0.6, jump.toFixed(3));
    ok(label + 'word: it is complete before the next word can begin', wordFill(ctx, pairs, 11) === pairs.length);
  });
  const clamp = ctx.__fillTimes([10.5, 10.9, 10.95], 10, 10.6, [1, 1, 1]);
  ok('a letter timed past the word\'s end is held inside it', clamp.every((p) => p.t0 <= 10.6 && p.t1 <= 10.6 + 1e-9),
    JSON.stringify(clamp));
  ok('...and the word still ends complete', ctx.__fillAt(10.6, clamp[2].t0, clamp[2].t1) === 1);
}

console.log('3. The pacer hands the row to the runner, and the runner keeps the time');
{
  const pacer = grab('scPaceWords');
  ok('the pacer builds the letter times it will paint from', /scFillTimes\(ltimes, litFrom, litTo, wts\)/.test(pacer));
  ok('...and starts the runner with them', /scSweepStart\(plan\)/.test(pacer));
  ok('...and no longer lights letters from the 50 ms poll',
    !/classList\.toggle\('lit', \(nowSec \+ 0\.02\) >= ltimes\[li\]\)/.test(pacer));
  ok('the word marks 91.1 added are still set in one pass',
    /classList\.toggle\('current', wi === litIdx\)/.test(pacer) && /classList\.toggle\('sung', wi < litIdx\)/.test(pacer));
  const tick = grab('scSweepTick');
  ok('the runner paints every letter of the sung word', /scSweepFill\(L\.el, scFillAt\(t, L\.t0, L\.t1\)\)/.test(tick));
  ok('...at the screen\'s own frame rate', /scSweepNext\(scSweepTick\)/.test(tick));
  ok('...standing still when the sound is paused', /p\.playing \? age \/ 1000 : 0/.test(tick));
  ok('...and it stops itself when the poll stops', /age > 4000/.test(tick));
  ok('the frame call is guarded for a page without it', /typeof requestAnimationFrame === 'function'/.test(grab('scSweepNext')));
  ok('a fill of one is what marks a letter lit', /f >= 0\.999/.test(grab('scSweepFill')));
  const fill = grab('scSweepFill');
  ok('...and the amount lives in a CSS variable', /setProperty\('--lf'/.test(fill));
}

console.log('4. The row that leaves is finished, and it keeps its fill');
{
  const wipe = grab('scLettersWipeOthers');
  const at = wipe.indexOf("classList.remove('sung')");
  ok('the row that just finished is filled to its end', /scSweepFinish\(keepPrev\)/.test(wipe));
  ok('...and it is not wiped with the older rows', /rows\[i\] === keepPrev/.test(wipe));
  ok('...so a word is never left half lit by a line change', at > 0 && at < 700, at);
  ok('a cleared letter goes back to no gold at all', /setProperty\('--lf', '0'\)/.test(grab('clearLetters')));
}

console.log('5. The stylesheet paints the amount the runner writes');
{
  const css = page.slice(page.indexOf('<!-- Lyrics styles -->'), page.indexOf('<!-- Song info -->'))
    .replace(/\s+/g, ' ');
  ok('a letter draws its gold from the wipe amount', /--lf, 0\) \* 100%\)/.test(css));
  ok('...clipped to the glyph, so it is a wipe and not a tint', /-webkit-background-clip: text/.test(css));
  ok('...and the letter itself is not painted twice', /-webkit-text-fill-color: transparent/.test(css));
  ok('the 91.1 gold rules are still where they were',
    /#lyricsText\.ll-on \.lyric-word \.lyric-letter\.lit\{[^}]*color: var\(--gold\)/.test(css));
  ok('...and the row fill for the word marks is still there',
    /#lyricsText \.lyric-line \.lyric-word\.sung\s*\{[^}]*color: var\(--gold\)/.test(css));
}

console.log('6. SideCut Wrap: a story with a progress line');
{
  ok('the sheet has a progress line over the cards',
    page.includes('id="wrapProg"') && page.includes('id="wrapProgFill"'));
  const wrapCss = page.slice(page.indexOf('#wrapProg{'), page.indexOf('#settingsPaneWrap .wrap-card'));
  ok('...that the stylesheet can fill', /#wrapProgFill\{[^}]*width:0/.test(wrapCss.replace(/\s+/g, ' ')));
  ok('a card arrives with motion instead of appearing', /#wrapCard\.wrap-in > \*\{ animation:wrapCardIn/.test(wrapCss.replace(/\s+/g, ' ')));
  ok('...and nothing moves for a phone that asked for less', /prefers-reduced-motion: reduce/.test(wrapCss));
  const paint = grab('scWrapPaint');
  ok('the paint sets how far through the story you are', /wrapProgFill/.test(paint) && /progFill\.style\.width/.test(paint));
  ok('...and restarts the card\'s motion', /classList\.add\('wrap-in'\)/.test(paint));
  ok('the last button still becomes Done', /scWrapAt >= scWrapDeck\.length - 1 \? 'Done' : 'Next'/.test(paint));
  ok('a swipe moves one card', /touchstart/.test(page) && /touchend/.test(page) && /scWrapStep\(dx < 0 \? 1 : -1\)/.test(page));
  ok('the year card opens with the numbers', /' minute' : ' minutes'/.test(grab('scWrapSlides')));
  ok('your top artist says its share of the year', /% of everything you played in/.test(grab('scWrapSlides')));
  ok('there is a card for the artists you came back to', /The artists you came back to/.test(grab('scWrapSlides')));
  ok('...and the figures it needs are read off the year', /yearTopArtists: yearArtists\.slice\(0, 5\)/.test(grab('scWrapData')));
  ok('names on that card are escaped before they are drawn', /escapeHtml\(r\.left/.test(paint));
}

console.log('7. Release facts');
{
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  ok('the page is 91.6', page.includes("const APP_VERSION = '91.6';"));
  ok('the shell cache is 91.6', /sidecut-shell-v91\.6/.test(sw));
  ok('the notes carry a 91.6 entry', /version: '91\.6', date: '[^']+', title: '[^']*[Ll]yrics/.test(page));
  // 91.6.1 - one line repinned, with a note: a fix shipped inside a release takes a third
  // number (the APP_VERSION comment, and 72.5.1 before it). What this line holds is that the
  // page states one plain dotted version and no suffix or build tag.
  ok('the version is plain numbers, no suffix', /const APP_VERSION = '\d+\.\d+(\.\d+)?';/.test(page));
  const scripts = (page.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g) || [])
    .filter((s) => !/application\/ld\+json/.test(s));
  let bad = 0;
  scripts.forEach((s) => {
    const body = s.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    if (!body.trim()) return;
    try { new Function(body); } catch (e) { bad++; }
  });
  ok('all inline scripts parse', bad === 0, bad + ' broken');
  [['updates.json', 'updates.json'], ['manifest.json', 'manifest.json'],
    ['ota/updates.json', 'the bundle channel'], ['ota-play/updates.json', 'the Play channel']].forEach(([f, label]) => {
    let v = '';
    try { v = String(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).version || ''); } catch (e) { v = 'unreadable'; }
    ok(label + ' reads 91.6', v === '91.6', v);
  });
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
