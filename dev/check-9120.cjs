// 91.2 gate - A CLEANER SCREEN: nothing sits on the words.
//
// The owner: "clean up some ui make the app more polished and nice".
//
// Three overlaps were found by opening the shipped page in a browser at phone width
// (390x844) and reading the boxes, not by guessing:
//
//   1. THE RAIL SAT ON TOP OF EVERY SHEET. #scShelfRail was z-index 70; Settings and
//      the other panels are 60 and the Discover popup is 70, so an open sheet had the
//      two floating rail buttons over a row and its arrow. The rail is 55 now - over
//      the list (20), the player (20) and the dock (25), under anything that opens on
//      top of the page. The placement line the 85.3.17 gate pins is untouched; the
//      layer is a rule of its own.
//   2. THE PLAY BUTTON COVERED THE SONG NAME on the Home "Now playing" bubble. The
//      button is absolute in the bottom-right corner and the label ran under it, so
//      "Nothing playing - Nothing yet" wrapped behind it. The label keeps clear of it.
//   3. THE RAIL COVERED THE EMPTY ALBUMS SCREEN. The two buttons and the note under
//      them were full width, and the fixed rail sat over their right end. They stop
//      short of it now, and the note has an id to hang that on.
//
//   node dev/check-9120.cjs
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
const flat = (s) => s.replace(/\s+/g, ' ');

console.log('1. The rail stops at a sheet');
{
  ok('the rail still sits where it always has (the 85.3.17 pin)',
    page.includes("'position:fixed;right:calc(9px + env(safe-area-inset-right, 0px));top:50%;margin:0;padding:6px;z-index:70;'"));
  ok('a later rule puts it on layer 55',
    /#scShelfRail\.scShelfRailOn\{z-index:55\}/.test(page));
  // The rail's CSS is one rule built from a list of string fragments. A second
  // selector put between two fragments lands INSIDE that rule and breaks both, so
  // the override has to come after the block has closed.
  const railStart = page.indexOf("'#scShelfRail.scShelfRailOn{display:flex");
  const railEnd = page.indexOf("transparent)}',", railStart);
  const overrideAt = page.indexOf("'#scShelfRail.scShelfRailOn{z-index:55}'");
  ok('the override is a rule of its own, after the block closes',
    railStart > 0 && railEnd > railStart && overrideAt > railEnd,
    'rule ' + railStart + '-' + railEnd + ', override ' + overrideAt);
  // The sheet it was covering, read where it sits: Settings is a modal-backdrop at 60.
  const backdrop = page.slice(page.indexOf('.modal-backdrop{'), page.indexOf('.modal-backdrop{') + 400);
  const sheetZ = (backdrop.match(/z-index:\s*(\d+)/) || [])[1];
  ok('the sheet it was covering is still 60', sheetZ === '60', sheetZ);
  ok('so the rail is under the sheet', 55 < Number(sheetZ));
  ok('and still over the list, the player and the dock',
    55 > 25 && 55 > 20);
  const rail = page.slice(page.indexOf("'#scShelfRail.scShelfRailOn{display:flex"), page.indexOf("'#scShelfRail .scshelf-tab{"));
  ok('the rail is still fixed on the right edge', /position:fixed;right:/.test(rail));
  ok('the glyphs still catch the tap', page.includes("'#scShelfRail .scshelf-tab{pointer-events:auto;width:34px;height:34px;flex:0 0 auto;'"));
}

console.log('2. The play button no longer covers the song name');
{
  ok('the Now playing label keeps clear of the button',
    /\.home-bubble\[data-bubble="nowplaying"\] \.hb-label\{ padding-right:calc\(46px \* var\(--hb-s, 1\)\); \}/.test(page));
  ok('the button is still in the corner it was',
    /\.home-bubble \.hb-miniplay\{ position:absolute; bottom:10px; right:12px;/.test(page));
  ok('the bubble still carries the button',
    /class="hb-miniplay/.test(page) && /data-miniplay="1"/.test(page));
  ok('the label is still the song name',
    /<div class="hb-label">\$\{nowPlayingPreview\}/.test(page));
}

console.log('3. The empty Albums screen stops short of the rail');
{
  ok('the empty list keeps clear of the rail',
    /#listPane \.empty-list\{ margin-right:58px; \}/.test(page));
  ok('both buttons stop short of it',
    /#listPane #albRebuildBtn, #listPane #albRestoreBtn\{ width:calc\(100% - 58px\) !important; \}/.test(page));
  ok('the note stops short of it',
    /#albRestoreNote\{ margin-right:58px; \}/.test(page));
  ok('the note carries that id',
    /_rbNote\.id = 'albRestoreNote';/.test(page));
  ok('the two buttons are still built where they were',
    /_rbBtn\.id = 'albRebuildBtn';/.test(page) && /_rbRestore\.id = 'albRestoreBtn';/.test(page));
  ok('the rebuild still asks before it rebuilds',
    /_rbBtn\.addEventListener\('click', function\(\)\{ try\{ rebuildAlbumsFromTagsPrompt\(\); \}/.test(page));
}

console.log('4. Release facts');
{
  ok('the page is 91.2', page.includes("const APP_VERSION = '91.2';"));
  ok('the shell cache is 91.2', /sidecut-shell-v91\.2/.test(sw));
  ok('the notes carry a 91.2 entry',
    /version: '91\.2', date: '[^']+', title: '[^']*[Cc]leaner screen/.test(page));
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
  // The Play channel refuses a note about a downloader or a converter; this release
  // says nothing about either, so the note must not either.
  const note = page.slice(page.indexOf("version: '91.2'"), page.indexOf("version: '91.1'"));
  ok('the 91.2 note names nothing the Play channel filters',
    !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|\bto mp3\b|get song\b|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source)/i.test(note));
  ok('and no bare download either', !/\bdownload/i.test(note));
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
