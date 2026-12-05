// 90.3.1 harness - the headphones' unpause, from the door it actually lands on.
//
// The owner, fourth time: "THE STUPID UNPAUSE ON HEADPHONES IS STILL NOT WORKING". The three
// releases before this one all hardened ONE door - window.__scNativeKey, the session
// MainActivity owns (83.4.0) - and taught it that a press names a STATE, so a press naming the
// state already true means the other one (90.1.5).
//
// A phone has two sessions, and Android routes a media button to exactly one of them. The
// other is the card's - @jofr/capacitor-media-session, the session with the notification in the
// shade, whose handlers registerMediaSessionHandlers() registers. Those handlers predate 90.1.5
// and never got its rule: play called scTransportPlay and pause called scTransportPause, whatever
// they found. play() on a playing song and pause() on a paused one are both silent no-ops, so on
// that door the button was dead in exactly the direction the owner kept reporting.
//
// And only one session was ever told the truth: scTransportKeyState() pushed the sound's real
// state (90.1.5 reads scKeySoundPlaying(), never its caller's intention) to window.SideCutKeys
// and to nothing else, so the card could go on announcing "playing" over a paused deck - and a
// Bluetooth headset derives the direction of its one button from exactly that.
//
// This gate cuts the shipped functions out of index.html by name and brace and runs them in a vm
// against fake elements and recorders. Nothing here is a copy of the page.
//
//   node dev/check-904.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');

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
function run(src, sandbox, expose, filename) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src + '\n;globalThis.__unit = {' + (expose || []).join(', ') + '};',
    sandbox, { filename: filename || 'unit.js' });
  return sandbox.__unit;
}

// =============================================================================
console.log('\n1. The card\'s own door: a press names a state');
// =============================================================================
// The deck handlers registerMediaSessionHandlers() puts on the card's session. `sounding` is
// what scKeySoundPlaying() would answer; everything the handlers reach for is a recorder.
function deckRun(o) {
  const opt = o || {};
  const calls = { pause: [], play: [], note: [], key: [] };
  const deck = opt.noDeck ? null : {
    paused: !opt.sounding, ended: false, src: 'blob:x', currentTime: 10,
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; }
  };
  const handlers = {};
  const sandbox = {
    activeAudio() { return deck; },
    scStreamPhoneOwns() { return false; },
    scKeySoundPlaying() { return !!opt.sounding; },
    scTransportNote(t) { calls.note.push(String(t)); },
    scTransportPause(w, from) { calls.pause.push([String(w), from]); },
    scTransportPlay(w) { calls.play.push(String(w)); return true; },
    scTransportKeyState(s) { calls.key.push(String(s)); },
    mediaSetActionHandler(action, fn) { handlers[action] = fn; },
    Promise: Promise
  };
  if (typeof opt.film === 'function') sandbox.__scVideoTransportPress = opt.film;
  const r = run(grab('registerMediaSessionHandlers'), sandbox, ['registerMediaSessionHandlers'], 'card-door.js');
  r.registerMediaSessionHandlers();
  return { handlers, calls, deck };
}

