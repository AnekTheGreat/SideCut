// 85.9.2 harness - the words a database does not have, and the letter on the voice.
//
// The owner: "SideCut should be able to generate accurate lyrics for songs that don't
// have lyrics fetchable and it should [do] the lyrics letter by letter very accurately".
//
// Two halves, one release:
//
//   * THE RECORDING IS A LYRIC SOURCE. A song no database carries had exactly one way
//     forward - typing the words in by hand. `scGenerateLyricsFromAudio` hands the model
//     the recording the app already decodes for timing and asks it for the words too:
//     one line per sung phrase, in the language actually sung, each line stamped, with
//     nothing invented for an instrumental. The answer is filtered by the guards the
//     timing ask already has (no even split, a sane length, every stamp snapped onto a
//     real rise) plus two of its own (a chorus is not the song; the song must not have
//     changed while it was listening), and it is marked `lyricsGenerated`.
//   * LETTER-BY-LEGHTTER FOLLOWS THE WORD, NOT THE GAP. The sweep of a word's letters ran
//     from its own start to the NEXT word's start - or a fixed 0.45 s on the last word -
//     so a short word after a pause crawled and a held last word was over in half a
//     second. `scWordSungTo` ends the sweep where the word's own singing ends.
//
// `scGenerateLyricsFromAudio` is cut out of index.html and RUN in a vm with a fake
// Gemini endpoint; `scWordSungTo` and `scLetterWeight` are driven directly.
// Looked at? No - no phone, nothing listened to. What is proven is what is asked, what
// is refused, what is written and how long a word's sweep lasts - not that Gemini hears
// a particular Punjabi line correctly.
//
//   node dev/check-8592.cjs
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
function count(hay, needle) {
  return String(hay).split(String(needle)).length - 1;
}
function sliceFn(startKey, name) {
  const start = page.indexOf(startKey);
  if (start < 0) throw new Error('missing ' + startKey);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + startKey.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + name);
}
const grab = (n) => sliceFn('function ' + n + '(', n);
const grabAsync = (n) => sliceFn('async function ' + n + '(', n);

// The shipped sheet's own tag pattern, so parse/format are the real ones.
function tagSrc() {
  const m = page.match(/var SC_LRC_TAG_SRC = ('(?:[^'\\]|\\.)*');/);
  if (!m) throw new Error('SC_LRC_TAG_SRC is missing');
  return 'var SC_LRC_TAG_SRC = ' + m[1] + ';';
}

const DEFAULT_GEN = [
  '[00:05.00]first line here',
  '[00:12.00]second line sung',
  '[00:20.00]a third line',
  '[00:31.00]the chorus comes back',
  '[00:45.00]and a longer line follows it',
  '[00:58.00]the last line of the song'
].join('\n');

// An envelope with a rise every ten frames (0.2 s apart at the shipped 0.02 hop), which
// is enough for the real scSnapRowsToOnsets to have something to snap onto.
function env(n) {
  const a = new Array(n);
  for (let i = 0; i < n; i++) a[i] = (i % 10 === 0) ? 1 : 0.1;
  return a;
}
function FakeAudio() { this.duration = 100; }
FakeAudio.prototype.decodeAudioData = function () { return Promise.resolve({ duration: 100 }); };
FakeAudio.prototype.close = function () {};

