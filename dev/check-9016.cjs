// 90.1.6 harness - the functions that ship, sliced out of index.html and run in a vm.
//
// The owner's report, buds in, after 90.1.5: "doesn't work". 90.1.5 fixed what the app SAYS
// (state read from the sound) and what a press DOES (a press naming the state already true is
// obeyed as the other one). This release is about whether there is anything on the other end of
// the press at all:
//
//   * THE SESSION GETS ITS BUTTONS BACK WHILE A SONG PLAYS. The 30-second heartbeat exists, in
//     its own words, to "put the controls back if the session was rebuilt with none while the
//     app was away" - but it only re-armed when `mediaHandlersDirty` was set, and nothing sets
//     that during a listen (it is raised on hide, on show, after a park and after a press). The
//     phone tears the notification session down in the background, the rebuilt session keeps no
//     play/pause/next callbacks, and the bud's press landed on it and died with no trace.
//   * A PRESS PUTS THEM BACK BEFORE IT IS OBEYED. Obeying the press and leaving the session as
//     broken as it was found made every later press as dead as the first.
//   * A PRESS SAYS IT ARRIVED. A dead button and an obeyed one used to look identical from the
//     outside: everything the door wrote went to the log behind five taps on the version label.
//   * AN APP BUILD WITH NO KEY DOOR SAYS SO, ONCE. A page that ships over the air can answer
//     presses; it cannot put a session on a build that has none.
//   * AND THE NATIVE DOOR CANNOT GO BLIND: it rebinds a rebuilt WebView instead of caching the
//     first one forever, holds a press that arrives before there is a page, and is re-attached
//     on every resume (dev/native-keys.py).
//
// Nothing here is a copy of the shipped code: the functions are cut out of the page by their own
// names and braces and run against fake elements and recorders.
//
//   node dev/check-9016.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { execFileSync } = require('child_process');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const keysJava = fs.readFileSync(path.join(ROOT, 'dev', 'sidecut-keys.java.txt'), 'utf8');
const nativeKeys = fs.readFileSync(path.join(ROOT, 'dev', 'native-keys.py'), 'utf8');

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
// The two marks the heartbeat and the door share are `let`s outside the functions, so the slice
// carries them itself: they are read from the page, not copied from it.
function markDecls() {
  const a = (page.match(/let mediaHandlersArmedAt = (\d+);/) || []);
  const d = (page.match(/let mediaHandlersDirty = (\w+);/) || []);
  if (!a.length || !d.length) throw new Error('missing the handler marks');
  return 'let mediaHandlersArmedAt = ' + a[1] + ';\nlet mediaHandlersDirty = ' + d[1] + ';\n';
}

