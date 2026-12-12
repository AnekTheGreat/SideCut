// 91.6.2 gate - THE LAST SONG IS ON THE PLAYER WHEN THE APP OPENS, AND IT STILL DOES NOT PLAY.
//
// The owner, over a screenshot of a fresh boot: "there should be the actual song here not
// nothin on boot it should be my recent song v91.6.2". The screenshot shows what 91.3 asked
// for and what it cost: the Now playing bubble says "Nothing playing", the bar reads 0:00 /
// 0:00 with a bare disc, and the only thing the app knows about the song it last played is
// the "recent" hint under the bubble.
//
// 91.3 removed the deck restore because a boot that put the song back looked like a boot that
// picked the song back up. The other end of it is an empty player on every launch. This
// release calls the same restore again - the song, its artist, its cover, its length and the
// second it stopped at - and keeps 91.0's half untouched: the pause is marked as chosen, the
// function calls play() nowhere, and the cue is a pulse on the play button instead of a toast
// naming the song (91.5's rule).
//
// The shipped restore is cut out of the page by name and brace and DRIVEN against a fake
// deck, so this is not a reading of the code and a hope.
//
//   node dev/check-9162.cjs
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

// A deck, a library and the two nodes the restore writes to.
function makeDeck(state) {
  const nodes = {};
  const calls = [];
  const media = [];
  const deck = {
    src: '', currentTime: 0, duration: 0, playbackRate: 1, paused: true,
    played: 0, loaded: 0, preload: '', listeners: {},
    load() { this.loaded++; },
    play() { this.played++; this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    addEventListener(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
    removeEventListener() {}
  };
  const node = (id) => {
    if (!nodes[id]) {
      nodes[id] = { id, textContent: '', style: {}, classList: { added: [], add(c) { this.added.push(c); }, toggle() {} } };
    }
    return nodes[id];
  };
  const ctx = {
    console: console, Math: Math, Number: Number, String: String, Array: Array,
    Object: Object, isFinite: isFinite, JSON: JSON, Promise: Promise,
    lastPlaybackState: state,
    allTracks: [
      { id: 'a', file: 'a.mp3', url: 'blob:a', name: 'SWITCHIN LANES', artist: 'Diljit Dosanjh', duration: 208 },
      { id: 'b', file: 'b.mp3', url: 'blob:b', name: 'Locket', artist: 'BK Dhaliwal', duration: 200 }
    ],
    queue: [], queueIndex: -1, isMixMode: false, shuffle: false, repeatMode: 'off',
    queueSourcePlaylist: 'All Songs', queueAlbumName: null, playlists: {}, userAlbums: {},
    playbackSpeed: 1, activeIdx: 0, userPaused: false,
    window: {}, document: { hidden: false },
    $: (id) => node(id),
    activeAudio: () => deck,
    regenerateShuffleOrder() { calls.push('shuffle'); },
    renderList() { calls.push('list'); },
    applyNormalizedGain() {}, applyEQ() {}, loadWaveformFor() { calls.push('wave'); },
    updateSeekDisplay() { calls.push('seek'); },
    fmtTime(sec) {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    },
    highlightPlaying(id) { calls.push('row:' + id); },
    updateNowPlayingArt(t) { calls.push('art:' + (t && t.name)); },
    updateMediaSession(t) { calls.push('meta:' + (t && t.name)); },
    mediaSetPlaybackState(s) { media.push(s); },
    scGhostStep(line) { calls.push('crumb:' + line); },
    toast() { calls.push('toast'); },
    userPausedRead() { return this.ctx.userPaused; }
  };
  ctx.ctx = ctx;
  vm.createContext(ctx);
  vm.runInContext(grab('restorePlaybackState') + '\n;globalThis.__restore = restorePlaybackState;', ctx);
  return { ctx, deck, node, calls, media };
}

console.log('1. The boot puts the last song back on the deck');
{
  const bootAt = page.indexOf('Welcome back — ${allTracks.length}');
  ok('the boot still reaches the library', bootAt > 0, String(bootAt));
  const afterBoot = page.slice(bootAt, bootAt + 2600);
  ok('the boot calls the deck restore again', /try\{ restorePlaybackState\(\); \}/.test(afterBoot));
  ok('...as live code, not a note', !/^\s*\/\/ restorePlaybackState\(\);/m.test(afterBoot));
  ok('...and it says why, and that the sound stays off',
    /91\.6\.2 - THE LAST SONG IS BACK ON THE DECK, AND IT STILL DOES NOT PLAY/.test(afterBoot));
  ok('the boot runs after the library is read',
    page.indexOf('async function loadFromDB(') < bootAt, String(page.indexOf('async function loadFromDB(')));
}

console.log('2. The song is on the screen: name, artist, cover, length, second');
{
  const d = makeDeck({
    key: 'playback', queue: ['b', 'a'], queueIndex: 1, trackId: 'b',
    currentTime: 45, shuffle: false, repeatMode: 'off', isMixMode: false, sourcePlaylist: 'All Songs'
  });
  d.ctx.__restore();
  ok('the queue comes back with the song', d.ctx.queue.length === 2 && d.ctx.queue[d.ctx.queueIndex] === 'b',
    JSON.stringify(d.ctx.queue) + ' @' + d.ctx.queueIndex);
  ok('the song is loaded on the deck, not started', d.deck.src === 'blob:b' && d.deck.played === 0, d.deck.src);
  ok('the bar is on the screen', d.node('nowPlaying').style.display === 'flex', d.node('nowPlaying').style.display);
  ok('the name is on the bar', d.node('npTitle').textContent === 'Locket', d.node('npTitle').textContent);
  ok('the artist is on the bar', d.node('npArtist').textContent === 'BK Dhaliwal', d.node('npArtist').textContent);
  ok('the cover is drawn', d.calls.indexOf('art:Locket') > -1, d.calls.join(','));
  ok('the song is named to the phone and its notification', d.calls.indexOf('meta:Locket') > -1);
  ok('...and the phone is told it is paused', d.media[d.media.length - 1] === 'paused', d.media.join(','));
  ok('the row in the library is marked', d.calls.indexOf('row:b') > -1);
  ok('the pause is marked as chosen, so no automatic door starts it', d.ctx.userPaused === true);

  // The clock: the second it stopped at, and the song's own length.
  const onMeta = (d.deck.listeners.loadedmetadata || [])[0];
  d.deck.duration = 208;
  if (onMeta) onMeta();
  ok('the clock comes back at the second it stopped', d.node('curTime').textContent === '0:45', d.node('curTime').textContent);
  ok('...and the bar knows the song\'s length', d.node('totalTime').textContent === '3:28', d.node('totalTime').textContent);
  ok('the element is asked for its header, so the length is known', d.deck.preload === 'metadata' && d.deck.loaded === 1,
    d.deck.preload + ' / ' + d.deck.loaded);
  ok('the seek line sits where the song stopped', d.calls.indexOf('seek') > -1);
  ok('the waveform is drawn for it', d.calls.indexOf('wave') > -1);

  ok('nothing in the restore starts the sound', d.deck.played === 0 && d.deck.paused === true);
  ok('...and the function has no play call in it at all', !/\.play\(\)/.test(grab('restorePlaybackState')));
  ok('the song does not announce itself in a toast', !/toast\(/.test(grab('restorePlaybackState')),
    (grab('restorePlaybackState').match(/toast\([^)]*/g) || []).join(','));
  ok('the play button is the cue', d.node('playPauseBtn').classList.added.indexOf('pulse-cue') > -1,
    d.node('playPauseBtn').classList.added.join(','));
  ok('the trail records what the boot did', d.calls.join(',').indexOf('crumb:boot -> restored "Locket"') > -1);
}

console.log('3. Nothing is invented when there is nothing to put back');
{
  const none = makeDeck(null);
  none.ctx.__restore();
  ok('a first launch loads no song and shows no bar', none.deck.src === '' && !none.node('nowPlaying').style.display);
  const gone = makeDeck({ key: 'playback', queue: ['zz'], queueIndex: 0, trackId: 'zz', currentTime: 10 });
  gone.ctx.__restore();
  ok('a saved song that is no longer in the library loads nothing', gone.deck.src === '' && gone.deck.played === 0);
  const noFile = makeDeck({
    key: 'playback', queue: ['a', 'b'], queueIndex: 0, trackId: 'a', currentTime: 10
  });
  noFile.ctx.allTracks[0].url = '';
  noFile.ctx.allTracks[0].file = '';
  noFile.ctx.__restore();
  ok('a song with no audio puts the queue back and nothing on the deck',
    noFile.ctx.queue.length === 2 && noFile.deck.src === '' && noFile.deck.played === 0, noFile.deck.src);
}

console.log('4. Home names the song instead of "Nothing playing"');
{
  ok('the bubble takes its name from the deck', /const nowPlaying = allTracks\.find\(t => t\.id === queue\[queueIndex\]\)/.test(page));
  ok('...and the bar is what the restore fills, so the bubble follows it',
    /queue\[queueIndex\]/.test(grab('restorePlaybackState')) || /queue = validQueue/.test(grab('restorePlaybackState')));
}

console.log('5. Release facts');
{
  ok('the page is 91.6.2', page.includes("const APP_VERSION = '91.6.2';"));
  ok('the shell cache is 91.6.2', /sidecut-shell-v91\.6\.2/.test(sw));
  const newer = page.indexOf("version: '91.6.2'");
  const older = page.indexOf("version: '91.6.1'");
  ok('the notes carry a 91.6.2 entry above 91.6.1', newer > 0 && older > newer, newer + ' / ' + older);
  ok('that entry says the last song is on the player', /last song is on the player/i.test(page));
  ok('the version is plain numbers, an inner step of 91.6', /const APP_VERSION = '\d+\.\d+\.\d+';/.test(page));
  const scripts = (page.match(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g) || [])
    .filter((s) => !/application\/ld\+json/.test(s));
  let bad = 0;
  scripts.forEach((s) => {
    const body = s.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    if (!body.trim()) return;
    try { new Function(body); } catch (e) { bad++; }
  });
  ok('all inline scripts parse', bad === 0, bad + ' broken');
  [['updates.json', 'updates.json'], ['manifest.json', 'manifest.json'],
    ['ota/updates.json', 'the bundle channel'], ['ota-play/updates.json', 'the Play channel']].forEach(([f, label]) => {
    let v = '';
    try { v = String(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')).version || ''); } catch (e) { v = 'unreadable'; }
    ok(label + ' reads 91.6.2', v === '91.6.2', v);
  });
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