{
  const { handlers, calls } = deckRun({ sounding: true });
  handlers.play();
  ok('a play press on a song already playing pauses it', calls.pause.length === 1 && calls.pause[0][0] === 'the lock screen', JSON.stringify(calls.pause));
  ok('...and starts nothing', calls.play.length === 0, JSON.stringify(calls.play));
  ok('...and both sessions are told paused', calls.key.length === 1 && calls.key[0] === 'paused', JSON.stringify(calls.key));
}
{
  const { handlers, calls } = deckRun({ sounding: false });
  handlers.play();
  ok('a play press on a silent deck still starts it', calls.play.length === 1 && /^the headphones or the lock screen$/.test(calls.play[0]), JSON.stringify(calls.play));
  ok('...and does not pause instead', calls.pause.length === 0, JSON.stringify(calls.pause));}
{
  const { handlers, calls } = deckRun({ sounding: false });
  handlers.pause();
  ok('a pause press on a silent player starts it', calls.play.length === 1 && calls.play[0] === 'the lock screen', JSON.stringify(calls.play));
  ok('...and pauses nothing', calls.pause.length === 0, JSON.stringify(calls.pause));
}
{
  const { handlers, calls } = deckRun({ sounding: true });
  handlers.pause();
  ok('a pause press on a sounding deck is the shared pause', calls.pause.length === 1 && calls.pause[0][0] === 'media-session-pause', JSON.stringify(calls.pause));
  ok('...which is still flagged as coming from the session', calls.pause.length === 1 && calls.pause[0][1] === true, JSON.stringify(calls.pause));
}
{
  const film = () => true;
  const a = deckRun({ sounding: true, film: film });
  a.handlers.play();
  ok('a film that owns the sound keeps a play press', a.calls.play.length === 0 && a.calls.pause.length === 0, JSON.stringify(a.calls));
  const b = deckRun({ sounding: false, film: film });
  b.handlers.pause();
  ok('a film that owns the sound keeps a pause press', b.calls.play.length === 0 && b.calls.pause.length === 0, JSON.stringify(b.calls));
}
{
  const { handlers, calls } = deckRun({ sounding: false, noDeck: true });
  handlers.pause();
  ok('a pause with no deck at all still pauses instead of inventing a song',
    calls.play.length === 0 && calls.pause.length === 1 && calls.pause[0][0] === 'media-session-pause', JSON.stringify(calls));
}

// =============================================================================
console.log('\n2. The stream\'s own pair has the same rule');
// =============================================================================
function streamRun(o) {
  const opt = o || {};
  const calls = { paused: 0, played: 0, pressed: 0, userPaused: null };
  const audio = {
    paused: !!opt.paused, src: 'https://x', currentTime: 5, ended: false,
    play() { calls.played++; this.paused = false; return Promise.resolve(); },
    pause() { calls.paused++; this.paused = true; }
  };
  const sandbox = {
    scStreamState: { audio: audio, userPaused: !!opt.paused, curId: 'id1' },
    scTransportPress() { calls.pressed++; },
    scStreamPlay() { calls.replayed = (calls.replayed || 0) + 1; },
    mediaSetActionHandler(action, fn) { handlers[action] = fn; },
    Promise: Promise
  };
  const handlers = {};
  const r = run(grab('scStreamPhoneArm'), sandbox, ['scStreamPhoneArm'], 'stream-door.js');
  r.scStreamPhoneArm();
  return { handlers, calls, audio: sandbox.scStreamState };
}
{
  const { handlers, calls, audio } = streamRun({ paused: true });
  handlers.pause();
  ok('a pause on a paused stream plays it', calls.played === 1 && calls.paused === 0, JSON.stringify(calls));
  ok('...and clears its deliberate mark', audio.userPaused === false, String(audio.userPaused));
}
{
  const { handlers, calls, audio } = streamRun({ paused: false });
  handlers.pause();
  ok('a pause on a sounding stream still pauses it', calls.paused === 1 && calls.played === 0, JSON.stringify(calls));
  ok('...and keeps its deliberate mark', audio.userPaused === true, String(audio.userPaused));
}

// =============================================================================
console.log('\n3. Both sessions are told what is sounding');
// =============================================================================
function stateRun(o) {
  const opt = o || {};
  const seen = { keys: [], said: [], widget: 0 };
  const sandbox = {
    scKeySoundPlaying() { return !!opt.sounding; },
    SideCutKeys: { state(v) { seen.keys.push(String(v)); } },
    capMediaSessionActive: { setPlaybackState(o2) { seen.said.push(String(o2 && o2.playbackState)); return Promise.resolve(); } },
    capPluginUsable: true,
    capQuiet(p) { return p; },
    mediaSetPlaybackState() { seen.widget++; },
    pushWidgetState() { seen.widget++; },
    navigator: {}
  };
  const r = run(grab('scTransportKeyState'), sandbox, ['scTransportKeyState'], 'key-state.js');
  r.scTransportKeyState(opt.what);
  return seen;
}
{
  const s = stateRun({ sounding: true });
  ok('a sounding deck is announced playing to the app\'s session', s.keys[0] === 'playing', JSON.stringify(s.keys));
  ok('...and to the card\'s session', s.said[0] === 'playing', JSON.stringify(s.said));
}
{
  const s = stateRun({ sounding: false });
  ok('a paused deck is announced paused to the app\'s session', s.keys[0] === 'paused', JSON.stringify(s.keys));
  ok('...and to the card\'s session', s.said[0] === 'paused', JSON.stringify(s.said));
}
{
  const s = stateRun({ sounding: true, what: 'paused' });
  ok('a caller that says the wrong direction cannot make either session repeat it',
    s.keys[0] === 'playing' && s.said[0] === 'playing', JSON.stringify(s));
}
{
  const s = stateRun({ sounding: true });
  ok('and the widget is not republished from this path', s.widget === 0, String(s.widget));
}

