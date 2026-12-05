// 90.1.5 harness - the functions that ship, sliced out of index.html and run in a vm.
//
// The owner's report, buds in: the pause/unpause button on the headphones was "not working"
// for SideCut. Three things were wrong in the app's own key door (the session MainActivity
// owns, the one a phone with the @jofr plugin unarmed routes a press to):
//
//   * THE PHONE WAS TOLD WHAT WE MEANT, NOT WHAT WAS SOUNDING. `scTransportKeyState(what)`
//     forwarded its argument. That argument is an intention - 'paused' because a pause was
//     just asked for, 'playing' because a play() had just been called - and the film's own
//     element, the idle twin element a crossfade preloads and a stream were all reported
//     through their own events. A bud derives the direction of its one button from the state
//     Android announces for that session, so a session that said "playing" over a paused deck
//     made the buds send PAUSE when the owner meant play (and PLAY when they meant pause).
//   * A PRESS THAT NAMED THE STATE ALREADY TRUE WAS A NO-OP. `play` on a playing song called
//     play() again; `pause` on a paused one paused it again. The button looked dead whichever
//     way it was meant.
//   * THE DOOR ALWAYS AIMED AT THE DECK. A streamed song is the sound with the deck
//     deliberately silent, so pause, resume, next and previous from the buds did nothing.
//
// Nothing here is a copy of the shipped code: the functions are cut out of the page by their
// own names and braces and run against fake elements and recorders.
//
//   node dev/check-9015.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { execFileSync } = require('child_process');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const keysJava = fs.readFileSync(path.join(ROOT, 'dev', 'sidecut-keys.java.txt'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const key = 'function ' + name + '(';
  const i = page.indexOf(key);
  if (i < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i + key.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}
// `window.__scNativeKey = function(cmd){ ... };` is an assignment, not a declaration.
function grabAssign(expr) {
  const i = page.indexOf(expr);
  if (i < 0) throw new Error('missing assignment ' + expr);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i + expr.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 2); }
  }
  throw new Error('unterminated assignment ' + expr);
}
function run(src, sandbox, expose, filename) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src + '\n;globalThis.__unit = {' + (expose || []).join(', ') + '};', sandbox, { filename: filename || 'unit.js' });
  return sandbox.__unit;
}
const KEY_SRC = () => grab('scKeySoundPlaying') + '\n' + grab('scTransportKeyState');

// =============================================================================
console.log('\n1. The state the phone is told is the sound\'s, never the caller\'s');
// =============================================================================
function stateRun(o) {
  const opt = o || {};
  const sent = [];
  const els = {};
  if (opt.film) els.scVideoEl = { paused: !!opt.filmPaused, ended: false };
  const sandbox = {
    console, Number, Math, String, Object, Array,
    document: { getElementById(id) { return els[id] || null; } },
    SideCutKeys: { state(v) { sent.push(String(v)); } },
    scStreamPhoneOwns() { return !!opt.streamOwns; },
    scStreamState: { audio: opt.streamAudio || null },
    activeAudio() { return opt.noDeck ? null : (opt.deck || null); }
  };
  if (opt.soundOwn) sandbox.__scVideoSoundOwn = true;
  const U = run(KEY_SRC(), sandbox, ['scKeySoundPlaying', 'scTransportKeyState'], 'key-state.js');
  return { U, sent };
}
{
  const deck = { paused: false, ended: false };
  const r = stateRun({ deck });
  r.U.scTransportKeyState('paused');
  ok('a caller that says paused over a playing deck cannot make the phone say paused',
    JSON.stringify(r.sent) === '["playing"]', JSON.stringify(r.sent));
}
{
  const deck = { paused: true, ended: false };
  const r = stateRun({ deck });
  r.U.scTransportKeyState('playing');
  ok('and a caller that says playing over a paused deck cannot make it say playing',
    JSON.stringify(r.sent) === '["paused"]', JSON.stringify(r.sent));
}
{
  const deck = { paused: true, ended: false };
  const r = stateRun({ deck, streamOwns: true, streamAudio: { paused: false, ended: false } });
  ok('a streamed song is what the phone is told about, not the quiet deck',
    r.U.scKeySoundPlaying() === true);
  r.U.scTransportKeyState('paused');
  ok('so the phone hears playing while the stream sounds', JSON.stringify(r.sent) === '["playing"]', JSON.stringify(r.sent));
}
{
  const deck = { paused: false, ended: false };
  const r = stateRun({ deck, soundOwn: true, film: true, filmPaused: true });
  ok('a paused film that owns the sound is a paused player', r.U.scKeySoundPlaying() === false);
}
{
  const r = stateRun({ noDeck: true });
  ok('nothing on the deck is not a playing player', r.U.scKeySoundPlaying() === false);
  r.U.scTransportKeyState('playing');
  ok('and the phone is told paused rather than left believing a press is coming',
    JSON.stringify(r.sent) === '["paused"]', JSON.stringify(r.sent));
}
{
  const deck = { paused: false, ended: true };
  const r = stateRun({ deck });
  ok('a song that has ended is not playing, even with paused still false', r.U.scKeySoundPlaying() === false);
}

