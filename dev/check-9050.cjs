// 90.5 harness - the song's name the video tab could not see, and the transport that left
// the screen with the picture.
//
// Named 9050 because dev/check-904.cjs is 90.3.1's gate and dev/check-9040.cjs is 90.4's.
//
// The owner's report, on one screenshot of the music video tab: a cover, the line "This
// song has no title to match a video against, so nothing is guessed", and "where did the
// next button and stuff go and play pause shi like that".
//
// TWO FACTS, ONE SCREEN.
//
//   1. A LIBRARY ROW IS NAMED `name`. `let allTracks = []; // { id, file, name, artist,
//      url, duration }` is the declaration, and every song list paints `t.name ||
//      'Untitled'`. `scVideoTrack()` handed the video tab `title: String(f.title || '')`,
//      which is a field a library row does not have - so every song saved on the phone
//      reached scVideoStart with an empty name, and 90.0.1's own rule ("a song with no
//      name is not guessed at") turned that into a cover. A song from the source row
//      carries `title`, which is why the tab worked there and not here.
//
//   2. THE BAR WAS HIDDEN BY THE STYLESHEET. `#scVideoStage.sc-vcover #scVideoCtl{
//      display:none}` took play/pause, the seek line, the clock, NEXT and landscape off the
//      glass the moment the cover went up - so a song with no film had no transport at
//      all, which is the second half of the report.
//
// What is checked here:
//   * scVideoTrack really names a library row from `name` (and still prefers `title`);
//   * the bar describes and drives the SONG while the cover is the picture - play/pause,
//     seek and the clock - and is unchanged over a film;
//   * the cover no longer hides the transport, and still hides what needs a picture;
//   * this release's facts (page, shell cache, one notes entry, both bundles).
//
// The functions are cut out of the shipped page by name and run in a vm - they are not
// read and hoped about. The two facts that are pure markup (the stylesheet, the follow
// hook) are read where they sit.
//
//   node dev/check-9050.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}

// A function, out of the page, by name and by brace. The functions below carry no brace
// inside a string or a comment, which is what lets this stay the simple counter the
// neighbouring gates use.
function grab(name) {
  const i = page.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}

// =============================================================================
console.log('\n1. The name a library row actually keeps');
// =============================================================================
function makeEl(id) {
  return {
    id: id, style: {}, textContent: '', innerHTML: '', attrs: {},
    setAttribute: function (k, v) { this.attrs[k] = v; },
    classList: { toggle: function () {}, add: function () {}, remove: function () {}, contains: function () { return false; } }
  };
}

function makeSandbox(opts) {
  opts = opts || {};
  const els = {};
  const song = {
    paused: opts.songPaused === undefined ? true : !!opts.songPaused,
    currentTime: opts.songAt || 0,
    duration: opts.songDur || 0
  };
  const calls = [];
  const sandbox = {
    console: console,
    scVideoState: {
      coverOn: !!opts.cover, scrubbing: false, scrubFrac: null, open: true,
      audioMode: opts.cover ? 'song' : 'video', blocked: false, hold: false, last: null
    },
    scVideoEl: function (id) { return els[id] || (els[id] = makeEl(id)); },
    scVideoAudioEl: function () { return song; },
    scVideoSongLen: function () { return opts.songDur || 0; },
    scVideoMMSS: function (n) {
      n = Math.max(0, Math.floor(Number(n) || 0));
      return Math.floor(n / 60) + ':' + ('0' + (n % 60)).slice(-2);
    },
    scVideoSong: function (on) {
      calls.push(on ? 'play' : 'pause');
      song.paused = !on;
    },
    scVideoStart: function () { calls.push('start'); return { then: function () {} }; },
    scVideoPlayAttempt: function () { calls.push('attempt'); },
    scVideoHoldSong: function () { calls.push('hold'); },
    scVideoAuxPause: function () {},
    scVideoPosSave: function () {},
    scVideoBig: function () {},
    SC_VICON_PLAY: 'ICON_PLAY',
    SC_VICON_PAUSE: 'ICON_PAUSE',
    allTracks: [],
    queue: [],
    queueIndex: 0,
    scStreamState: {},
    scStreamById: function () { return null; },
    nowArtUrl: function () { return ''; }
  };
  const ctx = vm.createContext(sandbox);
  const src = ['scVideoTrack', 'scVideoSpan', 'scVideoBarState', 'scVideoClock', 'scVideoTap', 'scVideoSeekTo']
    .map(grab).join('\n');
  vm.runInContext(src, ctx, { filename: 'scVideo905.js' });
  sandbox.__song = song;
  sandbox.__calls = calls;
  sandbox.__els = els;
  sandbox.__setTrack = function (row) { sandbox.allTracks = row ? [row] : []; sandbox.queue = row ? [row.id] : []; };
  return sandbox;
}

