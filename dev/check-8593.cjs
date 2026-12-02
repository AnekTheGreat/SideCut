// 85.9.3 harness - what the song says, and what it means.
//
// The owner: "also add a way to get the translation and meaning of a song".
//
// Translation existed as one chip, offered only when the letters were outside Latin
// script, and a song's MEANING was not in the app at all. `scLyricsExplainMeaning`
// asks the model that already hears these songs for both halves in one request - an
// English rendering of every line, and a plain explanation of what the song is about -
// and shows them ABOVE the sheet, leaving the words, their timing and the
// letter-by-letter highlight untouched.
//
// The shipped function is cut out of index.html and RUN in a vm with a fake endpoint,
// a fake DOM and the real `escapeHtml`/`scStripLrcStamps`/`looksNonEnglish` beside it.
// Looked at? No - no phone, no Gemini call. What is proven is what is asked, what is
// shown, what is refused and when the panel closes - not that Gemini explains a
// particular Punjabi line correctly.
//
//   node dev/check-8593.cjs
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

function tagSrc() {
  const m = page.match(/var SC_LRC_TAG_SRC = ('(?:[^'\\]|\\.)*');/);
  if (!m) throw new Error('SC_LRC_TAG_SRC is missing');
  return 'var SC_LRC_TAG_SRC = ' + m[1] + ';';
}

const SHEET = [
  '[00:05.00]teri yaadon mein',
  '[00:12.50]main kho gaya',
  '[00:21.00]dil yeh kehta hai',
  '[00:33.00]wapas aa ja tu',
  '[00:44.00]raat bhar jagta hoon',
  '[00:56.00]sirf tere liye'
].join('\n');

const ABOUT = JSON.stringify({
  title: 'Longing for someone who left',
  translation: 'In your memories\nI am lost\nMy heart says\ncome back',
  meaning: 'A love song sung from the empty side of a bed. The singer is not angry, only awake.'
});

function makeDom() {
  const els = {};
  function el(id) {
    if (els[id]) return els[id];
    els[id] = {
      id: id, style: {}, textContent: '', innerHTML: '', inserted: [], disabled: false,
      insertAdjacentHTML: function (where, html) { this.inserted.push(html); }
    };
    return els[id];
  }
  // The real markup ships the panel with display:none, so the fake starts closed too.
  el('lyricsMeaningPanel').style.display = 'none';
  el('lyricsMeaningHead');
  el('lyricsMeaningBody');
  return { els: els, document: { getElementById: el } };
}

function makeExplain(o) {
  o = o || {};
  const dom = makeDom();
  const song = { id: 's1', name: 'Tere Liye', artist: 'Faiz Ali' };
  const box = { requests: [], toasts: [], fetched: false };
  const answer = (o.gen === undefined) ? ABOUT : o.gen;
  const ctx = {
    console: console,
    _aiGeminiKey: (o.key === undefined) ? 'KEY' : o.key,
    allTracks: [song], lyricsCurrentTrack: 's1',
    currentLyricsText: (o.sheet === undefined) ? SHEET : o.sheet,
    scLyricsMeaningBusy: false, scLyricsMeaningCache: {},
    document: dom.document,
    Math: Math, JSON: JSON, String: String, Number: Number, Array: Array, Object: Object,
    RegExp: RegExp, isFinite: isFinite, parseInt: parseInt,
    $: function (id) {
      if (id !== 'lyricsMeaningBtn') return null;
      if (!ctx.__btn) ctx.__btn = { disabled: false, textContent: '', style: {} };
      return ctx.__btn;
    },
    window: { __scGeminiModel: function () { return 'gemini-test'; } },
    scLyricSong: function () { return (o.swapId && box.fetched) ? Object.assign({}, song, { id: o.swapId }) : song; },
    scLyricSheetId: function () { return (o.swapId && box.fetched) ? o.swapId : 's1'; },
    toast: function (m) { box.toasts.push(String(m)); },
    fetch: async function (url, init) {
      box.fetched = true;
      box.requests.push({ url: url, body: JSON.parse(init.body) });
      return {
        ok: true,
        json: async function () {
          return { candidates: [{ content: { parts: [{ text: (typeof answer === 'function' ? answer() : answer) }] } }] };
        }
      };
    }
  };
  vm.createContext(ctx);
  vm.runInContext([
    tagSrc(),
    grab('scLrcTagRe'), grab('scStripLrcStamps'), grab('escapeHtml'), grab('looksNonEnglish'),
    grab('scLyricsMeaningPanel'), grab('scLyricsMeaningHide'), grab('scLyricsMeaningKey'),
    grab('scLyricsPlainSheet'), grab('scLyricsMeaningWrite'), grabAsync('scLyricsExplainMeaning')
  ].join('\n') + '\n;globalThis.__explain = scLyricsExplainMeaning;', ctx);
  return {
    ctx: ctx, box: box, sog: song, dom: dom,
    panel: dom.els.lyricsMeaningPanel, head: dom.els.lyricsMeaningHead, body: dom.els.lyricsMeaningBody,
    run: (force) => ctx.__explain(!!force)
  };
}

