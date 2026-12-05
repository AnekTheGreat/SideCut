// 90.2 harness - the row that named the song.
//
// The report, over the shade: "I don't need a notifacation for what song is playing the
// ONLY TIME I need a notifacation is a download finishing smth added to a library or a
// new release". The row was "ASK 'EM · Sukha, Prodg / Playing on SideCut" with a
// progress bar - which is not the media card at all. It is SideCutJobService: the hold
// that gives a playing song a partial wake lock AND a dataSync foreground service, whose
// notification carries the track's name.
//
// A foreground service cannot run without a notification, so the row cannot be hidden
// while that service exists. The fix is to give a song only the half it needs - the lock
// - and keep the service for the work that genuinely has to survive the freezer: a
// download, an export, a conversion.
//
// This gate drives the shipped hold block in a vm and reads the Java generator that
// builds the service.
//
//   node dev/check-902.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const joblock = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'patch-joblock.py'), 'utf8');

let pass = 0, fail = 0;
function ok(what, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + what); }
  else { fail++; console.log('  FAIL ' + what + (detail === undefined ? '' : '  [' + detail + ']')); }
}

function sliceHold() {
  // From the bridge helpers, so scJobCall comes with it - the hold is driven through
  // the same door the page uses, not a stub of it.
  const start = page.indexOf('  function scJobPlugin(){');
  const end = page.indexOf('  function scRunJobStart(title, sub){');
  if (start < 0 || end < 0 || end < start) return '';
  return page.slice(start, end);
}

function buildHold(plugin) {
  const calls = [];
  const fake = plugin === false ? undefined : {
    hold(d) { calls.push({ m: 'hold', d }); return Promise.resolve({ running: true }); },
    update(d) { calls.push({ m: 'update', d }); return Promise.resolve(); },
    release() { calls.push({ m: 'release' }); return Promise.resolve(); },
  };
  const sandbox = {
    console, Promise,
    scRunJob: { depth: 0, release: null, native: false, title: 'Conversion', notedAt: 0 },
    scStreamSong() { return { name: 'So High', artist: 'Diljit Dosanjh' }; },
    allTracks: [{ id: 't1', name: 'Bobby', artist: 'Me' }],
    queue: ['t1'], queueIndex: 0,
  };
  sandbox.window = sandbox;
  sandbox.Capacitor = fake ? { Plugins: { SideCutJob: fake } } : undefined;
  vm.createContext(sandbox);
  vm.runInContext(sliceHold(), sandbox, { filename: 'hold.js' });
  return { s: sandbox, calls };
}

const holds = (calls) => calls.filter((c) => c.m === 'hold');
const releases = (calls) => calls.filter((c) => c.m === 'release');

// =============================================================================
console.log('\n1. A song asks for the lock, and nothing else');
// =============================================================================
{
  const { s, calls } = buildHold(true);
  s.scHoldWant('stream');
  const h = holds(calls);
  ok('a playing song still takes the hold', h.length === 1, String(h.length));
  ok('and it is the quiet one - no foreground service, so no row',
    h[0] && h[0].d && h[0].d.quiet === true, JSON.stringify(h[0] && h[0].d));
  ok('the sheet still names the song, for a run that takes it over later',
    h[0] && h[0].d && h[0].d.title === 'So High \u00b7 Diljit Dosanjh', String(h[0] && h[0].d && h[0].d.title));
  ok('asking twice does not hold twice', (s.scHoldWant('stream'), holds(calls).length) === 1);
  s.scHoldDrop('stream');
  ok('the song ending gives the lock back', releases(calls).length === 1);
  ok('and posts nothing on the way out', holds(calls).length === 1);

  const deck = buildHold(true);
  deck.s.scHoldWant('deck');
  const dh = holds(deck.calls)[0];
  ok('a downloaded song takes the quiet hold too', dh && dh.d.quiet === true);
  ok('and its title is the deck song', dh && dh.d.title === 'Bobby \u00b7 Me', String(dh && dh.d.title));
}