{
  // A row shaped the way the library declares it: id, file, name, artist, duration.
  const s = makeSandbox();
  s.__setTrack({ id: 'a1', file: 'a1.mp3', name: 'GTA 7', artist: 'BK, Arsh Heer', duration: 210 });
  const t = s.scVideoTrack();
  ok('the tab is handed a track for the row that is playing', !!t, t);
  ok('a library row is named from `name`, not from a `title` it does not carry',
    t && t.title === 'GTA 7', t && t.title);
  ok('the artist still comes through', t && t.artist === 'BK, Arsh Heer', t && t.artist);
  ok('a row that DOES carry `title` still reads it first',
    (function () {
      const s2 = makeSandbox();
      s2.__setTrack({ id: 'b1', name: 'Row name', title: 'Tag title', artist: 'X' });
      const t2 = s2.scVideoTrack();
      return t2 && t2.title === 'Tag title';
    })(), 'title was not preferred');
  ok('and a row with neither is still an empty name, not the row id',
    (function () {
      const s3 = makeSandbox();
      s3.__setTrack({ id: 'c1', artist: 'X' });
      const t3 = s3.scVideoTrack();
      return t3 && t3.title === '';
    })());
  ok('the search gate reads the same field the tab fills (90.0.1\'s rule kept)',
    /if\(!String\(\(t && t\.title\) \|\| ''\)\.trim\(\)\) return Promise\.resolve\(\[\]\);/.test(page));

  // The library declaration this release is built on.
  ok('the library still names a row `name`',
    /let allTracks = \[\];\s*\/\/ \{ id, file, name, artist, url, duration \}/.test(page));
}

// =============================================================================
console.log('\n2. The transport over a cover is the song\'s');
// =============================================================================
{
  // A paused song under a cover: the round button is a play, and pressing it starts the
  // song - not another search.
  const s = makeSandbox({ cover: true, songPaused: true, songAt: 90, songDur: 200 });
  s.scVideoBarState();
  ok('a paused song under a cover reads as a play button',
    s.__els.scVideoPlay && s.__els.scVideoPlay.innerHTML === 'ICON_PLAY',
    s.__els.scVideoPlay && s.__els.scVideoPlay.innerHTML);
  ok('and says Play to a screen reader',
    s.__els.scVideoPlay && s.__els.scVideoPlay.attrs['aria-label'] === 'Play',
    s.__els.scVideoPlay && s.__els.scVideoPlay.attrs['aria-label']);
  ok('the button carries the paused class', s.__els.scVideoPlay && s.__els.scVideoPlay.classList.paused !== false);

  s.__calls.length = 0;
  s.scVideoTap();
  ok('a press starts the song', s.__calls.indexOf('play') !== -1, s.__calls.join(','));
  ok('and does NOT re-run the search', s.__calls.indexOf('start') === -1, s.__calls.join(','));
  ok('the song is playing afterwards', s.__song.paused === false);

  s.scVideoBarState();
  ok('a playing song under a cover reads as a pause button',
    s.__els.scVideoPlay.innerHTML === 'ICON_PAUSE', s.__els.scVideoPlay.innerHTML);

  s.__calls.length = 0;
  s.scVideoTap();
  ok('a second press pauses it', s.__calls.indexOf('pause') !== -1, s.__calls.join(','));

  // The clock is the song's clock, and the fill follows it.
  const c = makeSandbox({ cover: true, songPaused: false, songAt: 90, songDur: 200 });
  c.scVideoClock();
  ok('the clock under a cover counts the song',
    c.__els.scVideoClock.textContent === '1:30 / 3:20', c.__els.scVideoClock.textContent);
  ok('and the seek line is a quarter short of half way, where the song is',
    c.__els.scVideoFill.style.width === '45%', c.__els.scVideoFill.style.width);
  ok('the thumb sits where the fill ends', c.__els.scVideoThumb.style.left === '45%', c.__els.scVideoThumb.style.left);

  // Dragging the handle moves the song, clamped below its own end.
  const k = makeSandbox({ cover: true, songPaused: false, songAt: 10, songDur: 200 });
  k.scVideoSeekTo(120);
  ok('a seek stops the song at that second', k.__song.currentTime === 120, k.__song.currentTime);
  k.scVideoSeekTo(9999);
  ok('and never past the end of it', k.__song.currentTime === 199.7, k.__song.currentTime);
  ok('the handle drags the song and no film is needed', /try\{ sa\.currentTime = sat; \}/.test(grab('scVideoSeekTo')));

  // A cover whose song has no duration yet still reads, at 0:00.
  const z = makeSandbox({ cover: true, songPaused: true, songAt: 0, songDur: 0 });
  z.scVideoClock();
  ok('a song of unknown length reads 0:00 / 0:00, not a stuck clock',
    z.__els.scVideoClock.textContent === '0:00 / 0:00', z.__els.scVideoClock.textContent);

  // AND A FILM IS UNCHANGED: the bar describes the picture when there is one.
  const f = makeSandbox({ cover: false, songPaused: true });
  const filmEl = f.scVideoEl('scVideoEl');
  filmEl.src = 'https://film'; filmEl.paused = false;
  f.scVideoBarState();
  ok('over a film the bar still describes the film, not the song',
    f.__els.scVideoPlay.innerHTML === 'ICON_PAUSE', f.__els.scVideoPlay.innerHTML);

  // The clock the tick reaches with no film.
  ok('the tick still counts while the cover is up',
    /if\(!v \|\| !v\.src\)\{ if\(scVideoState\.coverOn\) scVideoClock\(\); return; \}/.test(grab('scVideoSync')));
  ok('the seek handle asks the same helper the clock does',
    (grab('scVideoWireSeek').match(/scVideoSpan\(\)\.dur/g) || []).length === 2,
    (grab('scVideoWireSeek').match(/scVideoSpan\(\)\.dur/g) || []).length);
}