async function main() {
  console.log('1. One request asks for the translation and the meaning');
  {
    const h = makeExplain();
    const done = await h.run(true);
    ok('the ask runs', done === true);
    ok('one request went out', h.box.requests.length === 1, h.box.requests.length);
    const req = h.box.requests[0];
    ok('to the model the app already uses, with the key it already holds',
      /generativelanguage\.googleapis\.com/.test(req.url) && /gemini-test/.test(req.url) && /key=KEY$/.test(req.url), req.url);
    const prompt = req.body.contents[0].parts[0].text || '';
    ok('the words are sent as words, never with their timestamps',
      /teri yaadon mein/.test(prompt) && !/\[00:/.test(prompt), prompt.slice(0, 200));
    ok('...every line of the sheet, in order',
      prompt.indexOf('teri yaadon mein') < prompt.indexOf('sirf tere liye'));
    ok('the song and artist go along', /Song: Tere Liye/.test(prompt) && /Artist: Faiz Ali/.test(prompt));
    ok('the answer is asked for as JSON with a title, a translation and a meaning',
      /Return ONLY JSON/.test(prompt) && /"translation"/.test(prompt) && /"meaning"/.test(prompt));
    ok('the translation is line for line, in order', /one line for each line above, in the same order/.test(prompt));
    ok('the answer is asked to name the language too', /"language":"the language the words are sung in/.test(prompt));
    ok('an unclear line is marked rather than guessed', /\[\?\]/.test(prompt));
    ok('English words get no pointless translation', /already English, use an empty string/.test(prompt));
    ok('the meaning names the idioms a listener would miss', /idiom, slang, cultural or religious reference/.test(prompt));
    ok('ambiguity is allowed to stay ambiguous', /say so instead of inventing a story/.test(prompt));
    ok('no artist biography is invented', /Never invent facts about the artist/.test(prompt));

    ok('the panel is shown', h.panel.style.display === '');
    ok('it is headed by the answer own one-liner', h.head.textContent === 'Longing for someone who left', h.head.textContent);
    ok('the translation is on screen', /In your memories/.test(h.body.innerHTML), h.body.innerHTML);
    ok('...under its own label', /Translation/.test(h.body.innerHTML));
    ok('the meaning is on screen', /empty side of a bed/.test(h.body.innerHTML));
    ok('...under its own label', /Meaning/.test(h.body.innerHTML));
    ok('the chip is back to its resting label', h.ctx.__btn.textContent === 'Meaning', h.ctx.__btn.textContent);
    ok('...and usable again', h.ctx.__btn.disabled === false);
    ok('the answer is kept for this sheet', Object.keys(h.ctx.scLyricsMeaningCache).length === 1);
  }

  console.log('\n2. A second tap closes it, and the same sheet is not asked twice');
  {
    const h = makeExplain();
    await h.run(false);
    ok('the panel is open', h.panel.style.display === '');
    ok('a tap on an open panel closes it', (await h.run(false)) === true && h.panel.style.display === 'none');
    ok('...without asking the model again', h.box.requests.length === 1, h.box.requests.length);
    ok('a tap with the panel closed shows the kept answer', (await h.run(false)) === true && h.panel.style.display === '');
    ok('...still without a second request', h.box.requests.length === 1, h.box.requests.length);
    ok('a forced pass does ask again', (await h.run(true)) === true && h.box.requests.length === 2, h.box.requests.length);
  }

  console.log('\n3. What the model sends back is read forgivingly, but not blindly');
  {
    const fenced = makeExplain({ gen: '```json\n' + JSON.stringify({ title: 'T', translation: '', meaning: 'About the road home.' }) + '\n```' });
    ok('a fenced JSON answer is read', (await fenced.run(true)) === true);
    ok('...its meaning is shown', /About the road home/.test(fenced.body.innerHTML));
    ok('...and an empty translation draws no section at all', !/Translation/.test(fenced.body.innerHTML),
      fenced.body.innerHTML);

    const prose = makeExplain({ gen: 'This song is about a long drive home.' });
    ok('a plain answer is still an answer', (await prose.run(true)) === true && prose.panel.style.display === '');
    ok('...shown as the meaning, not thrown away', /long drive home/.test(prose.body.innerHTML));
    ok('...under a plain heading', prose.head.textContent === 'What this song is about', prose.head.textContent);

    const curly = makeExplain({ gen: 'Here you go: ' + ABOUT + ' hope that helps' });
    ok('JSON wrapped in prose is still found', (await curly.run(true)) === true && /empty side of a bed/.test(curly.body.innerHTML));

    // The sheet is romanised Hindi: its letters are Latin, so the answer's own word about
    // the language is what says a translation was missing.
    const noTranslation = makeExplain({ gen: JSON.stringify({ title: 'X', language: 'Hindi', translation: '', meaning: 'Something.' }) });
    ok('a song the model names as another language with no translation says so',
      (await noTranslation.run(true)) === true &&
      noTranslation.body.inserted.some((s) => /Translate to English/.test(s)), noTranslation.body.inserted.join(' | '));

    const devanagari = makeExplain({
      sheet: '\u0924\u0947\u0930\u0940 \u092f\u093e\u0926\u094b\u0902 \u092e\u0947\u0902\n\u092e\u0948\u0902 \u0916\u094b \u0917\u092f\u093e',
      gen: JSON.stringify({ title: 'X', translation: '', meaning: 'Something.' })
    });
    ok('...and a non-Latin sheet needs no language to say it', (await devanagari.run(true)) === true &&
      devanagari.body.inserted.some((s) => /Translate to English/.test(s)), devanagari.body.inserted.join(' | '));

    const englishOnly = makeExplain({ gen: JSON.stringify({ title: 'X', language: 'English', translation: '', meaning: 'Something.' }) });
    ok('an English song is not nagged for a translation', (await englishOnly.run(true)) === true &&
      englishOnly.body.inserted.length === 0, englishOnly.body.inserted.join(' | '));
  }

  console.log('\n4. Refusals, and nothing written for the wrong song');
  {
    const noKey = makeExplain({ key: '' });
    ok('with no key there is no request', (await noKey.run(true)) === false && noKey.box.requests.length === 0);
    ok('...and the owner is told where the key goes', noKey.box.toasts.some((t) => /Gemini API key/.test(t)), noKey.box.toasts.join(' | '));
    ok('...and the panel stays shut', noKey.panel.style.display === 'none');

    const emptySheet = makeExplain({ sheet: '   \n\n  ' });
    ok('a sheet with no words is not sent', (await emptySheet.run(true)) === false && emptySheet.box.requests.length === 0);
    ok('...and it says so', emptySheet.box.toasts.some((t) => /no lyrics/i.test(t)), emptySheet.box.toasts.join(' | '));

    const empty = makeExplain({ gen: '' });
    ok('an empty answer is a failure', (await empty.run(true)) === false);
    ok('...with nothing shown', empty.panel.style.display === 'none');
    ok('...and a message instead', empty.box.toasts.some((t) => /Could not read/.test(t)), empty.box.toasts.join(' | '));

    const moved = makeExplain({ swapId: 's2' });
    ok('a song that changed while the model was reading keeps its own screen',
      (await moved.run(true)) === false && moved.panel.style.display === 'none');
    ok('...and nothing is kept for it', Object.keys(moved.ctx.scLyricsMeaningCache).length === 0);
  }

  console.log('\n5. The words are stripped of their stamps before they are sent');
  {
    const ctx = { };
    vm.createContext(ctx);
    vm.runInContext([tagSrc(), grab('scLrcTagRe'), grab('scStripLrcStamps')].join('\n'), ctx);
    const plain = [SHEET, '', '   ', '[01:02.00]']
      .join('\n');
    const out = (function () {
      const c2 = { scStripLrcStamps: ctx.scStripLrcStamps };
      return plain.split('\n').map(function (line) { return c2.scStripLrcStamps(line).trim(); })
        .filter(function (line) { return !!line; }).join('\n');
    })();
    ok('every stamp is gone', !/\[01:/.test(out) && !/\[00:/.test(out), out);
    ok('...the words stay, in order', out.split('\n')[0] === 'teri yaadon mein' && out.split('\n')[5] === 'sirf tere liye', out);
    ok('...and blank lines are dropped', out.split('\n').length === 6, out.split('\n').length);
  }

  console.log('\n6. The sheet offers it, and the words are never replaced by it');
  {
    ok('the toolbar has the chip', page.includes('id="lyricsMeaningBtn"'));
    ok('...labelled for what it does', /id="lyricsMeaningBtn"[^>]*>\s*\n\s*Meaning/.test(page));
    ok('the panel exists above the words', page.indexOf('id="lyricsMeaningPanel"') < page.indexOf('id="lyricsText"'));
    ok('...with a head, a body and a close', page.includes('id="lyricsMeaningHead"') && page.includes('id="lyricsMeaningBody"') && page.includes('id="lyricsMeaningClose"'));
    ok('...and says who wrote it', /Written by AI from the words on this sheet/.test(page));

    const show = grab('showLyrics');
    ok('a new sheet starts with it closed', /scLyricsMeaningHide\(\)/.test(show));
    ok('...and the chip hidden until there are words', /_mReset\.style\.display = 'none'/.test(show));
    ok('a sheet with words offers the meaning', /mngBtn\.style\.display = ''/.test(show));
    ok('translation is offered on every sheet now, not only non-Latin ones',
      /tBtn\.style\.display = '';\n\s*tBtn\.textContent = 'Translate to English';/.test(show) &&
      !/looksNonEnglish\(currentLyricsText\)\) tBtn\.style\.display/.test(show));
    ok('...and its resting colours are restored with it', /tBtn\.style\.color = 'var\(--ink-dim\)'/.test(show));

    const notFound = grab('scLyricsSayNotFound');
    ok('a song with no sheet hides the meaning', /scLyricsMeaningHide\(\)/.test(notFound));
    ok('...and both chips', /_mNF\.style\.display = 'none'/.test(notFound) && /_tNF\.style\.display = 'none'/.test(notFound));
    ok('the manual editor hides it too', /scLyricsMeaningHide\(\)/.test(grab('renderManualLyrics')));

    ok('the chip is wired to the ask', page.includes("$('lyricsMeaningBtn').addEventListener('click', function(){ scLyricsExplainMeaning(false); })"));
    ok('the close button hides the panel',
      page.includes("$('lyricsMeaningClose')") && /_meaningCloseBtn\.addEventListener\('click', function\(e\)\{ e\.stopPropagation\(\); scLyricsMeaningHide\(\); \}/.test(page));
    ok('the ask never writes to the sheet or its timing',
      !/currentLyricsText\s*=/.test(grabAsync('scLyricsExplainMeaning')) &&
      !/showLyrics\(/.test(grabAsync('scLyricsExplainMeaning')) &&
      !/persistTrackMeta\(/.test(grabAsync('scLyricsExplainMeaning')));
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
    ok('the page is on 85.9.3 or newer', atLeast(vPage, '85.9.3'), vPage);
    ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
    ok('the notes carry the 85.9.3 entry', page.includes("version: '85.9.3'"));
    ok('the new entry is above 85.9.2', page.indexOf("version: '85.9.3'") < page.indexOf("version: '85.9.2'"));
    const entry = page.slice(page.indexOf("version: '85.9.3'"), page.indexOf("version: '85.9.2'"));
    ok('the new entry avoids the words the Play channel filters',
      !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|to mp3|get song\b|spotisaver|spotmate|spotidown|spoticatch|ytmp3|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source|\bdownload)/i.test(entry),
      (entry.match(/(downloader|downloading|converter|converts|converting|conversion|convert\b|streams?\b|from the source|\bdownload)/i) || [])[0]);
    const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
    ok('the entry carries the things it describes', items >= 4, items);
    ok('and names the translation and the meaning',
      /translat/i.test(entry) && /meaning/i.test(entry));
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
