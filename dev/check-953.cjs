#!/usr/bin/env node
// 95.3 gate - the music video plays the whole film, not the first ~55 seconds.
//
// The owner's report: "WHY IS IT ONLY DOIJING 55 SECONDS OF THE VIDEO IT SHOULD BE ALL OF
// IT", on the Music video (MV) tab. The released page hands a finished sound copy back to
// the ordinary song (and mutes the picture), closes its own read buffer as if the film
// ended when the site refuses a range mid-film, and has nothing that notices a picture
// that simply stopped. This gate drives every new road on the shipped functions cut out
// of index.html by name: `scVideoVoiceNextUpload`, `scVideoAuxFallBack`,
// `scVideoVoiceCut`, `scVideoStallCheck`, and `scVideoStream` reading a capped row.
//
//   node dev/check-953.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notesMd = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const key = 'function ' + name + '(';
  const start = page.indexOf(key);
  if (start < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + key.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}
function constLine(name) {
  const m = page.match(new RegExp('^\\s*var ' + name + ' = [^\\n]+$', 'm'));
  if (!m) throw new Error('missing constant ' + name);
  return m[0];
}
function run(src, sandbox, expose, filename) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src + '\n;globalThis.__unit = {' + (expose || []).join(', ') + '};', sandbox, { filename: filename || 'unit.js' });
  return sandbox.__unit;
}
function settle(n) { return new Promise((r) => setTimeout(r, n || 0)); }

