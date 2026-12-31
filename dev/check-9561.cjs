#!/usr/bin/env node
// 95.6.1 gate - artists are separated with ", " and never "/".
//
//   node dev/check-9561.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notesMd = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const key = 'function ' + name + '(';
  let start = page.indexOf(key);
  if (start < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + name);
}

console.log('1. Release facts and parse');
{
  const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  // 95.6.2 - this gate is about the artist comma fix, so it asks for 95.6 or later.
  ok('the page runs 95.6.1 or later', /^95\.6(\.\d+)?$/.test(String(ver || '')), ver);
  ok('the shell cache moved with 95.6', /sidecut-shell-v95\.6/.test(sw));
  const a = page.indexOf("version: '95.6.1'"), b = page.indexOf("version: '95.6.0'");
  ok('the changelog head is 95.6.1 above 95.6.0', a > 0 && b > a);
  ok('PATCH_NOTES.md carries 95.6.1', notesMd.includes('## 95.6.1'));
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) {
    scripts++;
    try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
  }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
}

console.log('\n2. The shipped artist functions normalize "/" to ", "');
{
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(grab('scArtistCredits') + '\nthis.__credits = scArtistCredits;', ctx);
  const c = ctx.__credits;
  ok('"Artist One / Artist Two" becomes "Artist One, Artist Two"', c('Artist One / Artist Two') === 'Artist One, Artist Two', c('Artist One / Artist Two'));
  ok('"Artist One/Artist Two" becomes "Artist One, Artist Two"', c('Artist One/Artist Two') === 'Artist One, Artist Two', c('Artist One/Artist Two'));
  ok('mixed separators all become ", "', c('A / B & C; D x E feat. F') === 'A, B, C, D, E, F', c('A / B & C; D x E feat. F'));
  ok('a comma credit is unchanged', c('Karan Aujla, Ikky') === 'Karan Aujla, Ikky');
  ok('duplicates are dropped across separators', c('A / A, B') === 'A, B', c('A / A, B'));
  ok('a single artist is unchanged', c('Diljit Dosanjh') === 'Diljit Dosanjh');
  ok('no slash survives any credit output', !c('A / B / C').includes('/'));
  ok('empty stays empty', c('') === '' && c(null) === '');

  const blockStart = page.indexOf('  // 92.0.0 - ONE PERSON, ONE NAME IN THE TOP ARTISTS LIST.');
  const blockEnd = page.indexOf('  function hbArtistSongs(name){', blockStart);
  ok('the Top artists grouping block is found', blockStart > 0 && blockEnd > blockStart);
  const g = new Function('window', page.slice(blockStart, blockEnd) + '; return { totals: scArtistTotals, key: scArtistOf, prod: scProducerSet };')({});
  ok('the grouping splits "A / B" on the slash', g.key('Artist One / Artist Two', {}) === 'Artist One', g.key('Artist One / Artist Two', {}));
  const rows = [{ artist: 'Artist One / Artist Two', playCount: 10 }, { artist: 'Artist One', playCount: 5 }, { artist: 'Artist Two', playCount: 7 }];
  const top = g.totals(rows);
  const one = top.find(x => x[0] === 'Artist One'), two = top.find(x => x[0] === 'Artist Two');
  ok('the first artist gets both songs counted', !!one && one[1] === 15, JSON.stringify(top));
  ok('the second artist is their own line', !!two && two[1] === 7, JSON.stringify(top));
  ok('no "A / B" line is left in Top artists', !top.some(x => x[0].includes('/')));
  // 92.0.0's own list still groups the same way.
  const old = [['BK, Arsh Heer', 307], ['Diljit Dosanjh', 306], ['BK', 177], ['Sukha Prodgk', 146], ['SUKHA', 146],
    ['Karan Aujla, Ikky', 144], ['Sukha, Prodgk', 143], ['Sidhu Moose Wala', 118], ['Karan Aujla', 100], ['Shubh', 98],
    ['Karan Aujla, Mxrci', 98], ['Diljit Dosanjh, Intense', 83]].map(r => ({ artist: r[0], playCount: r[1] }));
  const t2 = g.totals(old);
  ok('92.0.0 numbers are unchanged (BK 484, Sukha 435, Diljit 389, Karan 342)',
    JSON.stringify(t2.filter(x => ['BK', 'Sukha', 'Diljit Dosanjh', 'Karan Aujla'].includes(x[0]))) ===
    JSON.stringify([['BK', 484], ['Sukha', 435], ['Diljit Dosanjh', 389], ['Karan Aujla', 342]]), JSON.stringify(t2));

  const pctx = { window: {} };
  vm.createContext(pctx);
  vm.runInContext(grab('primaryArtistName') + '\nthis.__p = primaryArtistName;', pctx);
  ok('primaryArtistName takes the first name of "A / B"', pctx.__p('Artist One / Artist Two') === 'Artist One', pctx.__p('Artist One / Artist Two'));
  ok('primaryArtistName keeps a plain name', pctx.__p('Diljit Dosanjh') === 'Diljit Dosanjh');
}

