// 91.5 gate - THE LAST SONG IS NOT NAMED ON THE SCREEN.
//
// The owner, after 91.4: "I just wanted it to not play not to nor show". The play half
// was done - 91.3 stopped the boot restores and 91.4 stopped the boot from obeying a
// stored resume request. The show half was the toast inside scResumeRestoredSong, which
// named the last song by itself and was on the screenshot of the boot. The toast is gone;
// the press that starts the song is not.
//
//   node dev/check-9150.cjs
const fs = require('fs');
const path = require('path');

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

// =============================================================================
console.log('\n1. The resume plays the song and says nothing about it');
// =============================================================================
const resume = grab('scResumeRestoredSong');
ok('the function is still there', resume.length > 500);
ok('no toast call anywhere in it', !/toast\s*\(/.test(resume), (resume.match(/toast\s*\([^)]*/) || [''])[0]);
ok('the "Picked back up" string is gone from the page code', !/toast\(['"]Picked back up/.test(page));
ok('the song is still put on the element and played', /a\.play\(\)/.test(resume));
ok('the phone is still told it is playing', /mediaSetPlaybackState\('playing'\)/.test(resume));
ok('the widget is still pushed', /pushWidgetState\(t, true\)/.test(resume));
ok('the breadcrumb still records the start', /scGhostStep\('playing "/.test(resume));
ok('the press is still counted', /__scWidgetResumed/.test(resume));

// =============================================================================
console.log('\n2. The silence at boot is untouched');
// =============================================================================
const bootAt = page.indexOf('Welcome back — ${allTracks.length}');
const bootBlock = page.slice(bootAt, bootAt + 2600);
ok('the boot block is still found', bootAt > 0);
ok('the deck restore is still off (91.3)', /\/\/ restorePlaybackState\(\);/.test(bootBlock));
ok('nothing in the boot block calls the resume check (91.4)', !/scWidgetResumeCheck\(\)/.test(bootBlock));
ok('a request must still be newer than the page (91.4)',
  /if\(!\(_resAt > scPageBootAt \+ 500\)\)\{ scResumePollStop\(\); return; \}/.test(grab('scWidgetResumeCheck')));
ok('the foreground and widget doors still run it',
  /setTimeout\(function\(\)\{ scWidgetResumeCheck\(\); \}, 1200\);/.test(page) && /scWidgetResumeCheck\(\);\s*\n\s*\}catch\(e\)\{\}/.test(page));

// =============================================================================
console.log('\n3. Release facts');
// =============================================================================
ok('the page is 91.5', page.includes("const APP_VERSION = '91.5';"));
ok('the shell cache is 91.5', /sidecut-shell-v91\.5/.test(sw));
ok('the notes carry a 91.5 entry', /version: '91\.5', date: '[^']+', title: 'The last song stays quiet/.test(page));
ok('the 91.5 entry sits above 91.4', page.indexOf("version: '91.5'") < page.indexOf("version: '91.4'"));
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
const note = page.slice(page.indexOf("version: '91.5'"), page.indexOf("version: '91.4'"));
ok('the 91.5 note names nothing the Play channel filters',
  !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|\bto mp3\b|get song\b|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source)/i.test(note));
ok('and no bare download either', !/\bdownload/i.test(note));
ok('the repository memory carries this release', /^## 91\.5 /m.test(agents));
for (const bundle of ['updates.json', 'ota/updates.json', 'ota/manifest.json', 'ota-play/updates.json']) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
  ok('the bundle in ' + bundle + ' is this release', v === '91.5', v);
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
