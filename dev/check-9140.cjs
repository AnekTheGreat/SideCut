// 91.4 gate - A BOOT NEVER PLAYS THE SONG A STORED REQUEST NAMES.
//
// The owner, over a screenshot of the app just opened: "Picked back up on "GTA 7"" over
// the Home screen, the player at 0:01 and a pause button. 91.3 stopped the page's own
// restores from loading the last song, so the song was started by the other door: the
// widget plugin stores a resume request before it opens the app, the page read it at boot
// and pressed play on it. The page now obeys a request only when it was stamped after
// this page started, so a press made while the app is open still plays and a boot does
// not. The boot no longer asks at all.
//
// This gate cuts the shipped function out of index.html and drives it against a fake
// bridge - it does not read it and hope - and then checks the release facts.
//
//   node dev/check-9140.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const i = page.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 1); }
  }
  throw new Error('unbalanced function ' + name);
}
const base = { Math, Date, String, Number, Array, Object, JSON, Promise, setTimeout, clearInterval, setInterval, isFinite, console };

// =============================================================================
console.log('\n1. A request made before this page was started is not a press');
// =============================================================================
const BOOT = Date.now();
function run(res) {
  return new Promise((resolve) => {
    const calls = { resume: 0, start: 0, stop: 0 };
    const sb = Object.assign({}, base, {
      Capacitor: { nativePromise() { return Promise.resolve(null); } },
      scWidgetResumeBusy: false,
      scPageBootAt: BOOT,
      scResumePollStop() { calls.stop++; },
      scResumePollStart() { calls.start++; },
      scKeySoundPlaying: () => false,
      scResumeRestoredSong() { calls.resume++; return true; }
    });
    sb.window = sb;
    vm.createContext(sb);
    vm.runInContext(grab('scWidgetResumeCheck'), sb, { filename: 'unit-9140-check.js' });
    sb.scWidgetBridge = () => Promise.resolve(res);
    sb.scWidgetResumeCheck();
    setTimeout(() => resolve(calls), 20);
  });
}

Promise.all([
  run({ resume: true, at: BOOT - 900 }),        // stored before this page booted
  run({ resume: true, at: BOOT + 1200 }),       // made while this page is running
  run({ resume: true, at: BOOT - 10 * 60 * 1000 }),
  run({ resume: true })                         // an older APK, no stamp
]).then(([cold, warm, stale, unstamped]) => {
  ok('a request from before the page booted starts nothing', cold.resume === 0, JSON.stringify(cold));
  ok('...and it does not start the retry loop', cold.start === 0, JSON.stringify(cold));
  ok('a request made while the app is open still plays', warm.resume === 1 && warm.start === 1, JSON.stringify(warm));
  ok('a request ten minutes old is dropped', stale.resume === 0, JSON.stringify(stale));
  ok('an unstamped request from an older APK is dropped too', unstamped.resume === 0, JSON.stringify(unstamped));

  const check = grab('scWidgetResumeCheck');
  ok('the rule is the page\'s own start time', /if\(!\(_resAt > scPageBootAt \+ 500\)\)\{ scResumePollStop\(\); return; \}/.test(check), check.slice(0, 200));
  ok('the two-minute window is still there', /Date\.now\(\) - _resAt\) > 120000/.test(check));
  ok('the start time is declared once, above the check', /var scPageBootAt = Date\.now\(\);/.test(page));

  // =========================================================================
  console.log('\n2. The boot does not ask the widget bridge at all');
  // =========================================================================
  const bootAt = page.indexOf('Welcome back — ${allTracks.length}');
  const bootBlock = page.slice(bootAt, bootAt + 2600);
  ok('the boot block is still found', bootAt > 0);
  ok('the four boot asks are gone', !/\[700, 2500, 5000, 8000\]/.test(bootBlock), bootBlock.slice(0, 160));
  ok('and nothing in the boot block calls the resume check', !/scWidgetResumeCheck\(\)/.test(bootBlock));
  ok('the boot says why', /91\.4 - AND A REQUEST FROM BEFORE THIS PAGE IS NOT A PRESS ON THIS PAGE/.test(bootBlock));
  ok('the deck restore is still off (91.3)', /\/\/ restorePlaybackState\(\);/.test(bootBlock));

  // The two doors that still let a real press through are unchanged.
  ok('the foreground check still runs the resume check', /setTimeout\(function\(\)\{ scWidgetResumeCheck\(\); \}, 1200\);/.test(page));
  ok('the widget poll still runs it', /scWidgetResumeCheck\(\);\s*\n\s*\}catch\(e\)\{\}/.test(page));
  ok('a real press still resumes', /function scResumeRestoredSong\(/.test(page));

  // =========================================================================
  console.log('\n3. Release facts');
  // =========================================================================
  ok('the page is 91.4', page.includes("const APP_VERSION = '91.4';"));
  ok('the shell cache is 91.4', /sidecut-shell-v91\.4/.test(sw));
  ok('the notes carry a 91.4 entry',
    /version: '91\.4', date: '[^']+', title: 'The last song stays silent/.test(page));
  ok('the 91.4 entry sits above 91.3', page.indexOf("version: '91.4'") < page.indexOf("version: '91.3'"));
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
  const note = page.slice(page.indexOf("version: '91.4'"), page.indexOf("version: '91.3'"));
  ok('the 91.4 note names nothing the Play channel filters',
    !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|\bto mp3\b|get song\b|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source)/i.test(note));
  ok('and no bare download either', !/\bdownload/i.test(note));
  ok('the repository memory carries this release', /^## 91\.4 /m.test(agents));
  for (const bundle of ['updates.json', 'ota/updates.json', 'ota/manifest.json', 'ota-play/updates.json']) {
    let v = null;
    try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
    ok('the bundle in ' + bundle + ' is this release', v === '91.4', v);
  }

  console.log('\n' + pass + ' assertions, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
});
