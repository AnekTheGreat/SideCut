#!/usr/bin/env node
// 92.2.1 - the white crop playhead has a small movable box under it, and the
// crop ends stay crop handles. Strings and one parse, so a later release does
// not fail this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

// ---- The playhead has a box under it ------------------------------------
check('the playhead carries a small handle box', html.indexOf('id="cropSongPlayHandle"') !== -1);
check('the box sits under the line and takes the press', html.indexOf('bottom:3px; transform:translateX(-50%); width:24px; height:16px') !== -1 &&
  html.indexOf('pointer-events:auto; cursor:grab; touch-action:none;') !== -1);
check('the line itself does not take the press', html.indexOf('width:2px; left:0; background:#fff; box-shadow:0 0 8px rgba(255,255,255,0.85); z-index:5; pointer-events:none;') !== -1);
check('the sheet tells you what the box does', html.indexOf('The white playhead has a small box under it - drag the box to move the playhead.') !== -1);

// ---- It moves, and it stays where it is put -----------------------------
check('the playhead has a remembered second', html.indexOf('let cropPlaySec = 0;') !== -1);
check('one place shows and places the playhead', html.indexOf('function cropPlacePlayhead(sec){') !== -1);
check('stopping a preview no longer hides the playhead', html.indexOf("if(ph){ ph.style.display = 'none'; ph.style.left = '0%'; }") === -1);
check('the preview runner places the line through that one function', html.indexOf('cropPlacePlayhead(clamped);') !== -1);
check('a preview that ends leaves the line at the end of the slice', html.indexOf('cropPlacePlayhead(Math.min(total, cropPreviewStartSec + cropPreviewLenSec));') !== -1);
check('a reopened song starts the playhead at zero', html.indexOf('cropPlaySec = 0;') !== -1 && html.indexOf('cropPlacePlayhead(0);') !== -1);

// ---- Dragging the box does not interfere with cropping ------------------
check('the box has its own pointer drag', html.indexOf('playHandle.addEventListener(\'pointerdown\', function(e){') !== -1);
check('the drag moves the playhead from the finger', html.indexOf('cropPlacePlayhead(phXToSec(e.clientX));') !== -1);
check('the drag lifts cleanly on up and cancel', html.indexOf("document.removeEventListener('pointercancel', phEnd);") !== -1);
check('closing the sheet stops a playhead drag too', html.indexOf('cropEndDrag = function(){ endDrag(); phCancel(); };') !== -1);
check('a click on the box does not drop a crop edge', html.indexOf("closest('#cropSongSelEdgeL, #cropSongSelEdgeR, #cropSongPlayHandle, #cropSongPlayhead')") !== -1);
check('the two crop edge handles are untouched', html.indexOf('id="cropSongSelEdgeL"') !== -1 && html.indexOf('id="cropSongSelEdgeR"') !== -1 &&
  html.indexOf("active = (dL < dR) ? 'l' : 'r';          // grabbing a bar (or near one)") !== -1);

// ---- A playing preview pauses for the drag and resumes from the drop ----
check('a playing preview pauses while the box is dragged', html.indexOf('phResume = !!(cropPreviewAudio || cropPreviewLive);') !== -1 &&
  html.indexOf('if(phResume) cropCleanupPreview();') !== -1);
check('the preview starts again from the second it was dropped at', html.indexOf('cropStartPreview(cropPlaySec);') !== -1);
check('the preview can be asked to start from a given second', html.indexOf('function cropStartPreview(forceStart){') !== -1);
check('a stopped preview starts from the playhead when it is inside the slice', html.indexOf('else if(cropPlaySec > cropSelStart + 0.05 && cropPlaySec < cropSelEnd - 0.05){') !== -1);

// ---- The version, and real patch notes ----------------------------------
const { atLeast } = require('./version.cjs');
const ver = (html.match(/const APP_VERSION = '([^']+)'/) || [])[1];
// Repinned: the release pins hold for 92.2.1 or later, so a fix shipped after
// it does not fail this gate.
check('the page is 92.2.1 or later', atLeast(ver, '92.2.1'));
const noteMark = "{ version: '92.2.1', date: 'December 20, 2026', title: 'The white crop playhead can be moved', items: [";
check('the release carries visible patch notes', html.indexOf(noteMark) !== -1);
check('the release is not silent', html.indexOf("{ version: '92.2.1', date: 'December 20, 2026', title: 'The white crop playhead can be moved', silent: true") === -1);
check('the shell cache moved on by 0.1', sw.indexOf("sidecut-shell-v92.2.1") !== -1 || /sidecut-shell-v\d+\.\d+\.\d+/.test(sw) && atLeast((sw.match(/sidecut-shell-v([0-9.]+)/) || [])[1], '92.2.1'));
const clStart = html.indexOf('const CHANGELOG = [');
const clOne = clStart >= 0 ? html.indexOf(noteMark, clStart) : -1;
const clNext = clOne >= 0 ? html.indexOf('{ version:', clOne + 1) : -1;
const entry = (clOne >= 0 && clNext > clOne) ? html.slice(clOne, clNext) : '';
check('the 92.2.1 entry sits at the head of the changelog with items', clOne >= 0 && clOne < clNext && entry.indexOf("items: [") !== -1 &&
  entry.indexOf('Drag the box to move the playhead anywhere in the song') !== -1);
check('the notes name no private song or artist', !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(entry));

// ---- The whole page still parses ----------------------------------------
const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 9221 checks passed');
process.exit(fail ? 1 : 0);
