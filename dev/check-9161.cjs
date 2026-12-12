// 91.6.1 gate - THE CAR SHOWS THE SONG, THE ARTIST AND THE COVER.
//
// The owner: "it should also show the the song name and artist name and track or album cover
// on my car v91.6.1".
//
// WHAT WAS MISSING. A car screen (and a headset with a display) reads the title, the artist,
// the album, the length and the picture from the one media session Android calls ACTIVE. The
// app owns a session of its own - SideCutKeys, the one 83.4.0 gave the earbuds so a press
// always had a door - and that session declared play, pause, next and previous and was never
// told what the song is. A car bound to it had an empty line and no cover while the phone's
// own notification was right.
//
// THE FIX. The page hands that session the song through SideCutKeys.meta(...): the name, the
// artist, the album, the length in seconds and the cover as a data: URL. The words go first
// and the picture follows. The native half decodes the cover once, bounded to 512 px, and
// keeps it, so a session Android rebuilds is told again. An APK older than this release has
// no `meta` method and the page skips the call.
//
// The two page functions are cut out of the page by name and brace and DRIVEN against a fake
// bridge; the native template is read where it sits.
//
//   node dev/check-9161.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const java = fs.readFileSync(path.join(ROOT, 'dev', 'sidecut-keys.java.txt'), 'utf8');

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

// A page-side sandbox with the bridge the installed app exposes, and a FileReader that
// answers at once so the cover path can be driven without a browser.
function makePage(opts) {
  const o = opts || {};
  const calls = [];
  const readers = [];
  const ctx = {
    console: console, Math: Math, String: String, Number: Number, JSON: JSON,
    Promise: Promise, Object: Object,
    setTimeout: setTimeout,
    window: o.bridge === null ? {} : {
      SideCutKeys: o.bridge === 'legacy' ? { state() {} } : { meta(json) { calls.push(JSON.parse(json)); } }
    },
    FileReader: function () {
      const self = this;
      readers.push(self);
      self.readAsDataURL = function (blob) {
        const fr = self;
        setTimeout(function () {
          fr.result = 'data:' + ((blob && blob.type) || 'image/jpeg') + ';base64,'
            + (blob && blob.art ? blob.art : 'QkJC');
          if (fr.onload) fr.onload();
        }, 0);
      };
    },
    fetch: function (url) {
      return Promise.resolve({ ok: true, blob: function () { return Promise.resolve({ art: 'REMOTE' }); } });
    }
  };
  vm.createContext(ctx);
  vm.runInContext([
    grab('scKeyMetaSend'), grab('scKeyMetaPush'),
    ';globalThis.__send = scKeyMetaSend; globalThis.__push = scKeyMetaPush;'
  ].join('\n'), ctx);
  return { ctx, calls, readers };
}
const wait = () => new Promise((r) => setTimeout(r, 10));

