// 91.7.4 - the second source is a full-build path only.
//
// What it proves:
//   * both call sites of the open catalogue sit behind !SC_IS_PLAY, so a Play
//     page built from this page never asks the unrestricted search;
//   * the full build still has both call sites and the version moved on.
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

const fails = [];
function check(name, cond, extra) {
  if (cond) { console.log('PASS ' + name); return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
  console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
}

check(
  'the search fallback is guarded',
  /if\(!SC_IS_PLAY\)\{[\s\S]{0,400}?var _archC = await scArchiveCandidates\(/.test(html),
  'the ungated fallback is still on the page'
);
check(
  'the second-source call is guarded',
  html.includes("if(!SC_IS_PLAY && (!audio || !dec) && !(cands.length && String(cands[0].videoId || '').indexOf('ia:') === 0)){"),
  'the ungated second-source call is still on the page'
);
check(
  'the fallback is called exactly once, and only inside the guard',
  (html.match(/var _archC = await scArchiveCandidates\(/g) || []).length === 1,
  'unexpected count'
);
check(
  'the full build still calls the second source',
  html.includes('var _archHit = await scArchiveTry(meta, expectedSec, onStatus, runUsed);')
);
// 91.7.5 moves the version and the cache on without touching the guard.
check('the page is 91.7.4 or later', /const APP_VERSION = '91\.7\.[4-9]';/.test(html), (html.match(/const APP_VERSION = '[^']*'/) || [''])[0]);
check('the changelog carries 91.7.4', html.includes("{ version: '91.7.4'"));
check('the shell cache moved past 91.7.3', /sidecut-shell-v91\.7\.[4-9]/.test(sw), (sw.match(/sidecut-shell-v[^']*/) || [''])[0]);

if (fails.length) {
  console.log('\n' + fails.length + ' check(s) failed');
  process.exit(1);
}
console.log('\nall 9174 checks passed');