// =============================================================================
console.log('\n2. A run still gets the service it needs');
// =============================================================================
{
  const { s, calls } = buildHold(true);
  s.scRunJob.title = 'Converting 3 songs';
  s.scHoldWant('job');
  let h = holds(calls);
  ok('a run takes the hold with the service', h.length === 1 && h[0].d.quiet === false,
    JSON.stringify(h.map((c) => c.d)));
  ok('and the service carries the run, not a song', h[0].d.title === 'Converting 3 songs'
    && h[0].d.sub === '', JSON.stringify(h[0].d));

  const both = buildHold(true);
  both.s.scHoldWant('stream');          // song: quiet
  both.s.scRunJob.title = 'Exporting';
  both.s.scHoldWant('job');             // run joins: must get the service
  h = holds(both.calls);
  ok('a run joining a song re-takes the hold', h.length === 2, String(h.length));
  ok('and the re-take is NOT quiet', h[1] && h[1].d.quiet === false, JSON.stringify(h[1] && h[1].d));
  ok('and names the run', h[1] && h[1].d.title === 'Exporting', String(h[1] && h[1].d.title));
  both.s.scHoldDrop('stream');
  ok('the song ending does not stop the run\'s service', releases(both.calls).length === 0);
  ok('and nothing is re-held for the song that left', holds(both.calls).length === 2);
  both.s.scHoldDrop('job');
  ok('the last owner releases once', releases(both.calls).length === 1);

  const jobFirst = buildHold(true);
  jobFirst.s.scHoldWant('job');
  jobFirst.s.scHoldWant('stream');
  ok('a song joining a run\'s service takes no second hold', holds(jobFirst.calls).length === 1,
    String(holds(jobFirst.calls).length));
  jobFirst.s.scHoldDrop('job');
  ok('the run ending does not release the song\'s lock', releases(jobFirst.calls).length === 0);
  ok('the run ending downgrades the same hold to quiet, so the row goes',
    holds(jobFirst.calls).length === 2 && holds(jobFirst.calls)[1].d.quiet === true,
    JSON.stringify(holds(jobFirst.calls).map((c) => c.d)));
  ok('and the quiet hold names the song that is still playing',
    holds(jobFirst.calls)[1].d.title === 'So High \u00b7 Diljit Dosanjh',
    String(holds(jobFirst.calls)[1].d.title));
  jobFirst.s.scHoldDrop('stream');
  ok('the song ending releases it once', releases(jobFirst.calls).length === 1);

  const none = buildHold(true);
  none.s.scHoldWant('nobody');
  none.s.scHoldDrop('nobody');
  ok('an owner that is not a thing holds nothing', none.calls.length === 0, String(none.calls.length));

  const noPlugin = buildHold(false);
  let threw = '';
  try { noPlugin.s.scHoldWant('stream'); noPlugin.s.scHoldDrop('stream'); }
  catch (e) { threw = e.message; }
  ok('a build with no plugin still cannot throw', threw === '', threw);
}

// =============================================================================
console.log('\n3. The service only exists for a run');
// =============================================================================
// REPINNED IN 90.3, with a note at each place that moved. This section read the Java as
// "a run starts a dataSync foreground service and a song does not" - which is exactly what
// 90.2 shipped. 90.3 took the service out of the app (it was the second Google Play
// declaration; the row is now posted with NotificationManager), so the same contract is
// asserted one layer down: a song posts no row, a run posts one, and nothing in the hold
// is a foreground service any more.
{
  ok('the plugin reads the quiet flag', /boolean quiet = Boolean\.TRUE\.equals\(call\.getBoolean\("quiet", false\)\);/.test(joblock));
  ok('and posts no row when it is set', /if \(!quiet\) \{[\s\S]{0,240}SideCutJobHold\.post\(/.test(joblock));
  ok('the lock is still taken either way', /SideCutJobHold\.holdWake\(getContext\(\)\);/.test(joblock));
  ok('a progress refresh cannot post a row that is not up',
    /void refresh\(Context ctx, int pct\) \{\n        if \(!posted\) \{ return; \}/.test(joblock));
  // The old assertion here was "the run still gets a real dataSync foreground service".
  ok('and the hold is not a foreground service at all',
    !/startForeground\(/.test(joblock) && !/extends Service/.test(joblock) && !/ServiceInfo/.test(joblock));
  ok('release still stops it and gives the lock back',
    /public void release\(PluginCall call\) \{[\s\S]{0,200}SideCutJobHold\.stop\(getContext\(\)\);/.test(joblock));
  ok('the progress notification is unchanged for a run', /setCategory\(NotificationCompat\.CATEGORY_PROGRESS\)/.test(joblock));
}

// =============================================================================
console.log('\n4. The notifications that were asked for still happen');
// =============================================================================
{
  ok('a finished conversion or export says so (done = true)',
    /scNotifyProgress\('SideCut', String\(text \|\| 'Conversions finished'\), 100, true\);/.test(page));
  ok('an export reports its own completion', /scNotifyProgress\('SideCut export', v\.label, v\.pct, v\.done\)/.test(page));
  ok('a new release from a pinned artist still announces',
    /notifyProgress\(\{ title: head, body: line, pct: 100, done: true \}\)/.test(page));
  ok('and it does not ride on the hold at all', /scReleaseAlert/.test(page));
}

// =============================================================================
console.log('\n5. Nothing else moved');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  ok('the player is untouched - the transport still pauses and plays',
    /function scTransportPause\(/.test(page) && /function scTransportPlay\(/.test(page));
  ok('the key door is untouched', /window\.__scNativeKey = function\(cmd\)/.test(page));
  ok('the widget trail is untouched', /id="widgetGhostDiag"/.test(page));
}

// =============================================================================
console.log('\n6. This release');
// =============================================================================
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.2 or newer (' + ver + ')', atLeast(ver, '90.2'));
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.2 entry sits above 90.1.9',
  /version: '90\.2'[\s\S]{0,4000}?version: '90\.1\.9'/.test(page));
ok('and it says a song no longer adds a notification',
  /no longer adds a notification|Listening no longer adds/.test((page.split("version: '90.2'")[1] || '').slice(0, 3000)));
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  ok('the root manifest is this release (' + root.version + ')', atLeast(root.version, ver));
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
