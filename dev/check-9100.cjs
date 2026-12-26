// 91 harness - the song that started itself when the app was opened.
//
// The owner's report, one line:
//
//   "The song that was playing recently on boot should not resume playing automatically
//   I should have to manually resume it"
//
// WHAT WAS WRONG. Both restores (the deck's and the source row's) load the last song and
// do not press play - but neither said so. `userPaused` is the app's one word for "this
// silence was chosen", and every automatic road reads it: the thirty-second heartbeat,
// `scUndoPlatformPause`, `scSecondLook`, the background-stall check, the stream's own
// revivers. A restored song left it false, so its silence was indistinguishable from the
// OS having paused a song that was really playing - and those roads were allowed to start
// it with nobody asking. And the resume request a widget tap or a media key leaves behind
// carried a two-minute window that could not apply to it when the build wrote no time with
// it, so it was still waiting at the next boot.
//
// This gate drives the shipped functions, cut out of index.html by name and brace, in a
// vm against fakes - it does not read them and hope. It also reads the two generators that
// write the native half, and the release's own facts.
//
//   node dev/check-9100.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
const widget = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'patch-widget.py'), 'utf8');
const ghost = fs.readFileSync(path.join(ROOT, 'dev', 'ghost-host.py'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}

function grab(name) {
  const i = page.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 1); }
  }
  throw new Error('unbalanced function ' + name);
}
function unit(src, sandbox, names) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src + '\n;globalThis.__u = {' + names.join(', ') + '};', sandbox, { filename: 'unit-9100.js' });
  return sandbox.__u;
}
const base = { Math, Date, String, Number, Array, Object, JSON, Promise, setTimeout, clearInterval, setInterval, isFinite, console };