console.log('\n3. Existing songs are repaired once at boot');
{
  const tracks = [{ id: 't1', artist: 'Artist One / Artist Two' }, { id: 't2', artist: 'A/B' }, { id: 't3', artist: 'Clean Name' }, { id: 't4', artist: '' }];
  const side = {}; const savedSide = []; let saveMetaCalls = 0;
  const ctx = {
    window: {}, allTracks: tracks,
    userAlbums: { 'Album X': { artist: 'Artist One / Artist Two', trackIds: ['t1'] }, 'Album Y': { artist: 'Solo', trackIds: ['t3'] } },
    scSidecarSet: (id, patch) => { side[id] = Object.assign(side[id] || {}, patch); savedSide.push(id); },
    scSidecarFlush: () => {}, saveMeta: () => { saveMetaCalls++; }
  };
  vm.createContext(ctx);
  vm.runInContext(grab('scArtistCredits') + '\n' + grab('scArtistHealCredits') + '\nthis.__heal = scArtistHealCredits;', ctx);
  const fixed = ctx.__heal();
  ok('both slash credits are repaired', fixed === 3, fixed);
  ok('"Artist One / Artist Two" is now "Artist One, Artist Two"', tracks[0].artist === 'Artist One, Artist Two', tracks[0].artist);
  ok('"A/B" is now "A, B"', tracks[1].artist === 'A, B', tracks[1].artist);
  ok('a clean artist is untouched', tracks[2].artist === 'Clean Name');
  ok('an empty artist is untouched', tracks[3].artist === '');
  ok('the repair is kept in the sidecar, not by rewriting audio', side.t1 && side.t1.artist === 'Artist One, Artist Two' && side.t2.artist === 'A, B');
  ok('the album artist is repaired too', ctx.userAlbums['Album X'].artist === 'Artist One, Artist Two' && ctx.userAlbums['Album Y'].artist === 'Solo');
  ok('the repair saves once', saveMetaCalls === 1);
  ok('a second run changes nothing', ctx.__heal() === 0);

  ok('the sidecar carries artist', /var SC_SIDECAR_FIELDS = \[[^\]]*'artist'\]/.test(page));
  ok('loadFromDB runs the repair after the sidecar is applied and userAlbums is read',
    page.indexOf('scSidecarApply();') < page.indexOf('try{ scArtistHealCredits(); }') &&
    page.indexOf('userAlbums = metaMap.userAlbums || {};') < page.indexOf('try{ scArtistHealCredits(); }'));
  const pt = grab('persistTrackMeta');
  ok('a full track write clears the sidecar artist so an edit is never overwritten',
    /delete scSidecar\[t\.id\]\.artist;/.test(pt) && /hasOwnProperty\.call\(scSidecar\[t\.id\], 'artist'\)/.test(pt));
}

console.log('\n4. Import, edit, album rename and source matching use the comma rule');
{
  const clean = grab('cleanOnImport');
  ok('cleanOnImport normalizes through scArtistCredits', /scArtistCredits\(artist\)/.test(clean));
  ok('Edit Song normalizes the artist field', /const newArtist = scArtistCredits\(\$\('editSongArtist'\)\.value\.trim\(\)\) \|\| 'Unknown artist';/.test(page));
  ok('the import artist prompt normalizes the answer', /scImportArtistAnswer = scArtistCredits\(String\(answer \|\| ''\)\.trim\(\)\) \|\| null;/.test(page));
  ok('album rename uses scArtistCredits', /var na = scArtistCredits\(String\(v\.artist \|\| ''\)\.trim\(\)\);/.test(page));
  ok('the source artist matcher splits on "/" and ";"',
    /\.replace\(\/\\s\+&\\s\+\/g, ' '\)\.replace\(\/\[,;\\\/\]\/g, ' '\)/.test(page));
  ok('lyrics, video and catalogue credit splitters already include "/"',
    /scLyricsArtistVariants[\s\S]{0,500}\\\/ /.test(page) || page.includes('|\\/|&|'));
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
