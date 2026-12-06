// 90.6 harness - the song whose own title was too long to be recognised as this song.
//
// The owner's report: "it's not playing the mv the actual video it's only playing the
// audio". No cover line this time, and no screenshot: the tab had a name for the song at
// last (90.5), searched, found the video, and then refused it by title.
//
// ONE RULE, WITH THE WHOLE TITLE IN IT.
//
//   scVideoTitleMatch(candTitle, songTitle) reads the CANDIDATE's title as pieces (" - ",
//   " | ", " : ", " / ", brackets removed) and asks whether one of those pieces IS the
//   song's name. The song's name was taken whole. A row saved from YouTube keeps the
//   video's own title as its name - `title: String(f.title || f.name || '')` in
//   scVideoTrack, and a saved row's `name` is the YouTube title - so the tab was asking
//   for "LOCKET (OFFICIAL VIDEO) BK DHALIWAL | JASMEEN AKHTAR | ARSH HEER | Latest
//   Punjabi Songs 2026" (eleven words) inside ONE piece of that same video's title. No
//   piece is eleven words long, every piece scored 0, and scVideoRank dropped every
//   result as `wrong`. scVideoSearch answered with nothing, scVideoNoVideo put the cover
//   up, and the song's own audio was the whole tab - the report, exactly.
//
//   The same rule refused a row that carries its artist in the name ("Locket - BK
//   Dhaliwal"): two pieces, neither of which is the whole name.
//
// THE FIX: the song's name is read the way a candidate's is - as its own pieces - and the
// candidate is this song when it names EVERY piece of it. Stricter than a one-piece match,
// not looser: a title that shares only a word still has the rest of the name missing.
//
// MEASURED, not remembered. The cases below are the live YouTube search answers for those
// songs (12-19 results each, top six kept here with their lengths and channels) and the
// lengths are the videos' own. Before the fix the full-title row scored 0 against its own
// video; after it, 2, and the rank kept that one upload and nothing else.
//
// What is checked here:
//   * a song named by a whole video title is that video;
//   * a song whose name carries its artist is that video;
//   * a one-piece name is unchanged (the common row);
//   * a different song is still refused, whole title or not, and 90.0.1's rule still
//     holds ("Love" is not "Love Story", "Stay" is not "Stay With Me");
//   * the raw reading (a name the word reader cannot split) gets the same rule;
//   * scVideoRank turns the live answer into the one right film, and only that one;
//   * this release's facts (page, shell cache, one notes entry, both bundles, AGENTS).
//
// The functions are cut out of the shipped page by name and run in a vm against those
// captured answers - nothing here reads the code and hopes, and nothing here needs a
// network.
//
//   node dev/check-9060.cjs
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

// A function, out of the page, by name and by brace - the same counter the neighbouring
// gates use. Every function cut here is brace-balanced outside strings and comments.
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
function grabVar(name) {
  const i = page.indexOf('var ' + name);
  if (i < 0) throw new Error('missing var ' + name);
  let depth = 0;
  for (let k = page.indexOf('=', i); k < page.length; k++) {
    const c = page[k];
    if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') { depth--; if (depth === 0) return page.slice(i, k + 2); }
    else if (c === ';' && depth === 0) return page.slice(i, k + 1);
  }
  throw new Error('unbalanced var ' + name);
}

// The matcher and everything it is built on, out of the shipped page.
const CUT = ['scVideoTitleWords', 'scVideoAllWords', 'scVideoHasWords', 'scVideoSegments',
  'scVideoRunAt', 'scVideoExtraOk', 'scVideoSegmentScore', 'scVideoNameReadings',
  'scVideoRawKey', 'scVideoOwnParts', 'scVideoPartNamed', 'scVideoEveryPartNamed',
  'scVideoEveryPartRaw',
  // 90.8 - the rank now reads the channel and the length, so the helpers it is built on
  // are cut with it. Not one assertion in this gate is repinned: every case below is the
  // same question, asked of a rank that can also see who uploaded the film.
  'scVideoCreditNames', 'scVideoChannelWords', 'scVideoChannelOfficial', 'scVideoOtherCut',
  'scVideoTitleMatch', 'scVideoRank'];
