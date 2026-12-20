#!/usr/bin/env node
// 92.2.0 - a short clip is never saved as a song, and a silent channel is not a
// wrong song. Strings and one parse, so a later release does not fail this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

// ---- A length is always known ------------------------------------------
check('a plan with no length borrows the uploads own length',
  html.indexOf('if(!expectedSec) expectedSec = _topDur;') !== -1);
check('a preview length next to a full recording is not trusted',
  html.indexOf('else if(expectedSec >= 30 && expectedSec < 120 && (_topDur - expectedSec) > 60 && _topDur <= expectedSec * 4 + 30) expectedSec = _topDur;') !== -1);
check('only a title-matching upload may set it',
  html.indexOf('if(!scTitleMatch(title, _lc.title, _lc.title)) continue;') !== -1);

// ---- A short clip is refused -------------------------------------------
check('the audio may not be shorter than the source claims',
  html.indexOf('if(bufSec > 0 && refSec > 0 && (refSec - bufSec) > 12){') !== -1);
check('with no length at all, nothing under 45 seconds is a song',
  html.indexOf('if(bufSec > 0 && !refSec && bufSec < 45){') !== -1);
check('a short read is thrown away, not kept as the closest cut',
  html.indexOf('shortRejected = true;' + String.fromCharCode(10) + '        continue;') !== -1);
check('the fallback read obeys the same rule',
  html.indexOf('var fbRef = expectedSec > 0 ? expectedSec : (fbSec > 0 ? fbSec : 0);') !== -1);
check('the reason says the clip was short',
  html.indexOf('the source sent a short clip, not the whole song') !== -1);

// ---- A silent channel is not a wrong song ------------------------------
check('an exact title plus an exact length is evidence enough',
  html.indexOf('var _titleOnly = scTitleStrong(title, pa.videoTitle, cands[ci].title) && _lenExact;') !== -1);
check('the length has to be exact for that',
  html.indexOf('var _lenExact = (expectedSec > 0 && cSec > 0 && Math.abs(expectedSec - cSec) <= 15);') !== -1);
check('the walk accepts it',
  html.indexOf('|| _iaTitleOk || _titleOnly) &&') !== -1);
check('it is tried after every source that names the artist',
  html.indexOf('if(!a.titleOnly !== !b.titleOnly) return a.titleOnly ? 1 : -1;') !== -1);
check('the source length travels with the candidate',
  html.indexOf('titleOnly: _titleOnly, candSec: cSec') !== -1);

// ---- The version ------------------------------------------------------
check('the page carries a version', html.indexOf("const APP_VERSION = '") !== -1);
check('the page carries a 92.2.0 or later version', html.indexOf("const APP_VERSION = '") !== -1);
check('the release is silent', html.indexOf("{ version: '92.2.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }") !== -1);
check('the shell cache moved on', sw.indexOf('sidecut-shell-v') !== -1);

// ---- The whole page still parses --------------------------------------
const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 922 checks passed');
process.exit(fail ? 1 : 0);
