// 90.0.4 harness - a mix that changes every day, one you can save, and the For You card
// back down to bubble size with media controls on it. 90.1 repinned it: the card is the
// bar again (one row under Listening stats) with the same controls in that row.
//
// The owner: "it should change every day the songs in for you and create new mixes but if
// you rlly like one you can save it and make the bubble smaller for the for you it should be
// how it was before this just with media controls".
//
// The shipped functions are cut out of index.html and RUN in a vm against a fake library, a
// fake store, a fake player and a page of fake elements. Looked at? No - no phone. What is
// proven is which songs step back when yesterday's mix is remembered, that a saved mix is a
// real playlist in the mix's own order, what the bubble's play button does to the queue, and
// that the card is bubble-sized with its controls on it.
//
//   node dev/check-9004.cjs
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
  'scRecSavedName', 'scRecSaveName', 'scRecSave', 'scRecToggle'
];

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
    document: { createElement: function () { return fakeEl(); } },
    navigator: { onLine: true },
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
    // The bubble repaints its icon one tick after the player settles; the harness keeps
    // it synchronous so no assertion runs before that paint.
    setTimeout: function (fn) { try { fn(); } catch (_e) {} return 0; },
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
    REC_FNS.map(function (n) { return grab(n); }).join('\n\n')
  ].join('\n');
  vm.runInContext(src, ctx);

  const world = { ctx: ctx, els: els };
  world.set = function (lib) {
    ctx.allTracks = lib.tracks || [];
    ctx.playlists = lib.playlists || { 'All Songs': [], 'Favorites': [] };
    ctx.totalPlays = lib.totalPlays || 0;
  };
  return world;
}

// 120 songs, one second-hand library: same genre, no play counts, so nothing but the day
// decides which of them a mix takes.
function libOf(n, sec) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      id: 'd' + i, file: 'f' + i, name: 'D' + i, artist: 'A' + (i % 11),
      genre: 'pop', duration: sec, playCount: 0
    });
  }
  return out;
}
const DAY = 86400000;