// =============================================================================
console.log('\n1. A restored song is silent on purpose, and says so');
// =============================================================================
{
  const played = [];
  const steps = [];
  const toasts = [];
  const classes = [];
  const els = {};
  const el = (id) => {
    if (!els[id]) els[id] = {
      id, style: {}, textContent: '', innerHTML: '',
      classList: { add(c) { classes.push(id + ':' + c); }, remove() {}, toggle() {} },
      addEventListener() {}
    };
    return els[id];
  };
  const audio = {
    paused: true, ended: false, currentTime: 0, duration: 200, src: '', playbackRate: 1,
    play() { played.push('audio'); return Promise.resolve(); },
    addEventListener() {}
  };
  const track = { id: 't1', name: 'Boot Test', artist: 'Someone', file: {}, url: 'blob:t1', duration: 200 };
  const sandbox = Object.assign({}, base, {
    $: el,
    lastPlaybackState: { trackId: 't1', queue: ['t1'], currentTime: 42 },
    allTracks: [track],
    queue: [],
    queueIndex: -1,
    isMixMode: false,
    shuffle: false,
    repeatMode: 'off',
    queueSourcePlaylist: 'All Songs',
    queueAlbumName: null,
    userAlbums: {},
    playlists: {},
    playbackSpeed: 1,
    activeIdx: 0,
    userPaused: false,
    activeAudio: () => audio,
    applyNormalizedGain() {}, applyEQ() {}, loadWaveformFor() {}, updateSeekDisplay() {},
    highlightPlaying() {}, updateNowPlayingArt() {}, updateMediaSession() {},
    mediaSetPlaybackState() {}, regenerateShuffleOrder() {}, renderList() {},
    toast(t) { toasts.push(String(t)); },
    scGhostStep(t) { steps.push(String(t)); }
  });
  unit(grab('restorePlaybackState'), sandbox, ['restorePlaybackState']);
  sandbox.restorePlaybackState();

  ok('the restore puts the last song back on the deck', sandbox.queueIndex === 0 && sandbox.queue[0] === 't1',
    JSON.stringify(sandbox.queue));
  ok('...and does not press play', played.length === 0, played.join(','));
  ok('the silence is marked as chosen (userPaused)', sandbox.userPaused === true, String(sandbox.userPaused));
  ok('the mark is set in the shipped function', /userPaused = true;/.test(grab('restorePlaybackState')));
  // 91.6.2 - one line repinned, with a note. The restore also used to print "Tap play to pick
  // back up on ...", the twin of the sentence 91.5 took out of the resume door. 91.6.2 puts the
  // song back ON the bar - name, artist, cover, second - so a message naming it again is one
  // naming too many, and the toast is gone. What holds is that the bar names the song and no
  // message is printed; the cue this release keeps is the pulse on the play button (next line),
  // and nothing starts the sound by itself (the two lines above).
  ok('the restore names the song on the bar and prints no message about it',
    /npTitle/.test(grab('restorePlaybackState')) && !/toast\(/.test(grab('restorePlaybackState')),
    toasts.join(' | '));
  ok('the breadcrumb says the song came back paused', steps.some(s => /restored "Boot Test" paused/.test(s)), steps.join(' | '));
  ok('the play cue is still put on the button', classes.indexOf('playPauseBtn:pulse-cue') > -1, classes.join(','));

  // The mark is only useful if the automatic roads read it. Each of these is the one
  // place that could put a restored, untouched song back on by itself.
  const heartbeat = page.slice(page.indexOf('function startMediaSessionHeartbeat()'), page.indexOf('function stopMediaSessionHeartbeat()'));
  ok('the heartbeat refuses to revive a chosen pause', /a\.paused && !a\.ended && !userPaused/.test(heartbeat));
  ok('the platform-pause undo refuses it too', /if\(userPaused \|\| a\.ended\) return false;/.test(grab('scUndoPlatformPause')));
  ok('so does the second look', /if\(!a \|\| !a\.paused \|\| userPaused \|\| a\.ended\) return;/.test(grab('scSecondLook')));
  ok('and the background-stall check', /if\(userPaused \|\| audioFocusInterrupted\) return true;/.test(grab('checkBackgroundPlayback')));
  ok('a real play clears the mark, which is what makes a press the manual resume',
    /userPaused = false;.*playback is \(re\)starting/s.test(grab('onPlayEvt')));
}

// =============================================================================
console.log('\n2. The source row comes back paused as well');
// =============================================================================
{
  const played = [];
  const says = [];
  const sandbox = Object.assign({}, base, {
    SC_STREAM_OK: true,
    scStreamState: { curId: '', resumeId: '', resumeAt: 0, userPaused: false, tracks: [], audio: null },
    dbGet: (store, key) => Promise.resolve(
      key === 'streamLast' ? { value: { id: 'sv1', at: 15, savedAt: Date.now() } } : { value: null }),
    scStreamById: () => ({ id: 'sv1', title: 'Shelf Test', artist: 'Someone' }),
    scLastPlayedWasStream: () => true,
    scStreamBarOn() {}, scStreamBarSync() {}, scStreamRender() {},
    scStreamSay(t) { says.push(String(t)); },
    scStreamAudio: () => ({ paused: true, play() { played.push('stream'); } })
  });
  unit(grab('scStreamRestoreLast'), sandbox, ['scStreamRestoreLast']);
  sandbox.scStreamRestoreLast();
  const wait = () => new Promise(r => setTimeout(r, 20));

  wait().then(() => {
    ok('the source song is put back on the bar, at the second it stopped',
      sandbox.scStreamState.curId === 'sv1' && sandbox.scStreamState.resumeAt === 15,
      JSON.stringify({ curId: sandbox.scStreamState.curId, at: sandbox.scStreamState.resumeAt }));
    ok('...and it is not started', played.length === 0, played.join(','));
    ok('its silence is marked as chosen in the shipped function',
      /scStreamState\.userPaused = true;/.test(grab('scStreamRestoreLast')));
    ok('and the mark is what the stream\'s own revivers read',
      /if\(scStreamState\.userPaused \|\| s\.ended\) return false;/.test(grab('scUndoPlatformPause')) &&
      /sa\.paused && !sa\.ended && !window\.__scVideoSoundOwn && !scStreamState\.userPaused/.test(page));
    ok('the cue says a press is what carries on', says.some(t => /Tap play to carry on/.test(t)), says.join(' | '));

    // =========================================================================
    console.log('\n3. An old request is not a press made now');
    // =========================================================================
    const run = (res) => new Promise((resolve) => {
      const calls = [];
      const sb = Object.assign({}, base, {
        Capacitor: { nativePromise() { return Promise.resolve(null); } },
        scWidgetResumeBusy: false,
        // 91.4 - the page's own start time is part of the shipped rule now: a request
        // must have been stamped AFTER the page started to be a press made now. This
        // sandbox stands in for a page that has just booted, so the stamps below (all
        // made before it) are the not-a-press case.
        scPageBootAt: Date.now(),
        scResumePollStop() {},
        scResumePollStart() {},
        scKeySoundPlaying: () => false,
        scResumeRestoredSong() { calls.push('resume'); return true; }
      });
      sb.window = sb;
      vm.createContext(sb);
      vm.runInContext(grab('scWidgetResumeCheck'), sb, { filename: 'unit-9100-check.js' });
      // The bridge is the native answer, and the one thing this drive replaces: the
      // request (and whether it carries the time it was made).
      sb.scWidgetBridge = () => Promise.resolve(res);
      sb.scWidgetResumeCheck();
      setTimeout(() => resolve(calls), 20);
    });

    Promise.all([
      run({ resume: true, at: Date.now() - 10 * 60 * 1000 }),
      run({ resume: true, at: Date.now() - 1000 }),
      run({ resume: true })
    ]).then(([old, fresh, unstamped]) => {
      ok('a request ten minutes old is dropped, not obeyed', old.length === 0, old.join(','));
      // Repinned by 91.5, for 91.4: that release stopped the boot from obeying a request
      // that predates the page, so a stamp one second older than the page is refused, and
      // so is a request with no stamp at all. The refusal is driven in full by 91.4's own
      // gate (dev/check-9140.cjs); here it is only the neighbour's reading.
      ok('a request stamped before this page started is not obeyed (91.4)', fresh.length === 0, fresh.join(','));
      ok('a build that sends no stamp is not obeyed either (91.4)',
        unstamped.length === 0, unstamped.join(','));
      const check = grab('scWidgetResumeCheck');
      ok('the age is read from the stamp the plugin sends', /var _resAt = Number\(res\.at\) \|\| 0;/.test(check));
      ok('and the window is the plugin\'s own two minutes',
        /Date\.now\(\) - _resAt\) > 120000/.test(check));

      // =======================================================================
      console.log('\n4. The native half stamps the request it leaves');
      // =======================================================================
      const ask = widget.slice(widget.indexOf('static void askResume(Context ctx)'));
      const askBody = ask.slice(0, ask.indexOf('\n    }'));
      ok('the widget\'s own request now carries the time it was made',
        /putBoolean\("pendingResume", true\)/.test(askBody) && /putLong\("pendingResumeAt", System\.currentTimeMillis\(\)\)/.test(askBody),
        askBody.slice(0, 200));
      const ghostFn = ghost.slice(ghost.indexOf('public void ghostAskResume(PluginCall call)'));
      const ghostBody = ghostFn.slice(0, ghostFn.indexOf('\n    @PluginMethod'));
      ok('the plugin declares the age outside the try, so it can always be answered',
        /boolean resume = false;\s*\n\s*long at = 0;/.test(ghostBody), ghostBody.slice(0, 160));
      ok('a request with no clock is stamped on the first read, not trusted forever',
        /if \(at <= 0\) \{/.test(ghostBody) && /sp\.edit\(\)\.putLong\("pendingResumeAt", at\)\.apply\(\);/.test(ghostBody));
      ok('the two-minute window is now reachable for every request',
        /if \(\(System\.currentTimeMillis\(\) - at\) > 120000L\) \{/.test(ghostBody));
      ok('and the age is handed to the page', /out\.put\("at", at\)/.test(ghostBody));
      const balance = (s) => {
        let d = 0;
        for (const c of s) { if (c === '{') d++; else if (c === '}') d--; }
        return d;
      };
      ok('the plugin method is brace-balanced', balance(ghostBody) === 0, balance(ghostBody));

      // =======================================================================
      console.log('\n5. The release itself');
      // =======================================================================
      const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
      let m, scripts = 0, bad = 0;
      while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
      ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');

      const { atLeast } = require('./version.cjs');
      const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
      ok('the page is on 91 or newer', atLeast(vPage, '91'), vPage);
      ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
      // 95.1 - the tree moved to three-part release numbers at 95.0.0 (95.0.0, 95.1.0); one to three are valid.
      ok('the version is a dotted release number', /^\d+(\.\d+){0,2}$/.test(vPage), vPage);
      ok('the notes carry the 91 entry', page.includes("version: '91.0'"));
      ok('the new entry is above 90.8', page.indexOf("version: '91.0'") < page.indexOf("version: '90.8'"));
      {
        const entry = page.slice(page.indexOf("version: '91.0'"), page.indexOf("version: '90.8'"));
        ok('the new entry avoids the words the Play channel filters',
          !/(streaming|streams?\b|from the source|pinned artist|download)/i.test(entry), entry.slice(0, 200));
        ok('and it names what changed: the last song, a press, and the old request',
          /last played/i.test(entry) && /press play/i.test(entry) && /expires/i.test(entry));
      }
      for (const bundle of ['updates.json', 'ota/updates.json', 'ota/manifest.json', 'ota-play/updates.json']) {
        let v = null;
        try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
        ok('the bundle in ' + bundle + ' is this release', v === vPage, v);
      }
      ok('the repository memory carries this release', /^## 91\.0 /m.test(agents));

      console.log('\n' + pass + ' passed, ' + fail + ' failed');
      process.exit(fail ? 1 : 0);
    });
  });
}
