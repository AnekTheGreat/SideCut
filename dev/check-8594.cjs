// 85.9.4 harness - December's recap, in the numbers the app already keeps.
//
// The owner: "add a like Spotify wrap called SideCut wrap that shows up in December
// that shows on boot that you can repeat anytime throughout December in a special
// section in settings".
//
// `scWrapData` gathers the figures from what is already counted on the phone (plays,
// play time, the listening calendar, the library's own records), `scWrapSlides` turns
// them into cards, and the sheet opens itself ONCE per phone per December while
// Settings -> Wrap replays it all month.
//
// The shipped functions are cut out of index.html and RUN in a vm against a fake
// localStorage and a fake library. Looked at? No - no phone. What is proven is the
// arithmetic, which cards are built, when the sheet is allowed to open by itself, and
// that the release is wired - not how the cards look on a screen.
//
//   node dev/check-8594.cjs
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

const WRAP_FNS = [
  'scWrapYear', 'scWrapIsDecember', 'scWrapSeenYear', 'scWrapShouldBoot', 'scWrapMarkSeen',
  'scWrapWhen', 'scWrapNum', 'scWrapMonthYear', 'scWrapData', 'scWrapSlides',
  'scWrapPaint', 'scWrapOpen', 'scWrapClose', 'scWrapStep',
  // 90.0.2 - the year ledger the wrap now reads and writes, and the December-only tab
  // helper, are part of the shipped feature this harness drives.
  'scYearLedgerRead', 'scYearLedgerSave', 'scYearRec', 'scYearEnsure', 'scYearAddPlay',
  'scYearAddSeconds', 'scYearTop', 'scWrapPrevYear', 'scWrapTabVisible', 'scWrapTabSync'
];

// A page of its own for the sheet: the same nine elements the markup ships, each one a
// plain object, so what the shipped functions write can be read back.
function makeDom() {
  const els = {};
  function el(id) {
    if (els[id]) return els[id];
    els[id] = {
      id: id, style: {}, textContent: '', innerHTML: '', className: '', hidden: false,
      disabled: false, scrollTop: 0, attrs: {},
      classList: {
        _s: new Set(),
        add: function (c) { this._s.add(c); },
        remove: function (c) { this._s.delete(c); },
        contains: function (c) { return this._s.has(c); },
        toggle: function (c, on) { if (on) this._s.add(c); else this._s.delete(c); }
      },
      setAttribute: function (k, v) { this.attrs[k] = String(v); },
      addEventListener: function () {}
    };
    return els[id];
  }
  ['wrapBackdrop', 'wrapStage', 'wrapClose', 'wrapCard', 'wrapKicker', 'wrapValue', 'wrapLabel',
    'wrapNote', 'wrapList', 'wrapBottom', 'wrapDots', 'wrapBtns', 'wrapPrev', 'wrapNext',
    'wrapPlayBtn', 'wrapPaneYear', 'wrapPaneLine', 'wrapPaneLock'].forEach(el);
  return el;
}

function makeStore(initial) {
  const map = Object.assign({}, initial || {});
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
    setItem: function (k, v) { map[k] = String(v); },
    removeItem: function (k) { delete map[k]; },
    _map: map
  };
}

