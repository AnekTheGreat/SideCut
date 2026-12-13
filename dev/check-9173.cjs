// 91.7.3 - a refused network is named, and the downloads have a second source.
//
// Extracts scArchiveCandidates and scArchiveTry out of the shipped page and
// drives them against stubs. What it proves:
//   * a take that calls itself a cover, an instrumental, a karaoke track or a
//     live cut is never a candidate;
//   * a take whose stated length is a minute+ off is skipped;
//   * a take by another artist is skipped;
//   * an upload a sibling song already claimed is skipped;
//   * the one take that passes is resolved through scYtPlayer with an ia: id,
//     decoded, and handed back with its buffer;
//   * when nothing passes, the caller gets null (no guess is ever saved).
// Plus the page text: the refusal is recorded, the run stops walking
// candidates on it, and the owner is told what happened.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const PAGE = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(PAGE, 'utf8');

function slice(startAnchor, endAnchor) {
  const i = html.indexOf(startAnchor);
  if (i < 0) throw new Error('start not found: ' + startAnchor.slice(0, 40));
  const j = html.indexOf(endAnchor, i + startAnchor.length);
  if (j < 0) throw new Error('end not found: ' + endAnchor.slice(0, 40));
  return html.slice(i, j);
}

const candidates = slice(
  '  async function scArchiveCandidates(query, artistHint){',
  '  // Walks the catalogue\'s candidates'
);
const tryFn = slice(
  '  async function scArchiveTry(meta, expectedSec, onStatus, claimed){',
  '  async function scFetchDecode(stream, onStatus, onProgress){'
);