function makeGen(o) {
  o = o || {};
  const song = { id: 'g1', name: 'Test Song', artist: 'Test Artist', duration: 100, file: { size: 10, type: 'audio/mpeg' } };
  const box = { requests: [], toasts: [], shown: [], persisted: 0, meta: [], snapCalls: 0, fetched: false };
  const genText = (o.gen === undefined) ? DEFAULT_GEN : o.gen;
  const ctx = {
    console: console,
    _aiGeminiKey: (o.key === undefined) ? 'KEY' : o.key,
    allTracks: [song], queue: ['g1'], queueIndex: 0, lyricsCurrentTrack: 'g1',
    currentLyricsText: '', currentLyricsSynced: false,
    scLyricsGenBusy: false, scLyricsGenTried: {},
    scWordTimes: {},
    SC_ONSET_HOP: 0.02,
    Uint8Array: Uint8Array, Math: Math, JSON: JSON, String: String, Number: Number,
    Array: Array, Object: Object, RegExp: RegExp, isFinite: isFinite, parseInt: parseInt,
    $: function (id) {
      if (id !== 'lyricsGenBtn') return null;
      if (!ctx.__btn) ctx.__btn = { disabled: false, textContent: '' };
      return ctx.__btn;
    },
    window: { AudioContext: FakeAudio, __scGeminiModel: function () { return 'gemini-test'; } },
    scLyricSong: function () { return o.swapId && box.fetched ? Object.assign({}, song, { id: o.swapId }) : song; },
    scLyricAudioSource: async function () { return { id: 'g1', blob: song.file, duration: 100, song: song }; },
    blobToArrayBufferFallbackCrop: async function () { return new ArrayBuffer(8); },
    scBytesToBase64: function () { return 'AAA'; },
    scOnsetEnvelope: function () { return env(5000); },
    scFindQuietGaps: function () { return o.gaps || []; },
    scPullRowsClearOfGaps: function (rows) { return rows; },
    scWordTrackId: function () { return null; },
    dbPut: function (t, row) { box.meta.push(row); },
    scLyricsPersist: function () { box.persisted++; },
    showLyrics: function (t, s) { box.shown.push({ text: t, synced: s }); },
    toast: function (m) { box.toasts.push(String(m)); },
    fetch: async function (url, init) {
      box.fetched = true;
      box.requests.push({ url: url, parts: JSON.parse(init.body).contents[0].parts });
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: (typeof genText === 'function' ? genText() : genText) }] } }] };
        }
      };
    }
  };
  vm.createContext(ctx);
  vm.runInContext(tagSrc(), ctx);
  vm.runInContext([
    grab('scLrcTagRe'), grab('scParseLrcLines'), grab('scFormatLrcRows'),
    grab('scRowsLookSane'), grab('scLyricsLookEvenlySpaced'), grab('scSnapRowsToOnsets')
  ].join('\n'), ctx);
  // Count the snap without changing it: the shipped one is the one under test.
  const realSnap = ctx.scSnapRowsToOnsets;
  ctx.scSnapRowsToOnsets = function () { box.snapCalls++; return realSnap.apply(null, arguments); };
  // 85.9.5 - the ask itself moved into `scLyricsRequestWords` (the library pass calls the
  // same one), and writing the answer onto a song into `scLyricsAdoptGenerated`. Every
  // assertion below is unchanged: the request, its prompt, its guards and what is written
  // are still observed through the shipped functions, only now through the two new names.
  vm.runInContext([
    grabAsync('scLyricsRequestWords'),
    grab('scLyricsAdoptGenerated'),
    grabAsync('scGenerateLyricsFromAudio')
  ].join('\n') + '\n;globalThis.__gen = scGenerateLyricsFromAudio;', ctx);
  return { ctx: ctx, box: box, song: song, run: (force, silent) => ctx.__gen(silent === undefined ? true : silent, force) };
}