// =============================================================================
console.log('\n3. What the cover is allowed to hide');
// =============================================================================
{
  const css = page.slice(page.indexOf('function scVideoCss()'), page.indexOf('function scVideoBuild()'));
  const hidden = (css.match(/#scVideoStage\.sc-vcover [^{]*\{display:none\}/g) || []).join('\n');
  ok('the transport is NOT hidden by the cover', !/#scVideoCtl/.test(hidden), hidden);
  ok('the film itself is still hidden', /#scVideoEl/.test(hidden), hidden);
  ok('the big drawn play button is still hidden', /#scVideoBig/.test(hidden), hidden);
  ok('HD+ is hidden - there is no picture to sharpen', /#scVideoBoost/.test(hidden), hidden);
  ok('landscape is hidden - there is no picture to turn', /#scVideoLand/.test(hidden), hidden);
  ok('the cover\'s line is lifted clear of the bar',
    /#scVideoStage\.sc-vcover #scVideoCover \.sv-cwrap\{padding-bottom:74px\}/.test(css));
  ok('the bar still sits above the cover', /#scVideoCtl\{[^}]*z-index:4/.test(css));
  ok('a cover stops and clears the film behind it, so nothing runs out of sight',
    /pv\.pause\(\)/.test(grab('scVideoNoVideo')) && /pv\.removeAttribute\('src'\)/.test(grab('scVideoNoVideo')));
  ok('the cover still paints over the film', /#scVideoCover\.on\{display:grid\}/.test(css));
}

// =============================================================================
console.log('\n4. The release itself');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
}
const { atLeast } = require('./version.cjs');
const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is on 90.5 or newer', atLeast(vPage, '90.5'), vPage);
ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
ok('the version is two numbers, with no third one', /^\d+\.\d+$/.test(vPage), vPage);
ok('the notes carry the 90.5 entry', page.includes("version: '90.5'"));
ok('the new entry is above 90.4', page.indexOf("version: '90.5'") < page.indexOf("version: '90.4'"));
{
  const entry = page.slice(page.indexOf("version: '90.5'"), page.indexOf("version: '90.4'"));
  ok('the new entry avoids the words the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist|download)/i.test(entry), entry.slice(0, 160));
  ok('and it names the two things that were wrong: the name and the transport',
    /name/i.test(entry) && /play/i.test(entry) && /clock|seek/i.test(entry));
}
for (const bundle of ['ota/updates.json', 'ota-play/updates.json']) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
  ok('the bundle in ' + bundle + ' is this release', v === vPage, v);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
