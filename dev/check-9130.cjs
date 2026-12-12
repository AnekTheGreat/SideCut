// 91.3 gate - A BOOT LEAVES THE PLAYER EMPTY.
//
// The owner: "WHEN I BOOT THE APP IT SHOULDNT PICK BACK UP ON MY LAST PLAYED SONG".
//
// 91.0 made the restored song stop being started by the automatic doors, but it still
// put the song back: the deck got the saved track and its queue, the shelf got its own
// row on the bar, and both showed "Tap play to pick back up". The owner does not want
// the song back at all, so the boot path no longer calls either restore. What is saved
// stays saved - the rows are written on every play and read into `lastPlaybackState` -
// so a press from the widget, the lock screen or the earbuds can still resume it.
//
// This gate reads the boot path where it sits, drives nothing, and checks the release.
//
//   node dev/check-9130.cjs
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
function count(re) { return (page.match(re) || []).length; }

// Line comments are not calls: the boot carries a note naming each function it no longer
// calls, and the declaration itself ends in `(){`, not `();`. Only live code counts.
const code = page.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');

// 91.6.2 - THIS BLOCK IS REPINNED, WITH A NOTE, AND THE REASON IT CHANGED IS THE OWNER'S.
// 91.3 held that a boot calls neither restore: the deck restore was commented out because the
// song coming back looked like the song starting itself. 91.6.2 put the deck restore back - the
// owner's next screenshot was an empty bar on every launch, 0:00 / 0:00 and nothing named,
// while the app knew which song it was - and kept the half of 91.3 that matters: no sound until
// a press. So this block records where the last song comes from now, and still holds the shelf
// half, which no release has touched. The new gate is dev/check-9162.cjs.
console.log('1. Where the last song comes back');
{
  ok('the deck restore is defined once', count(/function restorePlaybackState\(/g) === 1,
    String(count(/function restorePlaybackState\(/g)));
  ok('the boot calls it again (91.6.2)', /try\{ restorePlaybackState\(\); \}/.test(page));
  ok('...as live code, not a note', !/^\s*\/\/ restorePlaybackState\(\);/m.test(page));
  ok('the shelf restore is defined once', count(/function scStreamRestoreLast\(/g) === 1,
    String(count(/function scStreamRestoreLast\(/g)));
  ok('nothing calls the shelf restore on a load', !/(^|[^\w.])scStreamRestoreLast\(\);/.test(code),
    (code.match(/scStreamRestoreLast\(\);/g) || []).join(','));

  // The boot block: the welcome toast is still followed by the deck restore.
  const bootAt = page.indexOf('Welcome back — ${allTracks.length}');
  ok('the boot still reaches the library', bootAt > 0, String(bootAt));
  const afterBoot = page.slice(bootAt, bootAt + 2600);
  ok('the boot says the song comes back and the sound does not',
    /91\.6\.2 - THE LAST SONG IS BACK ON THE DECK, AND IT STILL DOES NOT PLAY/.test(afterBoot));

  // The shelf's settle() is the other road that put a song back on the bar.
  const settleAt = page.indexOf('function settle(){');
  const settle = page.slice(settleAt, settleAt + 1400);
  ok('the shelf load settles without restoring the last song',
    settleAt > 0 && !/scStreamRestoreLast\(\);/.test(settle), settle.slice(-180));
  ok('and it says so', /91\.3 - THE SHELF DOES NOT PUT THE LAST SONG BACK ON THE BAR/.test(page));
}

console.log('2. The last song is still remembered for a real press');
{
  const save = page.slice(page.indexOf('function savePlaybackState('), page.indexOf('async function loadFromDB('));
  ok('a play still saves the deck row', /key: 'playback'/.test(save));
  ok('a shelf song still saves its row', /key: 'streamLast'/.test(page));
  ok('the last played stamp is still written', /key: 'lastPlayed'/.test(page));
  ok('the boot still reads the saved deck row', /lastPlaybackState = metaMap\.playback \|\| null;/.test(page));
  const resume = page.slice(page.indexOf('function scResumeRestoredSong('), page.indexOf('function scWidgetResumeCheck('));
  ok('a press from outside still rebuilds the queue from that row',
    /var st = lastPlaybackState \|\| null;/.test(resume) && /queue = ids\.filter/.test(resume));
  ok('the press still plays it', /var p = a\.play\(\);/.test(resume));
  ok('the two resume doors are still wired', /window\.__scWidgetResumeCheck = scWidgetResumeCheck;/.test(page));
}

console.log('3. Release facts');
{
  ok('the page is 91.3', page.includes("const APP_VERSION = '91.3';"));
  ok('the shell cache is 91.3', /sidecut-shell-v91\.3/.test(sw));
  ok('the notes carry a 91.3 entry',
    /version: '91\.3', date: '[^']+', title: 'A boot leaves the player empty/.test(page));
  ok('the 91.3 entry sits above 91.2', page.indexOf("version: '91.3'") < page.indexOf("version: '91.2'"));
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
  const note = page.slice(page.indexOf("version: '91.3'"), page.indexOf("version: '91.2'"));
  ok('the 91.3 note names nothing the Play channel filters',
    !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|\bto mp3\b|get song\b|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source)/i.test(note));
  ok('and no bare download either', !/\bdownload/i.test(note));
  ok('the repository memory carries this release', /^## 91\.3 /m.test(agents));
  for (const bundle of ['updates.json', 'ota/updates.json', 'ota/manifest.json', 'ota-play/updates.json']) {
    let v = null;
    try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
    ok('the bundle in ' + bundle + ' is this release', v === '91.3', v);
  }
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