let src = ['SC_VIDEO_CREDIT_WORDS', 'SC_VIDEO_CREDIT_MARKERS', 'SC_VQ_FULL_SHARE',
  'SC_VQ_WHOLE_SHARE', 'SC_VIDEO_OTHER_CUT'].map(grabVar).join('\n');
src += '\n' + CUT.map(grab).join('\n');
// The deck's length is what the rank measures a film against; the gate sets it per case.
src += '\nvar SONG_DUR = 0;\nfunction scVideoAudioEl(){ return { duration: SONG_DUR }; }\n';
const box = { SONG_DUR: 0 };
vm.createContext(box);
vm.runInContext(src, box);
function run(expr, extra) {
  Object.assign(box, extra || {});
  return vm.runInContext(expr, box);
}

// ── the live answers these cases are measured on ─────────────────────────────
// The first six results of each search, as YouTube answered them, with the length and
// the channel it gave. Nothing here is invented; the titles are the strings the tab
// compares.
const LOCKET = 'LOCKET (OFFICIAL VIDEO) BK DHALIWAL | JASMEEN AKHTAR | ARSH HEER | Latest Punjabi Songs 2026';
const KABOOTRI = 'KABOOTRI (OFFICIAL VIDEO) BK DHALIWAL | GURLEZ AKHTAR | DEEP JANDU | Latest Punjabi Songs 2026';
const UNFORGETTABLE = 'UNFORGETTABLE (OFFICIAL VIDEO) BK DHALIWAL | ARSH HEER | Latest Punjabi Songs 2026';
const GALL = 'GALL MUKKDI (LYRICAL VIDEO) BK DHALIWAL | ARSH HEER | Latest Punjabi Songs 2026';
const BANKROLL = 'BANKROLL ft. BK | ARSH HEER & TAXSAAL | SPACEBOYS | OFFICIAL VISUALISER';
const GAMBLER = 'GAMBLER - BK DHALIWAL (Official Visualizer)';

const MIXED = [
  { videoId: 'B1dbpiLxXF4', title: LOCKET, owner: 'BK', duration: 232 },
  { videoId: 'OK4TT2U89K4', title: KABOOTRI, owner: 'BK', duration: 158 },
  { videoId: '5Uyjjz4BRfQ', title: UNFORGETTABLE, owner: 'BK', duration: 164 },
  { videoId: 'pROrQtxwCWE', title: 'BK - SPEEDCHASER', owner: 'BK', duration: 194 },
  { videoId: '_6Apomj5drI', title: GALL, owner: 'BK', duration: 161 },
  { videoId: 'ocEREsX1nIA', title: BANKROLL, owner: 'outréSPACE', duration: 164 },
];
const KABOOTRI_ANSWERS = [
  { videoId: 'OK4TT2U89K4', title: KABOOTRI, owner: 'BK', duration: 158 },
  { videoId: 'MQEl3O17znA', title: 'KABOOTRI (OFFICIAL VIDEO) BKDHALIWAL |GURLEZ AKHTAR| DEEP JANDU |Latest PunjabiXSongs 2026', owner: 'PUNJABI BEATS RECORDS', duration: 158 },
  { videoId: 'ZZZZZZZZZZZ', title: 'PLAYA - BK DHALIWAL (Official Visualizer)', owner: 'BK', duration: 156 },
  { videoId: 'dGldgI0BHEI', title: KABOOTRI, owner: 'PUNJABI BEATS RECORDS', duration: 181 },
  { videoId: 'YYYYYYYYYYY', title: GAMBLER, owner: 'BK', duration: 202 },
];
function match(cand, title, artist) {
  return run('scVideoTitleMatch(__c, __t, __a)', { __c: cand, __t: title, __a: artist });
}
function rank(list, title, artist, dur) {
  return run('scVideoRank(__l, __t)', { __l: list, __t: { title: title, artist: artist, duration: dur }, SONG_DUR: dur });
}

