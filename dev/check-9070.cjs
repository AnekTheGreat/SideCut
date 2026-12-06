// 90.7 harness - the song that was kept as the wrong song, and the songs that started
// themselves.
//
// Two reports in one message: "fix streaming downloading it downloads the wrong fucking
// song", and "why is it randomly playing when I have another song playing and it randomly
// decides when to start and stop".
//
// 1. THE KEEP ROAD SAVED THE PREVIOUS SONG.
//
//    scStreamCropFile() reuses the audio it already has in memory instead of reading it
//    again. It asked only whether the entry was `scStreamState.curId` - but the blob in
//    hand is the one the last COMPLETED read produced, and `curId` changes the instant the
//    next song starts. So keeping a row inside that window (tap it, tap Keep before its own
//    read lands; or skip, then keep straight away) took the previous song's audio and filed
//    it under the new song's name. `scStreamState.blobId` was already recording which song
//    the read was for, so that is what decides now.
//
// 2. TWO ROADS STARTED THE DECK WITHOUT BEING ASKED.
//
//    scWidgetResumeCheck() returned early while the DECK was playing and never called the
//    widget bridge, so a resume request (a widget tap, or a headset press that landed while
//    a song from the shelf was the thing sounding) stayed pending in the plugin and was
//    answered later - on the 10-second poll, or on the next foreground - by
//    scResumeRestoredSong(), which put a LIBRARY song on the deck and played it over
//    whatever was already sounding. The deck's pause was read as "nothing is playing".
//    Now the bridge is always read (the read is what consumes the request), and the request
//    is obeyed only when nothing at all is sounding.
//
//    And the music video tab started the song itself: scVideoNoVideo() called
//    scVideoSong(true) whenever the tab landed on a song with no film - so opening the tab
//    on a paused song began playback - and scVideoFollow() started the deck on a skip even
//    while it had been paused. Both now give the sound back only when the tab had actually
//    taken it away (the scVideoState.songWasPlaying flag scVideoHoldSong sets).
//
// What is checked here:
//   * scStreamCropFile is DRIVEN twice - a read for another song must not be saved, and a
//     read for this song must be reused;
//   * the resume request is consumed on every ask, obeyed only when nothing is sounding,
//     and its 40-second retry poll asks the whole app, not the deck;
//   * scResumeRestoredSong stands down while anything is sounding;
//   * the video tab hands the sound back only to a song that was playing;
//   * this release's facts (page, shell cache, one notes entry, both bundles, AGENTS).
//
//   node dev/check-9070.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
const { atLeast } = require('./version.cjs');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const at = page.indexOf('async function ' + name + '(');
  const i = at >= 0 ? at : page.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 1); }
  }
  throw new Error('unbalanced function ' + name);
}

// The audio behind each blob address this harness can hand out. A read is only ever
// right when the bytes come back with the name of the song that asked for them.
const BLOBS = {
  'blob:A-old': 'A-OLD-AUDIO',
  'blob:B-old': 'B-OWN-AUDIO',
  'blob:unknown': 'UNKNOWN-AUDIO',
  'blob:B-fresh': 'B-FRESH-AUDIO'
};

// The shipped keep road, cut out of the page and run against a state of the world.
async function keep(state) {
  const ctx = {
    scStreamState: state,
    scStreamById: function () { return { videoId: 'VID-' + state.curId, title: 'Song ' + state.curId }; },
    scStreamCacheGet: function () { return null; },
    scStreamResolve: async function () { return 'https://example.invalid/' + state.curId; },
    scStreamReadProgress: async function () { return 'blob:' + state.curId + '-fresh'; },
    scSafeName: function (s) { return String(s).replace(/[^A-Za-z0-9]+/g, '-'); },
    fetch: async function (u) { return { blob: async function () { return new Blob([BLOBS[String(u)] || 'NOTHING'], { type: 'audio/mp4' }); } }; },
    URL: { revokeObjectURL: function () {} },
    Blob: Blob, File: File,
    console: console
  };
  vm.createContext(ctx);
  vm.runInContext(grab('scStreamCropFile'), ctx);
  const file = await ctx.scStreamCropFile({ streamId: 'B', name: 'Song B' }, function () {});
  return await file.text();
}

