// 90.8 harness - NEXT that went nowhere new, and films that were somebody's re-edit.
//
// The owner's report, one line:
//
//   "hitting next should actually go to the next song and next mv and mvs should be full
//   length and official by the actual creater not by some random rip off"
//
// TWO FAULTS, BOTH ON THE MUSIC VIDEO TAB.
//
// 1. NEXT WALKED THE UPLOADS OF THE SONG ALREADY PLAYING. The tab's `scVideoNext()` was
//    `ci = (ci + 1) % cands.length` and the button that called it was hidden unless the
//    search had returned more than one result. So the one control on the bar could not
//    reach the next song at all: with a single result it was not on the screen, and with
//    several it answered with the same song again. The step is the player's own skip now
//    (`scVideoNextSong` -> `hardAdvance(1, true)`, or `scStreamNext(1)` when what is
//    sounding is a song from the source), and the tab's existing follow loads the new
//    song's film. Walking the uploads is the OTHER button, beside it.
//
// 2. A RE-EDIT COULD BE THE FILM. `scVideoRank` demoted a live/cover/remix/sped-up upload
//    by a fixed amount and could still pick it when nothing better was in the answer, and
//    a film that ran three quarters of the song was played as its video. The rank now
//    reads the channel - a credited artist's channel, the label's auto channel
//    ("Artist - Topic"), a VEVO channel or one that says official is the creator's own
//    door - drops a different recording that nobody credited to the artist, prefers the
//    whole-length film over an edit of it, and the player's own answer is checked for the
//    same thing before a film is attached.
//
// This gate drives the shipped functions, cut out of index.html by name and brace, in a
// vm - it does not read them and hope. It also reads the page where the buttons are built
// and where the release facts live.
//
//   node dev/check-9080.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}

function grab(name) {
  const i = page.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name);
  const j = page.indexOf('function ' + name + '(', i);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 1); }
  }
  throw new Error('unbalanced function ' + name);
}
// A one-line `var NAME = ...;` declaration, read as its own line.
function decl(name) {
  const m = page.match(new RegExp('^\\s*var ' + name + ' = [^\\n]+$', 'm'));
  if (!m) throw new Error('missing constant ' + name);
  return m[0];
}
function block(name) {
  const m = page.match(new RegExp('var ' + name + ' = \\{[\\s\\S]*?\\n  \\};'));
  if (!m) throw new Error('missing constant ' + name);
  return m[0];
}

function unit(src, sandbox, names) {
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src + '\n;globalThis.__u = {' + names.join(', ') + '};', sandbox, { filename: 'unit-9080.js' });
  return sandbox.__u;
}

// =============================================================================
console.log('1. NEXT is the next song');
// =============================================================================
{
  const src = grab('scVideoNextSong');

  // The deck: the player's own skip, forward, wrapping, exactly as the Next button does.
  const deck = { calls: [], hardAdvance(n, wrap) { deck.calls.push([n, wrap]); } };
  const D = unit(src, Object.assign({ hardAdvance: deck.hardAdvance, scStreamState: { barOn: false } },
    { Math, String, Number, Array, Object, isFinite }), ['scVideoNextSong']);
  ok('a press steps the queue forward and wraps', D.scVideoNextSong() === true, 'not handled');
  ok('...with the player\'s own skip, not a search', deck.calls.length === 1 && deck.calls[0][0] === 1 && deck.calls[0][1] === true,
    JSON.stringify(deck.calls));

  // A song from the source is sounding: the shelf's own next is the step, not the deck's.
  const shelf = { stream: [], deck: [] };
  const S = unit(src, {
    Math, String, Number, Array, Object, isFinite,
    scStreamState: { barOn: true },
    scStreamNext(dir) { shelf.stream.push(dir); },
    hardAdvance(n) { shelf.deck.push(n); }
  }, ['scVideoNextSong']);
  ok('a song from the source is stepped by the shelf', S.scVideoNextSong() === true && shelf.stream[0] === 1,
    JSON.stringify(shelf));
  ok('and the deck is not moved under it', shelf.deck.length === 0, JSON.stringify(shelf.deck));

  // Nothing to step: a refusal, not a crash.
  const N = unit(src, { Math, String, Number, Array, Object, isFinite, scStreamState: { barOn: false } }, ['scVideoNextSong']);
  ok('with no player to ask it answers false and cannot throw', N.scVideoNextSong() === false);

  // The page itself: one button for the song, one for the uploads.
  ok('the bar has a NEXT button that is not hidden by default',
    /id="scVideoNext"[^>]*title="Next song"[^>]*>NEXT</.test(page), 'markup');
  ok('...and an OTHER button for the other uploads, hidden until there are some',
    /id="scVideoOther"[^>]*style="display:none;"[^>]*>OTHER</.test(page), 'markup');
  ok('NEXT is wired to the song step', /scVideoEl\('scVideoNext'\).*scVideoNextSong\(\)/.test(page));
  ok('OTHER is wired to the upload walk', /scVideoEl\('scVideoOther'\).*scVideoNext\(\)/.test(page));
  const noVideo = grab('scVideoNoVideo');
  ok('a song with no film keeps NEXT on the bar',
    /scVideoEl\('scVideoNext'\); if\(nx\) nx\.style\.display = '';/.test(noVideo), 'cover');
  ok('...and puts the upload button away', /scVideoEl\('scVideoOther'\); if\(ot\) ot\.style\.display = 'none';/.test(noVideo));
  const start = grab('scVideoStart');
  ok('opening the tab shows NEXT for every song', /scVideoEl\('scVideoNext'\);[\s\S]*?style\.display = ''/.test(start));
  ok('the search result list shows OTHER only when there is more than one',
    /scVideoEl\('scVideoOther'\); if\(ot\) ot\.style\.display = list\.length > 1 \? '' : 'none';/.test(page));
}

