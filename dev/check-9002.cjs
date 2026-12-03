// 90.0.2 harness - a mix of your own, a wrap that remembers the years, and words that keep
// coming.
//
// The owner: "it should make a reccomened playlist with songs that you can't see but are from
// your library and flow nicely and you can pick the GENERE ... this should be a reccomened
// section in playlists it should be a playlist itself, IT SHOULD BE THE CORRECT FUCKING MUSIC
// VIDEO AND CORRECT LYRICS FOR THAT SONG, in January the wrap should dissapear from settings,
// next year it should compare to previous years if any make it like Spotify lyrics refetch
// should run in the background for songs that don't have lyrics make then with ai and fix all
// issues with the app make the home screen nicer".
//
// The shipped functions are cut out of index.html and RUN in a vm against a fake library, a
// fake store and a page of fake elements. Looked at? No - no phone. What is proven is which
// songs are chosen and in what order, which year each number belongs to, when the Wrap tab is
// allowed to exist, and that the background pass is chained the way it claims.
//
// 90.0.3 repinned this harness to the number now shipped and to the contract that release
// changed: the For You card moved out of the page and into the wall of bubbles, straight under
// Listening stats, it opens on a tap, and a mix is measured in hours (SC_REC_TARGET_SEC and
// friends) instead of twenty songs. The wrap, the lyrics pass and the rest of the drives are
// exactly what they were.
//
// 90.1 repinned the card again - the bar, one row under Listening stats, with the media
// controls in that row (the daily mix and the save are unchanged). 90.0.4 repinned it to the
// bubble the owner asked for: "make the bubble smaller for the
// for you it should be how it was before this just with media controls". Section 8 now reads a
// bubble-sized cell (the same 118px the other cards wear, no full-row span) with a play/pause
// control and a save control on it, filled from the same pick. What 90.0.3 changed about the
// placement (inside renderHome's wall markup, straight after stats) is still asserted exactly as
// it was. The new daily rotation and the save are driven in dev/check-9004.cjs.
//
//   node dev/check-9002.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function sliceFn(startKey) {
  const start = page.indexOf(startKey);
  if (start < 0) throw new Error('missing ' + startKey);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + startKey.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + startKey);
}
const grab = (n) => sliceFn('function ' + n + '(');
const constant = (name) => {
  const m = page.match(new RegExp('(?:const|var|let) ' + name + ' = ([^;]+);'));
  if (!m) throw new Error('missing constant ' + name);
  return m[1];
};

const REC_FNS = [
  'scRecFold', 'scRecGenreGet', 'scRecGenreSet', 'scRecPlayable', 'scRecGenres',
  'scRecSeed', 'scRecRng', 'scRecCandidates', 'scRecScore', 'scRecSpan', 'scRecFit',
  'scRecFlow', 'scRecPick', 'scRecTitle', 'scRecRefresh', 'scRecOpen', 'scRecPlay',
  'scRecDayKey', 'scRecHistoryRead', 'scRecRecent', 'scRecNoteMix', 'scRecIsQueued',
  'scRecSavedName', 'scRecSaveName', 'scRecSave', 'scRecToggle',
  'scRecMountBar'
];
const YEAR_FNS = [
  'scWrapYear', 'scWrapIsDecember', 'scWrapWhen', 'scWrapNum', 'scWrapMonthYear',
  'scYearLedgerRead', 'scYearLedgerSave', 'scYearRec', 'scYearEnsure', 'scYearAddPlay',
  'scYearAddSeconds', 'scYearTop', 'scWrapPrevYear', 'scWrapTabVisible', 'scWrapTabSync',
  'scWrapData', 'scWrapSlides'
];
const LYRIC_FNS = ['scLyricsBackgroundPass', 'scLyricsBackgroundStart'];

function makeStore(initial) {
  const map = Object.assign({}, initial || {});
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem: function (k, v) { map[k] = String(v); },
    removeItem: function (k) { delete map[k]; },
    _map: map
  };
}
function fakeEl() {
  const el = {
    style: {}, textContent: '', innerHTML: '', className: '', hidden: false,
    disabled: false, title: '', attrs: {}, children: [],
    classList: {
      _s: new Set(),
      add: function (c) { this._s.add(c); },
      remove: function (c) { this._s.delete(c); },
      contains: function (c) { return this._s.has(c); },
      toggle: function (c, on) { if (on) this._s.add(c); else this._s.delete(c); }
    },
    setAttribute: function (k, v) { this.attrs[k] = String(v); },
    addEventListener: function (ev, fn) { this._ev = this._ev || {}; this._ev[ev] = fn; },
    appendChild: function (c) { this.children.push(c); return c; }
  };
  return el;
}

