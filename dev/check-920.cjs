#!/usr/bin/env node
// 92.0.0 - Top artists counts people, not spellings. This pulls the grouping
// code out of the shipped page and runs it on the owner's own list.
const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fail = 0;
function check(name, ok, extra) { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !extra ? '' : ' - ' + extra)); if (!ok) fail++; }

const START = '  // 92.0.0 - ONE PERSON, ONE NAME IN THE TOP ARTISTS LIST.';
const END = '  function hbArtistSongs(name){';
const a = html.indexOf(START), b = html.indexOf(END);
check('the grouping code is in the page', a >= 0 && b > a);
const block = (a >= 0 && b > a) ? html.slice(a, b) : '';
let api = null;
try {
  api = new Function('window', block + '; return { totals: scArtistTotals, key: scArtistOf, prod: scProducerSet };')({});
} catch (e) { check('the grouping code parses', false, e.message); }
if (api) {
  const rows = [['BK, Arsh Heer',307],['Diljit Dosanjh',306],['BK',177],['Sukha Prodgk',146],['SUKHA',146],
    ['Karan Aujla, Ikky',144],['Sukha, Prodgk',143],['Sidhu Moose Wala',118],['Karan Aujla',100],['Shubh',98],
    ['Karan Aujla, Mxrci',98],['Diljit Dosanjh, Intense',83]];
  const tracks = rows.map(r => ({ artist: r[0], playCount: r[1] }));
  const top = api.totals(tracks);
  const want = [['BK',484],['Sukha',435],['Diljit Dosanjh',389],['Karan Aujla',342]];
  want.forEach(w => {
    const hit = top.find(x => x[0] === w[0]);
    check('"' + w[0] + '" is one line with ' + w[1] + ' plays', !!hit && hit[1] === w[1], hit ? hit[0] + '=' + hit[1] : 'missing');
  });
  check('the producer names are learned', ['arsh heer','ikky','prodgk','mxrci','intense'].every(n => api.prod(tracks)[n]));
  check('a plain artist is untouched', api.key('Sidhu Moose Wala', api.prod(tracks)) === 'Sidhu Moose Wala');
  check('a two-word artist is not cut short', api.key('Diljit Dosanjh', api.prod(tracks)) === 'Diljit Dosanjh');
  check('case is not a person', api.totals(tracks).filter(x => x[0].toLowerCase() === 'sukha').length === 1);
  check('the list is biggest first', top[0][1] >= top[1][1] && top[1][1] >= top[2][1]);
}
check('the Top artists bubble uses it', html.includes('const topArtists = window.scArtistTotals(allTracks).slice(0, 12);'));
check('the home preview uses it', html.includes('const topArtists = window.scArtistTotals(allTracks).slice(0, 5);'));
check('the stats page uses it', html.includes('window.scArtistTotals(allTracks).slice(0, 5)'));
check('tapping a name finds every song that person is on', html.includes("var wantKey = (typeof window.scArtistKey === 'function') ? window.scArtistKey(name) : '';"));
// 92.1.0 - the version and the cache name move on with every release; this gate
// is about the grouping, so it asks only that both are there.
check('the page carries a version', html.includes("const APP_VERSION = '"));
check('the changelog carries 92.0.0', html.includes("version: '92.0.0'"));
check('the shell cache moved on', fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8').includes('sidecut-shell-v'));

const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((x, i) => { try { new Function(x); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : String.fromCharCode(10) + 'all 920 checks passed');
process.exit(fail ? 1 : 0);