async function main() {
  console.log('1. Keeping a song keeps that song');
  // The audio in hand belongs to song A; song B is the one being kept.
  const stale = await keep({ curId: 'B', blobId: 'A', blobUrl: 'blob:A-old' });
  ok('a read that belongs to the previous song is never saved as this one',
    stale === 'B-FRESH-AUDIO', stale);
  const own = await keep({ curId: 'B', blobId: 'B', blobUrl: 'blob:B-old' });
  ok('and a read that belongs to this song is still reused', own === 'B-OWN-AUDIO', own);
  const noId = await keep({ curId: 'B', blobId: '', blobUrl: 'blob:unknown' });
  ok('an unlabelled read is not trusted either', noId === 'B-FRESH-AUDIO', noId);
  const crop = grab('scStreamCropFile');
  ok('the keep road asks which song the read was for, not only which is current',
    /String\(scStreamState\.blobId \|\| ''\) === id/.test(crop));
  ok('and the read records that song when it lands',
    /scStreamState\.blobId = String\(scStreamState\.curId \|\| ''\)/.test(page));

  console.log('\n2. Nothing starts while something is sounding');
  const check = grab('scWidgetResumeCheck');
  ok('the widget bridge is read even while the deck is playing (the read is the consumer)',
    check.indexOf('scWidgetBridge()') > -1 && !/if\(!activeAudio\(\)\.paused\) return;/.test(check));
  ok('a request that arrives over something already sounding is dropped, not obeyed',
    /if\(scKeySoundPlaying\(\)\)\{ scResumePollStop\(\); return; \}/.test(check));
  ok('the reading of the request happens before anything is asked to play',
    check.indexOf('scWidgetBridge()') < check.indexOf('scResumeRestoredSong()'));
  const restored = grab('scResumeRestoredSong');
  ok('the resume road stands down while the shelf song, the film or the deck is sounding',
    /if\(scKeySoundPlaying\(\)\)\{ scResumeMiss\('something is already sounding'\); return true; \}/.test(restored));
  ok('and it does so before it reaches for the deck',
    restored.indexOf('something is already sounding') < restored.indexOf('var a = activeAudio();'));
  const poll = grab('scResumePollStart');
  ok('the retry poll asks the whole app whether anything is playing',
    /playingNow = scKeySoundPlaying\(\)/.test(poll));
  ok('and it no longer reads the deck alone', !/playingNow = !activeAudio\(\)\.paused/.test(poll));
  ok('the whole-app test exists and knows about the shelf, the film and the deck',
    /function scKeySoundPlaying\(/.test(page) &&
    /scStreamState\.audio/.test(grab('scKeySoundPlaying')));

  console.log('\n3. The music video tab follows the song, it does not start it');
  const noVideo = grab('scVideoNoVideo');
  ok('a song is given back only if the tab had taken it away',
    /if\(scVideoState\.songWasPlaying\)\{ scVideoState\.songWasPlaying = false; scVideoSong\(true\); \}/.test(noVideo));
  ok('and it is no longer started unconditionally',
    (noVideo.match(/scVideoSong\(true\)/g) || []).length === 1, (noVideo.match(/scVideoSong\(true\)/g) || []).length);
  const follow = grab('scVideoFollow');
  ok('a skip only resumes a deck that was sounding',
    /var wasSounding = !!scVideoState\.songWasPlaying;/.test(follow) && /if\(wasSounding\) scVideoSong\(true\);/.test(follow));
  ok('and it does not start the deck regardless of state',
    (follow.match(/scVideoSong\(true\)/g) || []).length === 1);

  console.log('\n4. The release itself');
  const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  ok('the page is on 90.7 or newer', atLeast(vPage, '90.7'), vPage);
  ok('the shell cache is on the same version', sw.indexOf('sidecut-shell-v' + vPage) > -1, vPage);
  ok('the version is two numbers, with no third one', /^\d+\.\d+$/.test(vPage), vPage);
  ok('the notes carry the 90.7 entry', page.indexOf("version: '90.7'") > -1);
  ok('the new entry is above 90.6', page.indexOf("version: '90.7'") < page.indexOf("version: '90.6'"));
  const entry = page.slice(page.indexOf("version: '90.7'"), page.indexOf("version: '90.6'"));
  ok('the new entry avoids the words the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist|download)/i.test(entry), entry.slice(0, 200));
  ok('and it names both faults: the wrong audio, and starting by itself',
    /wrong/i.test(entry) && /(start|playing)/i.test(entry));
  for (const bundle of ['ota/updates.json', 'ota-play/updates.json']) {
    let v = null;
    try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
    ok('the bundle in ' + bundle + ' is this release', v === vPage, v);
  }
  ok('the repository memory carries this release', /^## 90\.7 /m.test(agents));

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}

main().catch(function (e) { console.log('  FAIL harness threw: ' + (e && e.message)); process.exit(1); });