console.log('1. The songs change every day');
{
  const w = makeWorld();
  w.set({ tracks: libOf(120, 240), playlists: { 'All Songs': [], Favorites: [] } });
  const { ctx } = w;

  const today = ctx.scRecDayKey();
  ok('the day is a sortable local date', /^\d{4}-\d{2}-\d{2}$/.test(today), today);
  ok('...and it is the local calendar day, not UTC',
    ctx.scRecDayKey(new Date(2026, 11, 3, 23, 30)) === '2026-12-03', ctx.scRecDayKey(new Date(2026, 11, 3, 23, 30)));
  ok('...and it moves by one day', ctx.scRecDayKey(new Date(Date.now() - DAY)) !== today);

  // Yesterday's mix and the day before it: two ids each, written the way the app writes them.
  const yday = ctx.scRecDayKey(new Date(Date.now() - DAY));
  const d2 = ctx.scRecDayKey(new Date(Date.now() - 2 * DAY));
  const raw = {};
  raw[yday] = ['d1', 'd2'];
  raw[d2] = ['d3', 'd4'];
  raw[today] = ['d5'];
  ctx.localStorage.setItem('sidecut_recHistory', JSON.stringify(raw));
  const recent = ctx.scRecRecent();
  ok('yesterday\'s songs are remembered', recent.d1 === 2.2 && recent.d2 === 2.2, JSON.stringify(recent));
  ok('...the day before steps back less', recent.d3 === 1.1 && recent.d4 === 1.1, JSON.stringify(recent));
  ok('...and today\'s own mix never counts against itself', recent.d5 === undefined, recent.d5);
  ok('a song with no history carries no lift', recent.d99 === undefined);

  ctx.scRecPickCache = null;
  const p1 = ctx.scRecPick();
  ok('a mix is built', p1.length > 0, p1.length);
  ok('...and the day it was built for is written down',
    (JSON.parse(ctx.localStorage.getItem('sidecut_recHistory'))[today] || []).join(',') === p1.join(','));

  // Today's mix becomes yesterday's, and the next build must move away from it.
  const next = JSON.parse(ctx.localStorage.getItem('sidecut_recHistory'));
  next[yday] = p1.slice();
  ctx.localStorage.setItem('sidecut_recHistory', JSON.stringify(next));
  ctx.scRecPickCache = null;
  const p2 = ctx.scRecPick();
  const overlap = p2.filter(function (id) { return p1.indexOf(id) !== -1; }).length;
  ok('tomorrow\'s mix is not the same songs', overlap < p1.length / 2,
    overlap + ' of ' + p1.length + ' repeated');
  ok('...while still holding songs from the same library', p2.every(function (id) { return /^d\d+$/.test(id); }));

  // The history cannot grow without a ceiling.
  const many = {};
  for (let i = 0; i < 12; i++) many[ctx.scRecDayKey(new Date(Date.now() - (i + 1) * DAY))] = ['d' + i];
  ctx.localStorage.setItem('sidecut_recHistory', JSON.stringify(many));
  ctx.scRecPickCache = null;
  ctx.scRecPick();
  const kept = Object.keys(JSON.parse(ctx.localStorage.getItem('sidecut_recHistory')));
  ok('only a week of mixes is remembered', kept.length <= 7, kept.length);

  // The same day is stable, and New mix is a different one.
  ctx.localStorage.removeItem('sidecut_recHistory');
  ctx.scRecPickCache = null;
  const a = ctx.scRecPick();
  ctx.scRecPickCache = null;
  const b = ctx.scRecPick();
  ok('the same day builds the same mix (it does not reshuffle under a finger)',
    JSON.stringify(a) === JSON.stringify(b));
  const before = ctx.scRecPick();
  ctx.scRecRefresh();
  ok('New mix builds a different one on the same day', JSON.stringify(ctx.scRecPick()) !== JSON.stringify(before));

  // A favourite from yesterday can still come back after a day off - the lift is a step
  // back, not a ban.
  const wFav = makeWorld({ store: { sidecut_recHistory: JSON.stringify({ [yday]: ['d0'] }) } });
  wFav.set({ tracks: libOf(3, 240) });
  ok('a remembered song is demoted, not removed', wFav.ctx.scRecPick().length === 3);
}

