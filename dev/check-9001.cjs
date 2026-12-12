// 90.0.1 harness - one highlight, and the film is the song.
//
// The owner: "LYRICS LETTER BY LETTER ISNT ACCUATE MAKE THAT THE ONLY OPTION AND FIX
// MUSIC VIDEOS MAKE THAT WORK ACTAULLY WITH THE CORRECT SONG NOT SOME RANDOM AHH SONG".
//
// Two halves, one release:
//
//   * LETTER BY LETTER IS THE ONLY HIGHLIGHT. The two chips (word-by-word, letter-by-
//     letter) and their saved settings are gone; every sheet lights letter by letter.
//     And the letters are no longer a width-share of the word's window: `scLetterGroups`
//     breaks a word into syllables, `scLetterTimes` puts each syllable's vowel on the
//     second the recording makes (scWordStartsForWindow) and the consonants in front of
//     it in the hundredths before, so "strange" is not swept as if the vowel were four
//     tenths of the way in.
//   * THE VIDEO IS THE SONG. 85.3.14 asked whether a candidate's title NAMED the track,
//     which was true for any title that merely opened with the song's first word - so a
//     song called "Love" was named by "Love Story", and the first of those played. The
//     matcher now compares TITLE SEGMENTS (bracketed tags removed, split on "-", "|",
//     ":", "/") and demands the segment BE the song or be it plus credits; a song with
//     no name is searched for by nothing, and the player's own title is checked before a
//     film is played at all.
//
// `scLetterGroups`/`scLetterTimes` and the video matcher/rank are the SHIPPED ones, cut
// out of index.html and run in a vm. The pacer, the load, the search and the start are
// read where they sit.
// Looked at? No - no phone, no catalogue and nothing played. What is proven is which
// titles count as this song, what a letter's own second is, and what the page does with
// them - not that Gemini/the catalogue returns good results for a particular song.
//
//   node dev/check-9001.cjs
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

// ─── 1. a word's syllables ────────────────────────────────────────────────────
console.log('\n1. A word is a run of syllables');
{
  const ctx = { Math, String, Number, Array, Object, RegExp, isFinite, parseInt, console };
  vm.createContext(ctx);
  vm.runInContext(grab('scLetterGroups'), ctx);
  const groups = ctx.scLetterGroups;

  let g = groups('strange');
  ok('"strange" is two syllables', g && g.length === 2, g && g.length);
  ok('...the "a" is the first vowel', g && g[0].vowel.length === 1 && g[0].vowel[0] === 3);
  ok('...the "str" in front of it leads that syllable', g &&
    JSON.stringify(g[0].lead) === JSON.stringify([0, 1, 2]), g && JSON.stringify(g[0].lead));
  ok('...the "ng" after it is its tail', g &&
    JSON.stringify(g[0].tail) === JSON.stringify([4, 5]), g && JSON.stringify(g[0].tail));
  ok('...and the final "e" is its own syllable', g && g[1].vowel[0] === 6);

  g = groups('hello');
  ok('"hello" is two syllables with "h" leading the first', g && g.length === 2 &&
    JSON.stringify(g[0].lead) === JSON.stringify([0]), g && JSON.stringify(g[0].lead));

  g = groups('a');
  ok('a one-vowel word is one syllable with nothing around it',
    g && g.length === 1 && g[0].vowel[0] === 0 && !g[0].lead.length && !g[0].tail.length);

  g = groups('beam');
  ok('a vowel run is one sound, not one sound per letter', g && g.length === 1 &&
    JSON.stringify(g[0].vowel) === JSON.stringify([1, 2]), g && JSON.stringify(g[0].vowel));

  g = groups('shh');
  ok('a word with no vowel has no syllable model', g === null);

  g = groups('你好世界');
  ok('every Han character is its own sound', g && g.length === 4 &&
    g[3].vowel[0] === 3, g && g.length);

  g = groups('');
  ok('an empty word answers nothing', g === null);
}

