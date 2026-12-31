// 95.6.2 gate - the music video is one full-screen player, synced to the song,
// and runs the whole length. Full app only; silent release.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notesMd = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');
const markerFile = path.join(ROOT, 'dev', 'full-only-release');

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
  vm.runInContext(src + '\n;globalThis.__u = {' + names.join(', ') + '};', sandbox, { filename: 'unit-9562.js' });
  return sandbox.__u;
}

console.log('\n1. The release itself (full app only, silent)');
{
  const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  ok('the page runs 95.6.2', ver === '95.6.2', ver);
  ok('the shell cache moved to 95.6.2', sw.includes('sidecut-shell-v95.6.2'));
  const head = page.slice(page.indexOf('const CHANGELOG = ['));
  ok('the changelog head is the silent 95.6.2 entry',
    /^\s*\{\s*version:\s*'95\.6\.2'[^}]*silent:\s*true/.test(head.slice(head.indexOf('[') + 1)),
    head.slice(0, 180));
  ok('no music-video note was added to PATCH_NOTES.md',
    !notesMd.includes('## 95.6.2') && !/music video/i.test(notesMd.slice(0, notesMd.indexOf('## 95.6.1'))));
  ok('the full-only marker carries 95.6.2', fs.existsSync(markerFile) && fs.readFileSync(markerFile, 'utf8').trim() === '95.6.2');
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; } }
  ok('every inline script parses (' + scripts + ')', bad === 0);
}

