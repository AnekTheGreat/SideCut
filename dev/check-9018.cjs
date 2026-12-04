// 90.1.8 harness - the notification the owner asked to stop getting.
//
// The report, over a screenshot of the shade: two SideCut rows, one of them
// "SideCut widget / page -> copy -> the copy is 10896032 of 8172009 bytes". That row is
// GhostDiag: every breadcrumb in the widget chain was written to the trail Settings ->
// Widget shows AND posted as a notification on its own channel, so a diagnostic read
// ended up sitting next to the song. The trail is wanted; the notification is not.
//
// This gate reads the Java generator where it sits (the APK is built from what it writes)
// and the page's release facts.
//
//   node dev/check-9018.cjs
const fs = require('fs');
const path = require('path');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const ghost = fs.readFileSync(path.join(ROOT, 'dev', 'ghost-host.py'), 'utf8');

let pass = 0, fail = 0;
function ok(what, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + what); }
  else { fail++; console.log('  FAIL ' + what + (detail === undefined ? '' : '  [' + detail + ']')); }
}

// =============================================================================
console.log('\n1. Nothing in the widget chain posts to the shade any more');
// =============================================================================
{
  ok('GhostDiag no longer builds a notification', !/\.notify\(NOTIF/.test(ghost), 'nm.notify is still there');
  ok('it no longer creates the channel that carried them', !/createNotificationChannel/.test(ghost));
  ok('and the "SideCut widget" notification title is gone', !/setContentTitle\("SideCut widget"\)/.test(ghost));
  ok('the big-text style that made a breadcrumb a paragraph is gone too', !/BigTextStyle/.test(ghost));
  ok('note() does not post anything', !/\n        post\(ctx, what\);/.test(ghost));
  ok('there is no post() method left at all', !/private static void post\(Context ctx, String what\)/.test(ghost));
}

// =============================================================================
console.log('\n2. The old notification is taken away, and the trail is kept');
// =============================================================================
{
  ok('note() hands off to silence() instead', /silence\(ctx\);/.test(ghost));
  ok('silence() cancels the notification the old builds posted', /nm\.cancel\(NOTIF\)/.test(ghost));
  ok('and deletes its channel, so the category leaves the phone too',
    /deleteNotificationChannel\(CHANNEL\)/.test(ghost));
  ok('the id and the channel it has to name are still constants',
    /NOTIF = 7712/.test(ghost) && /CHANNEL = "sidecut_ghost"/.test(ghost));
  ok('the trail settings -> widget reads is untouched',
    /sp\.edit\(\)\.putString\("ghostDiag", sb\.toString\(\)\)\.apply\(\)/.test(ghost)
    && /MAX_LINES = 12/.test(ghost));
  ok('the breadcrumb still cannot break what it describes', /catch \(Exception ignored\)/.test(ghost));
  ok('and the file says why the shade is not a log', /THE SHADE IS NOT A LOG/.test(ghost));
}

// =============================================================================
console.log('\n3. The rest of the app is not part of this');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  ok('the key door and its announcement are untouched',
    /window\.__scNativeKey = function\(cmd\)/.test(page) && /a press arrived \(/.test(page));
  ok('the widget settings pane still has its trail box',
    /id="widgetGhostDiag"/.test(page) && /getGhostDiag/.test(page));
}

// =============================================================================
console.log('\n4. This release');
// =============================================================================
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.1.8 or newer (' + ver + ')', atLeast(ver, '90.1.8'));
// 90.2 - repinned: the version rule makes the release after 90.1.9 "90.2", which is two
// numbers, so the shape is two parts or three with a single-digit third.
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.1.8 entry sits above 90.1.7',
  /version: '90\.1\.8'[\s\S]{0,4000}?version: '90\.1\.7'/.test(page));
ok('and it names the notification it removed',
  /SideCut widget/.test((page.split("version: '90.1.8'")[1] || '').slice(0, 3000)));
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  ok('the root manifest is this release (' + root.version + ')', atLeast(root.version, ver));
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
