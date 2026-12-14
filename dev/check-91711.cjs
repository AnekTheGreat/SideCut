#!/usr/bin/env node
// 91.7.11 - a failed song reports the converter's own reason.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

check('the converter reason reaches the run', html.includes("if(o.box) o.box.reason = String((out && out.reason) || 'no source found');"));
check('the run keeps a reason per song', html.includes("whyList.push(_nm + ' - ' + (box.reason || 'it did not save'));"));
check('the reasons travel to the strip', html.includes('why: whyFirst, whyList: whyList,'));
// 92.1.0 keeps the substance of this release - the reason is still shown for
// every song that did not land - but the one-word guess is gone: the card names
// each song and its own reason, which is what this always meant.
check('the strip carries the reason for every song', html.includes('>Did not save - ') && html.includes('o.whyList[_i2]'));
check('a tap lists every song that did not land', html.includes('scBatchCardState.open = !scBatchCardState.open;') && html.includes('<div class="sc-bc-list"'));
check('the tap never steals a button press', html.includes("ev.target.closest('button')"));
check('the page carries a version', html.includes("const APP_VERSION = '"));
check('the changelog carries 91.7.11', html.includes("version: '91.7.11'"));
check('the shell cache moved on', fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').includes('sidecut-shell-v'));

const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 91711 checks passed');
process.exit(fail ? 1 : 0);