// ─── 2. where each letter is sung ─────────────────────────────────────────────
console.log('\n2. Each letter has its own second');
{
  const ctx = {
    Math, String, Number, Array, Object, RegExp, isFinite, parseInt, console,
    scLetterGroups: null, scWordStartsForWindow: null
  };
  vm.createContext(ctx);
  const leadDecl = (page.match(/var SC_LETTER_LEAD_MAX = [^;]+;/) || [])[0];
  if (!leadDecl) throw new Error('SC_LETTER_LEAD_MAX is missing');
  vm.runInContext([leadDecl,
    grab('scLetterGroups'), grab('scWordStartsForWindow'), grab('scLetterTimes')
  ].join('\n'), ctx);

  const timesFor = (txt, from, to, env, hop) => ctx.scLetterTimes(txt, from, to, env, hop);

  // NO ENVELOPE: the vowels still land where the syllables fall, not by letter width.
  let t = timesFor('strange', 10, 10.6);
  ok('a word with no measurement still gets a second per letter', t && t.length === 7,
    t && t.length);
  ok('...in order, never backwards', t && t.every((v, i) => !i || v >= t[i - 1]), t && JSON.stringify(t));
  ok('...inside the word\'s own window', t && t.every(v => v >= 10 && v <= 10.6), t && JSON.stringify(t));
  ok('...with the onset consonants before the vowel they lead',
    t && t[0] <= t[3] && t[1] <= t[3] && t[2] <= t[3], t && JSON.stringify(t));
  ok('...and the second syllable\'s vowel after the first syllable\'s tail',
    t && t[6] >= t[3], t && JSON.stringify(t));

  // THE RECORDING SAYS WHERE THE SYLLABLES ARE: rises at 10.00 s and 10.30 s.
  const hop = 0.02, env = new Array(700).fill(0.1);
  env[500] = 1; env[515] = 1;
  t = timesFor('strange', 10, 10.6, env, hop);
  ok('the first vowel lands on the measured rise (after its onset)',
    t && t[3] >= 10 && t[3] <= 10.15, t && t[3]);
  ok('the second vowel lands on its own rise, not on a share of the word',
    t && Math.abs(t[6] - 10.3) < 0.03, t && t[6]);
  ok('the "str" in front of it is in the hundredths before that rise',
    t && t[0] <= t[3] && t[2] <= t[3] && (t[3] - t[2]) > 0, t && JSON.stringify(t));
  ok('...and the syllable still begins where the word does',
    t && t[0] === 10, t && JSON.stringify(t));

  // THREE SYLLABLES, THREE RISES.
  const env3 = new Array(900).fill(0.1);
  env3[500] = 1; env3[520] = 1; env3[545] = 1;
  t = timesFor('melody', 10, 11, env3, hop);
  ok('a three-syllable word follows three rises',
    t && Math.abs(t[1] - 10.0) < 0.06 && Math.abs(t[3] - 10.4) < 0.03 && Math.abs(t[5] - 10.9) < 0.05,
    t && JSON.stringify(t));

  // CJK: one character per sound, each on its own rise.
  const env4 = new Array(900).fill(0.1);
  env4[500] = 1; env4[520] = 1; env4[540] = 1; env4[560] = 1;
  t = timesFor('你好世界', 10, 11.4, env4, hop);
  ok('a Han word lands one character per rise',
    t && t.length === 4 && Math.abs(t[0] - 10.0) < 0.03 && Math.abs(t[3] - 11.2) < 0.05,
    t && JSON.stringify(t));

  ok('a word with no vowel is left to the old weighted share', timesFor('shh', 1, 2) === null);
  ok('a word whose window is empty is not paced', timesFor('hello', 5, 5) === null);
  ok('a single-vowel word still has a second', (() => {
    const r = timesFor('I', 3, 3.4);
    return r && r.length === 1 && r[0] === 3;
  })());
}

