// 85.9.5 harness - the words the databases do not have, written for the whole library.
//
// The owner: "also the ai should auto do the lyrics if lyrics aren't found and it should
// do it to all songs".
//
// 85.9.2 could write a song's words from its own recording, but only from the lyrics sheet
// and only after that sheet had been opened and said "No lyrics found". `scLyricsAiRun` is
// the pass that does it by itself: it runs right behind the database re-check on every
// launch and hands the songs the databases could not answer for - five per launch, oldest
// first - to the same ask the sheet uses.
//
// The shipped functions are cut out of index.html and RUN in a vm against a fake library, a
// fake model and a fake sidecar. Looked at? No - no phone, no Gemini call. What is proven is
// which songs are picked, what is written, what is stamped, and that a real lyric is never
// pre-empted - not how well the model transcribes a particular song.
//
//   node dev/check-8595.cjs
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
const grabAsync = (n) => sliceFn('async function ' + n + '(');

const VARS_START = '  var SC_LYRICS_AI_MAX = 5;';
const VARS_END = '  async function scLyricsAiRun(';
const VARS = page.slice(page.indexOf(VARS_START), page.indexOf(VARS_END));
// The database pass's own window, read from the page: the recording pass asks about a song
// only while that stamp is fresh, which is how it stays behind the databases.
const RECHECK = (page.match(/var SC_LYRICS_RECHECK_MS = ([^;]+);/) || [])[1];
if (!RECHECK) throw new Error('SC_LYRICS_RECHECK_MS is missing');

const NOW = 1796000000000; // a fixed "now" for the stamps below
const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;

function track(o) {
  return Object.assign({
    id: 'a', name: 'Song A', artist: 'Artist A', duration: 100,
    file: { size: 10, type: 'audio/mpeg' },
    lyricsCheckedAt: NOW - 2 * MIN
  }, o);
}

const GOOD = '[00:05.00]first line here\n[00:12.00]second line sung\n[00:20.00]a third line\n[00:31.00]the last line of the song';

function makeRun(o) {
  o = o || {};
  const box = { requests: [], toasts: [], persisted: [], sidecar: [], metas: [], notif: 0 };
  const ctx = {
    console: console,
    _aiGeminiKey: (o.key === undefined) ? 'KEY' : o.key,
    navigator: { onLine: (o.online === undefined) ? true : o.online },
    document: { visibilityState: o.hidden ? 'hidden' : 'visible' },
    window: {},
    Promise: Promise,
    Date: Date,
    Math: Math, JSON: JSON, Object: Object, Array: Array, String: String, Number: Number, isFinite: isFinite,
    scLyricsGenBusy: !!o.genBusy,
    scWordTrackId: function () { return o.wordId || null; },
    allTracks: o.tracks || [],
    scWordTimes: {},
    // No sleeping in a gate: the pass's own pause between songs runs at once.
    setTimeout: function (fn) { if (typeof fn === 'function') fn(); return 0; },
    toast: function (m, ms, opt) { box.toasts.push({ m: String(m), opt: opt }); },
    refreshEnrichNotif: function () { box.notif++; },
    scSidecarSet: function (id, patch) { box.sidecar.push({ id: id, patch: patch }); },
    scLyricsPersist: function (t) { box.persisted.push(String(t.id)); },
    dbPut: function (store, row) { box.metas.push(row); },
    // The ask is 85.9.2's, proved there; here it answers (or refuses) on demand.
    scLyricsRequestWords: async function (t) {
      box.requests.push(String(t.id));
      if (o.fail && o.fail[String(t.id)]) return null;
      return (o.text === undefined) ? GOOD : o.text;
    }
  };
  vm.createContext(ctx);
  vm.runInContext('var SC_LYRICS_RECHECK_MS = ' + RECHECK + ';\n' + VARS + '\n' + grab('scLyricsAdoptGenerated'), ctx);
  vm.runInContext(grabAsync('scLyricsAiRun') + '\n;globalThis.__run = scLyricsAiRun;', ctx);
  return { ctx: ctx, box: box, run: () => ctx.__run() };
}

