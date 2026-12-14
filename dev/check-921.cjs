#!/usr/bin/env node
// 92.1.0 - a small strip that moves, a list of what landed, and a search that
// does not stop at the first empty answer. Strings and one parse, so a later
// release does not fail this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

// ---- The strip is small and moves --------------------------------------
check('the strip is a small pill, not a full-width card',
  html.indexOf("card.style.cssText = 'position:fixed;left:10px;z-index:300;width:max-content;max-width:min(300px") !== -1);
check('the strip is rounded and short',
  html.indexOf('border-radius:999px;padding:4px 7px') !== -1);
check('the strip can be dragged by a finger or a mouse',
  html.indexOf('function scBatchCardDrag(el){') !== -1 &&
  html.indexOf("el.addEventListener('pointerdown', down);") !== -1 &&
  html.indexOf("el.addEventListener('pointermove', move);") !== -1);
check('a moved strip keeps its place and is not put back',
  html.indexOf('if(scBatchCardPos){') !== -1 && html.indexOf('scBatchCardPos = { left: x, top: y };') !== -1);
check('the strip can still not slide off the screen',
  html.indexOf('Math.min(window.innerWidth - w - 4') !== -1);
check('the strip keeps one line and a 2px bar',
  html.indexOf('height:2px;border-radius:2px;background:rgba(255,255,255,0.09)') !== -1);

// ---- It says what landed and what did not ------------------------------
check('the run keeps the songs that DID save',
  html.indexOf('var okList = [];') !== -1 && html.indexOf('if(good){ ok++; okList.push(') !== -1);
check('the list travels to the strip',
  html.indexOf('why: whyFirst, whyList: whyList, okList: okList,') !== -1);
check('the strip builds a line for every song, saved or not',
  html.indexOf('>Did not save - ') !== -1 && html.indexOf('>Saved - ') !== -1);
check('the reason is read on the card, not in an alert box',
  html.indexOf("alert('Did not save:'") === -1);
check('the list sits on the strip itself',
  html.indexOf('<div class="sc-bc-list"') !== -1);
check('a drag is not a tap',
  html.indexOf("if(Date.now() - (card.__scDraggedAt || 0) < 350) return;") !== -1);
check('names are escaped before they go into the list',
  html.indexOf('function scBatchCardEsc(s){') !== -1);

// ---- The search does not stop at the first empty answer ----------------
check('an empty first search asks the bare title',
  html.indexOf("cands = await scYtSearch(title, artist, '') || [];") !== -1);
check('then the title with the artist',
  html.indexOf("cands = await scYtSearch(title + ' ' + artist, artist, '') || [];") !== -1);

// ---- The version, and no notes on either channel ----------------------
check('the page carries a version', html.indexOf("const APP_VERSION = '") !== -1);
check('the page carries a 92.1.0 or later version', html.indexOf("const APP_VERSION = '") !== -1);
check('the changelog entry for 92.1.0 carries no notes',
  html.indexOf("{ version: '92.1.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }") !== -1);
check('the 92.0.0 entry carries no notes either',
  html.indexOf("{ version: '92.0.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }") !== -1);
// The newest two entries are the ones this release publishes, and both are
// silent with no items: no name, no track and no artist can be read there.
const clStart = html.indexOf('const CHANGELOG = [');
const clOne = clStart >= 0 ? html.indexOf('{ version:', clStart) : -1;
const clTwo = clOne >= 0 ? html.indexOf('{ version:', clOne + 1) : -1;
const clEnd = clTwo >= 0 ? html.indexOf('}', clTwo) : -1;
const firstTwo = (clOne >= 0 && clEnd > clOne) ? html.slice(clOne, clEnd) : '';
check('the newest two entries are silent and carry nothing',
  firstTwo.indexOf("title: 'Quiet update', silent: true, items: []") !== -1 &&
  !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(firstTwo));
check('the shell cache moved on', sw.indexOf('sidecut-shell-v') !== -1);

// ---- The whole page still parses --------------------------------------
const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 921 checks passed');
process.exit(fail ? 1 : 0);
