#!/usr/bin/env node
// 91.7.8 - many songs get one card, and ten songs is not zero songs. Strings,
// one regex read from the page, and one parse, so a later release does not fail
// this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
const chr10 = String.fromCharCode(10);
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

check('the batch card exists', html.includes('function scBatchCard(mode, o){'));
check('the card carries a cancel, a bar and two ways in',
  html.includes('class="sc-bc-cancel"') && html.includes('class="sc-bc-bar"') &&
  html.includes('class="sc-bc-open"') && html.includes('class="sc-bc-retry"'));
check('the album run reports into the card', html.includes("try{ scBatchCard('run', { total: list.length, done: done, ok: ok, failed: failed.length, pct: pct }); }catch(_bc0){}"));
check('the album run ends in the card', html.includes("scBatchCard('done', {"));
check('the songs that did not land are kept for Retry', html.includes('failedItems.push(r);'));
check('Retry hands back only those songs', html.includes('var again = failedItems.slice();'));
check('the card opens the library when something was saved', html.includes('onOpen: function(){ try{ scOpenLibraryAfterDownload(); }catch(_bc4){} }'));
check('the shade gets one short line', html.includes("scNotifyProgress('SideCut', fin"));
check('nothing in the card is clipped', !html.includes('class="sc-bc-title" style="font-size:13px;font-weight:700;color:var(--ink);line-height:1.3;overflow-wrap:anywhere;white-space:nowrap'));

// The count regex, read out of the page and run against real sentences. The
// backslash and the two characters are built here, so this file stays plain.
const BSL = String.fromCharCode(92);
const DOT = String.fromCharCode(183);
const DASH = String.fromCharCode(8212);
check('the zero-count guard starts a word', html.includes('(^|' + BSL + 's)0 songs/i.test(_dtxt)'));
const re = new RegExp('could not|nothing was added|(^|' + BSL + 's)0 songs', 'i');
check('ten songs read as a run that saved something', re.test('10 songs added to your library ' + DOT + ' 4 failed') === false);
check('twenty songs read as a run that saved something', re.test('20 songs added to your library') === false);
check('a run of zero still reads as a run that saved nothing', re.test('0 songs added to your library ' + DOT + ' 3 failed') === true);
check('a cancelled save still reads as nothing added', re.test('Cancelled ' + DASH + ' nothing was added') === true);

check('a run that saved nothing is named by its own words',
  html.includes("(total > 1 ? 'None of those ' + total + ' saved' : 'That song did not save')"));
check('the album button no longer says 0/0', html.includes("'Retrying 0/' : 'Downloading 0/'"));
check('the changelog carries 91.7.8 or later', html.includes("version: '91.7."));
check('the page is 91.7.8 or later', html.includes("const APP_VERSION = '91.7."));
check('the shell cache moved on', fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').includes("sidecut-shell-v91.7."));

const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : chr10 + 'all 9178 checks passed');
process.exit(fail ? 1 : 0);