// ─── 3. the pacer and the page use it ────────────────────────────────────────
console.log('\n3. The sheet always lights letter by letter');
{
  const pace = grab('scPaceWords');
  ok('the pacer asks for each letter\'s own second', /scLetterTimes\(w\.textContent/.test(pace));
  // 91.6 - THE POLL NO LONGER FLIPS A `lit` CLASS. The letters' own seconds are still
  // what decides when each one lights, but they are handed to the frame runner
  // (scFillTimes -> scSweepStart, drawn by scSweepTick) instead of being compared in the
  // 50 ms poll: the light then crosses the letter continuously. Same seconds, same
  // weighted fallback - asserted where they are now.
  ok('...and fills each letter from its own second',
    /scFillTimes\(ltimes, litFrom, litTo, wts\)/.test(pace) && /scSweepStart\(plan\)/.test(pace));
  ok('...keeping the weighted share for a word it cannot read',
    /var wts = \[\];/.test(pace) && /scLetterWeight\(ls\[lw\]\.textContent/.test(pace));
  ok('...using this song\'s measured envelope when it has one',
    /scWordEnv\.id === scWordTrackId\(\)/.test(pace));

  ok('letter-by-letter is not a setting any more',
    page.includes('let lyricsLetterByLetter = true;') &&
    !/dbGet\('meta','lyricsLetterByLetter'\)/.test(page));
  ok('word-by-word is not a setting any more',
    page.includes('let lyricsWordByWord = true;') &&
    !/dbGet\('meta','lyricsWordByWord'\)/.test(page));
  ok('neither chip exists in the sheet any more',
    !page.includes('lyricsWordBtn') && !page.includes('lyricsLetterBtn'));
  ok('no toggle handler is left behind',
    !page.includes('lyricsLetterByLetter = !lyricsLetterByLetter') &&
    !page.includes('lyricsWordByWord = !lyricsWordByWord'));
  ok('the chips painter paints no chips',
    !/w\.textContent = 'Word-by-word: '/.test(page) && !/l\.textContent = 'Letter-by-letter: '/.test(page));
  ok('a new sheet no longer reveals a chip',
    !/\$\('lyricsWordBtn'\)\.style\.display/.test(page));
  ok('the explanation is about one mode', /How the lyrics follow the song/.test(page));
}

// ─── 4. which titles are this song ───────────────────────────────────────────
console.log('\n4. A title that contains the song is not the song');
{
  const creditDecl = (page.match(/var SC_VIDEO_CREDIT_WORDS = \{[\s\S]*?\n  \};/) || [])[0];
  if (!creditDecl) throw new Error('SC_VIDEO_CREDIT_WORDS is missing');
  const markerDecl = (page.match(/var SC_VIDEO_CREDIT_MARKERS = \{[^\n]*\};/) || [])[0];
  if (!markerDecl) throw new Error('SC_VIDEO_CREDIT_MARKERS is missing');
  // 90.8 - the rank also reads the channel and the whole-film share, so its helpers and
  // their constants belong in this sandbox too. Nothing in this gate is repinned.
  const otherDecl = (page.match(/var SC_VIDEO_OTHER_CUT = [^\n]+/) || [])[0];
  if (!otherDecl) throw new Error('SC_VIDEO_OTHER_CUT is missing');
  const ctx = {
    Math, String, Number, Array, Object, RegExp, isFinite, parseInt, console,
    SC_VQ_FULL_SHARE: 0.5, SC_VQ_WHOLE_SHARE: 0.85,
    scVideoAudioEl: function () { return { duration: 200 }; }
  };
  vm.createContext(ctx);
  vm.runInContext([creditDecl, markerDecl, otherDecl,
    grab('scVideoTitleWords'), grab('scVideoAllWords'), grab('scVideoHasWords'),
    grab('scVideoSegments'), grab('scVideoRunAt'), grab('scVideoExtraOk'),
    grab('scVideoSegmentScore'), grab('scVideoNameReadings'), grab('scVideoRawKey'),
    // 90.6 - the matcher reads the song's own name as its pieces too, so the helpers that
    // do that have to be in this sandbox or the matcher throws. The assertions below are
    // untouched: a song's single-piece name is scored by the rule this gate was written for.
    grab('scVideoOwnParts'), grab('scVideoPartNamed'), grab('scVideoEveryPartNamed'),
    grab('scVideoEveryPartRaw'),
    grab('scVideoCreditNames'), grab('scVideoChannelWords'),
    grab('scVideoChannelOfficial'), grab('scVideoOtherCut'),
    grab('scVideoTitleMatch'), grab('scVideoTitleNames'), grab('scVideoRank')
  ].join('\n'), ctx);
  const match = ctx.scVideoTitleMatch;

  ok('the report: "Love Story" is not the song "Love"',
    match('Artist - Love Story (Official Video)', 'Love', 'Artist') === 0,
    match('Artist - Love Story (Official Video)', 'Love', 'Artist'));
  ok('"Love Me Like You Do" is not "Love"',
    match('Artist - Love Me Like You Do', 'Love', 'Artist') === 0);
  ok('"Stay With Me" is not "Stay"', match('Sam Smith - Stay With Me', 'Stay', 'Sam Smith') === 0);
  ok('"Song 2" is not "Song"', match('Artist - Song 2', 'Song', 'Artist') === 0);
  ok('"Love Story" IS "Love Story"', match('Taylor Swift - Love Story', 'Love Story', 'Taylor Swift') === 2);
  ok('a credited artist in front of the name is fine',
    match('Artist - Song Title (Official Video)', 'Song Title', 'Artist') === 2);
  ok('a bracket tag is decoration, not the name',
    match('Song Title [4K] (Official Music Video)', 'Song Title', 'Artist') === 2);
  ok('a credited feature is the same song, scored weaker',
    match('Song Title ft. Someone', 'Song Title', 'Artist') === 1,
    match('Song Title ft. Someone', 'Song Title', 'Artist'));
  ok('a remaster of the same title is the same song',
    match('Artist - Song Title (Remastered 2011)', 'Song Title', 'Artist') === 2);
  ok('"Song 2011" is the same song, "Song 2" is the sequel',
    match('Artist - Song Title 2011', 'Song Title', 'Artist') === 1 &&
    match('Artist - Song Title 2', 'Song Title', 'Artist') === 0);
  ok('a piped title is split into its parts',
    match('Song Title | Artist', 'Song Title', 'Artist') === 2);
  ok('a library row titled "Artist - Song" matches the film "Song"',
    match('Song About It', 'Artist - Song About It', 'Artist') === 2,
    match('Song About It', 'Artist - Song About It', 'Artist'));
  ok('a song with no name is matched by nothing',
    match('Anything At All', '', '') === 0 && match('Anything At All', '   ', '') === 0);
  ok('a non-Latin name is still read',
    match('Artist - तुम ही हो', 'तुम ही हो', 'Artist') === 2,
    match('Artist - तुम ही हो', 'तुम ही हो', 'Artist'));
  ok('...and a different non-Latin name is still not it',
    match('Artist - केसरिया', 'तुम ही हो', 'Artist') === 0);

  const t = { title: 'Love', artist: 'Artist', duration: 200 };
  const ranked = ctx.scVideoRank([
    { title: 'Artist - Love Story (Official Video)', owner: 'Artist', duration: 200 },
    { title: 'Artist - Love Me Like You Do', owner: 'Artist', duration: 200 },
    { title: 'Artist - Love (Official Video)', owner: 'Artist', duration: 200 }
  ], t);
  ok('the one that IS the song is chosen over the ones that start with it',
    ranked.length === 1 && /^Artist - Love \(/.test(ranked[0].title),
    ranked.map(r => r.title).join(' | '));
  ok('nothing that is not the song is ever offered',
    ctx.scVideoRank([{ title: 'Artist - Love Story', owner: 'Artist', duration: 200 }], t).length === 0);
  ok('a song with no name offers no results at all',
    ctx.scVideoRank([{ title: 'Anything', owner: 'Artist', duration: 200 }], { title: '', artist: 'Artist' }).length === 0);
  ok('the exact name outranks the credited one',
    (() => {
      const r = ctx.scVideoRank([
        { title: 'Artist - Song Title ft. Someone', owner: 'Artist', duration: 200 },
        { title: 'Artist - Song Title', owner: 'Artist', duration: 200 }
      ], { title: 'Song Title', artist: 'Artist', duration: 200 });
      return r.length === 2 && r[0].title === 'Artist - Song Title';
    })());
}

// ─── 5. the tab's wiring ─────────────────────────────────────────────────────
console.log('\n5. The tab cannot play someone else\'s film');
{
  const load = grab('scVideoLoad');
  ok('the player\'s own title is checked before a film is played',
    /scVideoTitleMatch\(r\.title, songOf\.title/.test(load));
  ok('...and a film that is not this song steps to the next result',
    /scVideoNext\(\);/.test(load) && /trying the next result/.test(load));
  ok('...giving up on the cover when none of them is this song',
    /scVideoNoVideo\(songOf, 'The videos found were not this song/.test(load));
  ok('...and a catalogue clip is judged by its own id, not its title',
    /if\(r && r\.title && !cand\.own\)/.test(load));

  const search = grab('scVideoSearch');
  ok('a song with no title is not searched for', /if\(!String\(\(t && t\.title\) \|\| ''\)\.trim\(\)\) return Promise\.resolve\(\[\]\);/.test(search));

  const start = sliceFn('function scVideoStart(', 'scVideoStart');
  ok('a song with no title gets the cover, not a guess',
    /This song has no title to match a video against/.test(start));

  const rank = grab('scVideoRank');
  ok('the rank gates every row on its title match', /var wrong = nameScore === 0;/.test(rank));
  ok('...and no longer lets everything through when there is nothing to match',
    !/want\.length \? rows\.filter/.test(rank) && /var namedRows = rows\.filter/.test(rank));
  ok('...preferring the title that IS the song', /if\(nameScore >= 2\) s \+= 14;/.test(rank));
  ok('a new song forgets how many films it was offered',
    /scVideoState\.wrongFilms = 0;/.test(sliceFn('function scVideoStart(', 'scVideoStart')));
}

// ─── 6. the release itself ───────────────────────────────────────────────────
console.log('\n6. The release itself');
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) {
    scripts++;
    try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
  }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');

  // 90.0.2 repinned the two version facts below to the number now shipped, and 90.0.3, 90.0.4,
  // 90.1 and 90.1.5 moved them again (the card, the mix length, the Home placement, the daily
  // mix, the save, the bar and the headphone key door are those releases' work; this harness is
  // 90.0.1's letters and matcher and keeps driving exactly what it always did).
  // 90.1.5 repinned them a step further: "this release or newer" through dev/version.cjs, and a
  // third part is legal again because 85.3.9 -> 85.4 did not end the patch digit - it only has
  // to stay 0-9.
  // Nothing else in this harness was touched: the letters, the matcher and the wiring it
  // drives are the 90.0.1 contract and are still the shipped ones. (The notes assertions still
  // name 90.0.1 on purpose - that entry is still in the list, and it is what this shipped.)
  const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  ok('the page carries this release (90.1 or newer)', require('./version.cjs').atLeast(vPage, '90.1'), vPage);
  const parts = String(vPage || '').split('.');
  ok('...two parts, or three with a single-digit third',
    parts.length === 2 || (parts.length === 3 && /^\d$/.test(String(parts[2]))), vPage);
  ok('the shell cache carries the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
  ok('the notes carry the 90.0.1 entry', page.includes("version: '90.0.1'"));
  ok('the new entry is above 90.0',
    page.indexOf("version: '90.0.1'") < page.indexOf("version: '90.0'"));
  const entry = page.slice(page.indexOf("version: '90.0.1'"), page.indexOf("version: '90.0', date"));
  ok('the entry avoids the words the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist)/i.test(entry),
    (entry.match(/(streaming|streams?\b|from the source|pinned artist)/i) || [])[0]);
  const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
  ok('the entry has its four lines', items === 4, items);

  for (const ch of ['ota', 'ota-play']) {
    const man = JSON.parse(fs.readFileSync(path.join(ROOT, ch, 'updates.json'), 'utf8'));
    ok(ch + '/updates.json carries this release (90.1 or newer)', require('./version.cjs').atLeast(man.version, '90.1'), man.version);
  }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
