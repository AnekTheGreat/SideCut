#!/usr/bin/env node
// 95.6.0 gate - headphones pause the song and bring it back; opening the app no
// longer reloads over a waiting song.
//
//   node dev/check-9560.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notesMd = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');
const ota = fs.readFileSync(path.join(ROOT, 'dev', 'native-updates.js'), 'utf8');
const focusPy = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'patch-audiofocus.py'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const key = 'function ' + name + '(';
  let start = page.indexOf(key);
  if (start < 0) throw new Error('missing function ' + name);
  if (page.slice(start - 6, start) === 'async ') start -= 6;
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}
function grabAssign(expr) {
  let start = page.indexOf(expr);
  if (start < 0) throw new Error('missing assignment ' + expr);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 2); }
  }
  throw new Error('unterminated assignment ' + expr);
}
const tick = () => new Promise(r => setTimeout(r, 0));

(async function main() {
  console.log('1. Release facts and parse');
  {
    const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    // 95.6.1 - this gate is about the headphone fix, so it asks for 95.6 or later
    // and lets the release-fact pins live in the newest release's gate.
    ok('the page runs 95.6.0 or later', /^95\.6(\.\d+)?$/.test(String(ver || '')), ver);
    ok('the shell cache moved with 95.6', /sidecut-shell-v95\.6/.test(sw));
    ok('the changelog head is 95.6.0', page.indexOf("{ version: '95.6.0', date: 'December 31, 2026'") !== -1 &&
      page.indexOf("{ version: '95.6.0'") < page.indexOf("{ version: '95.5.0'"));
    ok('PATCH_NOTES.md carries 95.6.0', notesMd.includes('## 95.6.0'));
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
    let otaBad = 0;
    try { new Function(ota); } catch (e) { otaBad++; console.log('    ' + e.message); }
    ok('dev/native-updates.js parses', otaBad === 0);
  }

  console.log('\n2. Page wiring: events, marks, boot, and the update hold');
  {
    ok('the headset block exists with its persistent key and window',
      page.includes("var SC_HEADSET_PAUSE_KEY = 'sidecut_headset_pause';") &&
      page.includes('var SC_HEADSET_PAUSE_TTL_MS = 24 * 60 * 60 * 1000;'));
    ok('the page listens for headsetChange on the audio-focus plugin',
      /capAudioFocus\.addListener\('headsetChange', scHeadsetOnNative\)/.test(page));
    ok('the page asks headsetState and reads connected',
      /P\.headsetState\(\{\}\)/.test(grab('scHeadsetAskConnected')) &&
      /r\.connected/.test(grab('scHeadsetAskConnected')));
    ok('unplug pauses the deck with userPaused first and writes an unplug mark',
      /scPauseDeck\(\);/.test(grab('scHeadsetPauseForUnplug')) &&
      /scHeadsetWriteMark\(stream \? 'stream' : 'deck', 'unplug'\)/.test(grab('scHeadsetPauseForUnplug')));
    ok('plug settles for a moment and then resumes only with a mark',
      /setTimeout\(function\(\)\{[\s\S]{0,320}scHeadsetResumeAttempt\('headphones connected'\)/.test(grab('scHeadsetOnNative')));
    ok('a pause from the headphones is remembered as a key pause',
      /scHeadsetWriteMark\('deck', 'key'\)/.test(grab('scTransportPause')) &&
      /headphone\|headset\|earbud/i.test(grab('scTransportPause')));
    ok('an earbud stream pause is remembered too and play clears it',
      /scHeadsetWriteMark\('stream', 'key'\)/.test(grab('scNativeKeyStream')) &&
      /scHeadsetClearMark\(\)/.test(grab('scNativeKeyStream')));
    ok('a user pause clears the mark and a deck start clears it',
      /scHeadsetClearMark\(\)/.test(grab('scPauseDeck')) &&
      /scHeadsetClearMark\(\)/.test(grab('onPlayEvt')));
    ok('a play press during boot sets the wanted flag',
      /scHeadsetResumeWanted = true;/.test(grabAssign('window.__scNativeKey = function(cmd)')));
    ok('next, previous and stop from the headphones drop the mark',
      (grabAssign('window.__scNativeKey = function(cmd)').match(/scHeadsetClearMark\(\)/g) || []).length >= 3);
    ok('the boot runs the headset check after restoring the deck song and at DONE',
      page.indexOf("try{ restorePlaybackState(); }") !== -1 &&
      page.indexOf("try{ restorePlaybackState(); }") < page.indexOf("try{ scHeadsetBootDone(); }") &&
      page.indexOf("try{ scHeadsetBootDone(); }") > page.lastIndexOf("scBootT('boot: DONE (everything startup does)'"));
    ok('the visibility check asks the phone when the app comes back',
      /back in the app with headphones/.test(page));
    ok('the update hold covers a headset mark and a paused deck song',
      /window\.__scResumeHoldForUpdate = function\(\)\{[\s\S]{0,700}scHeadsetReadMark\(\)[\s\S]{0,400}a\.paused[\s\S]{0,160}userPaused/.test(page));
    ok('the service-worker reload also obeys the hold',
      /__scResumeHoldForUpdate\(\)[\s\S]{0,120}__pendingSWReload = true;/.test(page));
  }

  console.log('\n3. OTA: the boot install waits while a song is on the player');
  {
    ok('resumeHoldForUpdate exists and checks both the page flag and the mark',
      ota.includes('function resumeHoldForUpdate(){') &&
      ota.includes("window.__scResumeHoldForUpdate()") &&
      ota.includes("localStorage.getItem('sidecut_headset_pause')"));
    ok('applyStagedNow defers (without force) when a resume is held',
      /if\(!force && resumeHoldForUpdate\(\)\)\{[\s\S]{0,420}applyInBackground\(Updater, nb\);[\s\S]{0,200}return true;[\s\S]{0,120}\}\s*\n\s*log\('applying staged bundle '/.test(grabOta('applyStagedNow')));
    ok('a held update does not call set() (no reload)',
      !/Updater\.set\(/.test(grabOta('applyStagedNow').split('if(!force && resumeHoldForUpdate()){')[1].split("log('applying staged bundle '")[0]));
    ok('a manual Install now (force) is not held',
      /if\(!force && resumeHoldForUpdate\(\)\)/.test(ota));
    ok('restoreSheetState stays quiet for a held update',
      /if\(wantDeferredInstall\(st\.version\) \|\| resumeHoldForUpdate\(\)\) return;/.test(ota));
    // Drive the helper itself.
    const ctx = {
      window: {}, Date, JSON, localStorage: {
        getItem(k) { return k === 'sidecut_headset_pause' ? JSON.stringify({ at: Date.now() - 1000, via: 'unplug' }) : null; }
      }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const src = grabOta('resumeHoldForUpdate');
    vm.runInContext(src + '\nthis.__hold = resumeHoldForUpdate;', ctx);
    ok('the helper says hold with a headset mark', ctx.__hold() === true);
    ctx.localStorage.getItem = () => null;
    ctx.window.__scResumeHoldForUpdate = () => true;
    ok('the helper says hold when the page says a song waits', ctx.__hold() === true);
    ctx.window.__scResumeHoldForUpdate = () => false;
    ok('the helper releases when nothing waits', ctx.__hold() === false);
  }

  console.log('\n4. Native plugin: headset route watch, event and state');
  {
    const m = focusPy.match(/PLUGIN_JAVA = """([\s\S]*?)\n""" % APP_ID/);
    const java = m ? m[1] : '';
    ok('the plugin source is present', java.length > 5000, java.length);
    ok('imports for receiver and audio devices are there',
      /import android\.content\.BroadcastReceiver;/.test(java) && /import android\.media\.AudioDeviceCallback;/.test(java) &&
      /import android\.media\.AudioDeviceInfo;/.test(java));
    ok('the plugin watches becoming noisy and headset plug',
      /AudioManager\.ACTION_AUDIO_BECOMING_NOISY\.equals\(action\)/.test(java) &&
      /Intent\.ACTION_HEADSET_PLUG\.equals\(action\)/.test(java) && /setPriority\(1000\)/.test(java));
    ok('the plugin registers an AudioDeviceCallback for route changes',
      /registerAudioDeviceCallback\(deviceCallback/.test(java) &&
      /onAudioDevicesAdded\(AudioDeviceInfo\[\] addedDevices\)/.test(java) &&
      /onAudioDevicesRemoved\(AudioDeviceInfo\[\] removedDevices\)/.test(java));
    ok('headphone types cover wired, Bluetooth A2DP, USB, LE and hearing aids',
      /TYPE_WIRED_HEADSET/.test(java) && /TYPE_WIRED_HEADPHONES/.test(java) && /TYPE_BLUETOOTH_A2DP/.test(java) &&
      /TYPE_USB_HEADSET/.test(java) && /TYPE_BLE_HEADSET/.test(java) && /TYPE_HEARING_AID/.test(java));
    ok('the plugin emits headsetChange with event, reason and connected',
      /notifyListeners\("headsetChange", data, false\)/.test(java) &&
      /data\.put\("event", event\)/.test(java) && /data\.put\("connected", connected\)/.test(java));
    ok('headsetState is a plugin method answering connected',
      /@PluginMethod\s+public void headsetState\(PluginCall call\)/.test(java) && /out\.put\("connected", now\)/.test(java));
    ok('load() starts the watch', /@Override\s+public void load\(\)\s*\{\s*super\.load\(\);\s*try \{ startHeadsetWatch\(\); \}/.test(java));
    ok('facts and focus events carry headset',
      /out\.put\("headset", headsetConnected\)/.test(java) && /data\.put\("headset", headsetConnected\)/.test(java));
    ok('no new permission is asked for', !/READ_PHONE_STATE/.test(java.split('private boolean detectHeadset()')[0]) &&
      /checkSelfPermission/.test(java)); // the existing telephony check is untouched
    ok('Java braces balance', (java.match(/\{/g) || []).length === (java.match(/\}/g) || []).length,
      (java.match(/\{/g) || []).length + ' / ' + (java.match(/\}/g) || []).length);
  }

  console.log('\n5. Drive the shipped headset controller against a fake phone');
  {
    const store = {};
    const calls = { pauseDeck: 0, play: [], clear: 0, stops: [] };
    const a = { paused: false, ended: false, currentTime: 42, src: 'blob:song', play() { this.paused = false; return Promise.resolve(); }, pause() { this.paused = true; } };
    const ctx = {
      console, Date, JSON, Math, Number, String, Object, Array, Error, Promise,
      setTimeout: (fn) => { fn(); return 1; }, clearTimeout: () => {},
      localStorage: {
        getItem: (k) => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null,
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
      },
      document: { hidden: false, addEventListener: () => {} },
      queue: ['t1', 't2'], queueIndex: 0, allTracks: [{ id: 't1' }, { id: 't2' }],
      userPaused: false, scStreamState: { audio: null, userPaused: false, curId: '' },
      scStreamPhoneOwns: () => false, __scVideoSoundOwn: false,
      scKeySoundPlaying: () => !!(!a.paused && !a.ended),
      scInCall: () => !!ctx.__inCall,
      scTransportKeyState: () => {},
      recordPlaybackStop: (w) => calls.stops.push(String(w)),
      scTransportPlay: (why) => { calls.play.push(String(why || '')); a.paused = false; return true; },
      scTransportPress: () => {},
      scStreamResumeFromPhone: () => true,
      scStreamBarSync: () => {},
      scPauseDeck: () => { calls.pauseDeck++; ctx.userPaused = true; a.paused = true; if (typeof ctx.scHeadsetClearMark === 'function') ctx.scHeadsetClearMark(); }
    };
    ctx.window = ctx;
    ctx.activeAudio = () => a;
    ctx.capAudioFocus = { headsetState: () => Promise.resolve({ connected: !!ctx.conn }) };
    ctx.conn = true;
    ctx.__inCall = false;
    const src = [
      'var SC_HEADSET_PAUSE_KEY = "sidecut_headset_pause";',
      'var SC_HEADSET_PAUSE_TTL_MS = 24 * 60 * 60 * 1000;',
      'var scHeadsetResumeTimer = null, scBootFinished = false, scHeadsetResumeWanted = false, scHeadsetConnectedKnown = null;',
      grab('scHeadsetReadMark'), grab('scHeadsetClearMark'), grab('scHeadsetWriteMark'),
      grab('scHeadsetAskConnected'), grab('scHeadsetPauseForUnplug'), grab('scHeadsetResumeAttempt'),
      grab('scHeadsetBootDone'), grab('scHeadsetOnNative'), grabAssign('window.__scResumeHoldForUpdate = function(){')
    ].join('\n');
    vm.createContext(ctx);
    vm.runInContext(src + '\n;this.__h = { readMark: scHeadsetReadMark, clear: scHeadsetClearMark, pauseForUnplug: scHeadsetPauseForUnplug, resume: scHeadsetResumeAttempt, bootDone: scHeadsetBootDone, event: scHeadsetOnNative, hold: window.__scResumeHoldForUpdate };', ctx);
    const H = ctx.__h;

    // unplug while playing
    H.event({ event: 'unplug', reason: 'becoming-noisy', connected: false });
    ok('unplug pauses the song and sets userPaused', a.paused === true && ctx.userPaused === true && calls.pauseDeck === 1);
    const m1 = H.readMark();
    ok('unplug writes an unplug mark for this song and second', !!m1 && m1.via === 'unplug' && m1.kind === 'deck' && m1.trackId === 't1' && m1.pos === 42, JSON.stringify(m1));
    ok('the hold is on while the mark exists', H.hold() === true);

    // plug back on after a pause (the app is booted by now)
    vm.runInContext('scBootFinished = true;', ctx);
    ctx.conn = true;
    H.event({ event: 'plug', connected: true, reason: 'device-added' });
    await tick();
    ok('plug resumes the same song through the transport door', calls.play.length === 1 && calls.play[0] === 'headphones connected' && a.paused === false, JSON.stringify(calls.play));
    await tick();
    ok('a successful resume clears the mark', H.readMark() === null && H.hold() === false);

    // mark survives a reload-like boot when headphones are back
    calls.play.length = 0; a.paused = true; ctx.userPaused = true;
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 1000, via: 'unplug', kind: 'deck', trackId: 't1', pos: 42 });
    ctx.scBootFinished = false; ctx.scHeadsetResumeWanted = false;
    H.bootDone();
    await tick(); await tick();
    ok('boot with headphones connected resumes an unplug-paused song', calls.play.length === 1 && H.readMark() === null, JSON.stringify(calls.play));

    // a pause made by an earbud key while Bluetooth stayed connected does not start on boot
    calls.play.length = 0; a.paused = true; ctx.userPaused = true;
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 1000, via: 'key', kind: 'deck', trackId: 't1', pos: 42 });
    vm.runInContext('scBootFinished = false; scHeadsetResumeWanted = false;', ctx);
    H.bootDone();
    await tick(); await tick();
    ok('boot does not auto-start a key-paused song, and keeps the mark', calls.play.length === 0 && !!H.readMark(), JSON.stringify(calls.play));
    // ...until a play press arrived during boot (wanted flag)
    vm.runInContext('scHeadsetResumeWanted = true;', ctx);
    H.bootDone();
    await tick(); await tick();
    ok('a play press that arrived during boot resumes once the library is ready', calls.play.length === 1 && H.readMark() === null, JSON.stringify(calls.play));

    // headphones still off: no resume, mark stays; plug later resumes
    calls.play.length = 0; a.paused = true; ctx.userPaused = true; ctx.conn = false;
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 1000, via: 'unplug', kind: 'deck', trackId: 't1', pos: 42 });
    vm.runInContext('scBootFinished = true; scHeadsetResumeWanted = false;', ctx);
    H.bootDone();
    await tick(); await tick();
    ok('boot with headphones still off waits and keeps the mark', calls.play.length === 0 && !!H.readMark());
    ctx.conn = true;
    H.event({ event: 'plug', connected: true });
    await tick(); await tick();
    ok('the reconnect then resumes from the mark', calls.play.length === 1 && H.readMark() === null, JSON.stringify(calls.play));

    // stale mark for a different song is dropped, not started
    calls.play.length = 0; a.paused = true; ctx.userPaused = true;
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 1000, via: 'unplug', kind: 'deck', trackId: 't2', pos: 10 });
    H.resume('harness');
    await tick();
    ok('a mark for another song is cleared without starting anything', calls.play.length === 0 && H.readMark() === null);

    // long pause within 24 hours still resumes, older does not
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 23 * 60 * 60 * 1000, via: 'unplug', kind: 'deck', trackId: 't1', pos: 42 });
    ok('a 23-hour-old mark still reads', !!H.readMark());
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 25 * 60 * 60 * 1000, via: 'unplug', kind: 'deck', trackId: 't1', pos: 42 });
    ok('a mark older than 24 hours is dropped', H.readMark() === null);

    // call during a call: wait
    calls.play.length = 0; a.paused = true; ctx.userPaused = true; ctx.__inCall = true;
    store.sidecut_headset_pause = JSON.stringify({ at: Date.now() - 1000, via: 'unplug', kind: 'deck', trackId: 't1', pos: 42 });
    H.resume('harness');
    await tick();
    ok('a phone call in progress blocks the headset resume', calls.play.length === 0 && !!H.readMark());

    // hold while a deck song is paused on purpose without a mark
    ctx.__inCall = false; delete store.sidecut_headset_pause;
    a.src = 'blob:song'; a.paused = true; ctx.userPaused = true;
    ok('the hold covers a restored/paused deck song too', H.hold() === true);
    a.paused = false;
    ok('the hold releases while a song is playing', H.hold() === false);
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

function grabOta(name) {
  const key = 'function ' + name + '(';
  let start = ota.indexOf(key);
  if (start < 0) throw new Error('missing ota function ' + name);
  let depth = 0, started = false;
  for (let k = ota.indexOf('{', start); k < ota.length; k++) {
    const c = ota[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return ota.slice(start, k + 1); }
  }
  throw new Error('unterminated ota function ' + name);
}