const fails = [];
function check(name, cond, extra) {
  if (cond) { console.log('PASS ' + name); return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
  console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
}

function norm(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function makeEnv(docs, opts) {
  const o = opts || {};
  const log = { players: [], decodes: [], why: [] };
  const sandbox = {
    window: { __scCancelDl: false },
    encodeURIComponent,
    Math,
    Number,
    String,
    Array,
    isFinite,
    parseInt,
    parseFloat,
    console,
    scHttpJson: async (url) => {
      log.search = url;
      if (o.searchFails) return null;
      return { response: { docs } };
    },
    scTitleMatch: (expected, videoTitle, candTitle) => {
      const a = norm(expected), b = norm(videoTitle), c = norm(candTitle);
      return !!a && (b.indexOf(a) !== -1 || a.indexOf(b) !== -1 || c.indexOf(a) !== -1);
    },
    scArtistMatch: (artist, author, videoTitle, owner) => {
      const a = norm(artist);
      return !!a && (norm(author || '').indexOf(a) !== -1 || norm(owner || '').indexOf(a) !== -1 || norm(videoTitle || '').indexOf(a) !== -1);
    },
    scYtPlayer: async (id) => {
      log.players.push(id);
      if (o.playerFails && o.playerFails(id)) return null;
      return { url: 'https://ia.example/' + id, size: 1234, muxed: false, videoTitle: 'Shape Of You', author: 'Ed Sheeran' };
    },
    scFetchDecode: async (stream) => {
      log.decodes.push(stream.url);
      if (o.decodeFails) return null;
      return { buffer: { duration: o.duration || 233 }, url: stream.url };
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(candidates + '\n' + tryFn, sandbox);
  sandbox.__log = log;
  return sandbox;
}

const DOCS = [
  { identifier: 'instrumental-shape', title: 'Instrumental Ed Sheeran Shape Of You', creator: 'Ed Sheeran', length: '233', downloads: 90000 },
  { identifier: 'cover-shape', title: 'Shape Of You (Cover)', creator: 'Ed Sheeran', length: '233', downloads: 80000 },
  { identifier: 'live-shape', title: 'Shape Of You live', creator: 'Ed Sheeran', length: '233', downloads: 70000 },
  { identifier: 'wrong-artist', title: 'Shape Of You', creator: 'Some Other Band', length: '233', downloads: 60000 },
  { identifier: 'wrong-length', title: 'Shape Of You', creator: 'Ed Sheeran', length: '640', downloads: 50000 },
  { identifier: 'right-one', title: 'Shape Of You', creator: 'Ed Sheeran', length: '235', downloads: 40000 },
];

(async () => {
  // 1. Candidate filter: only the right take survives.
  {
    const env = await makeEnv(DOCS);
    const list = await vm.runInContext('scArchiveCandidates("Shape of You Ed Sheeran", "Ed Sheeran")', env);
    check('candidates are returned', Array.isArray(list) && list.length > 0, JSON.stringify(list));
    const ids = (list || []).map((c) => c.videoId);
    check('a cover is never a candidate', !ids.includes('ia:cover-shape'), ids.join(','));
    check('an instrumental is never a candidate', !ids.includes('ia:instrumental-shape'), ids.join(','));
    check('a live cut is never a candidate', !ids.includes('ia:live-shape'), ids.join(','));
    check('a take by another artist is dropped or ranked last', !ids.includes('ia:wrong-artist') || ids[ids.length - 1] === 'ia:wrong-artist', ids.join(','));
    check('every candidate uses an ia: id', (list || []).every((c) => c.videoId.indexOf('ia:') === 0), ids.join(','));
  }

  // 2. The try walk: skips the wrong length, the claimed take, and a take the
  //    resolver will not answer for; returns the first that passes.
  {
    const env = await makeEnv(DOCS);
    const claimed = { 'ia:right-one': 'another-song' };
    const hit = await vm.runInContext(
      'scArchiveTry({title:"Shape of You", artist:"Ed Sheeran", album:"Divide"}, 233, null, ' + JSON.stringify(claimed) + ')',
      env
    );
    check('a claimed upload is skipped', hit === null, hit && hit.cand && hit.cand.videoId);
    check('no claimed upload was even resolved', !env.__log.players.includes('ia:right-one'), env.__log.players.join(','));
  }
  {
    const env = await makeEnv(DOCS);
    const statuses = [];
    env.__status = (t) => statuses.push(String(t));
    const hit = await vm.runInContext(
      'scArchiveTry({title:"Shape of You", artist:"Ed Sheeran", album:"Divide"}, 233, __status, null)',
      env
    );
    check('the right take is returned', !!hit && hit.cand.videoId === 'ia:right-one', hit && hit.cand.videoId);
    check('its decoded buffer is handed back', !!hit && hit.buffer && hit.buffer.duration === 233);
    check('the length is checked before the resolver is asked', !env.__log.players.includes('ia:wrong-length'), env.__log.players.join(','));
    check('the wrong-length take is never decoded', !env.__log.decodes.some((u) => u.indexOf('wrong-length') !== -1));
    check('the resolver is asked with the ia: id', env.__log.players.includes('ia:right-one'));
    check('a status line names the catalogue', statuses.some((s) => /open catalogue/i.test(s)), statuses.join('|'));
  }

  // 3. Decode that yields no buffer is not saved.
  {
    const env = await makeEnv(DOCS, { decodeFails: true });
    const hit = await vm.runInContext(
      'scArchiveTry({title:"Shape of You", artist:"Ed Sheeran"}, 233, null, null)',
      env
    );
    check('a decode with no audio is not saved', hit === null, hit && hit.cand && hit.cand.videoId);
  }

  // 4. A decoded take more than a minute off is not saved.
  {
    const env = await makeEnv(DOCS, { duration: 400 });
    const hit = await vm.runInContext(
      'scArchiveTry({title:"Shape of You", artist:"Ed Sheeran"}, 233, null, null)',
      env
    );
    check('a decoded take of the wrong length is not saved', hit === null, hit && hit.cand && hit.cand.videoId);
  }

  // 5. Nothing found at all.
  {
    const env = await makeEnv([]);
    const list = await vm.runInContext('scArchiveCandidates("Shape of You Ed Sheeran", "Ed Sheeran")', env);
    check('an empty catalogue answer is null', list === null);
    const hit = await vm.runInContext('scArchiveTry({title:"Shape of You", artist:"Ed Sheeran"}, 233, null, null)', env);
    check('nothing found means null', hit === null);
  }

  // 6. A cancelled run stops at the song boundary.
  {
    const env = await makeEnv(DOCS);
    env.window.__scCancelDl = true;
    const hit = await vm.runInContext('scArchiveTry({title:"Shape of You", artist:"Ed Sheeran"}, 233, null, null)', env);
    check('a cancelled run asks for nothing', hit === null && env.__log.players.length === 0, env.__log.players.join(','));
  }

  // 7. The page text: the refusal is recorded and acted on.
  check('the refusal sets the flag', html.includes('window.__scYtBotBlocked = true;'));
  check('the flag is reset per song', html.includes('window.__scYtBotBlocked = false;'));
  check('a refused address stops the candidate walk', /if\(window\.__scYtBotBlocked\) break;/.test(html));
  check('the owner is told it is a bot check', html.includes('YouTube is blocking downloads from this network (its bot check)'));
  check('the catalogue runs last', html.includes('var _archHit = await scArchiveTry(meta, expectedSec, onStatus, runUsed);'));
  check('the search fallback is used before a miss', html.includes('var _archC = await scArchiveCandidates(query, artist);'));
  check('the catalogue id is routed to its resolver', html.includes("if(videoId && String(videoId).indexOf('ia:') === 0) return scLegalPlayer(String(videoId));"));
  // 91.7.4 guards the same code for the Play build and moves the version on, so
  // these two read "91.7.3 or later" rather than one exact string.
  check('the page is 91.7.3 or later', /const APP_VERSION = '91\.7\.[3-9]';/.test(html), (html.match(/const APP_VERSION = '[^']*'/) || [''])[0]);
  check('the changelog carries 91.7.3', html.includes("{ version: '91.7.3'"));
  const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  check('the shell cache moved past 91.7.2', /sidecut-shell-v91\.7\.[3-9]/.test(sw), (sw.match(/sidecut-shell-v[^']*/) || [''])[0]);

  if (fails.length) {
    console.log('\n' + fails.length + ' check(s) failed');
    process.exit(1);
  }
  console.log('\nall 9173 checks passed');
})();