(async function main() {

  // ===========================================================================
  console.log('1. A sound that ran out before the picture goes to the whole film, not the song');
  // ===========================================================================
  {
    function stage(opts) {
      opts = opts || {};
      const calls = { apply: [], next: 0, foot: [], stream: [], land: [] };
      const state = {
        audioMode: 'aux', rung: opts.rung === undefined ? { h: 1080, label: 'FULL HD', muxed: false } : opts.rung,
        rungs: opts.rungs || [], cands: opts.cands || [], songKey: 'song-A',
        shortFor: opts.shortFor || 'song-A', shortSteps: opts.steps || 0,
        open: true, hold: false, bg: false, scrubbing: false, coverOn: false,
        stallT: null, stallAt: 0, resumeAt: null, streamFor: null,
      };
      const ctx = {
        console: console, Number: Number, Math: Math, String: String, Object: Object, Array: Array,
        isFinite: isFinite, Date: Date, SC_VQ_FULL_SHARE: 0.5,
        scVideoState: state,
        scVideoMMSS: (n) => Math.floor(n / 60) + ':' + ('0' + Math.floor(n % 60)).slice(-2),
        scVideoFoot: (t) => calls.foot.push(String(t || '')),
        scVideoApplyRung: (r, keep) => { calls.apply.push([r && r.h, !!keep]); state.rung = r; return true; },
        scVideoNext: () => { calls.next++; },
        scVideoStream: (r) => { calls.stream.push(r && r.h); return !!opts.streamOk; },
        scVideoLand: () => { calls.land.push(1); return !!opts.landOk; },
        scVideoFailed: (dead) => { calls.failed = (calls.failed || 0) + 1; },
      };
      vm.createContext(ctx);
      const bits = ['scVideoMMSS', 'scVideoWholeRung', 'scVideoVoiceNextUpload', 'scVideoVoiceCut', 'scVideoStallCheck'];
      vm.runInContext(bits.map(grab).join('\n'), ctx);
      return { ctx, calls, state };
    }

    let s = stage({ rungs: [{ h: 1080, muxed: false, no: false }, { h: 360, muxed: true, no: false }] });
    ok('a cut sound with a single-file copy of the same film puts that copy on the picture',
      s.ctx.scVideoVoiceNextUpload(55) === true && s.calls.apply.length === 1 && s.calls.apply[0][0] === 360 && s.calls.apply[0][1] === true,
      JSON.stringify(s.calls.apply));
    ok('...from the same second, and the footer says so',
      /0:55/.test(s.calls.foot.join(' ')) && /single-file copy/.test(s.calls.foot.join(' ')), s.calls.foot.join(' '));
    ok('...and the search is not walked', s.calls.next === 0);
    ok('...and once the whole single-file copy is the picture, there is nothing more to answer',
      s.ctx.scVideoVoiceNextUpload(55) === false && s.calls.apply.length === 1 && s.calls.next === 0);

    s = stage({ cands: [{ title: 'a' }, { title: 'b' }] });
    ok('with no single-file copy, the next upload of the song is tried', s.ctx.scVideoVoiceNextUpload(55) === true && s.calls.next === 1);
    ok('...and the footer names the second and what it is doing',
      /0:55/.test(s.calls.foot.join(' ')) && /next upload/.test(s.calls.foot.join(' ')), s.calls.foot.join(' '));
    ok('...and counts the step against the song', s.state.shortSteps === 1);
    ok('...and the song is not handed the sound on top of it', s.calls.apply.length === 0);

    s = stage({ cands: [{ title: 'a' }] });
    ok('a lone upload has nothing to try, so the fall-back stands', s.ctx.scVideoVoiceNextUpload(55) === false && s.calls.next === 0);
    s = stage({ cands: [{ title: 'a' }, { title: 'b' }], steps: 4 });
    ok('four uploads whose sound ran out is a verdict, not a walk for ever',
      s.ctx.scVideoVoiceNextUpload(55) === false && s.calls.next === 0);
    s = stage({ cands: [{ title: 'a' }, { title: 'b' }], shortFor: 'another-song', steps: 4 });
    ok('a new song starts its own count', s.ctx.scVideoVoiceNextUpload(55) === true && s.calls.next === 1);
    s = stage({ rung: { h: 360, muxed: true } });
    ok('a size that carries its own sound is not judged here', s.ctx.scVideoVoiceNextUpload(55) === false);
    s = stage({ rung: null });
    ok('no size at all is not judged either', s.ctx.scVideoVoiceNextUpload(55) === false);

    // The same next-upload road from the metadata verdict (85.7's scVideoVoiceCut).
    s = stage({ cands: [{ title: 'a' }, { title: 'b' }] });
    s.ctx.scVideoEl = (id) => (id === 'scVideoEl' ? { duration: 180, currentTime: 12 } : null);
    s.ctx.scVideoState.voiceCutSeen = 0;
    ok('a sound copy that says it is short also tries the next upload when there is no whole copy',
      s.ctx.scVideoVoiceCut({ duration: 57 }) === true && s.calls.next === 1, JSON.stringify(s.calls));
    ok('...and names the next upload on the footer', /next upload/.test(s.calls.foot.join(' ')), s.calls.foot.join(' '));

    // 85.7's contract is kept: with nothing else to try the song takes the sound.
    const calls857 = { fallBack: [] };
    const c857 = {
      console: console, Number: Number, Math: Math, String: String, Object: Object, Array: Array, isFinite: isFinite,
      SC_VQ_FULL_SHARE: 0.5,
      scVideoState: { audioMode: 'aux', coverOn: false, voiceCutSeen: 0, songKey: 'song-A', shortFor: 'song-A', shortSteps: 0, cands: [], rungs: [], last: { title: 'Song' } },
      scVideoEl: () => ({ duration: 180, currentTime: 12 }),
      scVideoFoot: () => {},
      scVideoApplyRung: () => true,
      scVideoAuxFallBack: (why) => calls857.fallBack.push(String(why || '')),
      scVideoNext: () => { throw new Error('no next for a lone upload'); },
    };
    vm.createContext(c857);
    vm.runInContext(['scVideoMMSS', 'scVideoWholeRung', 'scVideoVoiceCut'].map(grab).join('\n'), c857);
    ok('a lone cut sound still hands the sound to the song at once (85.7)',
      c857.scVideoVoiceCut({ duration: 57 }) === true && calls857.fallBack.length === 1);
  }

  // ===========================================================================
  console.log('\n2. A sound copy that will not play puts the whole single-file copy on the picture');
  // ===========================================================================
  {
    function fbStage(opts) {
      opts = opts || {};
      const calls = { apply: [], own: [], tick: 0, played: 0, paused: 0, foot: [] };
      const film = { muted: true, currentTime: 55, style: {} };
      const songEl = { currentTime: 0, play() { calls.played++; return Promise.resolve(); } };
      const state = { audioMode: opts.mode || 'aux', rung: opts.rung || { h: 1080, label: 'FULL HD', muxed: false }, posing: true };
      const ctx = {
        console: console, Number: Number, Math: Math, String: String, Object: Object, Array: Array,
        scVideoState: state,
        scVideoEl: (id) => (id === 'scVideoEl' ? film : null),
        scVideoAudioEl: () => songEl,
        scVideoWholeRung: () => opts.whole || null,
        scVideoApplyRung: (r, keep) => { calls.apply.push([r && r.h, !!keep]); return true; },
        scVideoFoot: (t) => calls.foot.push(String(t || '')),
        scVideoOwnSound: (on) => { calls.own.push(!!on); },
        scVideoAuxPause: () => { calls.paused++; },
        scVideoMuteOthers: () => {},
        scVideoTickStart: () => { calls.tick++; },
      };
      vm.createContext(ctx);
      vm.runInContext(grab('scVideoAuxFallBack'), ctx);
      return { ctx, calls, state, film };
    }
    let s = fbStage({ whole: { h: 360, label: '360p', muxed: true, no: false } });
    s.ctx.scVideoAuxFallBack('the sound ran out first');
    ok('a cut sound with a whole single-file copy plays that copy instead of handing over to the song',
      s.calls.apply.length === 1 && s.calls.apply[0][0] === 360 && s.calls.apply[0][1] === true, JSON.stringify(s.calls.apply));
    ok('...and the song is not started, and the picture is not muted over it',
      s.calls.played === 0 && s.state.audioMode === 'aux' && s.film.muted === true, s.state.audioMode + '/' + s.film.muted);
    ok('...and the footer says which copy plays the whole film',
      /single-file copy/.test(s.calls.foot.join(' ')), s.calls.foot.join(' '));

    s = fbStage({ whole: null });
    s.ctx.scVideoAuxFallBack('the sound ran out first');
    ok('with no whole copy the song still takes the sound under the picture (85.5)',
      s.state.audioMode === 'song' && s.calls.played === 1 && s.film.muted === true && s.calls.own.indexOf(false) !== -1);
    ok('...and the footer says the song runs under the picture', /song runs under the picture/.test(s.calls.foot.join(' ')));

    s = fbStage({ rung: { h: 360, label: '360p', muxed: true } });
    s.ctx.scVideoAuxFallBack('refused');
    ok('a one-stream size unmutes its own sound, as before',
      s.state.audioMode === 'video' && s.film.muted === false && s.calls.own.indexOf(true) !== -1);

    s = fbStage({ mode: 'video' });
    s.ctx.scVideoAuxFallBack('refused');
    ok('a fall-back outside aux mode does nothing', s.calls.apply.length === 0 && s.calls.played === 0);
  }

  // ===========================================================================
  console.log('\n3. A picture that stopped is not a picture that ended');
  // ===========================================================================
  {
    function stStage(opts) {
      opts = opts || {};
      const calls = { foot: [], stream: [], land: [], failed: 0 };
      const state = {
        open: true, bg: false, hold: false, scrubbing: false, coverOn: false,
        rung: opts.rung === undefined ? { h: 1080, label: 'FULL HD', muxed: false } : opts.rung,
        stallT: null, stallAt: 0, resumeAt: null, streamFor: opts.streamFor || null,
      };
      const ctx = {
        console: console, Number: Number, Math: Math, String: String, Object: Object, Array: Array,
        SC_VQ_STALL_MS: 12000,
        scVideoState: state,
        scVideoMMSS: (n) => Math.floor(n / 60) + ':' + ('0' + Math.floor(n % 60)).slice(-2),
        scVideoFoot: (t) => calls.foot.push(String(t || '')),
        scVideoStream: (r) => { calls.stream.push(r && r.h); return !!opts.streamOk; },
        scVideoLand: (why) => { calls.land.push(String(why || '')); return !!opts.landOk; },
        scVideoFailed: () => { calls.failed++; },
      };
      vm.createContext(ctx);
      vm.runInContext(constLine('SC_VQ_STALL_MS') + '\n' + ['scVideoMMSS', 'scVideoStallCheck'].map(grab).join('\n'), ctx);
      return { ctx, calls, state };
    }
    const film = (t, extra) => Object.assign({ src: 'https://v/x', paused: false, ended: false, currentTime: t, readyState: 2 }, extra || {});

    let s = stStage({ streamOk: true });
    ok('the first tick only starts the clock', s.ctx.scVideoStallCheck(film(55)) === false && s.state.stallT === 55 && s.state.stallAt === 0);
    ok('a picture on the same second a moment later is not acted on yet', s.ctx.scVideoStallCheck(film(55)) === false && s.state.stallAt > 0);
    s.state.stallAt = Date.now() - 13000;
    ok('after twelve seconds on the same second the app\'s own reader gets one try',
      s.ctx.scVideoStallCheck(film(55)) === true && s.calls.stream.length === 1 && s.calls.stream[0] === 1080,
      JSON.stringify(s.calls));
    ok('...and the footer names the size and the second it stopped at',
      /FULL HD/.test(s.calls.foot.join(' ')) && /0:55/.test(s.calls.foot.join(' ')), s.calls.foot.join(' '));
    ok('...and the film\'s second is kept to start the new copy there', s.state.resumeAt === 55);

    s = stStage({ streamOk: false, landOk: true });
    s.ctx.scVideoStallCheck(film(55));
    s.state.stallAt = Date.now() - 13000;
    ok('when the reader cannot take it, the size lands on one that plays the whole video',
      s.ctx.scVideoStallCheck(film(55)) === true && s.calls.stream.length === 1 && s.calls.land.length === 1 && s.calls.failed === 0,
      JSON.stringify(s.calls));
    ok('...and the landing is told why, and what to do if nothing answers',
      /stopped at 0:55/.test(s.calls.land[0]) && /whole film/.test(s.calls.land[0])
      && /Nothing smaller answered here either - pick a size from the list, or NEXT\./.test(grab('scVideoStallCheck')), s.calls.land[0]);

    s = stStage({ streamOk: false, landOk: false, streamFor: 'already' });
    s.ctx.scVideoStallCheck(film(55));
    s.state.stallAt = Date.now() - 13000;
    s.state.streamFor = s.state.rung;
    ok('a size the reader already tried is not read again, and the failure road takes over',
      s.ctx.scVideoStallCheck(film(55)) === true && s.calls.stream.length === 0 && s.calls.land.length === 1 && s.calls.failed === 1,
      JSON.stringify(s.calls));

    s = stStage({ streamOk: true });
    s.ctx.scVideoStallCheck(film(55));
    s.state.stallAt = Date.now() - 13000;
    ok('a picture that moved on is not a stall', s.ctx.scVideoStallCheck(film(56.2)) === false && s.calls.stream.length === 0);

    s = stStage({ streamOk: true });
    s.ctx.scVideoStallCheck(film(55));
    s.state.stallAt = Date.now() - 13000;
    ok('data in hand is not a stall either',
      s.ctx.scVideoStallCheck(film(55, { readyState: 3 })) === false && s.calls.stream.length === 0 && s.state.stallAt === 0);

    s = stStage({ streamOk: true });
    s.ctx.scVideoStallCheck(film(55, { paused: true }));
    ok('a paused picture is not a stop', s.ctx.scVideoStallCheck(film(55, { paused: true })) === false && s.calls.stream.length === 0);
    s = stStage({ streamOk: true });
    s.state.hold = true;
    s.ctx.scVideoStallCheck(film(55));
    ok('a picture the owner paused (hold) is not a stop', s.ctx.scVideoStallCheck(film(55)) === false && s.calls.stream.length === 0);

    s = stStage({ streamOk: true, rung: { h: 360, label: '360p', muxed: true } });
    s.ctx.scVideoStallCheck(film(55));
    s.state.stallAt = Date.now() - 13000;
    ok('a one-stream row is never judged by the stall check',
      s.ctx.scVideoStallCheck(film(55)) === false && s.calls.stream.length === 0 && s.calls.land.length === 0);

    s = stStage({ streamOk: true });
    s.ctx.scVideoStallCheck(film(55));
    s.state.stallAt = Date.now() - 13000;
    ok('a film that has really ended is left to the ended handler',
      s.ctx.scVideoStallCheck(film(55, { ended: true })) === false && s.calls.stream.length === 0);
  }

  // ===========================================================================
  console.log('\n4. The app\'s reader gives a size up when the site stops serving it mid-film');
  // ===========================================================================
  {
    const streamSrc = [
      constLine('SC_VQ_STREAM_AHEAD'), constLine('SC_VQ_STREAM_MAX_AHEAD'),
      grab('scVideoStreamOk'), grab('scVideoStreamDrop'), grab('scVideoStreamDown'), grab('scVideoStream')
    ].join('\n');
    function fakeMse() {
      const made = [];
      class MS {
        constructor() { this.listeners = {}; this.readyState = 'closed'; this.ended = false; made.push(this); }
        addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); }
        fire(k) { (this.listeners[k] || []).forEach((f) => f()); }
        addSourceBuffer(mime) {
          this.mime = mime;
          const sb = {
            updating: false, appended: [], listeners: {},
            buffered: { length: 0, end() { return 0; } },
            addEventListener(k, f) { (this.listeners[k] = this.listeners[k] || []).push(f); },
            removeEventListener(k, f) { this.listeners[k] = (this.listeners[k] || []).filter((x) => x !== f); },
            fire(k) { (this.listeners[k] || []).forEach((f) => f()); },
            appendBuffer(b) {
              this.appended.push(b.length);
              this.buffered.length = 1;
              setTimeout(() => this.fire('updateend'), 0);
            }
          };
          this.sb = sb;
          return sb;
        }
        endOfStream() { this.ended = true; this.readyState = 'ended'; }
      }
      MS.isTypeSupported = (m) => /mp4|webm/.test(String(m));
      return { MS, made };
    }
    function streamRun(opts) {
      const o = opts || {};
      const calls = { fetch: [], attach: [], foot: '', failed: [] };
      const mse = fakeMse();
      const state = { open: true, rung: o.rung || null, vidLen: 0, streamFor: null, streamUrl: '', streamBusy: false };
      const sb = {
        console, Number, Math, String, Object, Array, Promise, isFinite, setTimeout, clearTimeout,
        scVideoState: state,
        MediaSource: mse.MS,
        URL: { createObjectURL() { return 'blob:appstream'; }, revokeObjectURL() {} },
        scVideoEl() { return { currentTime: 0 }; },
        scVideoAttach() { state.rung = state.rung || o.rung; },
        scVideoFoot(t) { calls.foot = String(t || ''); },
        scVideoFailed(dead) { calls.failed.push(dead); },
        scFetchRange(url, start, end) {
          calls.fetch.push([start, end]);
          if (calls.fetch.length > 1) return Promise.resolve({ bytes: null, partial: false, total: 0, status: 403 });
          const len = o.size ? Math.min(1048576, o.size - start) : 1048576;
          return Promise.resolve({ bytes: new Uint8Array(len), partial: true, status: 206 });
        }
      };
      const U = run(streamSrc, sb, ['scVideoStream'], 'video-stream-953.js');
      return { U, state, calls, mse };
    }
    async function fireOpen(r) { for (let i = 0; i < 30; i++) await settle(2); }

    const row = { h: 1080, label: 'FULL HD', codec: 'H.264', url: 'https://rr.googlevideo.com/x?itag=137',
                  mime: 'video/mp4; codecs="avc1.640028"', size: 4 * 1048576, muxed: false };
    let r = streamRun({ rung: row, size: row.size });
    r.U.scVideoStream(row);
    r.mse.made[0].readyState = 'open';
    r.mse.made[0].fire('sourceopen');
    await fireOpen(r);
    ok('a range refused mid-film is the size failing, not the film ending',
      r.calls.failed.length === 1 && r.calls.failed[0] === true, JSON.stringify(r.calls.failed));
    ok('...the buffer is not closed as though the film had ended there', r.mse.made[0].ended === false);
    ok('...and the footer says where the reader stopped and how big the row claimed to be',
      /stopped at 1 MB of 4 MB/.test(r.calls.foot), r.calls.foot);

    const unknown = Object.assign({}, row, { size: 0 });
    r = streamRun({ rung: unknown, size: 0 });
    r.U.scVideoStream(unknown);
    r.mse.made[0].readyState = 'open';
    r.mse.made[0].fire('sourceopen');
    await fireOpen(r);
    ok('a row with no length known still closes its own buffer at the end, as before',
      r.mse.made[0].ended === true && r.calls.failed.length === 0, JSON.stringify(r.calls.failed));
  }

  // ===========================================================================
  console.log('\n5. The wiring and the release itself');
  // ===========================================================================
  {
    const ended = page.slice(page.indexOf("aux.addEventListener('ended'"), page.indexOf("aux.addEventListener('ended'") + 1400);
    ok('the sound\'s own end asks the whole film or the next upload before the song takes over',
      /if\(scVideoVoiceNextUpload\(at\)\) return;[\s\S]{0,200}scVideoAuxFallBack\('the sound ran out first'\)/.test(ended), ended.slice(0, 600));
    ok('...and still spares a film that really ended and a picture at its own end',
      /if\(pv && pv\.ended\) return;/.test(ended) && /at >= film - 0\.6\) return;/.test(ended));
    ok('the tick asks whether the picture stopped', /if\(typeof scVideoStallCheck === 'function' && scVideoStallCheck\(v\)\)\{ scVideoClock\(\); return; \}/.test(grab('scVideoSync')));
    ok('a new source starts its own progress', /scVideoState\.stallT = null;/.test(grab('scVideoAttach')) && /scVideoState\.stallAt = 0;/.test(grab('scVideoAttach')));
    ok('the stall window is twelve seconds', page.includes('var SC_VQ_STALL_MS = 12000;'));
    ok('the state carries the last second and when it was seen', page.includes('stallT: null, stallAt: 0'));

    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');

    const { atLeast } = require('./version.cjs');
    const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    // 95.4: this gate pins the 95.3.0 release facts; the page has moved on to 95.4.0, so the
    // release itself is "95.3.0 or later" and its shell cache name is still the one it shipped.
    ok('the page is 95.3.0 or later', atLeast(vPage, '95.3.0'), vPage);
    ok('the version is at least 95.0.0', atLeast(vPage, '95.0.0'), vPage);
    ok('the shell cache carries the 95.3.0 name or a later one', sw.includes('sidecut-shell-v95.3.0') || /sidecut-shell-v95\.(?:[4-9]|[1-9][0-9])/.test(sw));
    const noteMark = "{ version: '95.3.0', date: 'December 28, 2026'";
    ok('the release carries visible patch notes at the head',
      page.indexOf(noteMark) !== -1 && page.indexOf(noteMark) < page.indexOf("{ version: '95.2.0', date: 'December 28, 2026'"));
    const clStart = page.indexOf('const CHANGELOG = [');
    const clOne = clStart >= 0 ? page.indexOf(noteMark, clStart) : -1;
    const clNext = clOne >= 0 ? page.indexOf('{ version:', clOne + 1) : -1;
    const entry = (clOne >= 0 && clNext > clOne) ? page.slice(clOne, clNext) : '';
    ok('the notes have items and name no private song or artist',
      entry.indexOf('items: [') !== -1 && !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(entry));
    ok('the notes say nothing a filtered channel hides',
      !/(streaming|streams?\b|from the source|pinned artist|downloader|converter|convert\b|\bdownload|youtube to mp3|to mp3)/i.test(entry),
      (entry.match(/(streaming|streams?\b|from the source|pinned artist|downloader|converter|convert\b|\bdownload|youtube to mp3|to mp3)/i) || [])[0]);
    ok('PATCH_NOTES.md carries 95.3.0', notesMd.includes('## 95.3.0'));
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
})().catch(function (e) { console.error(e); process.exitCode = 1; });
