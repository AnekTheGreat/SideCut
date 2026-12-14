#!/usr/bin/env node
// 91.7.6 - the open catalogue's artist gate reads the item's own title, and a
// source whose channel names the artist still ranks ahead of it. Strings only,
// so a later release does not fail this one.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
function check(name, ok) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail++; }

check('the item title is asked in the channel\'s place', html.includes('var _iaTitleOk = !SC_IS_PLAY && _iaUp &&'));
check('only open-catalogue items are asked', html.includes("String(cands[ci].videoId || '').indexOf('ia:') === 0;"));
check('the Play build never reaches it', html.includes('!SC_IS_PLAY && _iaUp'));
check('the walk accepts the item-title answer', html.includes('|| _iaTitleOk || _titleOnly) &&'));
check('the channel answer is still tried first', html.includes('scArtistMatch(artist, pa.author, pa.videoTitle, cands[ci].owner, cands[ci].title) || _iaTitleOk'));
check('the title gate is unchanged', html.includes('scTitleMatch(title, pa.videoTitle, cands[ci].title)){'));
check('the weaker evidence ranks last', html.includes('if(!a.titleArtist !== !b.titleArtist) return a.titleArtist ? 1 : -1;'));
check('the second pass uses the same rule', html.includes('!scArtistMatch(artist, c.title, c.title, c.owner, c.title)) continue;'));
check('the changelog carries 91.7.6', html.includes("version: '91.7.6'"));

const blocks = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : '\nall 9176 checks passed');
process.exit(fail ? 1 : 0);