function makeWorld(opts) {
  const o = opts || {};
  const els = {};
  const ctx = {
    localStorage: makeStore(o.store),
    console: console,
    document: {
      createElement: function () { return fakeEl(); }
    },
    navigator: o.navigator || { onLine: true },
    window: {},
    $: function (id) { if (!els[id]) els[id] = fakeEl(); return els[id]; },
    escapeHtml: function (s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },
    toast: function (m) { ctx._toasts = (ctx._toasts || []).concat([String(m)]); },
    renderTabs: function () { ctx._tabsDrawn = (ctx._tabsDrawn || 0) + 1; },
    renderList: function () { ctx._listDrawn = (ctx._listDrawn || 0) + 1; },
    renderHome: function () { ctx._homeDrawn = (ctx._homeDrawn || 0) + 1; },
    navigate: function () {},
    playFromList: function (ids, startId) { ctx._played = { ids: ids.slice(), startId: startId }; },
    _ensureTrackMap: function () {
      const m = new Map();
      (ctx.allTracks || []).forEach(function (t) { m.set(t.id, t); });
      return m;
    },
    activePlaylist: 'All Songs',
    reorderMode: false,
    libraryMode: 'playlists',
    totalPlays: 0,
    allTracks: []
  };
  vm.createContext(ctx);

  const src = [
    'var SC_REC_VIEW = ' + constant('SC_REC_VIEW') + ';',
    'var SC_REC_GENRE_KEY = ' + constant('SC_REC_GENRE_KEY') + ';',
    'var SC_REC_TARGET_SEC = ' + constant('SC_REC_TARGET_SEC') + ';',
    'var SC_REC_MIN_SEC = ' + constant('SC_REC_MIN_SEC') + ';',
    'var SC_REC_MAX_SEC = ' + constant('SC_REC_MAX_SEC') + ';',
    'var SC_REC_GUESS_SEC = ' + constant('SC_REC_GUESS_SEC') + ';',
    'var SC_REC_MAX_TRACKS = ' + constant('SC_REC_MAX_TRACKS') + ';',
    'var SC_REC_HISTORY_KEY = ' + constant('SC_REC_HISTORY_KEY') + ';',
    'var SC_REC_HISTORY_DAYS = ' + constant('SC_REC_HISTORY_DAYS') + ';',
    'var SC_REC_BACK_LIFT = ' + constant('SC_REC_BACK_LIFT') + ';',
    'var SC_REC_BACK_LIFT_2 = ' + constant('SC_REC_BACK_LIFT_2') + ';',
    'var scRecNonce = 0, scRecPickCache = null;',
    'var queue = [], audioCtx = null, userPaused = false, playlists = {};',
    'var saveMeta = function(){}, recoverAudio = function(){};',
    'var activeAudio = function(){ return null; };',
    'var SC_WRAP_YEARS_KEY = ' + constant('SC_WRAP_YEARS_KEY') + ';',
    'var SC_WRAP_KEEP_YEARS = ' + constant('SC_WRAP_KEEP_YEARS') + ';',
    'var scYearLive = null, scYearDirty = false, scYearSavedAt = 0;',
    'var SC_LYRICS_BG_MS = ' + constant('SC_LYRICS_BG_MS') + ';',
    'var scLyricsBgTimer = null, scLyricsBgBusy = false;',
    'var scLyricsRecheckRun = function(){ ctxOrder.push("recheck"); return Promise.resolve(5); };',
    'var ctxOrder = [];',
    'var scLyricsAiRun = function(){ ctxOrder.push("ai"); return Promise.resolve(2); };',
    REC_FNS.concat(YEAR_FNS).concat(LYRIC_FNS).map(function (n) {
      // async functions are sliced from their `function` keyword, so the keyword has to be
      // put back for the code to be valid.
      var src = grab(n);
      if (/^async function /.test(page.slice(page.indexOf('function ' + n + '(') - 6))) src = 'async ' + src;
      return src;
    }).join('\n\n')
  ].join('\n');
  vm.runInContext(src, ctx);

  const world = { ctx: ctx, els: els };
  world.set = function (lib) {
    ctx.allTracks = lib.tracks || [];
    ctx.playlists = lib.playlists || { 'All Songs': [], 'Favorites': [] };
    ctx.listenedDates = new Set(lib.listenedDates || []);
    ctx.totalPlays = lib.totalPlays || 0;
    ctx.totalListenSeconds = lib.totalListenSeconds || 0;
    ctx.computeStreak = function () { return lib.streak || 0; };
    ctx.longestStreak = lib.best || 0;
  };
  return world;
}