// =============================================================================
console.log('\n2. A press that names the state already true is obeyed as the other one');
// =============================================================================
function keyRun(o) {
  const opt = o || {};
  const calls = { play: [], pause: [], press: 0, next: [], note: [], key: [], streamPlay: 0, streamNext: [] };
  const deck = opt.noDeck ? null : { paused: !!opt.paused, ended: !!opt.ended, currentTime: opt.currentTime || 0 };
  const streamAudio = opt.streamAudio || { paused: !!opt.streamPaused, ended: false, currentTime: opt.streamAt || 0, src: 'blob:s', pause() { this.paused = true; this.pauses = (this.pauses || 0) + 1; }, play() { this.paused = false; calls.streamPlay++; return Promise.resolve(); } };
  const sandbox = {
    console, Number, Math, String, Object, Array, Promise,
    document: { getElementById(id) { return (opt.filmEls && opt.filmEls[id]) || null; } },
    scTransportNote(t) { calls.note.push(String(t || '')); },
    scTransportPlay(why) { calls.play.push(String(why || '')); return true; },
    scTransportPause(why) { calls.pause.push(String(why || '')); return true; },
    scTransportKeyState(s) { calls.key.push(String(s || '')); },
    scTransportPress() { calls.press++; },
    activeAudio() { return deck; },
    hardAdvance(n) { calls.next.push(n); },
    scStreamPhoneOwns() { return !!opt.streamOwns; },
    scStreamState: { audio: streamAudio, userPaused: false, curId: 'abc' },
    scStreamNext(dir) { calls.streamNext.push(dir); },
    scStreamPlay(id) { calls.streamPlay++; calls.streamPlayId = id; }
  };
  if (opt.soundOwn) sandbox.__scVideoSoundOwn = true;
  if (opt.film !== undefined) sandbox.__scVideoTransportPress = function (act) { calls.film = String(act); return !!opt.film; };
  // The real scTransportKeyState is NOT loaded here: it is a function declaration, so it
  // would overwrite the recorder with itself and the pushes would go nowhere. Section 1 is
  // where the real one is driven; this section asks what the door decides and who it tells.
  const src = grab('scKeySoundPlaying') + '\n' + grab('scNativeKeyStream') + '\n' + grabAssign('window.__scNativeKey = function(cmd)');
  const U = run(src, sandbox, ['__scNativeKey', 'scKeySoundPlaying'], 'native-key.js');
  return { U, calls, deck, streamAudio, sandbox };
}
{
  // THE ORDINARY CASE IS UNTOUCHED: a paused deck and a play press start it.
  const r = keyRun({ paused: true });
  ok('a play press on a paused deck is answered', r.U.__scNativeKey('play') === true);
  ok('it goes through the door that starts the song', JSON.stringify(r.calls.play) === '["the headphones"]', JSON.stringify(r.calls.play));
  ok('and it is not turned into a pause', r.calls.pause.length === 0);
}
{
  // THE REPORT, HALF ONE: the buds send PAUSE because the phone told them "playing".
  const r = keyRun({ paused: true });
  const handled = r.U.__scNativeKey('pause');
  ok('a pause press on a silent player starts it instead of doing nothing', handled === true && JSON.stringify(r.calls.play) === '["the headphones"]',
    JSON.stringify(r.calls.play) + ' pause=' + JSON.stringify(r.calls.pause));
  ok('it never silences a song that is already silent', r.calls.pause.length === 0);
  ok('and the log says what it decided', /pause on a silent player, so it starts/.test(r.calls.note.join(' | ')), r.calls.note.join(' | '));
}
{
  // THE REPORT, HALF TWO: the buds send PLAY over a song that is already playing.
  const r = keyRun({ paused: false });
  const handled = r.U.__scNativeKey('play');
  ok('a play press on a playing song pauses it instead of doing nothing', handled === true && JSON.stringify(r.calls.pause) === '["the headphones"]',
    JSON.stringify(r.calls.pause) + ' play=' + JSON.stringify(r.calls.play));
  ok('and no second play() is asked of a song that never stopped', r.calls.play.length === 0);
}
{
  const r = keyRun({ paused: false });
  r.U.__scNativeKey('pause');
  ok('a pause press on a playing deck still pauses it', JSON.stringify(r.calls.pause) === '["the headphones"]', JSON.stringify(r.calls.pause));
  ok('and the phone is told paused', r.calls.key.slice(-1)[0] === 'paused', JSON.stringify(r.calls.key));
}
{
  // A FILM THAT ANSWERS KEEPS THE PRESS: the resync must not steal it.
  const r = keyRun({ paused: false, film: true });
  r.U.__scNativeKey('play');
  ok('a play press with the film open stays the film\'s and never toggles the deck',
    r.calls.film === 'play' && r.calls.pause.length === 0, JSON.stringify(r.calls));
  const r2 = keyRun({ paused: true, film: true });
  r2.U.__scNativeKey('pause');
  ok('and a pause press with the film open is the film\'s too', r2.calls.film === 'pause' && r2.calls.play.length === 0, JSON.stringify(r2.calls));
}
{
  const r = keyRun({ paused: false, currentTime: 42 });
  r.U.__scNativeKey('stop');
  ok('a stop press pauses the deck', JSON.stringify(r.calls.pause) === '["the headphones"]', JSON.stringify(r.calls.pause));
  ok('returns the song to its top', r.deck.currentTime === 0, r.deck.currentTime);
  ok('and is never read as the pause that would resume it', r.calls.play.length === 0);
}

