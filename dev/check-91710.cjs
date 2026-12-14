#!/usr/bin/env node
// 91.7.10 - the card is a strip above the player, not a panel over it.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

check('the tall panel is gone', !html.includes('// 91.7.8 - A RUN OF SONGS GETS A CARD, NOT A CLIPPED PILL.'));
check('the strip is in place', html.includes('// 91.7.10 - THE CARD IS A STRIP, NOT A PANEL.'));
check('the strip measures the player', html.includes("document.getElementById('nowPlaying')") && html.includes('r.height > 20'));
check('the strip is placed by that measurement', html.includes("el.style.bottom = 'calc(' + gap + 'px + env(safe-area-inset-bottom))';"));
check('no tall panel is left', !html.includes('z-index:300;max-width:420px'));
check('the strip is narrow and short', html.includes('max-width:340px') && html.includes('height:3px'));
check('the strip is one line with a small button', html.includes('white-space:nowrap;overflow:hidden;text-overflow:ellipsis;') && html.includes('width:20px;height:20px'));
check('the page is 91.7.10 or later', html.includes("const APP_VERSION = '91.7."));
check('the changelog carries 91.7.10', html.includes("version: '91.7.10'"));
check('the shell cache moved on', fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').includes('sidecut-shell-v91.7.'));

const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 91710 checks passed');
process.exit(fail ? 1 : 0);