async function main() {
  console.log('1. It only runs when it can actually run');
  {
    const noKey = makeRun({ key: '', tracks: [track({})] });
    ok('with no key there is no pass at all', (await noKey.run()) === 0 && noKey.box.requests.length === 0);
    const off = makeRun({ online: false, tracks: [track({})] });
    ok('offline it does nothing', (await off.run()) === 0 && off.box.requests.length === 0);
    const hid = makeRun({ hidden: true, tracks: [track({})] });
    ok('in the background it does nothing', (await hid.run()) === 0 && hid.box.requests.length === 0);
    const busy = makeRun({ genBusy: true, tracks: [track({})] });
    ok('while the sheet is listening it waits its turn', (await busy.run()) === 0 && busy.box.requests.length === 0);
    ok('the cap is a handful, not the library', /var SC_LYRICS_AI_MAX = 5;/.test(VARS), VARS.split('\n')[0]);
  }

  console.log('\n2. The songs the databases could not answer for');
  {
    const now = Date.now();
    const h = makeRun({
      tracks: [
        track({ id: 'fresh', lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'has', lyrics: '[00:01.00]already there', lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'typed', notes: 'my own words', lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'off', lyricsOff: true, lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'nofile', file: null, lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'stale', lyricsCheckedAt: now - 30 * HOUR }),
        track({ id: 'untitled', name: 'Untitled', lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'recentTry', lyricsAiTriedAt: now - 2 * 24 * HOUR, lyricsCheckedAt: now - 2 * MIN }),
        track({ id: 'oldTry', lyricsAiTriedAt: now - 8 * 24 * HOUR, lyricsCheckedAt: now - 2 * MIN })
      ]
    });
    const wrote = await h.run();
    ok('it writes what it can', wrote === 2, wrote);
    ok('...and only for the songs it may touch', h.box.requests.sort().join(',') === 'fresh,oldTry', h.box.requests.join(','));
    ok('a song that already has lyrics is never re-asked', h.box.requests.indexOf('has') < 0);
    ok('hand-typed words are never touched', h.box.requests.indexOf('typed') < 0);
    ok('a song with lyrics switched off is left alone', h.box.requests.indexOf('off') < 0);
    ok('a song with no audio on the phone is skipped, not stamped', h.box.requests.indexOf('nofile') < 0 &&
      !h.box.sidecar.some((s) => s.id === 'nofile'));
    ok('a song the databases have not been asked about yet waits for them', h.box.requests.indexOf('stale') < 0);
    ok('an unnamed song is not written', h.box.requests.indexOf('untitled') < 0);
    ok('a song the model failed on this week is not uploaded again', h.box.requests.indexOf('recentTry') < 0);
    ok('...but a song it failed on last week is tried again', h.box.requests.indexOf('oldTry') >= 0);
  }

  console.log('\n3. What it writes is what the sheet would have written');
  {
    const now = Date.now();
    const t = track({ id: 'w1', lyricsCheckedAt: now - 5 * MIN });
    const h = makeRun({ tracks: [t] });
    ok('the pass reports one song written', (await h.run()) === 1);
    ok('the words are on the song', /first line here/.test(String(t.lyrics)), t.lyrics);
    ok('...timed, as the sheet saves them', String(t.lyrics).indexOf('[00:05.00]first line here') === 0);
    ok('...marked timed', t.lyricsSynced === true);
    ok('...marked as written from the recording', t.lyricsGenerated === true);
    ok('...and stamped as asked', typeof t.lyricsCheckedAt === 'number' && t.lyricsCheckedAt > now - MIN);
    ok('the song is saved through the lyrics helper', h.box.persisted.join(',') === 'w1', h.box.persisted.join(','));
    ok('the word timing measured against nothing is cleared under the song id',
      h.box.metas.some((r) => r.key === 'lyricWords_w1' && r.value === null));
    ok('the owner is told, with the song named', h.box.toasts.some((x) => /written from the recording for 1 song/i.test(x.m)), JSON.stringify(h.box.toasts));
    ok('...and the notification dot is refreshed', h.box.notif === 1);
    const src = grabAsync('scLyricsAiRun');
    ok('nothing jumps onto the screen: no sheet is drawn', !/showLyrics\(/.test(src));
    ok('...and no half-written sheet is left on the page', !/currentLyricsText\s*=/.test(src));
    ok('it reuses the sheet\'s own ask and its own write', /scLyricsRequestWords\(/.test(src) && /scLyricsAdoptGenerated\(/.test(src));
  }

  console.log('\n4. A song it cannot read costs one request, not one per launch');
  {
    const now = Date.now();
    const t = track({ id: 'bad', lyricsCheckedAt: now - 5 * MIN });
    const h = makeRun({ tracks: [t], fail: { bad: true } });
    ok('nothing is written', (await h.run()) === 0 && !t.lyrics);
    ok('...nothing is saved', h.box.persisted.length === 0);
    ok('...and the song is stamped as tried', typeof t.lyricsAiTriedAt === 'number' && t.lyricsAiTriedAt > now - MIN);
    const stamp = h.box.sidecar.filter((s) => s.id === 'bad')[0];
    ok('the stamp goes in the sidecar, not another rewrite of the audio', !!stamp &&
      typeof stamp.patch.lyricsAiTriedAt === 'number');
    const again = makeRun({ tracks: [t] });
    ok('a later launch this week leaves it alone', (await again.run()) === 0 && again.box.requests.length === 0,
      again.box.requests.join(','));
  }

  console.log('\n5. A few at a time, oldest first, once a session');
  {
    const now = Date.now();
    const many = [];
    for (let i = 0; i < 8; i++) {
      many.push(track({ id: 's' + i, name: 'Song ' + i, lyricsCheckedAt: now - (i + 1) * MIN }));
    }
    const h = makeRun({ tracks: many });
    ok('five songs go in one pass, not eight', (await h.run()) === 5, h.box.requests.length);
    ok('...and they are the ones that have been waiting longest',
      h.box.requests.join(',') === 's7,s6,s5,s4,s3', h.box.requests.join(','));
    const again = await h.run();
    ok('a second pass takes the next songs, never the same ones again',
      again === 3 && h.box.requests.join(',') === 's7,s6,s5,s4,s3,s2,s1,s0', h.box.requests.join(','));
  }

  console.log('\n6. The wiring: it runs by itself, behind the databases');
  {
    const boot = page.slice(page.indexOf("if(loaded) setTimeout(async () => {"), page.indexOf("}, 20000);"));
    ok('the database re-check runs first', /await scLyricsRecheckRun\(\)/.test(boot) &&
      boot.indexOf('await scLyricsRecheckRun()') < boot.indexOf('await scLyricsAiRun()'));
    ok('...and the recording pass straight after it', /await scLyricsAiRun\(\)/.test(boot));
    const imports = page.split('await scLyricsRecheckRun(); }catch(e){}').length - 1;
    ok('a fresh import runs both passes too', imports >= 2, imports);
    const side = (page.match(/var SC_SIDECAR_FIELDS = \[([^\]]*)\];/) || [])[1] || '';
    ok('the week-long stamp survives a restart', side.indexOf("'lyricsAiTriedAt'") >= 0, side);
    ok('...through the sidecar the play counts already use', /function scSidecarSet\(/.test(page));
    ok('the pass is exposed for the gates and the assistant', page.includes('window.__scLyricsAiRun = scLyricsAiRun;'));
  }

  console.log('\n7. The release itself');
  {
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
    const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    const { atLeast } = require('./version.cjs');
    // 90.0 - built under the working label 85.9.5, never published under it: it ships in 90.0
  // with December's recap, so the release facts name that number (85.4's precedent).
  ok('the page is on 90.0 or newer', atLeast(vPage, '90.0'), vPage);
    ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
    ok('the notes carry the 90.0 entry', page.includes("version: '90.0'"));
    ok('the new entry is above 85.9.3', page.indexOf("version: '90.0'") < page.indexOf("version: '85.9.3'"));
    const entry = page.slice(page.indexOf("version: '90.0'"), page.indexOf("version: '85.9.3'"));
    ok('the new entry avoids the words the Play channel filters',
      !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|to mp3|get song\b|spotisaver|spotmate|spotidown|spoticatch|ytmp3|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source|\bdownload)/i.test(entry),
      (entry.match(/(downloader|downloading|converter|converts|converting|conversion|convert\b|streams?\b|from the source|\bdownload)/i) || [])[0]);
    const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
    ok('the entry carries the things it describes', items >= 4, items);
    ok('and names the recording and the whole library', /recording/i.test(entry) && /library/i.test(entry));
    ok('the version is two parts or one digit after the second (the numbering rule)',
      /^\d+\.\d+(\.\d)?$/.test(String(vPage)), vPage);

    if (fs.existsSync(path.join(ROOT, 'ota', 'updates.json'))) {
      const { execFileSync } = require('child_process');
      const zipped = (dir) => execFileSync('unzip', ['-p', path.join(ROOT, dir, 'update.zip'), 'index.html'],
        { maxBuffer: 40 * 1024 * 1024 }).toString();
      for (const dir of ['ota', 'ota-play']) {
        const j = JSON.parse(fs.readFileSync(path.join(ROOT, dir, 'updates.json'), 'utf8'));
        ok('the ' + dir + ' manifest carries this version', String(j.version) === String(vPage), j.version + ' vs ' + vPage);
        ok('and the page inside ' + dir + ' does too',
          zipped(dir).includes("const APP_VERSION = '" + vPage + "';"), dir);
      }
    }
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