// =============================================================================
console.log('\n3. A streamed song answers the buds');
// =============================================================================
{
  const r = keyRun({ paused: true, streamOwns: true, streamPaused: false });
  r.U.__scNativeKey('pause');
  ok('a pause press pauses the stream', r.streamAudio.paused === true);
  ok('and does not touch the quiet deck', r.calls.pause.length === 0, JSON.stringify(r.calls.pause));
  ok('the phone is told paused', r.calls.key.slice(-1)[0] === 'paused', JSON.stringify(r.calls.key));
}
{
  const r = keyRun({ paused: true, streamOwns: true, streamPaused: true });
  r.U.__scNativeKey('play');
  ok('a play press resumes the stream', r.calls.streamPlay >= 1 && r.streamAudio.paused === false, 'plays=' + r.calls.streamPlay);
  ok('and the deliberate stream pause is cleared', r.sandbox.scStreamState.userPaused === false);
  ok('the deck is left alone', r.calls.play.length === 0);
}
{
  const r = keyRun({ paused: true, streamOwns: true, streamPaused: false });
  r.U.__scNativeKey('next');
  ok('next moves the stream on', JSON.stringify(r.calls.streamNext) === '[1]', JSON.stringify(r.calls.streamNext));
  const r2 = keyRun({ paused: true, streamOwns: true, streamPaused: false, streamAt: 40 });
  r2.U.__scNativeKey('prev');
  ok('previous past three seconds returns the stream to its top', r2.streamAudio.currentTime === 0);
  const r3 = keyRun({ paused: true, streamOwns: true, streamPaused: false, streamAt: 1 });
  r3.U.__scNativeKey('prev');
  ok('and before three seconds it takes the song before it', JSON.stringify(r3.calls.streamNext) === '[-1]', JSON.stringify(r3.calls.streamNext));
}
{
  const r = keyRun({ paused: true, streamOwns: true, streamPaused: false });
  const handled = r.U.__scNativeKey('toggle');
  ok('a toggle with a stream on the bar pauses the stream', handled === true && r.streamAudio.paused === true);
}
{
  const r = keyRun({ paused: true, streamOwns: true, streamPaused: false });
  r.U.__scNativeKey('stop');
  ok('a stop press stops the stream at its top', r.streamAudio.paused === true && r.streamAudio.currentTime === 0);
}
{
  const r = keyRun({ paused: false, streamOwns: false });
  ok('with no stream the deck answers exactly as before',
    (r.U.__scNativeKey('pause'), JSON.stringify(r.calls.pause) === '["the headphones"]'), JSON.stringify(r.calls.pause));
}

// =============================================================================
console.log('\n4. The page and the native half, read where they sit');
// =============================================================================
// 90.1.6 - REPINNED, one assertion only. The door now re-registers the phone's controls and
// announces the press before it decides anything, so "asks the stream before the deck" is the same
// fact a little further down its body: the window grew from 400 to 1600 characters. Nothing about
// the order itself was relaxed - the stream is still asked first.
ok('the key door asks the stream before the deck',
  /__scNativeKey = function\(cmd\)\{[\s\S]{0,1600}?scNativeKeyStream\(what\)\) return true;/.test(page));