// =============================================================================
console.log('\n2. The upload walk still works, behind OTHER');
// =============================================================================
{
  const box = {
    Math, String, Number, Array, Object, isFinite,
    scVideoState: { cands: [{ videoId: 'a' }, { videoId: 'b' }, { videoId: 'c' }], ci: 0 },
    loads: [],
    document: { getElementById() { return null; } }
  };
  box.scVideoLoad = function (c) { box.loads.push(c.videoId); };
  const U = unit(grab('scVideoNext'), box, ['scVideoNext']);
  U.scVideoNext();
  ok('it steps to the next upload of the same song', box.loads.join(',') === 'b', box.loads.join(','));
  ok('and keeps its place in the list', box.scVideoState.ci === 1, box.scVideoState.ci);
  U.scVideoNext(); U.scVideoNext();
  ok('and wraps at the end', box.loads.join(',') === 'b,c,a', box.loads.join(','));
  box.scVideoState.cands = [{ videoId: 'only' }];
  const before = box.loads.length;
  U.scVideoNext();
  ok('with a single upload it does nothing at all', box.loads.length === before);
}

// =============================================================================
console.log('\n3. The creator\'s own door, and a different recording');
// =============================================================================
{
  const rankSrc = [
    block('SC_VIDEO_CREDIT_WORDS'), decl('SC_VIDEO_CREDIT_MARKERS'),
    decl('SC_VQ_FULL_SHARE'), decl('SC_VQ_WHOLE_SHARE'), decl('SC_VIDEO_OTHER_CUT'),
    grab('scVideoTitleWords'), grab('scVideoAllWords'), grab('scVideoHasWords'),
    grab('scVideoSegments'), grab('scVideoRunAt'), grab('scVideoExtraOk'),
    grab('scVideoSegmentScore'), grab('scVideoNameReadings'), grab('scVideoRawKey'),
    grab('scVideoOwnParts'), grab('scVideoPartNamed'), grab('scVideoEveryPartNamed'),
    grab('scVideoEveryPartRaw'), grab('scVideoCreditNames'), grab('scVideoChannelWords'),
    grab('scVideoChannelOfficial'), grab('scVideoOtherCut'),
    grab('scVideoTitleMatch'), grab('scVideoTitleNames'), grab('scVideoRank')
  ].join('\n');
  const box = {
    Math, String, Number, Array, Object, RegExp, isFinite,
    SONG_DUR: 200,
    scVideoAudioEl() { return { duration: box.SONG_DUR }; }
  };
  const R = unit(rankSrc, box, ['scVideoChannelOfficial', 'scVideoOtherCut', 'scVideoRank']);

  ok('a credited artist\'s channel is the creator\'s door', R.scVideoChannelOfficial('BK Dhaliwal', 'BK Dhaliwal') === true);
  ok('a channel that carries one of several credits is too', R.scVideoChannelOfficial('Arsh Heer Music', 'BK Dhaliwal, Arsh Heer') === true);
  ok('the label\'s auto channel is', R.scVideoChannelOfficial('BK Dhaliwal - Topic', 'BK Dhaliwal') === true);
  ok('a VEVO channel is', R.scVideoChannelOfficial('BKVEVO', 'BK Dhaliwal') === true);
  ok('one that says it is official is', R.scVideoChannelOfficial('BK Dhaliwal Official', 'BK Dhaliwal') === true);
  ok('a channel with nothing to do with the act is not', R.scVideoChannelOfficial('Punjabi Beats Records', 'BK Dhaliwal') === false);

  ok('a slowed cut is a different recording', R.scVideoOtherCut('Some Channel', 'Locket (Slowed + Reverb)') === true);
  ok('a sped-up one is', R.scVideoOtherCut('Some Channel', 'Locket (Sped Up)') === true);
  ok('an 8D one is', R.scVideoOtherCut('Some Channel', 'Locket 8D Audio') === true);
  ok('a cover is', R.scVideoOtherCut('Some Channel', 'Locket (Cover)') === true);
  ok('a karaoke track is', R.scVideoOtherCut('Some Channel', 'Locket Karaoke') === true);
  ok('a lyric video is NOT - it is the format the act itself uses',
    R.scVideoOtherCut('Saga Music', 'Locket (Lyrical Video)') === false);

  function rank(list, title, artist, dur) {
    box.SONG_DUR = dur;
    return R.scVideoRank(list, { title: title, artist: artist, duration: dur });
  }
  function ids(l) { return l.map(function (c) { return c.videoId; }).join(','); }

  const official = { videoId: 'OFF', title: 'Locket', owner: 'BK Dhaliwal - Topic', duration: 200 };
  const reupload = { videoId: 'RIP', title: 'Locket', owner: 'Punjabi Beats Records', duration: 200 };
  const kept = rank([reupload, official], 'Locket', 'BK Dhaliwal', 200);
  ok('the creator\'s own upload wins the tie with a re-upload', ids(kept) === 'OFF,RIP', ids(kept));

  const sped = rank([{ videoId: 'SPD', title: 'Locket (Sped Up)', owner: 'Some Channel', duration: 200 }],
    'Locket', 'BK Dhaliwal', 200);
  ok('a sped-up cut alone is not this song\'s video at all (the cover is honest)', sped.length === 0, ids(sped));

  const ownCut = rank([{ videoId: 'OWN', title: 'Locket (Sped Up)', owner: 'BK Dhaliwal', duration: 200 }],
    'Locket', 'BK Dhaliwal', 200);
  ok('but the artist\'s own upload of a version is still the artist\'s', ids(ownCut) === 'OWN', ids(ownCut));

  const lyricOwn = rank([{ videoId: 'LYR', title: 'LOCKET (LYRICAL VIDEO)', owner: 'BK', duration: 200 },
    { videoId: 'OTH', title: 'LOCKET', owner: 'BK', duration: 200 }], 'LOCKET', 'BK Dhaliwal', 200);
  ok('an act whose channel name is shorter than its credit is not thrown out',
    lyricOwn.length === 2, ids(lyricOwn));

  const whole = { videoId: 'FULL', title: 'Locket', owner: 'BK Dhaliwal', duration: 200 };
  const partial = { videoId: 'EDIT', title: 'Locket', owner: 'BK Dhaliwal', duration: 120 };
  ok('the whole-length film is the answer when both exist', ids(rank([partial, whole], 'Locket', 'BK Dhaliwal', 200)) === 'FULL');
  ok('an edit of it is still played when nothing whole exists',
    ids(rank([partial], 'Locket', 'BK Dhaliwal', 200)) === 'EDIT');
  ok('a two-minute cut of a three-and-a-half-minute song is not whole',
    ids(rank([{ videoId: 'CUT', title: 'Locket', owner: 'BK Dhaliwal', duration: 120 }, whole], 'Locket', 'BK Dhaliwal', 210)) === 'FULL');
}