// =============================================================================
console.log('\n4. Read where it sits');
// =============================================================================
{
  const stateFn = grab('scTransportKeyState');
  ok('the state push reaches the card\'s session', /capMediaSessionActive\.setPlaybackState\(\{ playbackState:/.test(stateFn));
  // The comment above the push names mediaSetPlaybackState() to say why it is not used, so
  // this asks the CODE rather than the prose: strip the // lines, then look for a call.
  const stateCode = stateFn.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok('...without going through mediaSetPlaybackState (which republishes the widget)',
    !/mediaSetPlaybackState\s*\(/.test(stateCode), stateCode.slice(0, 200));
  ok('the card counts "a press arrived" too', /a press arrived \(/.test(page));

  const deck = grab('registerMediaSessionHandlers');
  const playAt = deck.indexOf("mediaSetActionHandler('play'");
  const pauseAt = deck.indexOf("mediaSetActionHandler('pause'");
  const playBody = deck.slice(playAt, pauseAt);
  const pauseBody = deck.slice(pauseAt, deck.indexOf("mediaSetActionHandler('previoustrack'"));
  ok('the card\'s play handler asks the sound before it plays', /if\(scKeySoundPlaying\(\)\)/.test(playBody));
  ok('...and pauses instead of playing again',
    playBody.indexOf('scKeySoundPlaying()') < playBody.indexOf("scTransportPlay('the headphones or the lock screen')"));
  ok('the card\'s pause handler asks the sound before it pauses',
    /if\(!scKeySoundPlaying\(\) && activeAudio\(\)\)/.test(pauseBody));
  ok('...and plays instead of pausing again',
    pauseBody.indexOf('scKeySoundPlaying()') < pauseBody.indexOf("scTransportPause('media-session-pause'"));
  ok('the film is still asked first in the play handler',
    playBody.indexOf('__scVideoTransportPress(\'play\')') < playBody.indexOf('scKeySoundPlaying()'));
  ok('...and in the pause handler',
    pauseBody.indexOf('__scVideoTransportPress(\'pause\')') < pauseBody.indexOf('scKeySoundPlaying()'));

  const door = page.slice(page.indexOf('window.__scNativeKey = function(cmd)'));
  ok('the app\'s own door keeps its two flips (90.1.5, unchanged)',
    /play on a song already playing, so it pauses/.test(door)
    && /pause on a silent player, so it starts/.test(door));
  ok('the stream\'s pause handler keeps a deliberate pause for a sounding stream',
    /scStreamState\.userPaused = true;\s*\n\s*if\(a && !a\.paused\)/.test(grab('scStreamPhoneArm')));
}

// =============================================================================
console.log('\n5. This release');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
}
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.3.1 or newer (' + ver + ')', atLeast(ver, '90.3.1'));
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.3.1 entry sits above 90.3', /version: '90\.3\.1'[\s\S]{0,4000}?version: '90\.3'/.test(page));
{
  const entry = (page.split("version: '90.3.1'")[1] || '').slice(0, 3000);
  ok('and it names the door that was missing the rule',
    /one of the app.{0,4}s two press receivers|whichever door the press comes in/i.test(entry), entry.slice(0, 140));
  ok('...and says the unpause is what it fixes', /unpause/i.test(entry));
}
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  ok('the root manifest is this release or newer (' + root.version + ')', atLeast(root.version, ver));
}
ok('the repo memory carries this release', /^## 90\.3\.1 /m.test(agents));

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