function makeWorld(opts) {
  const o = opts || {};
  const ctx = {
    localStorage: makeStore(o.store),
    console: console,
    $: makeDom(),
    escapeHtml: function (s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
  };
  vm.createContext(ctx);
  const seenKey = (page.match(/var SC_WRAP_SEEN_KEY = ('[^']*');/) || [])[1];
  if (!seenKey) throw new Error('SC_WRAP_SEEN_KEY is missing');
  const yearsKey = (page.match(/var SC_WRAP_YEARS_KEY = ('[^']*');/) || [])[1];
  const keepYears = (page.match(/var SC_WRAP_KEEP_YEARS = (\d+);/) || [])[1];
  if (!yearsKey || !keepYears) throw new Error('the year ledger constants are missing');
  const src = 'var SC_WRAP_SEEN_KEY = ' + seenKey + ';\n' +
    'var SC_WRAP_YEARS_KEY = ' + yearsKey + ';\n' +
    'var SC_WRAP_KEEP_YEARS = ' + keepYears + ';\n' +
    'var scYearLive = null, scYearDirty = false, scYearSavedAt = 0;\n' +
    'var scWrapAt = 0, scWrapDeck = [], scWrapTries = 0;\n' +
    WRAP_FNS.map(function (n) { return grab(n); }).join('\n\n');
  vm.runInContext(src, ctx);
  const world = { ctx: ctx };
  world.set = function (lib) {
    ctx.allTracks = lib.tracks;
    ctx.playlists = lib.playlists || {};
    ctx.listenedDates = new Set(lib.listenedDates || []);
    ctx.totalPlays = lib.totalPlays || 0;
    ctx.totalListenSeconds = lib.totalListenSeconds || 0;
    ctx.computeStreak = function () { return lib.streak || 0; };
    ctx.longestStreak = lib.best || 0;
  };
  return world;
}

const DEC = new Date(2026, 11, 12, 9, 0, 0);
const JUN = new Date(2026, 5, 12, 9, 0, 0);
const Y = 2026, LAST = new Date(Y, 5, 1).getTime(), ADDED = new Date(Y, 2, 3).getTime();
const OLD_ADD = new Date(Y - 1, 7, 9).getTime();

const LIB = {
  tracks: [
    { id: 'a', name: 'Golden Hour', artist: 'Ana Sol', genre: 'pop', playCount: 12, lastPlayedAt: LAST, dateAdded: OLD_ADD },
    { id: 'b', name: 'Night Bus', artist: 'Kite Club', genre: 'rock', playCount: 3, lastPlayedAt: LAST - 5000, dateAdded: ADDED },
    { id: 'c', name: 'Sleepwalk', artist: 'Ana Sol', genre: 'pop', playCount: 5, lastPlayedAt: LAST - 9000, dateAdded: ADDED },
    { id: 'd', name: 'Never Played', artist: 'Nobody', genre: '', playCount: 0, dateAdded: ADDED }
  ],
  playlists: { 'All Songs': [], 'Favorites': [], 'Road trip': [] },
  listenedDates: ['2026-12-01', '2026-12-02', '2025-12-31', '2026-06-04'],
  totalPlays: 20,
  totalListenSeconds: 307 * 60,
  streak: 4,
  best: 9
};

console.log('1. December is the only month it opens in');
{
  const w = makeWorld();
  ok('December is December', w.ctx.scWrapIsDecember(DEC) === true);
  ok('June is not', w.ctx.scWrapIsDecember(JUN) === false);
  ok('New Year\'s Eve is still December', w.ctx.scWrapIsDecember(new Date(2026, 11, 31, 23, 59)) === true);
  ok('and December 1 is when it starts', w.ctx.scWrapIsDecember(new Date(2026, 11, 1, 0, 1)) === true);
  ok('the year comes off the clock', w.ctx.scWrapYear(DEC) === 2026, w.ctx.scWrapYear(DEC));
  ok('a December it has not shown yet wants to open', w.ctx.scWrapShouldBoot(DEC) === true);
  ok('...once it has been shown it does not', (function () {
    w.ctx.scWrapMarkSeen();
    return w.ctx.scWrapShouldBoot(DEC);
  })() === false);
  ok('...and the store holds this year, not a yes/no', w.ctx.localStorage.getItem('sidecut_wrapSeen') === '2026',
    w.ctx.localStorage.getItem('sidecut_wrapSeen'));
  ok('next December it is a new wrap again', w.ctx.scWrapShouldBoot(new Date(2027, 11, 2)) === true);
  ok('a year already seen does not want to open out of season', w.ctx.scWrapShouldBoot(JUN) === false);
  const w2 = makeWorld({ store: { sidecut_wrapSeen: '2025' } });
  ok('a store left over from last December still opens this one', w2.ctx.scWrapShouldBoot(DEC) === true);
}

console.log('\n2. The numbers come from what the app already counts');
{
  const w = makeWorld();
  w.set(LIB);
  const d = w.ctx.scWrapData(DEC);
  ok('the year is the clock\'s', d.year === 2026, d.year);
  ok('plays are the app\'s own count', d.plays === 20, d.plays);
  ok('minutes are the play time, rounded', d.minutes === 307, d.minutes);
  ok('the top song is the most played one', d.topSong && d.topSong.name === 'Golden Hour', d.topSong && d.topSong.name);
  ok('...with its artist and its plays', d.topSong.artist === 'Ana Sol' && d.topSong.plays === 12);
  ok('the top artist adds up every song of theirs', d.topArtist && d.topArtist.name === 'Ana Sol' && d.topArtist.plays === 17,
    d.topArtist && (d.topArtist.name + ' ' + d.topArtist.plays));
  ok('the top genre adds up the same way', d.topGenre && d.topGenre.name === 'pop' && d.topGenre.plays === 17,
    d.topGenre && (d.topGenre.name + ' ' + d.topGenre.plays));
  ok('the five are capped at five', d.topSongs.length === 3, d.topSongs.length);
  ok('...best first', d.topSongs[0].name === 'Golden Hour' && d.topSongs[1].name === 'Sleepwalk');
  ok('a song with no plays is not ranked', !d.topSongs.some(function (s) { return s.name === 'Never Played'; }));
  ok('days listened counts this year only', d.daysThisYear === 3, d.daysThisYear);
  ok('songs added counts this year only', d.addedThisYear === 3, d.addedThisYear);
  ok('the library is every song on the phone', d.library === 4, d.library);
  ok('playlists skip All Songs and Favorites', d.playlists === 1, d.playlists);
  ok('the streak is the app\'s own', d.streak === 4 && d.bestStreak === 9, d.streak + '/' + d.bestStreak);
  ok('"since" is the oldest song in the library', w.ctx.scWrapMonthYear(d.since) === 'August 2025',
    w.ctx.scWrapMonthYear(d.since));
  ok('nothing was written to the library to read it', w.ctx.localStorage.getItem('sidecut_wrapSeen') === null);
}

console.log('\n3. The cards say one thing each, and skip what there is no answer for');
{
  const w = makeWorld();
  w.set(LIB);
  const slides = w.ctx.scWrapSlides(w.ctx.scWrapData(DEC));
  const kickers = slides.map(function (s) { return s.kicker; });
  ok('the first card is the year', slides[0].kicker === 'SideCut Wrap 2026' && slides[0].value === '2026', slides[0].kicker);
  ok('...and it says since when', /since August 2025/.test(slides[0].note), slides[0].note);
  ok('the minutes card comes next', kickers[1] === 'Minutes listened' && slides[1].value === '307', slides[1].value);
  ok('...and says how a play is counted', /halfway point/.test(slides[1].note));
  ok('the top artist has a card', kickers.indexOf('Your top artist') >= 0);
  ok('the top song has one', kickers.indexOf('Your most played song') >= 0);
  ok('the five are a list card', (function () {
    const five = slides.filter(function (s) { return s.kicker === 'The five you came back to'; })[0];
    return !!five && five.list.length === 3 && five.list[0].right === '12x';
  })());
  ok('the genre has one', kickers.indexOf('Your top genre') >= 0);
  ok('the days card names the year', (function () {
    const c = slides.filter(function (s) { return s.kicker === 'Days you listened'; })[0];
    return !!c && c.value === '3' && /in 2026/.test(c.label);
  })());
  ok('the library card counts the songs on the phone', (function () {
    const c = slides.filter(function (s) { return s.kicker === 'Your library'; })[0];
    return !!c && c.value === '4' && /3 added in 2026/.test(c.label);
  })());
  ok('the wrap ends on a closing card', slides[slides.length - 1].kicker === 'That is your wrap' &&
    /See you next December/.test(slides[slides.length - 1].value));
  ok('...which says nothing was sent anywhere', /Nothing was sent anywhere/.test(slides[slides.length - 1].note));

  const w2 = makeWorld();
  w2.set({ tracks: [{ name: 'A', artist: 'X', playCount: 2, dateAdded: ADDED }], totalListenSeconds: 120, totalPlays: 2 });
  const bare = w2.ctx.scWrapSlides(w2.ctx.scWrapData(DEC));
  const bareKickers = bare.map(function (s) { return s.kicker; });
  ok('no genre means no genre card', bareKickers.indexOf('Your top genre') < 0, bareKickers.join(' | '));
  ok('one played song means no top-five card', bareKickers.indexOf('The five you came back to') < 0);
  ok('...but the song it did play still has its card', bareKickers.indexOf('Your most played song') >= 0);

  const w3 = makeWorld();
  w3.set({ tracks: [], totalPlays: 0, totalListenSeconds: 0 });
  const empty = w3.ctx.scWrapSlides(w3.ctx.scWrapData(DEC));
  ok('nothing counted is one honest card, not a row of zeros', empty.length === 1, empty.length);
  ok('...and it says what to do about it', /Play a song/.test(empty[0].label));
}

console.log('\n4. The sheet is on the page, and it opens its own way');
{
  ok('the sheet exists', page.includes('id="wrapBackdrop"'));
  ok('...with a stage, a card, dots and two buttons',
    page.includes('id="wrapStage"') && page.includes('id="wrapCard"') &&
    page.includes('id="wrapDots"') && page.includes('id="wrapNext"') && page.includes('id="wrapPrev"'));
  ok('...and a way out', page.includes('id="wrapClose"'));
  ok('it is hidden until asked for', /#wrapBackdrop\{[^}]*display:none/.test(page));
  ok('it sits above the app', /#wrapBackdrop\{[^}]*z-index:12000/.test(page));
  ok('the values are set in the page\'s own accent', /#wrapValue\{/.test(page) && /#wrapKicker\{[^}]*var\(--coral\)/.test(page));
  ok('the last button becomes Done', /next\.textContent = scWrapAt >= scWrapDeck\.length - 1 \? 'Done' : 'Next'/.test(grab('scWrapPaint')));
  ok('Back is hidden on the first card', /prev\.hidden = scWrapAt === 0/.test(grab('scWrapPaint')));
  ok('the dots mark the card you are on', /class="wdot/.test(grab('scWrapPaint')) && /i === scWrapAt \? ' on'/.test(grab('scWrapPaint')));
  ok('song and artist names are escaped before they are drawn', /escapeHtml\(r\.left/.test(grab('scWrapPaint')) &&
    /escapeHtml\(r\.sub/.test(grab('scWrapPaint')));
  ok('beyond the last card the sheet closes', /if\(to >= scWrapDeck\.length\)\{ scWrapClose\(\); return; \}/.test(grab('scWrapStep')));
  ok('opening reads the numbers fresh each time', /scWrapDeck = scWrapSlides\(scWrapData\(\)\);/.test(grab('scWrapOpen')));
  ok('the wrap writes nothing to the library',
    !/persistTrackMeta|dbPut\(|scSidecarSet|recordPlay/.test(grab('scWrapOpen') + grab('scWrapData') + grab('scWrapClose')));
  ok('closing marks the season as shown', /scWrapMarkSeen\(\)/.test(grab('scWrapClose')));
}

console.log('\n5. It opens by itself once, after the app has settled');
{
  const boot = grab('scWrapBootCheck');
  ok('it asks the season first', /\n\s*if\(!scWrapShouldBoot\(\)\) return;/.test(boot) &&
    boot.indexOf('scWrapShouldBoot()') < boot.indexOf('scWrapOpen()'));
  ok('it never opens on top of another sheet', /whatsNewBackdrop/.test(boot) && /howToUseBackdrop/.test(boot) && /artistPromptBackdrop/.test(boot));
  ok('...and gives up after a few tries rather than stacking', /scWrapTries\+\+ < 8/.test(boot) && /setTimeout\(scWrapBootCheck, 4000\)/.test(boot));
  ok('boot asks it 2.6 s after the app starts', /setTimeout\(\(\) => \{ try\{ scWrapBootCheck\(\); \}catch\(_eWrapBoot\)\{\} \}, 2600\)/.test(page));
  ok('...which is after the notes have had their moment', page.indexOf('checkForUpdatePopup(); }, 900)') < page.indexOf('scWrapBootCheck(); }catch(_eWrapBoot){} }, 2600)'));
}

console.log('\n6. Settings -> Wrap is the door that reopens it');
{
  ok('the tab is in the strip', /id="settingsTabWrap"[^>]*>Wrap<\/button>/.test(page));
  ok('it sits between Widget and Other apps',
    page.indexOf('id="settingsTabWidget"') < page.indexOf('id="settingsTabWrap"') &&
    page.indexOf('id="settingsTabWrap"') < page.indexOf('id="settingsTabOther"'));
  ok('the pane exists', page.includes('id="settingsPaneWrap"'));
  ok('...with a year line, a summary, a button and a note',
    page.includes('id="wrapPaneYear"') && page.includes('id="wrapPaneLine"') &&
    page.includes('id="wrapPlayBtn"') && page.includes('id="wrapPaneLock"'));
  ok('the tab opens the pane', /settingsPaneWrap'\)\.style\.display = tab === 'wrap' \? '' : 'none';/.test(page));
  ok('...and lights itself', /\$\('settingsTabWrap'\)\.classList\.toggle\('active', tab === 'wrap'\);/.test(page));
  ok('...and renders its card', /if\(tab === 'wrap'\) renderWrapPane\(\);/.test(page));
  ok('...and is wired like its neighbours', page.includes("$('settingsTabWrap').addEventListener('click', () => showSettingsTab('wrap'));"));
  const pane = grab('renderWrapPane');
  ok('out of season the button says when it comes back', /'Opens on December 1'/.test(pane));
  ok('...and is disabled rather than opening nothing', /btn\.disabled = !dec/.test(pane));
  ok('in season it reads Open my wrap', /'Open my wrap'/.test(pane));
  ok('the button opens the sheet', /on\('wrapPlayBtn', 'click', function\(e\)\{ e\.preventDefault\(\); scWrapOpen\(\); \}\)/.test(page));
  ok('the close button closes it', /on\('wrapClose', 'click', function\(e\)\{ e\.preventDefault\(\); scWrapClose\(\); \}\)/.test(page));
  ok('Next and Back step one card', /on\('wrapNext', 'click'/.test(page) && /on\('wrapPrev', 'click'/.test(page));
  ok('a tap on the dark ground closes it', /if\(e\.target === \$\('wrapBackdrop'\)\) scWrapClose\(\);/.test(page));
  ok('Escape closes and the arrows step', /e\.key === 'Escape'\) scWrapClose\(\);/.test(page) && /e\.key === 'ArrowRight'\) scWrapStep\(1\)/.test(page));
}


console.log('\n7. It opens, steps, and closes');
{
  const w = makeWorld();
  w.set(LIB);
  const doc = w.ctx.$;
  const bd = doc('wrapBackdrop'), next = doc('wrapNext'), prev = doc('wrapPrev');
  const seenBefore = w.ctx.localStorage.getItem('sidecut_wrapSeen');
  ok('before it is opened the sheet is shut', bd.style.display === undefined || bd.style.display === '');
  ok('opening it works', w.ctx.scWrapOpen() === true);
  ok('...the sheet is up', bd.style.display === 'flex' && bd.classList.contains('open') && bd.attrs['aria-hidden'] === 'false');
  ok('...on the first card', /SideCut Wrap 2026/.test(doc('wrapKicker').textContent) && doc('wrapValue').textContent === '2026',
    doc('wrapKicker').textContent + ' / ' + doc('wrapValue').textContent);
  ok('...the first card has no Back', prev.hidden === true);
  ok('...and the button offers Next', next.textContent === 'Next', next.textContent);
  const deckLen = w.ctx.scWrapDeck.length;
  ok('...with a dot per card', (doc('wrapDots').innerHTML.match(/wdot/g) || []).length === deckLen, deckLen);
  ok('...the first dot lit', /wdot on/.test(doc('wrapDots').innerHTML));
  ok('opening marks December as shown', seenBefore === null && w.ctx.localStorage.getItem('sidecut_wrapSeen') === '2026');
  ok('a single December opens it once, however many times boot asks', w.ctx.scWrapShouldBoot(DEC) === false);

  w.ctx.scWrapStep(1);
  ok('Next moves one card', doc('wrapKicker').textContent === 'Minutes listened', doc('wrapKicker').textContent);
  ok('...and Back appears', prev.hidden === false);
  w.ctx.scWrapStep(-1);
  ok('Back goes back', doc('wrapKicker').textContent.indexOf('SideCut Wrap') === 0);
  w.ctx.scWrapStep(-1);
  ok('Back on the first card stays put', doc('wrapKicker').textContent.indexOf('SideCut Wrap') === 0);

  for (let i = 0; i < deckLen - 1; i++) w.ctx.scWrapStep(1);
  ok('the last card offers Done', next.textContent === 'Done', next.textContent);
  ok('...and it is the closing card', doc('wrapKicker').textContent === 'That is your wrap', doc('wrapKicker').textContent);
  w.ctx.scWrapStep(1);
  ok('Done closes the sheet', bd.style.display === 'none' && !bd.classList.contains('open') && bd.attrs['aria-hidden'] === 'true');

  const w2 = makeWorld();
  w2.set({
    tracks: [
      { name: '<b>Loud</b> Song', artist: 'A & B', genre: 'pop', playCount: 7, lastPlayedAt: LAST, dateAdded: ADDED },
      { name: 'Second', artist: 'C', genre: 'pop', playCount: 2, lastPlayedAt: LAST, dateAdded: ADDED }
    ],
    totalPlays: 9, totalListenSeconds: 600
  });
  w2.ctx.scWrapOpen();
  for (let i = 0; i < 4; i++) w2.ctx.scWrapStep(1);
  const listHtml = w2.ctx.$('wrapList').innerHTML;
  ok('the five card draws its rows', /class="wrow"/.test(listHtml) && /7x/.test(listHtml), listHtml.slice(0, 80));
  ok('...with every name escaped', listHtml.indexOf('&lt;b&gt;Loud&lt;/b&gt; Song') >= 0 && listHtml.indexOf('<b>Loud</b>') < 0,
    listHtml.slice(0, 120));
  ok('...and the artist escaped too', listHtml.indexOf('A &amp; B') >= 0);
}

console.log('\n8. The release itself');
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
  // 90.0 - this work was built under the working label 85.9.4, which nothing ever published;
  // it ships in the owner's own 90.0, together with the library lyrics pass, so the release
  // facts below name that one number (the same way 85.4 absorbed 85.3.20/21/22).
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
  ok('and names the wrap and December', /wrap/i.test(entry) && /december/i.test(entry));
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