// 90.3.1 - REPINNED, one assertion only. scTransportKeyState() reads the sound ONCE into
// `_keyPlaying` now and pushes that same answer to both sessions (the app's and the card's - see
// check-904), instead of calling scKeySoundPlaying() inline for the app's session alone. The fact
// this asserts is unchanged and is still what is asserted: the state comes from the sound, never
// from the caller's `what`. So it reads the one `const _keyPlaying = scKeySoundPlaying();` and then
// requires that local - not the caller's argument - to be what reaches window.SideCutKeys.
ok('the state pushed is read from the sound, not forwarded from the caller',
  /const _keyPlaying = scKeySoundPlaying\(\);/.test(grab('scTransportKeyState'))
  && /window\.SideCutKeys\.state\(_keyPlaying \? 'playing' : 'paused'\)/.test(grab('scTransportKeyState'))
  && !/SideCutKeys\.state\(what/.test(grab('scTransportKeyState')));
ok('the play press asks the film before it decides anything',
  /if\(what === 'play'\)\{[\s\S]{0,400}?__scVideoTransportPress\('play'\)/.test(grabAssign('window.__scNativeKey = function(cmd)')));
ok('the resync is a pause door, not a second play',
  /play on a song already playing, so it pauses[\s\S]{0,200}?scTransportPause\('the headphones'\)/.test(grabAssign('window.__scNativeKey = function(cmd)')));
ok('the pause press asks for sound through the one play door',
  /pause on a silent player, so it starts[\s\S]{0,200}?scTransportPlay\('the headphones'\)/.test(grabAssign('window.__scNativeKey = function(cmd)')));
ok('the film\'s picture reports its own state (a video element, capture phase)',
  /tagName === 'AUDIO' \|\| t\.tagName === 'VIDEO'/.test(page) && /'pause', function\(\)\{[\s\S]{0,160}?\}, true\);/.test(page));
// 90.4 - THE MAPPING MOVED, THE FACTS DID NOT. These two assertions used to read the
// commands inline in the session callback (`send("stop")` in a case). 90.4 put the mapping
// in one commandFor() and one acceptKey() so the media-button receiver and the focused
// window cannot disagree with the callback, so the same five names are read where they now
// live - and the one place that sends them, which is what makes the mapping reach the page.
// Nothing was loosened: stop is still stop, and play, pause, toggle, next and prev are still
// named by their own key codes.
ok('the native session sends stop for a stop press',
  /onStop\(\) \{ send\("stop"\); \}/.test(keysJava) &&
  /KEYCODE_MEDIA_STOP:\s*\n\s*return "stop";/.test(keysJava) &&
  /send\(commandFor\(code\)\);/.test(keysJava));
ok('and still names play, pause, next and previous by name',
  /KEYCODE_MEDIA_PLAY_PAUSE:\s*\n\s*return "toggle";/.test(keysJava) &&
  /KEYCODE_MEDIA_PLAY:\s*\n\s*return "play";/.test(keysJava) &&
  /KEYCODE_MEDIA_PAUSE:\s*\n\s*return "pause";/.test(keysJava) &&
  /KEYCODE_MEDIA_NEXT:\s*\n\s*return "next";/.test(keysJava) &&
  /KEYCODE_MEDIA_PREVIOUS:\s*\n\s*return "prev";/.test(keysJava));

// =============================================================================
console.log('\n5. The release itself');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
}
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.1.5 or newer (' + ver + ')', atLeast(ver, '90.1.5'));
// 90.2 - repinned: the version rule makes the release after 90.1.9 "90.2", which is two
// numbers, so the shape is two parts or three with a single-digit third.
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes("sidecut-shell-v" + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.1.5 entry sits above 90.1', /version: '90\.1\.5'[\s\S]{0,4000}?version: '90\.1'/.test(page));
ok('and it names the headphone button', /version: '90\.1\.5'/.test(page) && /headphones/.test((page.split("version: '90.1.5'")[1] || '').slice(0, 3000)));
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  const ota = JSON.parse(fs.readFileSync(path.join(ROOT, 'ota', 'updates.json'), 'utf8'));
  const play = JSON.parse(fs.readFileSync(path.join(ROOT, 'ota-play', 'updates.json'), 'utf8'));
  ok('the root manifest is 90.1.5 or newer (' + root.version + ')', atLeast(root.version, '90.1.5'));
  ok('the full OTA channel is too (' + ota.version + ')', atLeast(ota.version, '90.1.5'));
  ok('the Play OTA channel is too (' + play.version + ')', atLeast(play.version, '90.1.5'));
  for (const [zip, man] of [['ota/update.zip', ota], ['ota-play/update.zip', play]]) {
    const size = fs.statSync(path.join(ROOT, zip)).size;
    ok(zip + ' is described by its own manifest (' + size + ')', man.size === size, 'manifest ' + man.size);
    let inside = '';
    try { inside = execFileSync('unzip', ['-p', path.join(ROOT, zip), 'index.html'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8'); } catch (e) { inside = ''; }
    ok('the page inside ' + zip + ' carries this release',
      inside.includes("const APP_VERSION = '" + ver + "'") && inside.includes('scKeySoundPlaying'));
  }
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