async function main() {
  console.log('1. The recording is asked for the words themselves');
  {
    const h = makeGen();
    const done = await h.run(true);
    ok('the ask runs', done === true);
    ok('one request went out', h.box.requests.length === 1, h.box.requests.length);
    const req = h.box.requests[0];
    ok('to the model the app already uses, with the key it already holds',
      /generativelanguage\.googleapis\.com/.test(req.url) && /gemini-test/.test(req.url) && /key=KEY$/.test(req.url), req.url);
    const prompt = (req.parts[0] && req.parts[0].text) || '';
    ok('the recording goes up as inline audio, not text',
      !!(req.parts[1] && req.parts[1].inline_data && req.parts[1].inline_data.data === 'AAA'));
    ok('...with its real type', req.parts[1] && req.parts[1].inline_data.mime_type === 'audio/mpeg',
      req.parts[1] && req.parts[1].inline_data.mime_type);
    ok('the prompt asks for a transcription of what is sung', /transcription/i.test(prompt) && /actually sung/i.test(prompt));
    ok('...in the language it is sung in, never translated',
      /Never translate/i.test(prompt) && /script they are sung in/i.test(prompt));
    ok('...one line per sung phrase, a chorus written again', /One line for each sung phrase/i.test(prompt) && /chorus written again/i.test(prompt));
    ok('...only the words, no labels or descriptions', /no \[Chorus\] or \[Verse\] labels/i.test(prompt));
    ok('...nothing invented for an instrumental', /Do not invent words for an instrumental/i.test(prompt));
    ok('...each line stamped at its first sung word', /\[MM:SS\.xx\]/i.test(prompt) && /exact moment its first word is sung/i.test(prompt));
    ok('...never evenly spaced', /Never space the lines evenly/i.test(prompt));
    ok('the song and artist are there to spell names by', /Song: Test Song/.test(prompt) && /Artist: Test Artist/.test(prompt));

    ok('the words are written to the song', /first line here/.test(String(h.song.lyrics)), h.song.lyrics);
    ok('...as a timed sheet', /\[00:05\.00\]first line here/.test(String(h.song.lyrics)), h.song.lyrics);
    ok('...all of them, in order', count(h.song.lyrics, '[00:') === 6, count(h.song.lyrics, '[00:'));
    ok('the song is marked timed', h.song.lyricsSynced === true);
    ok('and marked as written from the recording', h.song.lyricsGenerated === true);
    ok('the stamps are snapped onto the recording, not taken on trust', h.box.snapCalls === 1, h.box.snapCalls);
    ok('the words are saved through the lyrics helper', h.box.persisted === 1, h.box.persisted);
    ok('the sheet on screen is the new one', h.box.shown.length === 1 && /first line here/.test(h.box.shown[0].text));
    ok('the sheet is drawn as timed', h.box.shown[0] && h.box.shown[0].synced === true);
    ok('and the word timing measured against the old sheet is dropped',
      h.box.meta.some((r) => r.key === 'lyricWords_g1' && r.value === null));
    ok('the owner is told what happened', h.box.toasts.some((t) => /written from this recording/i.test(t)), h.box.toasts.join(' | '));

    const again = await h.run(false);
    ok('a second automatic ask for the same song is not made', again === false && h.box.requests.length === 1, h.box.requests.length);
    const forced = await h.run(true);
    ok('the button still forces another pass', forced === true && h.box.requests.length === 2, h.box.requests.length);
  }

  console.log('\n2. An answer that is not the song is refused');
  {
    const even = makeGen({ gen: ['[00:10.00]a', '[00:20.00]b', '[00:30.00]c', '[00:40.00]d', '[00:50.00]e', '[01:00.00]f', '[01:10.00]g', '[01:20.00]h'].join('\n') });
    ok('an even split is refused', (await even.run(true, false)) === false);
    ok('...nothing is written', !even.song.lyrics);
    ok('...nothing is saved', even.box.persisted === 0);
    ok('...and it says why', even.box.toasts.some((t) => /evenly/i.test(t)), even.box.toasts.join(' | '));

    const short = makeGen({ gen: ['[00:05.00]a', '[00:10.00]b', '[00:15.00]c', '[00:20.00]d'].join('\n') });
    ok('a chorus is not the song: an answer that stops a third of the way in is refused',
      (await short.run(true, false)) === false && !short.song.lyrics);
    ok('...and it says so plainly', short.box.toasts.some((t) => /only heard part/i.test(t)), short.box.toasts.join(' | '));

    const prose = makeGen({ gen: 'I think this song is about a long drive home.' });
    ok('an answer with no timestamps at all is refused', (await prose.run(true)) === false && !prose.song.lyrics);

    const empty = makeGen({ gen: '' });
    ok('an empty answer is refused', (await empty.run(true)) === false && !empty.song.lyrics);

    const noKey = makeGen({ key: '' });
    ok('with no key there is no request at all', (await noKey.run(true, false)) === false && noKey.box.requests.length === 0);
    ok('...and the owner is told what to add', noKey.box.toasts.some((t) => /Gemini API key/i.test(t)));

    const moved = makeGen({ swapId: 'g2' });
    ok('a song that changed while the model was listening keeps its own sheet',
      (await moved.run(true)) === false && !moved.song.lyrics && moved.box.persisted === 0);
  }

  console.log('\n3. The "nothing found" sheet offers it, and the app saves what it writes');
  {
    ok('the panel has a place for it', page.includes('id="lyricsGenWrap"'));
    ok('...a button of its own', page.includes('id="lyricsGenBtn"'));
    ok('...and what to do without a key', page.includes('id="lyricsGenHint"'));
    const say = grab('scLyricsSayNotFound');
    ok('the miss state asks for the words automatically when a key is set',
      /scGenerateLyricsFromAudio\(true\)/.test(say));
    ok('...once per song, through the session latch',
      /!scLyricsGenTried\[String\(track\.id\)\]/.test(say));
    ok('...and never for a song whose lyrics are switched off', /!track\.lyricsOff/.test(say));
    ok('the hint is shown only when there is no key', /\$\(_aiGeminiKey \? '' : 'none'\)|_genHint\.style\.display = _aiGeminiKey \? 'none' : ''/.test(say));
    ok('the button is wired to force a retry', /scGenerateLyricsFromAudio\(false, true\)/.test(page));
    ok('the button is hidden without a key', /_genBtn\.style\.display = _aiGeminiKey \? '' : 'none'/.test(say));
    ok('the words survive a restart, marked as written from the recording',
      page.includes('lyricsGenerated: t.lyricsGenerated || false,'));
    ok('...and are read back', page.includes('lyricsGenerated: r.lyricsGenerated || false,'));
    ok('the song is stamped as asked so the databases are not re-asked at once',
      /t\.lyricsCheckedAt = Date\.now\(\);/.test(grab('scLyricsAdoptGenerated')));
  }

  console.log('\n4. A word is swept for as long as it is sung');
  {
    const ctx = { Math: Math, Number: Number, String: String, isFinite: isFinite };
    vm.createContext(ctx);
    vm.runInContext([grab('scSyllableCount'), grab('scWordSungTo'), grab('scLetterWeight'),
      'var SC_WORD_SPAN_MAX = 2.2;'].join('\n'), ctx);
    const sung = ctx.scWordSungTo;
    const held = sung('alone', 0, 30, 2);
    ok('a held last word is not over in half a second', held > 1.5 && held <= 2.2, held);
    const afterGap = sung('hello', 10, 14, 4);
    ok('a short word after a pause does not crawl across the gap',
      afterGap > 10.5 && afterGap < 11, afterGap);
    const sooner = sung('hi', 5, 5.2, 4);
    ok('a next word that starts sooner still shortens the sweep', Math.abs(sooner - 5.2) < 0.001, sooner);
    const floored = sung('a', 0, 60, 7);
    ok('a very fast syllable still gets a window you can see', floored === 0.35, floored);
    const capped = sung('supercalifragilisticexpialidocious', 0, 60, 1.6);
    ok('a very long word cannot sweep on for ever', capped <= 2.2, capped);
    ok('every sweep is longer than a single poll', sung('a', 0, 60, 7) - 0 > 0.03);

    ok('a vowel holds the light longer than the consonants around it',
      ctx.scLetterWeight('a') > ctx.scLetterWeight('k'), ctx.scLetterWeight('a') + ' vs ' + ctx.scLetterWeight('k'));
    ok('a narrow consonant hands it on quickly', ctx.scLetterWeight('t') < ctx.scLetterWeight('a'),
      ctx.scLetterWeight('t') + ' vs ' + ctx.scLetterWeight('a'));
    ok('a wide consonant is worth more than a narrow one', ctx.scLetterWeight('m') > ctx.scLetterWeight('l'));
    ok('a written Han character is one beat, as before', ctx.scLetterWeight('\u4f60') === 1);
    ok('a space barely counts', ctx.scLetterWeight(' ') === 0.3);

    const pace = grab('scPaceWords');
    ok('the sweep is the word\'s own sung length now', /litTo = scWordSungTo\(words\[pick\]\.textContent, litFrom, nextAt, rate\)/.test(pace));
    ok('...capped by the next word when that starts sooner', /nextAt = \(pick \+ 1 < starts\.length\)/.test(pace));
    ok('the old fixed hold is still the fallback when the sheet gives no next line',
      page.includes('var SC_WORD_TAIL = 0.45;') && /litFrom \+ SC_WORD_TAIL/.test(pace));
    ok('the glow is quick enough to be the letter being heard',
      page.includes('Math.max(60, Math.min(160, Math.round(step * 1.6)))') &&
      !page.includes('Math.min(300, Math.round(step * 2.4))'));
  }

  console.log('\n5. The release itself');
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
    ok('the page is on 85.9.2 or newer', atLeast(vPage, '85.9.2'), vPage);
    ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
    ok('the notes carry the 85.9.2 entry', page.includes("version: '85.9.2'"));
    ok('the new entry is above 85.9.1', page.indexOf("version: '85.9.2'") < page.indexOf("version: '85.9.1'"));
    const entry = page.slice(page.indexOf("version: '85.9.2'"), page.indexOf("version: '85.9.1'"));
    ok('the new entry avoids the words the Play channel filters',
      !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|to mp3|get song\b|spotisaver|spotmate|spotidown|spoticatch|ytmp3|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source|\bdownload)/i.test(entry),
      (entry.match(/(downloader|downloading|converter|converts|converting|conversion|convert\b|streams?\b|from the source|\bdownload)/i) || [])[0]);
    const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
    ok('the entry carries the things it describes', items >= 4, items);
    ok('and names the words and the letter timing',
      /lyrics/i.test(entry) && /letter/i.test(entry) && /recording/i.test(entry));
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

main().catch(function (e) { console.error(e); process.exitCode = 1; });