(async function main() {

  console.log('1. The page hands the session the whole song');
  {
    const p = makePage();
    const t = { name: 'Locket', artist: 'BK Dhaliwal', album: 'Locket', duration: 208, _artDataUrl: 'data:image/jpeg;base64,AAAA' };
    const sent = p.ctx.__push(t);
    ok('a song is pushed to the app\'s own session', sent === true && p.calls.length === 2, p.calls.length);
    const words = p.calls[0];
    ok('the name goes out', words.title === 'Locket', words.title);
    ok('the artist goes out', words.artist === 'BK Dhaliwal', words.artist);
    ok('the album goes out', words.album === 'Locket', words.album);
    ok('the length goes out in seconds', words.dur === 208, words.dur);
    ok('the words go first, without waiting for the picture', words.art === '', words.art);
    ok('...and the cover follows in the same push', p.calls[1].art === 'data:image/jpeg;base64,AAAA', p.calls[1].art);

    const bare = makePage();
    bare.ctx.__push({ name: 'Untitled', artist: '', duration: 100 });
    ok('a song with no album still names one instead of an empty line', bare.calls[0].album === 'SideCut', bare.calls[0].album);
    ok('...and no cover means no picture, not a stranger\'s', bare.calls.length === 1 && bare.calls[0].art === '');

    const lib = makePage();
    lib.ctx.__push({ id: 'a', file: 'a.mp3', name: 'Kabootri', artist: 'Pritam', duration: 195 });
    ok('a library row is named from its name field', lib.calls[0].title === 'Kabootri', lib.calls[0].title);

    const src = makePage();
    src.ctx.__push({ title: 'GTA 7', artist: 'Someone', dur: 240, stream: true });
    ok('a streamed song is read from title, its own length from dur',
      src.calls[0].title === 'GTA 7' && src.calls[0].dur === 240, JSON.stringify(src.calls[0]));
  }

  console.log('2. The cover is read where the page keeps it');
  {
    const blob = makePage();
    const song = { name: 'Sunroof', artist: 'Nicky Youre', artBlob: { type: 'image/png', art: 'BLOBBYTES' } };
    blob.song = song;
    blob.ctx.__push(song);
    await wait();
    ok('a cover held as a blob is read and sent as a data: URL',
      blob.calls.length === 2 && /^data:image\/png;base64,BLOBBYTES$/.test(blob.calls[1].art), blob.calls.map((c) => c.art));
    ok('...and it is kept on the song for the next push',
      /^data:image\/png;base64,BLOBBYTES$/.test(String(blob.song._artDataUrl || '')), blob.song._artDataUrl && 'kept');

    const remote = makePage();
    remote.ctx.__push({ name: 'Unforgettable', artist: 'Arijit Singh', artUrl: 'https://example.com/art.jpg' });
    await wait();
    ok('a remote cover is fetched and sent as a data: URL',
      remote.calls.length === 2 && /^data:image\/jpeg;base64,REMOTE$/.test(remote.calls[1].art), remote.calls.map((c) => c.art));
  }

  console.log('3. An older app is not broken by the newer page');
  {
    const legacy = makePage({ bridge: 'legacy' });
    let threw = false, res = null;
    try { res = legacy.ctx.__push({ name: 'Locket', artist: 'BK Dhaliwal' }); } catch (e) { threw = true; }
    ok('a build with no meta method is skipped, not called', res === false && !threw);
    const none = makePage({ bridge: null });
    ok('a page with no bridge at all is skipped too', none.ctx.__push({ name: 'x' }) === false);
    ok('...and no payload is built for it', none.calls.length === 0);
    const meta = grab('mediaSetMetadata');
    const head = meta.slice(0, 140);
    ok('the push is the first thing a metadata change does', /scKeyMetaPush\(t\)/.test(head), head.slice(0, 90));
    ok('the guard asks for the method, not just the object', /typeof K\.meta !== 'function'/.test(grab('scKeyMetaSend')));
  }

  console.log('4. The app\'s own session is told the song (dev/sidecut-keys.java.txt)');
  {
    ok('the bridge the page writes to takes a song', /@JavascriptInterface\s*\n\s*public void meta\(String json\)/.test(java));
    ok('...and hands it to the session', /SideCutKeys\.meta\(json\)/.test(java));
    ok('the session publishes a title', /METADATA_KEY_TITLE/.test(java));
    ok('...an artist', /METADATA_KEY_ARTIST/.test(java));
    ok('...an album', /METADATA_KEY_ALBUM\b/.test(java));
    ok('...and a length, in milliseconds', /METADATA_KEY_DURATION/.test(java) && /metaDurMs/.test(java));
    ok('the cover goes on both keys a screen and a shade read',
      /METADATA_KEY_ART\b/.test(java) && /METADATA_KEY_ALBUM_ART\b/.test(java));
    ok('...with setMetadata on the session', /s\.setMetadata\(b\.build\(\)\)/.test(java));
    ok('a cover is decoded from the data: URL the page sends', /Base64\.decode/.test(java));
    ok('...and the decode is bounded by size', /ART_MAX_CHARS/.test(java) && /inJustDecodeBounds/.test(java));
    ok('...and sampled down, so a big cover cannot hurt the car', /inSampleSize/.test(java) && /ART_SIDE/.test(java));
    ok('a rebuilt session is told the song again', /if \(metaTitle\.length\(\) > 0\) apply\(\);/.test(java));
    ok('the keys still work: one mapping, six commands', /return "toggle";/.test(java) && /return "stop";/.test(java)
      && /return "next";/.test(java) && /return "prev";/.test(java) && /return "play";/.test(java) && /return "pause";/.test(java));
    ok('the session is still kept active', /s\.setActive\(true\)/.test(java));
    let depth = 0, balanced = true;
    for (const c of java) { if (c === '{') depth++; else if (c === '}') { depth--; if (depth < 0) balanced = false; } }
    ok('the class still balances', balanced && depth === 0, depth);
  }

  console.log('5. Release facts');
  {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    ok('the page is 91.6.1', page.includes("const APP_VERSION = '91.6.1';"));
    ok('the shell cache is 91.6.1', /sidecut-shell-v91\.6\.1/.test(sw));
    const newer = page.indexOf("version: '91.6.1'");
    const older = page.indexOf("version: '91.6'");
    ok('the notes carry a 91.6.1 entry above 91.6', newer > 0 && older > newer, newer + ' / ' + older);
    ok('that entry says the car shows the song', /car shows the song, the artist and the cover/i.test(page));
    ok('the version is plain numbers, an inner step of 91.6',
      /const APP_VERSION = '91\.6\.1';/.test(page));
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
      ok(label + ' reads 91.6.1', v === '91.6.1', v);
    });
  }

  console.log('\n' + pass + ' assertions, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