console.log('\n2. A mix you like can be saved');
{
  const w = makeWorld();
  w.set({ tracks: libOf(60, 240), playlists: { 'All Songs': [], 'Favorites': ['d2'] } });
  const { ctx } = w;
  let metaSaves = 0;
  ctx.saveMeta = function () { metaSaves++; };

  const pick = ctx.scRecPick();
  const name = ctx.scRecSave();
  ok('saving writes a playlist', !!name && !!ctx.playlists[name], name);
  ok('...named For You', /^For You/.test(name), name);
  ok('...carrying a date so two days do not collide', /\b[A-Z][a-z]{2} \d{1,2}\b/.test(name), name);
  ok('...in the exact order the mix was flowing in',
    (ctx.playlists[name] || []).join(',') === pick.join(','), (ctx.playlists[name] || []).length + ' vs ' + pick.length);
  ok('...and it is saved to the library, not just drawn on the screen', metaSaves === 1, metaSaves);
  ok('...with the strip and the list repainted', (ctx._tabsDrawn || 0) > 0 && (ctx._listDrawn || 0) > 0);
  ok('...and the owner told which playlist kept it', /Saved .*For You/.test((ctx._toasts || []).join(' | ')),
    (ctx._toasts || []).join(' | '));

  ctx._toasts = [];
  const again = ctx.scRecSave();
  ok('saving the same mix twice makes no second copy', again === name &&
    Object.keys(ctx.playlists).filter(function (n) { return /^For You/.test(n); }).length === 1);
  ok('...and says which playlist already has it', /already saved/i.test((ctx._toasts || []).join(' | ')),
    (ctx._toasts || []).join(' | '));
  ok('a kept mix is recognised from the playlist itself', ctx.scRecSavedName(pick) === name);
  ok('...and a different order is not that playlist', ctx.scRecSavedName(pick.slice().reverse()) === '');

  // A second day's mix is a second playlist, not an overwrite.
  ctx.scRecRefresh();
  const mixed = ctx.scRecPick();
  const second = ctx.scRecSave();
  ok('a different mix saves beside the first', second !== name && !!ctx.playlists[second], second);
  ok('...and both are still there', !!ctx.playlists[name] && !!ctx.playlists[second]);

  const wEmpty = makeWorld();
  wEmpty.set({ tracks: [], playlists: { 'All Songs': [], Favorites: [] } });
  const none = wEmpty.ctx.scRecSave();
  ok('an empty library saves nothing and says so', none === '' &&
    /Nothing in this mix/i.test((wEmpty.ctx._toasts || []).join(' | ')), (wEmpty.ctx._toasts || []).join(' | '));

  // The genre is part of the name, so a Rock mix and a Jazz mix are told apart.
  const wGenre = makeWorld();
  wGenre.set({ tracks: libOf(30, 240) });
  wGenre.ctx.scRecGenreSet('pop');
  const rockName = wGenre.ctx.scRecSave();
  ok('the genre the mix was made for is in its name', /pop/.test(rockName), rockName);
}

console.log('\n3. The bubble\'s play button is a media control');
{
  const w = makeWorld();
  w.set({ tracks: libOf(40, 240), playlists: { 'All Songs': [], Favorites: [] } });
  const { ctx } = w;
  const pick = ctx.scRecPick();

  ok('the mix is known when it is the queue', (function () {
    ctx.queue = pick.slice();
    return ctx.scRecIsQueued(pick) === true;
  })());
  ok('...and not when the queue is something else', ctx.scRecIsQueued(pick.slice().reverse()) === false);
  ok('...or shorter', ctx.scRecIsQueued(pick.slice(0, 3)) === false);

  let paused = 0, played = 0;
  const audio = {
    paused: false,
    pause: function () { paused++; this.paused = true; },
    play: function () { played++; this.paused = false; return Promise.resolve(); }
  };
  ctx.activeAudio = function () { return audio; };
  ctx.queue = pick.slice();
  ctx.scRecToggle();
  ok('playing mix + pressed = pause', paused === 1 && ctx.userPaused === true, paused);
  ctx.scRecToggle();
  ok('paused mix + pressed = carry on', played === 1 && ctx.userPaused === false, played);

  ctx.queue = pick.slice(0, 5);
  ctx.scRecToggle();
  ok('another queue + pressed = this mix starts', !!ctx._played &&
    ctx._played.ids.join(',') === pick.join(','), ctx._played && ctx._played.ids.length);
  ok('...from its first song', ctx._played.startId === pick[0], ctx._played.startId);

  const wEmpty = makeWorld();
  wEmpty.set({ tracks: [], playlists: { 'All Songs': [], Favorites: [] } });
  wEmpty.ctx.scRecToggle();
  ok('an empty library starts nothing and says why',
    !wEmpty.ctx._played && /Add some songs|No .* songs/i.test((wEmpty.ctx._toasts || []).join(' | ')));
}