const now = Date.now();
const DAY = 86400000;
// 24 playable songs, four genres, five artists, tempos spread 78-158, a favourite and a
// handful never played. Deliberately more songs than one mix holds.
const TRACKS = [];
for (let i = 0; i < 24; i++) {
  const genres = ['pop', 'rock', 'jazz', 'electronic'];
  TRACKS.push({
    id: 't' + i,
    file: 'file' + i,
    name: 'Song ' + i,
    artist: 'Artist ' + (i % 5),
    album: 'Album ' + (i % 3),
    genre: genres[i % 4],
    bpm: 78 + i * 3.4,
    playCount: i % 4 === 0 ? (i + 1) : 0,
    lastPlayedAt: i % 4 === 0 ? now - (i + 1) * DAY : 0,
    dateAdded: now - (30 - i) * DAY
  });
}
const LIB = {
  tracks: TRACKS,
  playlists: { 'All Songs': TRACKS.map(t => t.id), 'Favorites': ['t3', 't7', 't11'], 'Road trip': [] },
  listenedDates: [], totalPlays: 0, totalListenSeconds: 0
};

console.log('1. For You is built from this phone, and flows');

{
  const w = makeWorld();
  w.set(LIB);
  const { ctx } = w;
  ok('a genre is folded to its words', ctx.scRecFold(' Hip-Hop / Rap! ') === 'hip hop rap', ctx.scRecFold(' Hip-Hop / Rap! '));

  const gens = ctx.scRecGenres();
  ok('the genres are the ones the library holds', gens.length === 4, gens.map(g => g.name).join(','));
  ok('...counted, and best first', gens[0].n >= gens[gens.length - 1].n);
  ok('a song with no genre adds no genre chip', gens.every(g => g.name !== ''));

  const all = ctx.scRecCandidates();
  ok('with no genre chosen every playable song is a candidate', all.length === 24, all.length);
  ctx.scRecGenreSet('Rock');
  const rock = ctx.scRecCandidates();
  ok('a genre narrows the pool to that genre only', rock.length === 6 && rock.every(t => t.genre === 'rock'), rock.length);
  ok('...and the fold means case and punctuation do not matter', ctx.scRecFold(rock[0].genre) === ctx.scRecFold('ROCK'));

  ctx.scRecGenreSet('');
  const noFile = { id: 'ghost', name: 'No File', artist: 'X', genre: 'pop' };
  ctx.allTracks = LIB.tracks.concat([noFile]);
  const p = ctx.scRecPick();
  ok('never a song this phone cannot play', p.indexOf('ghost') === -1);
  ok('a library shorter than the aim gives every song it can play', p.length === 24, p.length);
  ok('...with no id twice', new Set(p).size === p.length);
  ok('...and every id is in the library', p.every(id => id !== 'ghost'));
  ok('the same day builds the same mix', JSON.stringify(ctx.scRecPick()) === JSON.stringify(p));
  ctx.scRecRefresh();
  ok('New mix builds a different one', JSON.stringify(ctx.scRecPick()) !== JSON.stringify(p));

  const rng = ctx.scRecRng(1234);
  const base = { id: 'q', name: 'Q', genre: 'pop', playCount: 0 };
  const never = ctx.scRecScore(Object.assign({}, base), rng, now);
  const played = ctx.scRecScore(Object.assign({}, base, { playCount: 9 }), rng, now);
  ok('a song you play scores above one you never did', played > never, never + ' / ' + played);
  const recent = ctx.scRecScore(Object.assign({}, base, { playCount: 9, lastPlayedAt: now - 3600000 }), rng, now);
  ok('...and a song just heard steps back', recent < played, played + ' / ' + recent);
  const old = ctx.scRecScore(Object.assign({}, base, { playCount: 9, lastPlayedAt: now - 200 * DAY }), rng, now);
  ok('...while one not heard in months comes forward', old > played);

  ok('the title carries the genre you picked', (function () {
    ctx.scRecGenreSet('jazz');
    const t = ctx.scRecTitle();
    ctx.scRecGenreSet('');
    return /jazz/i.test(t) && /For You/.test(t);
  })());
  ctx.scRecGenreSet('electronic');
  ok('the chosen genre is what is saved, under its own key',
    w.ctx.localStorage.getItem('sidecut_recGenre') === 'electronic',
    w.ctx.localStorage.getItem('sidecut_recGenre'));
  ok('...and choosing all genres is saved as no genre, not a genre called empty', (function () {
    ctx.scRecGenreSet('');
    return w.ctx.localStorage.getItem('sidecut_recGenre') === '';
  })());
}