// =============================================================================
console.log('\n4. The player\'s own answer is checked before a film is attached');
// =============================================================================
{
  const player = grab('scVideoPlayer');
  ok('the player\'s answer carries the channel behind the id', /author: String\(\(details && details\.author\) \|\| ''\)/.test(player));
  const load = grab('scVideoLoad');
  ok('a film whose real channel pushes another recording is not attached',
    /r\.author && !cand\.own/.test(load) && /scVideoOtherCut\(r\.author/.test(load), 'load');
  ok('...and it is stepped past on the same road a wrong title is', /scVideoNext\(\);/.test(load) && /scVideoNoVideo\(whoseFilm/.test(load));
  ok('a partial film gets one look for the whole one',
    /var partialFilm = [\s\S]*?SC_VQ_WHOLE_SHARE/.test(load) && /partialFilm && !scVideoState\.clipTried/.test(load));
  ok('the rank drops a cut nobody credited to the artist', /ownRows = namedRows\.filter\(function\(r\)\{ return !r\.rip; \}\)/.test(grab('scVideoRank')));
  ok('and prefers the whole film before the edit', /wholeRows = fullRows\.filter\(function\(r\)\{ return r\.whole; \}\)/.test(grab('scVideoRank')));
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
const { atLeast } = require('./version.cjs');
const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is on 90.8 or newer', atLeast(vPage, '90.8'), vPage);
ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
ok('the version is two numbers, with no third one', /^\d+\.\d+$/.test(vPage), vPage);
ok('the notes carry the 90.8 entry', page.includes("version: '90.8'"));
ok('the new entry is above 90.7', page.indexOf("version: '90.8'") < page.indexOf("version: '90.7'"));
{
  const entry = page.slice(page.indexOf("version: '90.8'"), page.indexOf("version: '90.7'"));
  ok('the new entry avoids the words the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist|download)/i.test(entry), entry.slice(0, 160));
  ok('and it names what changed: next, the other uploads, the artist\'s own and the whole film',
    /NEXT/i.test(entry) && /OTHER/.test(entry) && /artist/i.test(entry) && /whole/i.test(entry));
}
for (const bundle of ['ota/updates.json', 'ota-play/updates.json']) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
  ok('the bundle in ' + bundle + ' is this release', v === vPage, v);
}
ok('the repository memory carries this release', /^## 90\.8 /m.test(agents));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