// =============================================================================
console.log('\n1. The heartbeat puts the controls back while a song plays');
// =============================================================================
function armRun(o) {
  const opt = o || {};
  const calls = { register: 0, streamSync: 0, meta: 0 };
  const sandbox = {
    console, Number, Math, String, Object, Array, Date,
    queue: [], queueIndex: -1, allTracks: [],
    scStreamPhoneOwns() { return !!opt.streamOwns; },
    scStreamPhoneSync() { calls.streamSync++; },
    registerMediaSessionHandlers() { calls.register++; },
    updateMediaSession() { calls.meta++; }
  };
  const U = run(markDecls() + grab('refreshMediaControls')
    + '\n;globalThis.__marks = function(){ return { dirty: mediaHandlersDirty, armedAt: mediaHandlersArmedAt }; };'
    + '\n;globalThis.__setArmed = function(v){ mediaHandlersArmedAt = v; };'
    + '\n;globalThis.__setDirty = function(v){ mediaHandlersDirty = !!v; };',
    sandbox, ['refreshMediaControls', '__marks', '__setArmed', '__setDirty'], 'refresh.js');
  return { U, calls, sandbox };
}
{
  const r = armRun();
  const m0 = r.U.__marks();
  ok('the marks are the page\'s own (boot arms once, the clock at zero)',
    m0.dirty === true && m0.armedAt === 0, JSON.stringify(m0));
  r.U.refreshMediaControls();
  ok('a transport that has never been armed is armed on the first ask',
    r.calls.register === 1, JSON.stringify(r.calls));
  ok('and that arming clears the boot mark', r.U.__marks().dirty === false, JSON.stringify(r.U.__marks()));
  r.U.refreshMediaControls();
  ok('immediately after, it is not re-armed a second time', r.calls.register === 1, JSON.stringify(r.calls));
}
{
  // THE REPORT: a session the phone rebuilt in the background. Nothing marks it dirty out there.
  const r = armRun();
  r.U.__setDirty(false);
  r.U.__setArmed(Date.now() - 61000);
  r.U.refreshMediaControls();
  ok('a minute later it is re-armed with the dirty mark clear - the whole point of this release',
    r.calls.register === 1, JSON.stringify(r.calls));
}
{
  const r = armRun({ streamOwns: true });
  r.U.refreshMediaControls();
  ok('while a stream owns the phone the stream\'s own controls are re-armed instead',
    r.calls.streamSync === 1 && r.calls.register === 0, JSON.stringify(r.calls));
}
{
  const beat = (page.match(/mediaSessionHeartbeat = setInterval\(\(\) => \{([\s\S]*?)\n    \}, 30000\);/) || [])[1] || '';
  ok('the 30-second beat calls refreshMediaControls()', /try\{ refreshMediaControls\(\); \}catch\(e\)\{\}/.test(beat));
  ok('and no longer hides it behind the dirty mark',
    !/if\(mediaHandlersDirty\)\{ try\{ refreshMediaControls\(\)/.test(beat));
  ok('the once-a-minute ceiling inside it is still there',
    /Date\.now\(\) - mediaHandlersArmedAt > 60000/.test(grab('refreshMediaControls')));
}

// =============================================================================
console.log('\n2. A press re-arms the transport, says it arrived, and is still obeyed');
// =============================================================================
function keyRun(o) {
  const opt = o || {};
  const calls = { play: [], pause: [], key: [], note: [], say: [], arm: 0, refresh: 0, press: 0, next: [] };
  const deck = opt.noDeck ? null : {
    paused: !!opt.paused, ended: !!opt.ended, currentTime: opt.currentTime || 0,
    pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); }
  };
  const sandbox = {
    console, Number, Math, String, Object, Array, Promise, JSON,
    document: { getElementById() { return null; }, hidden: false },
    mediaHandlersNeedArm() { calls.arm++; },
    refreshMediaControls() { calls.refresh++; },
    scTransportSay(t) { calls.say.push(String(t || '')); },
    scTransportNote(t) { calls.note.push(String(t || '')); },
    scTransportPlay(why) { calls.play.push(String(why || '')); return true; },
    scTransportPause(why) { calls.pause.push(String(why || '')); return true; },
    scTransportKeyState(s) { calls.key.push(String(s || '')); },
    scTransportPress() { calls.press++; },
    activeAudio() { return deck; },
    hardAdvance(n) { calls.next.push(n); },
    scStreamPhoneOwns() { return false; },
    scStreamState: { audio: null, userPaused: false, curId: '' },
    scStreamNext() { }, scStreamPlay() { }
  };
  const src = grab('scKeySoundPlaying') + '\n' + grab('scNativeKeyStream') + '\n' + grabAssign('window.__scNativeKey = function(cmd)');
  const U = run(src, sandbox, ['__scNativeKey', 'scKeySoundPlaying'], 'native-key.js');
  return { U, calls, deck, sandbox };
}
{
  const r = keyRun({ paused: false });
  const handled = r.U.__scNativeKey('pause');
  ok('a pause press re-registers the phone\'s controls before it obeys anything',
    r.calls.arm === 1 && r.calls.refresh === 1, JSON.stringify({ arm: r.calls.arm, refresh: r.calls.refresh }));
  ok('it says on screen that a press arrived, and which one',
    r.calls.say.length === 1 && /a press arrived \(pause\)/.test(r.calls.say[0]), JSON.stringify(r.calls.say));
  ok('and the press itself still pauses the deck',
    handled === true && JSON.stringify(r.calls.pause) === '["the headphones"]', JSON.stringify(r.calls.pause));
}
{
  const r = keyRun({ paused: true });
  r.U.__scNativeKey('play');
  ok('a play press on a silent deck announces itself and starts the song',
    /a press arrived \(play\)/.test(r.calls.say.join(' | ')) && JSON.stringify(r.calls.play) === '["the headphones"]',
    JSON.stringify(r.calls));
}
{
  const r = keyRun({ paused: false });
  r.U.__scNativeKey('toggle');
  ok('a toggle is announced by its own name', /a press arrived \(toggle\)/.test(r.calls.say.join(' | ')), JSON.stringify(r.calls.say));
}
{
  const door = grabAssign('window.__scNativeKey = function(cmd)');
  const armAt = door.indexOf('mediaHandlersNeedArm(); refreshMediaControls();');
  const sayAt = door.indexOf("scTransportSay('a press arrived ('");
  const streamAt = door.indexOf('if(scNativeKeyStream(what)) return true;');
  ok('the re-arm sits in the door, before the stream is asked', armAt > 0 && armAt < streamAt, armAt + ' / ' + streamAt);
  ok('the announcement sits in the door too, before anything is decided', sayAt > 0 && sayAt < streamAt, sayAt + ' / ' + streamAt);
  ok('and it names the command it heard', /a press arrived \(' \+ what \+ '\)/.test(door));
}