console.log('\n2. ...and it flows');
{
  const w = makeWorld();
  w.set(LIB);
  const { ctx } = w;

  // A deliberately scrambled tempo list: the order handed in is the worst kind of walk.
  const tracks = [120, 82, 160, 80, 124, 84, 122].map((bpm, i) => ({
    id: 'f' + i, name: 'F' + i, file: 'f' + i, artist: 'A' + i, genre: 'pop', bpm: bpm
  }));
  const walked = ctx.scRecFlow(tracks);
  let jump = 0;
  for (let i = 1; i < walked.length; i++) jump += Math.abs(walked[i].bpm - walked[i - 1].bpm);
  let scrambled = 0;
  for (let i = 1; i < tracks.length; i++) scrambled += Math.abs(tracks[i].bpm - tracks[i - 1].bpm);
  ok('the walk is gentler than the order it was handed', jump < scrambled, jump + ' vs ' + scrambled);
  ok('...and keeps every song', walked.length === tracks.length &&
    new Set(walked.map(t => t.id)).size === tracks.length);
  ok('...without repeating one', walked.filter(t => t.id === 'f0').length === 1);

  // Same artist twice in a row is avoidable here, so it must be avoided.
  const same = [];
  for (let i = 0; i < 9; i++) same.push({ id: 's' + i, name: 'S' + i, file: 's' + i, artist: i % 3 === 0 ? 'Twin' : 'Other' + i, genre: 'pop', bpm: 100 + i });
  const flow = ctx.scRecFlow(same);
  let repeats = 0;
  for (let i = 1; i < flow.length; i++) if (flow[i].artist === flow[i - 1].artist) repeats++;
  ok('two songs by one artist do not sit together when they can be spread', repeats === 0, repeats);

  const picked = ctx.scRecPick();
  const map = new Map(LIB.tracks.map(t => [t.id, t]));
  const genres = new Set(picked.map(id => map.get(id).genre));
  ok('a mix with no genre asked for can hold more than one genre', genres.size > 1, [...genres].join(','));
  ok('the mix is not simply the library order', picked.join(',') !== LIB.tracks.slice(0, 20).map(t => t.id).join(','));
}

console.log('\n1b. A mix is one playlist with a length, not a count');
{
  function libOf(n, sec) {
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({ id: 'd' + i, file: 'f' + i, name: 'D' + i, artist: 'A' + (i % 7),
        genre: 'pop', duration: sec, playCount: i % 3 });
    }
    return out;
  }
  const w = makeWorld();
  w.set({ tracks: libOf(80, 240) });
  const pick = w.ctx.scRecPick();
  const span = pick.length * 240;
  ok('a mix runs for hours, not a fixed count', span >= 3600 && span <= 14400, span + ' sec in ' + pick.length + ' songs');
  ok('...reaching for the two and a half hour aim', span >= 9000, span);
  ok('...so it does not take the whole library', pick.length < 80, pick.length);

  const wBig = makeWorld();
  wBig.set({ tracks: libOf(400, 180) });
  const pBig = wBig.ctx.scRecPick();
  const sBig = pBig.length * 180;
  ok('a very large library still stops inside four hours', sBig <= 14400, pBig.length + ' songs / ' + sBig + ' sec');
  ok('...and never under an hour', sBig >= 3600, sBig);

  const wSmall = makeWorld();
  wSmall.set({ tracks: libOf(5, 300) });
  ok('a library too short for an hour gives every song it can play', wSmall.ctx.scRecPick().length === 5);

  const wGuess = makeWorld();
  ok('a song whose length was never read is counted at a guess, not as nothing',
    wGuess.ctx.scRecSpan([{ duration: 0 }, {}, { duration: 300 }]) === 720,
    wGuess.ctx.scRecSpan([{ duration: 0 }, {}, { duration: 300 }]));

  const wLong = makeWorld();
  const longLib = [{ id: 'movie', file: 'm', name: 'A Film', artist: 'A', genre: 'pop', duration: 5 * 3600 }]
    .concat(libOf(40, 240));
  wLong.set({ tracks: longLib });
  const pLong = wLong.ctx.scRecPick();
  ok('a five-hour file does not swallow the mix', pLong.indexOf('movie') === -1, pLong.length + ' songs');
  ok('...and what is left still runs for hours', pLong.length * 240 >= 9000, pLong.length * 240);

  const wOnly = makeWorld();
  wOnly.set({ tracks: [{ id: 'solo', file: 's', name: 'Solo', artist: 'A', genre: 'pop', duration: 4.5 * 3600 }] });
  ok('a library of one long file still gets a mix', wOnly.ctx.scRecPick().indexOf('solo') !== -1);
}

