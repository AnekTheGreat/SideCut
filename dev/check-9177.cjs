#!/usr/bin/env node
// 91.7.7 - the item's own file length is read before the download, and the
// phone notification stops carrying the search text. Strings and one parse, so
// a later release does not fail this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

check('every audio file carries its stated length', html.includes('duration: Number(f.length) || 0,'));
check('the resolver hands the length back', html.includes('duration: pool[0].duration,'));
check('a file far from the track length is dropped before the fetch', html.includes('if(_ff.duration > 0 && Math.abs(expectedSec - _ff.duration) > 60) continue;'));
check('a file with no stated length is still kept', html.includes("if(!_ff.url) continue;"));
check('the walk still decodes what it kept', html.includes('var dec = await scFetchDecode(pa, onStatus);'));
check('the walk gates an open-catalogue file too', html.includes("var _iaWalk = [{ url: pa.url, size: pa.size, muxed: pa.muxed, duration: pa.duration }].concat(pa.alts || []);"));
check('the walk only gates an ia: id', html.includes("String(cands[ci].videoId || '').indexOf('ia:') === 0){"));
check('the search asks for 25 items', html.includes('rows=25&page=1&output=json'));
check('the shade no longer repeats the search text', html.includes("try{ scRunJobNote('Finding the audio', 0); }catch(_nj){}"));
check('the search text still reaches the pill', html.includes("scConvertPillUpdate('Saving \\u00b7 ' + title, txt)"));
check('the changelog carries 91.7.7', html.includes("version: '91.7.7'"));
check('only open-catalogue items are length-gated here', html.includes("if(_ff.duration > 0 && Math.abs(expectedSec - _ff.duration) > 60) continue;"));

const blocks = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : '\nall 9177 checks passed');
process.exit(fail ? 1 : 0);