// 90.1 repinned the card assertions below: the owner asked for the bar type back, under
// the listening stats and playable, so the mix is one full-width row whose controls are
// items in that row. Everything this section proved about the wiring (play, save, open,
// a tap on a control not doubled) is unchanged.
console.log('\n4. The bar spans the wall under Listening stats, and it is wired');
{
  const home = grab('renderHome');
  const hero = grab('renderHomeHero');

  ok('the card is still built into the wall and spliced under Listening stats',
    /const heroCardHtml = `/.test(home) &&
    /gridParts\.splice\(\(statsAt < 0 \? -1 : statsAt\) \+ 1, 0, heroCardHtml\)/.test(home));
  ok('...filled after the wall is built', /bubbles\.innerHTML = gridHtml/.test(home) &&
    /try\{ renderHomeHero\(totalTracks\); \}catch\(_eHero2\)\{\}/.test(home));
  ok('...and filled again when the markup did not change, so the clock and the play state move',
    (function () {
      const at = home.indexOf('renderHome._lastHtml === gridHtml');
      const end = home.indexOf('return;', at);
      return at > 0 && home.slice(at, end).indexOf('renderHomeHero(totalTracks)') !== -1;
    })());
  ok('the card is a title, a length line and two controls',
    ['homeHeroTitle', 'homeHeroSub', 'homeHeroPlay', 'homeHeroSave']
      .every(function (id) { return home.includes('id="' + id + '"'); }));
  ok('...the play control runs the media control', /scRecToggle\(\)/.test(hero));
  ok('...the bookmark saves the exact mix', /scRecSave\(\)/.test(hero));
  ok('...the whole bubble opens For You', /hero\.addEventListener\('click'/.test(hero) && /scRecOpen\(\)/.test(hero));
  ok('...and a tap on a control is not doubled', /closest\('button'\)/.test(hero));
  ok('...the icon follows the queue, not a guess', /scRecIsQueued\(pick\)/.test(hero));
  ok('...the bookmark shows a mix already kept', /scRecSavedName\(pick\)/.test(hero));
  ok('...and the hours are still on the card', /fmtHomeDuration\(scRecSpan\(looked\)\)/.test(hero));

  ok('the mix is one bar across the wall, under Listening stats',
    /#homeHero\{\s*position:relative;[^}]*grid-column:1 \/ -1[^}]*\}/.test(page) &&
    /#homeHero\{\s*position:relative;[^}]*min-height:calc\(64px \* var\(--hb-s, 1\)\)/.test(page) &&
    /#homeHero\{\s*position:relative;[^}]*flex-direction:row/.test(page));
  ok('...with a flexible middle for the name and the hours',
    /#homeHero \.hh-text\{[^}]*flex:1 1 auto/.test(page));
  ok('...and the media controls in the row, not floating over it',
    /#homeHero \.hh-play\{[^}]*position:static/.test(page) && /#homeHero \.hh-play\.playing\{/.test(page) &&
    /#homeHero \.hh-save\{[^}]*position:static/.test(page) && /#homeHero \.hh-save\.saved\{/.test(page));
  ok('the genre rail offers the save too', /Save this mix/.test(grab('scRecMountBar')) &&
    /scRecSave\(\)/.test(grab('scRecMountBar')));
  ok('the note still promises a new mix each day', /new mix arrives each day/.test(grab('scRecMountBar')));
}

console.log('\n5. The release itself');
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) {
    scripts++;
    try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
  }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');

  // 90.1.5 repinned these two release facts: "this release or newer" through dev/version.cjs,
  // and a third part is legal as long as it is one digit (90.1 -> 90.1.1 ... 90.1.9 -> 90.2).
  // Everything else in this section still reads the 90.1 entry the bar was written on.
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
  ok('...naming the bar, where it sits, its controls, the open and the save',
    /For You/.test(entry) && /bar/i.test(entry) && /Listening stats/i.test(entry) &&
    /play|pause/i.test(entry) && /save/i.test(entry) && /open/i.test(entry));

  ok('the day and the history live under the app\'s own keys',
    /const SC_REC_HISTORY_KEY = 'sidecut_recHistory';/.test(page) &&
    /const SC_REC_BACK_LIFT = 2\.2;/.test(page) && /const SC_REC_BACK_LIFT_2 = 1\.1;/.test(page));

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