console.log('\n3. The tab, the view and the genre rail are wired');
{
  const tabsFn = grab('renderTabsInner');
  ok('For You is a tab in the playlist strip', /SC_REC_VIEW/.test(tabsFn) && /For You/.test(tabsFn));
  ok('...pinned where the app\'s own lists are, not draggable', /recEl\.addEventListener\('click', \(\) => \{ scRecOpen\(\); \}\)/.test(tabsFn) &&
    !/wireTabReorder\(recEl/.test(tabsFn));
  ok('...and it sits after Unsorted, before the albums tab',
    tabsFn.indexOf('scRecOpen') > tabsFn.indexOf('unsortedEl') &&
    tabsFn.indexOf('scRecOpen') < tabsFn.indexOf('albumsTab'));

  const listFn = grab('renderListInner');
  ok('the list is built from the pick, not from stored membership', /rawIds = scRecPick\(\);/.test(listFn));
  ok('...the flow order is not sorted or shuffled away', /ids = rawIds\.slice\(\);/.test(listFn));
  ok('...the view behaves like the library for deletion and selection',
    /const isAllSongs = activePlaylist === 'All Songs' \|\| isUnsortedView \|\| isRecView;/.test(listFn));
  ok('...the header shows the mix and its genre, not the internal name',
    /isRecView \? scRecTitle\(\) : activePlaylist/.test(listFn));
  ok('...the genre rail is mounted above the songs', /if\(isRecView\) scRecMountBar\(pane\);/.test(listFn));
  ok('...and an empty mix says what to do about it', /No songs tagged /.test(listFn) && /isRecView/.test(listFn));
  ok('there is no reorder mode to keep an order that is a flow',
    /activePlaylist !== SC_REC_VIEW/.test(grab('canReorderPlaylist')));

  const rail = grab('scRecMountBar');
  ok('the rail is built from the library\'s own genres', /scRecGenres\(\)/.test(rail));
  ok('...with an All genres chip', /All genres/.test(rail));
  ok('...a New mix chip', /New mix/.test(rail) && /scRecRefresh/.test(rail));
  ok('...and a chip writes the choice and repaints', /scRecGenreSet\(value\)/.test(rail) && /renderList\(\)/.test(rail));
  ok('the rail cannot grow past a screenful of chips', /slice\(0, 14\)/.test(rail));

  const playFn = grab('scRecPlay');
  ok('Play hands the picked order straight to the player', /playFromList\(ids, ids\[0\], null\)/.test(playFn));
  ok('...and an empty mix is a sentence, not a stuck button', /toast\(/.test(playFn) && /return;/.test(playFn));
  ok('Open goes to the Playlists page with For You selected',
    /activePlaylist = SC_REC_VIEW;/.test(grab('scRecOpen')) && /navigate\('playlists'\)/.test(grab('scRecOpen')));
}

console.log('\n4. Wrap keeps a ledger for each year');
{
  const w = makeWorld();
  w.set({
    tracks: [
      { id: 'a', name: 'Golden Hour', artist: 'Ana Sol', genre: 'pop', playCount: 12, dateAdded: new Date(2025, 7, 9).getTime() },
      { id: 'b', name: 'Night Bus', artist: 'Kite Club', genre: 'rock', playCount: 3, dateAdded: new Date(2026, 2, 3).getTime() },
      { id: 'c', name: 'Sleepwalk', artist: 'Ana Sol', genre: 'pop', playCount: 5, dateAdded: new Date(2026, 2, 3).getTime() }
    ],
    listenedDates: ['2026-12-01', '2026-12-02', '2025-12-31'],
    totalPlays: 20, totalListenSeconds: 307 * 60
  });
  const { ctx } = w;
  const DEC = new Date(2026, 11, 12, 9, 0, 0);
  const rec = ctx.scYearEnsure(DEC);
  ok('the first year is seeded from what the phone already knows', rec.plays === 20 && rec.seconds === 307 * 60,
    rec.plays + ' / ' + rec.seconds);
  ok('...with the artists and genres it already counted', rec.artists['Ana Sol'] === 17 && rec.genres.pop === 17);
  ok('...and only this year\'s listening days', Object.keys(rec.days).length === 2, Object.keys(rec.days).join(','));
  ok('...marked as seeded, so the wrap can say so', rec.seeded === true);
  ok('asking twice does not seed twice', ctx.scYearEnsure(DEC).plays === 20);
  ok('the ledger was written to the store', !!w.ctx.localStorage.getItem('sidecut_wrapYears'));

  ctx.scYearAddPlay({ name: 'Golden Hour', artist: 'Ana Sol', genre: 'pop' });
  ok('a play counts into this year', ctx.scYearEnsure(DEC).plays === 21);
  ok('...and onto the song, artist and genre', ctx.scYearEnsure(DEC).songs['Golden Hour'] === 13 &&
    ctx.scYearEnsure(DEC).artists['Ana Sol'] === 18 && ctx.scYearEnsure(DEC).genres.pop === 18);
  ctx.scYearAddSeconds(30);
  ok('listening time lands in the year too', ctx.scYearEnsure(DEC).seconds === 307 * 60 + 30);
  ok('...and today is a listening day', Object.keys(ctx.scYearEnsure(DEC).days).length === 3);

  const w2 = makeWorld({ store: w.ctx.localStorage._map });
  w2.set({ tracks: [], totalPlays: 0, totalListenSeconds: 0 });
  ok('the ledger survives a restart', w2.ctx.scYearEnsure(DEC).plays === 21, w2.ctx.scYearEnsure(DEC).plays);
  ok('...and a new year starts at zero rather than borrowing the last one', (function () {
    const n = w2.ctx.scYearEnsure(new Date(2027, 0, 3, 9, 0, 0));
    return n.plays === 0 && n.seconds === 0 && n.startedAt > 0 && n.seeded === false;
  })());
  ok('a year with nothing counted is not a year to compare against', (function () {
    const p = w2.ctx.scWrapPrevYear(2028);
    return p && p.year === 2026 && p.plays === 21;
  })());

  const prev = w2.ctx.scWrapPrevYear(2027);
  ok('the previous year is the last one that counted something', prev && prev.year === 2026 && prev.minutes === 307, prev && prev.year);
  ok('...with its top artist and genre', prev.topArtist.name === 'Ana Sol' && prev.topGenre.name === 'pop');

  const w3 = makeWorld();
  w3.set({
    tracks: [
      { id: 'a', name: 'A', artist: 'One', genre: 'pop', playCount: 5, dateAdded: new Date(2025, 1, 1).getTime() },
      { id: 'b', name: 'B', artist: 'Two', genre: 'rock', playCount: 1, dateAdded: new Date(2026, 1, 1).getTime() }
    ],
    totalPlays: 6, totalListenSeconds: 60 * 60
  });
  w3.ctx.scYearEnsure(new Date(2026, 11, 2, 9, 0, 0));
  // A year that really happened: 2025 with its own small numbers.
  const store = w3.ctx.localStorage._map;
  const led = JSON.parse(store.sidecut_wrapYears);
  led.years['2025'] = { year: 2025, plays: 40, seconds: 120 * 60, days: { '2025-12-01': 1 }, artists: { Old: 40 }, genres: { rock: 40 }, songs: { Three: 40 }, since: 0, startedAt: 1, seeded: false };
  store.sidecut_wrapYears = JSON.stringify(led);
  const w4 = makeWorld({ store: store });
  w4.set({ tracks: [
    { id: 'a', name: 'A', artist: 'One', genre: 'pop', playCount: 5, dateAdded: new Date(2025, 1, 1).getTime() },
    { id: 'b', name: 'B', artist: 'Two', genre: 'rock', playCount: 1, dateAdded: new Date(2026, 1, 1).getTime() }
  ], totalPlays: 6, totalListenSeconds: 60 * 60 });
  const d = w4.ctx.scWrapData(new Date(2026, 11, 2, 9, 0, 0));
  ok('the wrap now carries the year before it', !!d.prev && d.prev.year === 2025, d.prev && d.prev.year);
  const slides = w4.ctx.scWrapSlides(d);
  const cmp = slides.filter(s => /^Compared with/.test(s.kicker))[0];
  ok('...as a card of its own', !!cmp, slides.map(s => s.kicker).join(' | '));
  ok('...naming both years', cmp && /2026 against 2025/.test(cmp.value), cmp && cmp.value);
  ok('...with minutes, plays, top artist and top genre rows', cmp && cmp.list.length === 4, cmp && cmp.list.length);
  ok('...and the minutes difference is the ledger difference, not all-time',
    cmp && cmp.list[0].right === '-60', cmp && cmp.list[0].right);
  ok('the year\'s own minutes drive the minutes card, not the all-time total',
    slides.filter(s => s.kicker === 'Minutes listened')[0].value === '60',
    slides.filter(s => s.kicker === 'Minutes listened')[0].value);

  const noPrev = makeWorld();
  noPrev.set({ tracks: [{ id: 'a', name: 'A', artist: 'One', genre: 'pop', playCount: 2, dateAdded: now }], totalPlays: 2, totalListenSeconds: 60 });
  const bare = noPrev.ctx.scWrapSlides(noPrev.ctx.scWrapData(new Date(2026, 11, 2, 9, 0, 0)));
  ok('with no year behind it there is no comparison card', !bare.some(s => /Compared with/.test(s.kicker)));

  ok('the ledger keeps six years, not every year forever', (function () {
    const w5 = makeWorld();
    w5.set({ tracks: [], totalPlays: 0, totalListenSeconds: 0 });
    for (let y = 2015; y <= 2026; y++) {
      w5.ctx.scYearEnsure(new Date(y, 5, 1, 9, 0, 0)).plays = 1;
    }
    w5.ctx.scYearAddSeconds(1);
    w5.ctx.scYearLedgerSave(true);
    const years = Object.keys(JSON.parse(w5.ctx.localStorage._map.sidecut_wrapYears).years);
    return years.length === 6;
  })());
}

console.log('\n5. The Wrap tab is a December door');
{
  const w = makeWorld();
  w.set({ tracks: [], totalPlays: 0, totalListenSeconds: 0 });
  const { ctx } = w;
  ok('December shows it', ctx.scWrapTabVisible(new Date(2026, 11, 1, 0, 1)) === true);
  ok('January does not - the owner asked for it to go', ctx.scWrapTabVisible(new Date(2027, 0, 1, 0, 30)) === false);
  ok('...nor does any other month', ['1', '2', '6', '10'].every(m => ctx.scWrapTabVisible(new Date(2027, Number(m), 15)) === false));
  const tab = w.ctx.$('settingsTabWrap');
  ok('one line both shows and hides the tab', /tab\.style\.display = live \? '' : 'none';/.test(grab('scWrapTabSync')));
  ok('in December the tab is on the strip', (function () {
    ctx.scWrapTabSync();
    return tab.style.display === '';
  })(), tab.style.display);
  ok('the page cannot open the pane out of season', /if\(tab === 'wrap' && !scWrapTabVisible\(\)\) tab = 'theme';/.test(page));
  ok('the door is settled before anything can open it', /try\{ scWrapTabSync\(\); \}/.test(grab('renderWrapPane')));
}

console.log('\n6. Lyrics keep filling themselves in, in the background');
{
  const w = makeWorld();
  w.set({ tracks: [], totalPlays: 0, totalListenSeconds: 0 });
  const { ctx } = w;
  ok('the pass asks the databases before the model', /await scLyricsRecheckRun\(\)/.test(grab('scLyricsBackgroundPass')) &&
    grab('scLyricsBackgroundPass').indexOf('scLyricsRecheckRun') < grab('scLyricsBackgroundPass').indexOf('scLyricsAiRun'));
  ok('...and returns what the model wrote', /return await scLyricsAiRun\(\)/.test(grab('scLyricsBackgroundPass')));
  ok('an offline phone uploads nothing', /navigator\.onLine === false\) return 0/.test(grab('scLyricsBackgroundPass')));
  ok('two timers cannot work the same song twice', /if\(scLyricsBgBusy\) return 0/.test(grab('scLyricsBackgroundPass')));
  const start = grab('scLyricsBackgroundStart');
  ok('the cadence is installed once', /if\(scLyricsBgTimer\) return false/.test(start) && /setInterval\(/.test(start));
  ok('it runs every half hour', /SC_LYRICS_BG_MS = 30 \* 60 \* 1000/.test(page));
  const boot = page.slice(page.indexOf('if(loaded) setTimeout(async () => {'));
  ok('boot starts it only after the first pass is done',
    boot.indexOf('scLyricsBackgroundStart') > boot.indexOf('scLyricsAiRun'));
}

console.log('\n7. Lyrics and the film belong to the song they were asked about');
{
  const fetchFn = grab('fetchLyrics');
  const at = fetchFn.indexOf('await scLookupLyrics');
  const guard = fetchFn.indexOf('if(lyricsCurrentTrack !== track.id) return;');
  ok('an answer that arrives after the sheet moved is dropped', guard > at && at >= 0);
  ok('...before anything is painted from it', guard < fetchFn.indexOf('showLyrics(_found.lyrics'));
  ok('...and it is still kept on its own song', /track\.lyrics = _found\.lyrics;\n        track\.lyricsSynced/.test(fetchFn));
  ok('the film is still refused when its own title is not this song',
    /!scVideoTitleMatch\(r\.title, songOf\.title \|\| '', songOf\.artist \|\| ''\)/.test(grab('scVideoLoad')));
  ok('...and the in-song guard is unchanged', /scVideoState\.songKey && onNow/.test(grab('scVideoLoad')));
}

console.log('\n8. The mix sits under the listening stats, and opens');
{
  const home = grab('renderHome');
  ok('the card is built into the wall of bubbles, not a block above it',
    /const heroCardHtml = `/.test(home) && /bubbles\.innerHTML = gridHtml/.test(home));
  ok('...and spliced in right after the listening stats bubble',
    home.indexOf("indexOf('stats')") > 0 &&
    /gridParts\.splice\(\(statsAt < 0 \? -1 : statsAt\) \+ 1, 0, heroCardHtml\)/.test(home));
  ok('...with the top of the wall as the fallback when that bubble is hidden',
    /statsAt < 0 \? -1 : statsAt/.test(home));
  // 90.0.4 repinned: the card is bubble-sized again and keeps its media controls on the
  // card itself, so the genre line, the first songs and the separate Open button are gone -
  // the genre is in the title, and the whole bubble is the door.
  ok('...with a title, a length line, a play control and a save control',
    ['homeHeroTitle', 'homeHeroSub', 'homeHeroPlay', 'homeHeroSave']
      .every(id => home.includes('id="' + id + '"')));
  ok('...and it is not a bubble, so the drag and the size chips cannot take it',
    home.indexOf('id="homeHero"') > 0 && !/class="home-bubble[^"]*"[^>]*id="homeHero"/.test(page));
  ok('the card is filled after the wall is built, and on every paint',
    /try\{ renderHomeHero\(totalTracks\); \}catch\(_eHero2\)\{\}/.test(home) &&
    /try\{ renderHomeHero\(totalTracks\); \}catch\(_eHero\)\{\}/.test(home));
  const fn = grab('renderHomeHero');
  ok('the card reads the same pick the playlist does', /scRecPick\(\)/.test(fn));
  // 90.0.4 repinned: the play button is a media control now, so it runs scRecToggle
  // (play / pause / resume) instead of always starting the mix, and the save button keeps it.
  ok('...Play runs the mix as a media control, not a one-way start', /scRecToggle\(\)/.test(fn) && !/scRecPlay\(\)/.test(fn));
  ok('...the bookmark keeps this exact mix', /scRecSave\(\)/.test(fn));
  ok('...the whole bubble opens the playlist', /hero\.addEventListener\('click'/.test(fn) && /scRecOpen\(\)/.test(fn));
  ok('...and a tap on a control is not doubled', /closest\('button'\)/.test(fn));
  ok('...it says how long the mix runs', /fmtHomeDuration\(scRecSpan\(looked\)\)/.test(fn));
  ok('...the genre is written into the title', /genre \? \('For You/.test(fn));
  ok('...an empty library gets a disabled control, not a broken mix', /playBtn\.disabled = !pick\.length/.test(fn));
  ok('...and a mix already kept says so on the bookmark', /saveBtn\.classList\.toggle\('saved'/.test(fn));
  // 90.1 repinned: the owner asked for the bar type back under the listening stats, so the
  // card spans the row again as one bar and its controls are items in that row.
  ok('the card is one bar across the wall, with its controls in the row',
    /#homeHero\{\s*position:relative;[^}]*grid-column:1 \/ -1[^}]*\}/.test(page) &&
    /#homeHero \.hh-text\{[^}]*flex:1 1 auto/.test(page) &&
    /#homeHero \.hh-play\{[^}]*position:static/.test(page));
  ok('...and the play and save controls have their own corner styles',
    /#homeHero \.hh-play\{/.test(page) && /#homeHero \.hh-save\{/.test(page));
  ok('the greeting still comes first on the page', page.indexOf('id="homeGreeting"') < page.indexOf('id="homeHero"'));
}

console.log('\n9. The release itself');
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) {
    scripts++;
    try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
  }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');

  // 90.1 repinned the release facts to the number now shipped, and 90.1.5 repinned them again:
  // "this release or newer" through dev/version.cjs, and a third part is legal as long as it is
  // one digit (90.1 -> 90.1.1 ... 90.1.9 -> 90.2). The notes assertions that follow name 90.1
  // because that is the entry this release wrote; everything they check about it (one entry,
  // six lines, above the previous one, no filtered word) is unchanged.
  const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  ok('the page is 90.1 or newer', require('./version.cjs').atLeast(vPage, '90.1'), vPage);
  ok('...two parts, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(String(vPage)), vPage);
  ok('the shell cache carries the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
  ok('the notes carry this release', page.includes("version: '90.1'"));
  ok('...above the 90.0.4 entry',
    page.indexOf("version: '90.1'") < page.indexOf("version: '90.0.4'"));
  const entry = page.slice(page.indexOf("version: '90.1'"), page.indexOf("version: '90.0.4'"));
  ok('...with no word the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist)/i.test(entry),
    (entry.match(/(streaming|streams?\b|from the source|pinned artist)/i) || [])[0]);
  const items = entry.split('\n').filter(l => /^      '/.test(l)).length;
  ok('...and six lines saying what changed', items === 6, items);
  // 90.1 repinned: this release's entry is the bar under Listening stats with its controls in
  // the row, so the words it must carry are the bar, its place, the play control, the open
  // and the save (the daily mix is 90.0.4's line and still sits under this entry).
  ok('...naming the bar, where it sits, the play control, the open and the save',
    /For You/.test(entry) && /bar/i.test(entry) && /Listening stats/i.test(entry) &&
    /play|pause/i.test(entry) && /open/i.test(entry) && /save/i.test(entry));

  const { execFileSync } = require('child_process');
  for (const dir of ['ota', 'ota-play']) {
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'updates.json'), 'utf8'));
    ok(dir + '/updates.json carries this release', String(man.version) === vPage, man.version);
    const zipped = execFileSync('unzip', ['-p', path.join(ROOT, dir, 'update.zip'), 'index.html'],
      { maxBuffer: 40 * 1024 * 1024 }).toString();
    const zv = (zipped.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    ok('...and the page inside it does too', zv === vPage, zv);
  }
  const rootMan = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  ok('the root updates.json carries it as well', String(rootMan.version) === vPage, rootMan.version);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
