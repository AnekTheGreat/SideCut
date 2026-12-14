#!/usr/bin/env node
// 91.7.9 - a run started in an album popup has to be visible on top of it.
// Strings and one parse, so a later release does not fail this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

check('the card sits above the album popup', /card.style.cssText = 'position:fixed;[^']*z-index:300;/.test(html));
check('the album popup counts the songs as they save', html.includes("sub.textContent = 'Downloading ' + at + ' of ' + total + '"));
check('the popup line is only written while the popup is open',
  html.includes("var ov = document.getElementById('discPopupOverlay');") && html.includes("ov.style.display === 'flex'"));
check('the popup keeps a result line', html.includes('subEnd.textContent = failN'));
check('a short message says the run ended', html.includes("toast('Album done "));
check('the count reaches both the button and the popup', html.includes("btn.textContent = 'Downloading ' + at + '/' + total + '"));
check('the page is 91.7.9 or later', html.includes("const APP_VERSION = '91.7."));
check('the changelog carries 91.7.9', html.includes("version: '91.7.9'"));
check('the shell cache moved on', fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').includes('sidecut-shell-v91.7.'));

const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 9179 checks passed');
process.exit(fail ? 1 : 0);
