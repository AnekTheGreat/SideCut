// 85.9.1 harness - a nearly spelled album name is still the album.
//
// The owner, over a screenshot of Albums and of the toast it answered with:
// "this keeps happening fix this even tho I have the right name and make it be a
// similar name is right too or whatever is the most nearest In album history".
// The toast said “SWITCHIN’ LANES” is not an album Album History knows, and the
// card beside it read SWITCHIN` LANES - the album was there, the read was not.
//
// Two faults, both in scRealFetch:
//
//   * THE ARTIST WAS GLUED TO THE ALBUM NAME. The search term was
//     "Various Artists SWITCHIN` LANES", a string no store keeps, so the album
//     search answered with nothing that could match. It now searches the album
//     by its own name as well.
//   * ONLY AN EXACT NAME COUNTED. A store's own spelling - a curly apostrophe
//     against a backtick, "(Deluxe Edition)", a word in another order - was not
//     this album at all. Now the nearest name at or above SC_REAL_NEAR is a
//     candidate (scRealSim), ranked best first, and it is used only when its
//     tracklist names one of the album's own songs (scRealSongHits) - the one
//     thing a similar name cannot fake. When none names a song the first is
//     still returned, so the app says none of the songs were on it rather than
//     claiming the album is unknown.
//
// scRealFetch is RUN in a vm against a fake fetch, so what is proven is the read
// itself and the order it tries things in - not a particular store's reply.
//
//   node dev/check-8591.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const key = 'function ' + name + '(';
  const at = page.indexOf(key);
  if (at < 0) throw new Error('missing function ' + name);
  // `async function scRealFetch(` - the keyword is part of the declaration.
  const start = at >= 6 && page.slice(at - 6, at) === 'async ' ? at - 6 : at;
  let depth = 0, started = false;
  for (let k = page.indexOf('{', at + key.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}

const FN = ['scRealNorm', 'scRealLoose', 'scRealEdit', 'scRealSim', 'scRealSongHits',
  'scRealTrackNames', 'scRealFetch'];
const NEAR = Number((page.match(/var SC_REAL_NEAR = ([0-9.]+);/) || [])[1]);

// The read, in a vm, with a router standing in for the network. Every URL the
// read asks for is recorded, so the order it tries things in is asserted too.
function makeRead(router) {
  const asked = [];
  const ctx = {
    encodeURIComponent: encodeURIComponent,
    fetchWithProxy: function (url) {
      asked.push(url);
      const data = router(url);
      return Promise.resolve({ ok: true, json: function () { return Promise.resolve(data || {}); } });
    }
  };
  vm.createContext(ctx);
  // SC_REAL_NEAR is the page's own constant, read off the page and declared here so
  // the near-name bar that runs is the bar that ships.
  const src = 'var SC_REAL_NEAR = ' + NEAR + ';\n' + FN.map(grab).join('\n') +
    '\n;globalThis.__read = scRealFetch;' +
    '\n;globalThis.__sim = scRealSim;\n;globalThis.__edit = scRealEdit;\n;globalThis.__hits = scRealSongHits;';
  vm.runInContext(src, ctx);
  return { read: ctx.__read, sim: ctx.__sim, edit: ctx.__edit, hits: ctx.__hits, asked: asked };
}

const termsOf = (asked) => asked.filter((u) => u.indexOf('itunes.apple.com/search') !== -1)
  .map((u) => decodeURIComponent((u.match(/term=([^&]*)/) || [])[1] || ''));
const lookupsOf = (asked) => asked.filter((u) => u.indexOf('itunes.apple.com/lookup') !== -1)
  .map((u) => decodeURIComponent((u.match(/id=([^&]*)/) || [])[1] || ''));
const tracks = (...names) => names.map((n, i) => ({ wrapperType: 'track', trackName: n, trackNumber: i + 1, discNumber: 1 }));
const collection = (id, collectionName, extra) => Object.assign(
  { collectionId: id, collectionName: collectionName, artistName: 'Various Artists', artworkUrl100: 'art.jpg' }, extra || {});

async function main() {
  // ===========================================================================
  console.log('1. A near name is measured, not guessed');
  {
    const { sim, edit, hits } = makeRead(() => ({}));
    ok('the same name is 1', sim('Switchin Lanes', 'switchin  lanes') === 1, sim('Switchin Lanes', 'switchin  lanes'));
    ok('a backtick and a curly apostrophe are the same name',
      sim('SWITCHIN` LANES', 'SWITCHIN\u2019 LANES') === 1, sim('SWITCHIN` LANES', 'SWITCHIN\u2019 LANES'));
    ok('an added Deluxe Edition is still the name', sim('Switchin Lanes', 'Switchin Lanes (Deluxe Edition)') >= NEAR,
      sim('Switchin Lanes', 'Switchin Lanes (Deluxe Edition)'));
    ok('a name with the words in another order is still the name', sim('Switchin Lanes', 'Lanes Switchin') === 1,
      sim('Switchin Lanes', 'Lanes Switchin'));
    ok('a name one letter away is still the name', sim('Switchin Lanes', 'Switchin Lane') >= 0.9,
      sim('Switchin Lanes', 'Switchin Lane'));
    ok('a record with nothing in common is not the name', sim('Switchin Lanes', 'By Any Means') < NEAR,
      sim('Switchin Lanes', 'By Any Means'));
    ok('nothing is never the name', sim('', 'Switchin Lanes') === 0 && sim('Switchin Lanes', null) === 0);
    ok('one letter apart is one edit', edit('lane', 'lanes') === 1 && edit('lanes', 'lanes') === 0);
    ok('a tracklist that names the album scores a hit', hits(['Intro', 'Switchin Lanes'], ['switchin lanes']) === 1,
      hits(['Intro', 'Switchin Lanes'], ['switchin lanes']));
    ok('a decorated title still counts as the song',
      hits(['Switchin Lanes (Remastered 2011)'], ['switchin lanes']) === 1);
    ok('a tracklist that names none of the songs scores nothing', hits(['Intro', 'Outro'], ['switchin lanes']) === 0);
    ok('nothing to check is no hits', hits(['Intro'], []) === 0);
  }

  console.log('\n2. The report: an album under Various Artists is found by its own name');
  {
    const r = makeRead((url) => {
      if (url.indexOf('/search?') !== -1) {
        const term = decodeURIComponent((url.match(/term=([^&]*)/) || [])[1] || '');
        if (/various artists/i.test(term)) return { results: [] };            // the report
        return { results: [collection(111, "Switchin' Lanes")] };
      }
      if (url.indexOf('/lookup?') !== -1) {
        const id = (url.match(/id=([^&]*)/) || [])[1];
        return id === '111' ? { results: tracks('Switchin Lanes', 'Other Song') } : { results: [] };
      }
      return {};
    });
    const entry = await r.read('SWITCHIN` LANES', 'Various Artists', ['switchin lanes']);
    ok('the album is found instead of reported unknown', !!entry);
    ok('under the name the store itself uses', entry && entry.albumName === "Switchin' Lanes", entry && entry.albumName);
    ok('with the tracklist the filing needs', !!entry && entry.tracks.length === 2 && entry.tracks[0] === 'Switchin Lanes');
    const terms = termsOf(r.asked);
    ok('it searched with the artist first, as it always did',
      terms[0] === 'Various Artists SWITCHIN` LANES', terms[0]);
    ok('and then by the album\'s own name, which is what finds it',
      terms.indexOf('SWITCHIN` LANES') !== -1, JSON.stringify(terms));
    ok('the collection was then read for its tracks', lookupsOf(r.asked).indexOf('111') !== -1);
    ok('the read names its source', entry && entry.source === 'iTunes' && entry.at > 0);
  }

  console.log('\n3. A differently spelled name is used when its tracklist knows the songs');
  {
    const r = makeRead((url) => {
      if (url.indexOf('/search?') !== -1) return { results: [collection(222, 'Switchin Lanes (Deluxe Edition)')] };
      if (url.indexOf('/lookup?') !== -1) return { results: tracks('Switchin Lanes', 'Godfat') };
      return {};
    });
    const entry = await r.read('Switchin Lanes', 'Sukha', ['switchin lanes', 'godfat']);
    ok('a Deluxe Edition answers for the album', !!entry);
    ok('and the toast can name the spelling it used',
      entry && entry.albumName === 'Switchin Lanes (Deluxe Edition)', entry && entry.albumName);
    ok('its tracks are what get filed', entry && entry.tracks.length === 2);
  }

  console.log('\n4. A name alone never files a record: the tracklist has to know a song');
  {
    const r = makeRead((url) => {
      if (url.indexOf('/search?') !== -1) {
        return { results: [collection(301, 'Switchin Lanes'), collection(302, 'Switchin Lanes Vol 2')] };
      }
      if (url.indexOf('/lookup?') !== -1) {
        const id = (url.match(/id=([^&]*)/) || [])[1];
        if (id === '301') return { results: tracks('Somebody Else', 'Another Record') };
        if (id === '302') return { results: tracks('Switchin Lanes', 'Godfat') };
        return { results: [] };
      }
      return {};
    });
    const entry = await r.read('Switchin Lanes', '', ['switchin lanes', 'godfat']);
    ok('the best name first is exact, and it is read', lookupsOf(r.asked)[0] === '301', lookupsOf(r.asked)[0]);
    ok('but a record whose tracks name no song is passed over for one that does',
      entry && entry.collectionId === 302, entry && entry.collectionId);
    ok('and it is the one with the songs that is used', entry && entry.albumName === 'Switchin Lanes Vol 2');
  }

  console.log('\n5. With no song to check against, the read is the read it always was');
  {
    const r = makeRead((url) => {
      if (url.indexOf('/search?') !== -1) return { results: [collection(401, 'Undisputed Truth')] };
      if (url.indexOf('/lookup?') !== -1) return { results: tracks('Anything') };
      return {};
    });
    const entry = await r.read('Undisputed', '', undefined);
    ok('a near name is still answered when the caller has no songs to check', !!entry);
    ok('it is the near record', entry && entry.albumName === 'Undisputed Truth', entry && entry.albumName);
  }

  console.log('\n6. When no tracklist names a song, the first record comes back so the app says so');
  {
    const r = makeRead((url) => {
      if (url.indexOf('/search?') !== -1) return { results: [collection(501, 'Switchin Lanes')] };
      if (url.indexOf('/lookup?') !== -1) return { results: tracks('Intro', 'Outro') };
      return {};
    });
    const entry = await r.read('Switchin Lanes', '', ['switchin lanes']);
    ok('the record is returned rather than the album being called unknown', !!entry);
    ok('and it names none of the album\'s songs, which is the honest message',
      entry && r.hits(entry.tracks, ['switchin lanes']) === 0, entry && JSON.stringify(entry.tracks));
  }

  console.log('\n7. A name that shares nothing is never even read');
  {
    const r = makeRead((url) => {
      if (url.indexOf('itunes.apple.com/search') !== -1) return { results: [collection(601, 'Random Record')] };
      if (url.indexOf('api.deezer.com/search') !== -1) return { data: [] };
      return {};
    });
    const entry = await r.read('Switchin Lanes', '', ['switchin lanes']);
    ok('nothing is returned', entry === null, JSON.stringify(entry));
    ok('and the unrelated record was never looked up', lookupsOf(r.asked).indexOf('601') === -1,
      JSON.stringify(lookupsOf(r.asked)));
    ok('a search with no artist is only asked once', termsOf(r.asked).length === 1 &&
      termsOf(r.asked)[0] === 'Switchin Lanes', JSON.stringify(termsOf(r.asked)));
  }

  console.log('\n8. Deezer answers when iTunes will not, under the same near name');
  {
    const r = makeRead((url) => {
      if (url.indexOf('itunes.apple.com/search') !== -1) return { results: [] };
      if (url.indexOf('api.deezer.com/search') !== -1) {
        return { data: [{ id: 55, title: 'Switchin Lanes', artist: { name: 'Various' }, cover_medium: 'c.jpg' }] };
      }
      if (url.indexOf('/album/55/tracks') !== -1) return { data: [{ title: 'Switchin Lanes' }, { title: 'Godfat' }] };
      return {};
    });
    const entry = await r.read('Switchin Lanes', 'Various Artists', ['switchin lanes']);
    ok('Deezer supplies the record', !!entry && entry.source === 'Deezer', entry && entry.source);
    ok('its tracks are the album\'s', entry && entry.tracks.length === 2);
    ok('and its name is kept for the toast', entry && entry.albumName === 'Switchin Lanes');
  }

  console.log('\n9. The best name is read first, whatever order the reply came in');
  {
    const r = makeRead((url) => {
      if (url.indexOf('/search?') !== -1) {
        return { results: [collection(701, 'Switchin Lanes Live'), collection(702, 'Switchin Lanes')] };
      }
      if (url.indexOf('/lookup?') !== -1) return { results: tracks('Switchin Lanes') };
      return {};
    });
    const entry = await r.read('Switchin Lanes', '', ['switchin lanes']);
    ok('the exact name wins over the longer one, not the first reply',
      entry && entry.collectionId === 702, entry && entry.collectionId);
    ok('and only one read was needed for it', lookupsOf(r.asked)[0] === '702', lookupsOf(r.asked)[0]);
  }

  console.log('\n10. The sort calls the read with the album\'s own songs');
  {
    const sort = grab('scRealSortAlbum');
    ok('the song names are folded into keys for the read',
      /var songKeys = alb\.trackIds\.map/.test(sort) && /scRealNorm\(t\.name\)/.test(sort));
    ok('and handed to the read', /scRealFetch\(key, artist, songKeys\)/.test(sort));
    ok('the near name is named in the confirmation',
      /into the order of/.test(grab('scRealFinish')) && /entry\.albumName/.test(grab('scRealFinish')));
    ok('the unknown-album message is still the honest one', /is not an album Album History knows/.test(page));
  }

  console.log('\n11. The release itself');
  {
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
    const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    const { atLeast } = require('./version.cjs');
    ok('the page is on 85.9.1 or newer', atLeast(vPage, '85.9.1'), vPage);
    ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
    ok('the notes carry the 85.9.1 entry', page.includes("version: '85.9.1'"));
    ok('the new entry is above 85.9', page.indexOf("version: '85.9.1'") < page.indexOf("version: '85.9'"));
    const entry = page.slice(page.indexOf("version: '85.9.1'"), page.indexOf("version: '85.9'"));
    ok('the new entry avoids the words the Play channel filters',
      !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|to mp3|get song\b|spotisaver|spotmate|spotidown|spoticatch|ytmp3|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source|\bdownload)/i.test(entry),
      (entry.match(/(downloader|downloading|converter|converts|converting|conversion|convert\b|streams?\b|from the source|\bdownload)/i) || [])[0]);
    const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
    ok('the entry carries the things it describes', items >= 4, items);
    ok('and names the album sort and the artist search',
      /album/i.test(entry) && /artist/i.test(entry) && /sort/i.test(entry));
    ok('the version is two parts or one digit after the second (the numbering rule)',
      /^\d+\.\d+(\.\d)?$/.test(String(vPage)), vPage);

    // THE OTA BUNDLES ON THE TREE THAT SHIPS.
    const zipped = (dir) => execFileSync('unzip', ['-p', path.join(ROOT, dir, 'update.zip'), 'index.html'],
      { maxBuffer: 40 * 1024 * 1024 }).toString();
    for (const dir of ['ota', 'ota-play']) {
      const j = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'updates.json'), 'utf8'));
      ok('the ' + dir + ' manifest carries this version', String(j.version) === String(vPage), j.version + ' vs ' + vPage);
      ok('and the page inside ' + dir + ' does too',
        zipped(dir).includes("const APP_VERSION = '" + vPage + "';"), dir);
    }
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
}

main();