console.log('\n2. The full-screen player skin');
{
  const css = page.slice(page.indexOf('function scVideoCss()'), page.indexOf('function scVideoBuild()'));
  const markup = page.slice(page.indexOf('function scVideoBuild()'), page.indexOf('function scVideoCoverShow('));
  ok('the stage fills the screen', /#scVideoStage\{position:absolute;inset:0/.test(css));
  ok('the film is contained in the glass', /#scVideoEl\{[^}]*object-fit:contain/.test(css));
  ok('the title sits on a top gradient', /#scVideoHead\{[^}]*linear-gradient\(180deg/.test(css));
  ok('the transport sits on a bottom gradient', /#scVideoCtl\{[^}]*linear-gradient\(0deg/.test(css));
  ok('the seek bar spans the whole bar on its own row', /#scVideoProg\{order:-1;[^}]*flex:1 0 100%/.test(css));
  ok('the play button is a plain white circle', /#scVideoPlay\{[^}]*background:#fff;color:#000/.test(css));
  ok('HD+ is off the screen', /#scVideoCtl #scVideoBoost\{display:none\}/.test(css));
  ok('the old ripple gimmick is gone', !/scVripple/.test(css));
  ok('the controls hide on idle in portrait too', /#scVideoBackdrop\.sc-vidle #scVideoCtl\{opacity:0;pointer-events:none/.test(css) &&
    /#scVideoBackdrop\.sc-vidle #scVideoHead\{opacity:0;pointer-events:none/.test(css));
  ok('the cover keeps its transport and hides the film', /#scVideoStage\.sc-vcover #scVideoEl/.test(css) &&
    !/#scVideoStage\.sc-vcover #scVideoCtl/.test(css));
  ['scVideoBack','scVideoTitle','scVideoSub','scVideoChip','scVideoStage','scVideoEl','scVideoCover',
   'scVideoSpin','scVideoBig','scVideoSay','scVideoQ','scVideoCtl','scVideoPlay','scVideoProg',
   'scVideoFill','scVideoThumb','scVideoClock','scVideoNext','scVideoLand','scVideoBoost','scVideoFoot'
  ].forEach(id => ok('the player keeps #' + id, markup.includes("id=\"" + id + "\"")));
  ok('OTHER keeps its hidden markup and upload walk',
    /id="scVideoOther"[^>]*style="display:none;"[^>]*>OTHER</.test(markup) &&
    /scVideoEl\('scVideoOther'\); if\(ot\) ot\.addEventListener\('click', function\(e\)\{ e\.stopPropagation\(\); scVideoNext\(\); \}\);/.test(markup));
}

console.log('\n3. The upscaler is off unless asked for');
{
  const src = grab('scVideoFxPref') + '\n' + grab('scVideoFxOn');
  let pref = null;
  const U = unit(src, {
    localStorage: { getItem() { return pref; }, setItem() {} },
    SC_VFX_KEY: 'scVideoUpscale',
    String, Number
  }, ['scVideoFxOn']);
  ok('with no saved choice the canvas upscaler is off', U.scVideoFxOn() === false, U.scVideoFxOn());
  pref = '1';
  ok('a saved 1 still turns it on', U.scVideoFxOn() === true, U.scVideoFxOn());
  pref = '0';
  ok('a saved 0 keeps it off', U.scVideoFxOn() === false, U.scVideoFxOn());
}

console.log('\n4. A tap shows or hides the controls, never pauses');
{
  function mk(opts) {
    const d = {
      classes: new Set(),
      classList: {
        add(c) { this.s.add(c); }, remove(c) { this.s.delete(c); },
        contains(c) { return this.s.has(c); }, toggle(c, on) { on ? this.s.add(c) : this.s.delete(c); },
        s: null
      }
    };
    d.classList.s = d.classes;
    const v = { src: 'x', paused: !!opts.paused };
    const state = { coverOn: !!opts.cover, hold: !!opts.hold, tapIdleWas: !!opts.tapIdleWas, idleOn: !!opts.tapIdleWas };
    let stopped = 0, marked = 0, woke = 0, bar = 0;
    const S = unit(grab('scVideoPictureTap'), {
      scVideoState: state,
      scVideoEl(id) { return id === 'scVideoBackdrop' ? d : id === 'scVideoEl' ? v : null; },
      scVideoIdleStop() { stopped++; },
      scVideoIdleMark(on) { marked++; state.idleOn = !!on; on ? d.classes.add('sc-vidle') : d.classes.delete('sc-vidle'); },
      scVideoIdleWake() { woke++; state.idleOn = false; d.classes.delete('sc-vidle'); },
      scVideoBarState() { bar++; }
    }, ['scVideoPictureTap']);
    return { S, d, v, state, counts: () => ({ stopped, marked, woke, bar }) };
  }
  let t = mk({ paused: false });
  t.S.scVideoPictureTap();
  ok('a running film with controls up hides them on a tap', t.d.classes.has('sc-vidle'));
  t = mk({ paused: false, tapIdleWas: true });
  t.S.scVideoPictureTap();
  ok('a hidden bar comes back on a tap and stays up', !t.d.classes.has('sc-vidle') && t.counts().woke === 1);
  t = mk({ paused: true });
  t.S.scVideoPictureTap();
  ok('a paused film never hides its controls', !t.d.classes.has('sc-vidle'));
  t = mk({ paused: false, cover: true });
  t.S.scVideoPictureTap();
  ok('a cover never hides its controls', !t.d.classes.has('sc-vidle'));
  t = mk({ paused: false, hold: true });
  t.S.scVideoPictureTap();
  ok('a held film never hides its controls', !t.d.classes.has('sc-vidle'));
  ok('the picture tap never calls a play or pause', !/scVideoTap\(/.test(grab('scVideoPictureTap')) && !/\.pause\(/.test(grab('scVideoPictureTap')));
}

console.log('\n5. Sync: opening, closing, the song as the sound, the paired track');
{
  ok('opening records whether the song was playing',
    /scVideoState\.openPlaying = !!\(_oa && !_oa\.paused\);/.test(grab('scVideoOpen')));
  ok('the film opens on the song\'s second when the song is past 0:00',
    /if\(_songAt > 0\.5\) scVideoState\.filmAt = _songAt;/.test(grab('scVideoLoad')));
  ok('a film that attached after a slow lookup starts on the song\'s second now',
    /scVideoState\.resumeAt = _nowAt; scVideoState\.filmAt = _nowAt;/.test(grab('scVideoApplyRung')));
  ok('a fresh film only plays when the song was playing',
    /scVideoState\.wasPlaying = hadSrc \? !v\.paused : \(scVideoState\.openPlaying !== false\);/.test(grab('scVideoApplyRung')));
  ok('a follow keeps a paused deck paused',
    /scVideoState\.openPlaying = wasSounding;/.test(grab('scVideoFollow')));
  ok('closing seats the song where the film stopped',
    /scVideoParkSong\(stopAt, true\);/.test(grab('scVideoClose')) &&
    /_restA\.currentTime = _restTo;/.test(grab('scVideoClose')));

  // scVideoSync with the song as the sound: the muted picture follows the song clock.
  function syncSandbox(mode, v, aux, audio) {
    const calls = { playAttempt: 0, pauseAux: 0, playAux: 0, song: 0, clock: 0 };
    const state = {
      bg: null, coverOn: false, hold: false, owns: false, audioMode: mode, scrubbing: false,
      filmPlaying: 0, posSaved: 0, shortSeen: 0, voiceCutSeen: 0, stalled: false,
      songKey: 'q:1', pendingKey: '', busy: false, seed: 0
    };
    const sandbox = {
      scVideoState: state,
      scVideoEl(id) { return id === 'scVideoEl' ? v : id === 'scVideoAuxEl' ? aux : null; },
      scVideoAudioEl() { return audio; },
      scVideoFollow() { return false; },
      scVideoClock() { calls.clock++; },
      scVideoPerfSample() {},
      scVideoStallCheck() { return false; },
      scVideoPosTick() {},
      scVideoMuteOthers() {},
      scVideoAuxPause() { calls.pauseAux++; },
      scVideoAuxPlay() { calls.playAux++; },
      scVideoAuxAlign() {},
      scVideoVoiceCut() { return false; },
      scVideoCutNext() { return false; },
      scVideoSong(on) {},
      scVideoOwnSound() {},
      scVideoPlayAttempt() { calls.playAttempt++; },
      scVideoSongLen() { return 200; },
      scVideoPoseTry() { return true; },
      scVideoPosed() { return true; },
      scVideoStateFlags: null,
      Math, Number, isFinite, String
    };
    const S = unit(grab('scVideoSync'), sandbox, ['scVideoSync']);
    return { S, state, calls };
  }

  // Song mode: picture at 10s, song at 50s -> picture jumps to 50s.
  let v = { src: 'x', paused: false, ended: false, readyState: 4, currentTime: 10, duration: 200, seeking: false };
  let audio = { paused: false, currentTime: 50, duration: 200 };
  let t = syncSandbox('song', v, { src: '', paused: true }, audio);
  t.S.scVideoSync(false);
  ok('the muted picture snaps onto the song\'s second', v.currentTime === 50, v.currentTime);
  ok('a running picture does not ask to play again', t.calls.playAttempt === 0, t.calls.playAttempt);
  // Song mode: a stopped picture follows a playing song back into play.
  v = { src: 'x', paused: true, ended: false, readyState: 4, currentTime: 10, duration: 200 };
  audio = { paused: false, currentTime: 50, duration: 200 };
  t = syncSandbox('song', v, { src: '', paused: true }, audio);
  t.S.scVideoSync(false);
  ok('a stopped picture asks to play when the song is playing', t.calls.playAttempt === 1, t.calls.playAttempt);
  // Song mode: film at 50s, song at 50.2s -> no needless seek.
  v = { src: 'x', paused: false, ended: false, readyState: 4, currentTime: 50, duration: 200 };
  audio = { paused: false, currentTime: 50.2, duration: 200 };
  t = syncSandbox('song', v, { src: '', paused: true }, audio);
  t.S.scVideoSync(false);
  ok('a picture within half a second stays put', v.currentTime === 50, v.currentTime);
  // Song mode: an ended film is not restarted.
  v = { src: 'x', paused: true, ended: true, readyState: 4, currentTime: 200, duration: 200 };
  audio = { paused: false, currentTime: 200, duration: 200 };
  t = syncSandbox('song', v, { src: '', paused: true }, audio);
  t.S.scVideoSync(false);
  ok('an ended film is never replayed over the song', t.calls.playAttempt === 0, t.calls.playAttempt);

  // Paired track: half a second of drift is pulled back; a hair is detuned.
  v = { src: 'x', paused: false, ended: false, readyState: 4, currentTime: 30, duration: 200, seeking: false };
  let aux = { src: 'a', paused: false, readyState: 4, currentTime: 30.8, duration: 200, playbackRate: 1, muted: false };
  t = syncSandbox('aux', v, aux, audio);
  t.S.scVideoSync(false);
  ok('the paired sound jumps onto the frame past half a second', aux.currentTime === 30 && aux.playbackRate === 1, aux.currentTime + '/' + aux.playbackRate);
  aux = { src: 'a', paused: false, readyState: 4, currentTime: 30.03, duration: 200, playbackRate: 1, muted: false };
  v = { src: 'x', paused: false, ended: false, readyState: 4, currentTime: 30, duration: 200, seeking: false };
  t = syncSandbox('aux', v, aux, audio);
  t.S.scVideoSync(false);
  ok('a tiny drift runs at normal speed', aux.playbackRate === 1 && aux.currentTime === 30.03, aux.playbackRate);
  aux = { src: 'a', paused: false, readyState: 4, currentTime: 30.2, duration: 200, playbackRate: 1, muted: false };
  v = { src: 'x', paused: false, ended: false, readyState: 4, currentTime: 30, duration: 200, seeking: false };
  t = syncSandbox('aux', v, aux, audio);
  t.S.scVideoSync(false);
  ok('a small drift is bent by less than two percent', aux.playbackRate < 1 && aux.playbackRate >= 0.98, aux.playbackRate);
  ok('the paired soundtrack is checked four times a second',
    /scVideoState\.audioMode === 'aux' \? 250 : 500/.test(grab('scVideoTickStart')));
}

console.log('\n6. The whole length of the song');
{
  ok('the film ending before the song hands the sound back to the song',
    /scVideoState\.audioMode = 'song';/.test(page) &&
    /scVideoState\.endedFilm = 1;/.test(page) &&
    /_endA\.currentTime = _endAt;/.test(page) &&
    /_songEnd > _endAt \+ 1\.0/.test(page));
  ok('the song continues from the second the film ended',
    /scVideoState\.hold = false;/.test(page.slice(page.indexOf("v.addEventListener('ended'"), page.indexOf("v.addEventListener('ended'") + 1600)));
  // The transport reads the song once the film has ended.
  function spanSandbox(state, v, audio) {
    return unit(grab('scVideoSpan'), {
      scVideoState: state,
      scVideoEl() { return v; },
      scVideoAudioEl() { return audio; },
      scVideoSongLen() { return 200; },
      Math, Number, isFinite
    }, ['scVideoSpan']);
  }
  let U = spanSandbox({ coverOn: false, endedFilm: 1, audioMode: 'song' },
    { currentTime: 200, duration: 200 },
    { currentTime: 150, duration: 200 });
  let sp = U.scVideoSpan();
  ok('after the film ends the clock follows the song', sp.song === true && sp.at === 150 && sp.dur === 200, JSON.stringify(sp));
  U = spanSandbox({ coverOn: false, endedFilm: 0, audioMode: 'video' },
    { currentTime: 40, duration: 200 },
    { currentTime: 150, duration: 200 });
  sp = U.scVideoSpan();
  ok('while the film runs the clock follows the film', sp.song === false && sp.at === 40 && sp.dur === 200, JSON.stringify(sp));
  const tap = grab('scVideoTap');
  ok('the round button drives the song after the film ends',
    /scVideoState\.coverOn \|\| \(scVideoState\.endedFilm && scVideoState\.audioMode === 'song'\)/.test(tap));
  ok('a search keeps each upload\'s own length', /duration: Number\(c\.duration\) \|\| 0/.test(grab('scVideoSearch')));
  ok('a search for the right film puts the best length match first',
    /_best > 0 && _gap <= Math\.max\(8, _sl \* 0\.06\)/.test(grab('scVideoLoad')));
}

console.log('\n' + (fail ? 'FAILED' : 'all') + ' 9562 checks ' + (fail ? '' : 'passed') + ' (' + pass + ' passed, ' + fail + ' failed)');
process.exit(fail ? 1 : 0);