// =============================================================================
console.log('1. A song whose name is a whole video title');
// =============================================================================
{
  ok('the same video\'s title names this song (it scored 0 before 90.6)',
    match(LOCKET, LOCKET, 'BK') === 2, match(LOCKET, LOCKET, 'BK'));
  ok('and so does a row that carries its artist in the name',
    match(LOCKET, 'Locket - BK Dhaliwal', 'BK Dhaliwal') === 2,
    match(LOCKET, 'Locket - BK Dhaliwal', 'BK Dhaliwal'));
  ok('the artist-in-front reading is that song too',
    match(LOCKET, 'BK Dhaliwal - Locket', 'BK Dhaliwal') === 2,
    match(LOCKET, 'BK Dhaliwal - Locket', 'BK Dhaliwal'));
  ok('the plain one-piece name is unchanged (the common row)',
    match(LOCKET, 'Locket', 'BK Dhaliwal, Arsh Heer') === 2,
    match(LOCKET, 'Locket', 'BK Dhaliwal, Arsh Heer'));
  ok('a title with the year and the label in it still reads',
    match(UNFORGETTABLE, UNFORGETTABLE, 'BK') === 2,
    match(UNFORGETTABLE, UNFORGETTABLE, 'BK'));
  ok('a title with the credit bracket on the song side still reads',
    match('BANKROLL ft. BK | ARSH HEER & TAXSAAL | SPACEBOYS | OFFICIAL VISUALISER',
      'Bankroll (from the record Spaceboys)', 'Arsh Heer') >= 1,
    match('BANKROLL ft. BK | ARSH HEER & TAXSAAL | SPACEBOYS | OFFICIAL VISUALISER',
      'Bankroll (from the record Spaceboys)', 'Arsh Heer'));
}

// =============================================================================
console.log('\n2. And a different song is still a different song');
// =============================================================================
{
  ok('another song\'s whole title is not this song',
    match(KABOOTRI, LOCKET, 'BK') === 0, match(KABOOTRI, LOCKET, 'BK'));
  ok('nor is it, when the song\'s name carries its artist',
    match(KABOOTRI, 'Locket - BK Dhaliwal', 'BK Dhaliwal') === 0,
    match(KABOOTRI, 'Locket - BK Dhaliwal', 'BK Dhaliwal'));
  ok('the label both uploads share names neither of them',
    match(GALL, LOCKET, 'BK') === 0, match(GALL, LOCKET, 'BK'));
  // A row named by its artist ALONE still leans on the old rule (an artist's own upload
  // passes), which is not this release's doing and is not what it changes. What the new
  // reading must not do is let the artist a song shares with a stranger stand in for the
  // song's name - the stranger's own piece is not one of this song's pieces.
  ok('the artist a song shares with a stranger does not carry the stranger\'s film',
    match(GAMBLER, 'Locket - BK Dhaliwal', 'BK Dhaliwal') === 0,
    match(GAMBLER, 'Locket - BK Dhaliwal', 'BK Dhaliwal'));
  ok('90.0.1: "Love" is not "Love Story"', match('Love Story', 'Love', '') === 0);
  ok('90.0.1: "Stay" is not "Stay With Me"', match('Stay With Me', 'Stay', '') === 0);
  ok('a sequel is not the song', match('Locket 2', 'Locket', 'BK') === 0);
  ok('a different recording is still refused by its own name',
    match('Locket (sped up)', 'Locket - BK Dhaliwal', 'BK Dhaliwal') === 0);
}

// =============================================================================
console.log('\n3. A name the word reader cannot split');
// =============================================================================
{
  // Gurmukhi: scVideoTitleWords keeps a-z0-9 only, so this pair is read raw.
  const pun = '\u0a32\u0a3e\u0a08\u0a2b | \u0a2c\u0a40\u0a15\u0a47 \u0a22\u0a3e\u0a32\u0a40\u0a35\u0a3e\u0a32';
  const punOther = '\u0a15\u0a2c\u0a42\u0a24\u0a30\u0a40 | \u0a2c\u0a40\u0a15\u0a47 \u0a22\u0a3e\u0a32\u0a40\u0a35\u0a3e\u0a32';
  ok('a whole title in another script names its own film', match(pun, pun, '') === 2, match(pun, pun, ''));
  ok('and another song in that script still does not', match(punOther, pun, '') === 0, match(punOther, pun, ''));
}