// =============================================================================
console.log('\n3. A build with no key door says so instead of looking dead');
// =============================================================================
{
  ok('the notice is native-only and only when SideCutKeys is absent',
    /__SC_NATIVE_EARLY && !\(window\.SideCutKeys && typeof window\.SideCutKeys\.state === 'function'\)/.test(page));
  ok('it is said once per install, from the store', /localStorage\.setItem\('sidecut_keydoor_said', '1'\)/.test(page));
  ok('and it says a newer APK is needed, in words an owner can act on',
    /this app build cannot hear the button - install a newer APK/.test(page));
  ok('it also lands in the transport log', /the app build has no key door \(SideCutKeys missing\)/.test(page));
}

// =============================================================================
console.log('\n4. The native door cannot go blind, and drops no press');
// =============================================================================
{
  ok('the door rebinds when the activity has a different WebView, instead of caching the first',
    /w != null && w != page/.test(keysJava));
  ok('the old "only if there has never been a page" guard is gone', !/if \(page == null && activity\.getBridge\(\) != null\)/.test(keysJava));
  ok('the bridge is re-added to the WebView that is bound now',
    /addJavascriptInterface\(new FromPage\(\), "SideCutKeys"\)/.test(keysJava));
  ok('a press with no page is held rather than dropped',
    /private static String pending;/.test(keysJava) && /pending = cmd;/.test(keysJava));
  ok('and is delivered the moment a WebView is bound', /String held = pending;/.test(keysJava) && /send\(held\);/.test(keysJava));
  ok('a re-attach does not overwrite the state the page reported',
    /lastState/.test(keysJava) && /if \(fresh\) state\("paused"\);/.test(keysJava));
  // REPINNED IN 90.1.7, with a note (the rule for an older gate): the fact is unchanged -
  // MainActivity must end up carrying the attach twice, in onCreate and in onResume - but the
  // way it gets there is not. 90.1.6 refused the whole job when the tree already declared
  // either method, and dev/native-play.py always declares onResume first, so that refusal was
  // the normal path and no build since ever wired the door. The assertions now read the wiring
  // that replaced it: a missing method is appended, an existing one gets the call inserted.
  ok('MainActivity wires it in onResume as well as onCreate',
    /ON_RESUME = \(/.test(nativeKeys) && /creates != 1 or resumes != 1/.test(nativeKeys)
    && /ATTACH_LINE/.test(nativeKeys));
  ok('and never shadows a method the tree already declares - it wires that method instead',
    /super_call\.end\(\) if super_call else 1/.test(nativeKeys)
    && !/already declares onCreate\/onResume/.test(nativeKeys));
  ok('the press names are still the ones the page answers',
    /case KeyEvent\.KEYCODE_MEDIA_PLAY_PAUSE:/.test(keysJava) &&
    /case KeyEvent\.KEYCODE_MEDIA_PLAY:/.test(keysJava) &&
    /case KeyEvent\.KEYCODE_MEDIA_PAUSE:/.test(keysJava) &&
    /send\("stop"\);/.test(keysJava));
}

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
ok('the page is 90.1.6 or newer (' + ver + ')', atLeast(ver, '90.1.6'));
// 90.2 - repinned: the version rule makes the release after 90.1.9 "90.2", which is two
// numbers, so the shape is two parts or three with a single-digit third.
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.1.6 entry sits above 90.1.5',
  /version: '90\.1\.6'[\s\S]{0,4000}?version: '90\.1\.5'/.test(page));
ok('and it names the heartbeat and the press arriving',
  /version: '90\.1\.6'/.test(page) &&
  /headphones/.test((page.split("version: '90.1.6'")[1] || '').slice(0, 3000)));
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  const ota = JSON.parse(fs.readFileSync(path.join(ROOT, 'ota', 'updates.json'), 'utf8'));
  const play = JSON.parse(fs.readFileSync(path.join(ROOT, 'ota-play', 'updates.json'), 'utf8'));
  ok('the root manifest is 90.1.6 or newer (' + root.version + ')', atLeast(root.version, '90.1.6'));
  ok('the full OTA channel is too (' + ota.version + ')', atLeast(ota.version, '90.1.6'));
  ok('the Play OTA channel is too (' + play.version + ')', atLeast(play.version, '90.1.6'));
  for (const [zip, man] of [['ota/update.zip', ota], ['ota-play/update.zip', play]]) {
    const size = fs.statSync(path.join(ROOT, zip)).size;
    ok(zip + ' is described by its own manifest (' + size + ')', man.size === size, 'manifest ' + man.size);
    let inside = '';
    try { inside = execFileSync('unzip', ['-p', path.join(ROOT, zip), 'index.html'], { maxBuffer: 64 * 1024 * 1024 }).toString('utf8'); } catch (e) { inside = ''; }
    ok('the page inside ' + zip + ' carries this release',
      inside.includes("const APP_VERSION = '" + ver + "'") && inside.includes('a press arrived ('));
  }
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