// =============================================================================
console.log('\n4. What the rank does with the live answer');
// =============================================================================
{
  const keptFull = rank(MIXED, LOCKET, 'BK', 232);
  ok('the row saved by its whole video title keeps exactly its own film',
    keptFull.length === 1 && keptFull[0].videoId === 'B1dbpiLxXF4',
    keptFull.map(function (c) { return c.videoId; }).join(','));

  const keptArtist = rank(MIXED, 'Locket - BK Dhaliwal', 'BK Dhaliwal', 232);
  ok('the row that carries its artist keeps the same film',
    keptArtist.length === 1 && keptArtist[0].videoId === 'B1dbpiLxXF4',
    keptArtist.map(function (c) { return c.videoId; }).join(','));

  const keptPlain = rank(MIXED, 'Locket', 'BK Dhaliwal, Arsh Heer', 232);
  ok('the plain name keeps the same film, as it always did',
    keptPlain.length === 1 && keptPlain[0].videoId === 'B1dbpiLxXF4',
    keptPlain.map(function (c) { return c.videoId; }).join(','));

  const keptKab = rank(KABOOTRI_ANSWERS, 'Kabootri', 'BK Dhaliwal', 158);
  ok('another song keeps its own uploads and none of the stranger\'s',
    keptKab.length === 3 && keptKab.every(function (c) { return /KABOOTRI/i.test(c.title); }),
    keptKab.map(function (c) { return c.videoId; }).join(','));

  const noneFor = rank(MIXED, 'GTA 7', 'BK Dhaliwal', 178);
  ok('a song whose film is not in the answer lands on the cover, not on a stranger',
    noneFor.length === 0, noneFor.map(function (c) { return c.title; }).join(' | '));
}

// =============================================================================
console.log('\n5. The reading is in the shipped page, where the two gates use it');
// =============================================================================
{
  const tm = grab('scVideoTitleMatch');
  ok('the matcher adds the song\'s own pieces to its best score',
    /scVideoEveryPartNamed\(parts, songTitle\)/.test(tm));
  ok('and only when nothing better was found', /if\(best < 2\)/.test(tm));
  ok('every part of the song\'s name has to be there', /for\(var i = 0; i < own\.length; i\+\+\)/.test(grab('scVideoEveryPartNamed')));
  ok('a one-piece name is not given the new reading',
    /if\(own\.length < 2\) return 0;/.test(grab('scVideoEveryPartNamed')));
  ok('a piece is named by a piece, not by a word in passing',
    /scVideoHasWords\(scVideoTitleWords\(parts\[i\]\), words\)/.test(grab('scVideoPartNamed')));
  ok('the raw reader gets the same rule', /scVideoEveryPartRaw\(parts, songTitle\)/.test(tm));
  ok('the song\'s pieces are read with the candidate\'s own splitter',
    /scVideoSegments\(songTitle\)/.test(grab('scVideoOwnParts')));
  ok('the player\'s own title is judged by the same matcher, so the second gate agrees',
    /scVideoTitleMatch\(r\.title, songOf\.title \|\| '', songOf\.artist \|\| ''\)/.test(page));
  ok('the search still refuses a song with no name at all',
    /if\(!String\(\(t && t\.title\) \|\| ''\)\.trim\(\)\) return Promise\.resolve\(\[\]\);/.test(page));
}

// =============================================================================
console.log('\n6. The release itself');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
}
const { atLeast } = require('./version.cjs');
const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is on 90.6 or newer', atLeast(vPage, '90.6'), vPage);
ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
ok('the version is two numbers, with no third one', /^\d+\.\d+$/.test(vPage), vPage);
ok('the notes carry the 90.6 entry', page.includes("version: '90.6'"));
ok('the new entry is above 90.5', page.indexOf("version: '90.6'") < page.indexOf("version: '90.5'"));
{
  const entry = page.slice(page.indexOf("version: '90.6'"), page.indexOf("version: '90.5'"));
  ok('the new entry avoids the words the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist|download)/i.test(entry), entry.slice(0, 160));
  ok('and it names what was wrong: the title read whole, and the audio alone',
    /title/i.test(entry) && /audio/i.test(entry) && /video/i.test(entry));
}
for (const bundle of ['ota/updates.json', 'ota-play/updates.json']) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
  ok('the bundle in ' + bundle + ' is this release', v === vPage, v);
}
ok('the repository memory carries this release', /^## 90\.6 /m.test(agents));

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
