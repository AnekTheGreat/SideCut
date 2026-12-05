// 90.3 harness - the hold stops being a foreground service.
//
// WHY. Google Play's review of the release would not save with one video: the app asked
// for TWO foreground-service permissions, and a declaration is per type, so
// FOREGROUND_SERVICE_DATA_SYNC wanted its own description, use case and video beside the
// player's mediaPlayback. The dataSync one was not the player - it was SideCutJobService,
// the hold a conversion run takes so the screen can go off while an album downloads.
//
// So the service goes and the row stays. hold() is still a PARTIAL_WAKE_LOCK, and a run
// still gets its progress row in the shade - posted by NotificationManager instead of by
// startForeground - which means the app declares exactly one foreground-service type (the
// player's, dev/native-play.py). What a run no longer has is the protection a foreground
// service buys against the low-memory killer; the lock cannot keep a cached process alive.
// That trade is the release, and this gate is what pins it in both directions: no service
// anywhere, and the row still there.
//
// It runs the shipped generator on a tree shaped like the one the Android workflow builds,
// runs the migration step against a tree an older generator shaped, and reads the page's
// release facts where they sit.
//
//   node dev/check-903.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
const joblockPath = path.join(ROOT, '.github', 'workflows', 'patch-joblock.py');
const holdtypePath = path.join(ROOT, 'dev', 'native-holdtype.py');
const nativePlay = fs.readFileSync(path.join(ROOT, 'dev', 'native-play.py'), 'utf8');
const patchManifest = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'patch-manifest.py'), 'utf8');
const joblock = fs.readFileSync(joblockPath, 'utf8');
const holdtype = fs.readFileSync(holdtypePath, 'utf8');

let pass = 0, fail = 0;
function ok(what, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + what); }
  else { fail++; console.log('  FAIL ' + what + (detail === undefined ? '' : '  [' + detail + ']')); }
}

// The MainActivity patch-widget.py + patch-audiofocus.py produce, before the job plugin.
const MAIN_CI = [
  'package com.SideCut.myapp;',
  '',
  'import com.getcapacitor.BridgeActivity;',
  '',
  'public class MainActivity extends BridgeActivity {',
  '    public MainActivity() {',
  '        this.initialPlugins.add(SideCutWidgetPlugin.class);',
  '        this.initialPlugins.add(SideCutAudioFocusPlugin.class);',
  '    }',
  '}',
  ''
].join('\n');

// The manifest as it stands after patch-manifest.py and dev/native-play.py: the player's
// mediaPlayback service is the one foreground service the app keeps.
const SERVICE_LINE_902 = '        <service android:name=".SideCutJobService" android:exported="false"'
  + ' android:foregroundServiceType="mediaPlayback|dataSync" />';
const DATA_SYNC_PERM = '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />';

function manifest(withStale) {
  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"',
    '    package="com.SideCut.myapp">',
    '',
    '    <uses-permission android:name="android.permission.INTERNET" />',
    '    <uses-permission android:name="android.permission.WAKE_LOCK" />',
    '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
  ];
  if (withStale) lines.push(DATA_SYNC_PERM);
  lines.push(
    '',
    '    <application',
    '        android:allowBackup="true"',
    '        android:label="@string/app_name">',
    '        <activity android:name=".MainActivity" android:exported="true" />',
    '        <service',
    '            android:name=".NativePlayService"',
    '            android:exported="false"',
    '            android:foregroundServiceType="mediaPlayback" />'
  );
  if (withStale) lines.push(SERVICE_LINE_902);
  lines.push('    </application>', '</manifest>', '');
  return lines.join('\n');
}

function tree(opts) {
  const stale = !!(opts && opts.stale);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc903-'));
  const java = path.join(dir, 'android', 'app', 'src', 'main', 'java', 'com', 'SideCut', 'myapp');
  fs.mkdirSync(java, { recursive: true });
  fs.writeFileSync(path.join(java, 'MainActivity.java'), MAIN_CI);
  fs.writeFileSync(path.join(dir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), manifest(stale));
  if (stale) {
    fs.writeFileSync(path.join(java, 'SideCutJobService.java'),
      'package com.SideCut.myapp;\n\nimport android.app.Service;\n\npublic class SideCutJobService extends Service {\n}\n');
  }
  return {
    dir,
    manifest: path.join(dir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
    main: path.join(java, 'MainActivity.java'),
    hold: path.join(java, 'SideCutJobHold.java'),
    service: path.join(java, 'SideCutJobService.java'),
    plugin: path.join(java, 'SideCutJobPlugin.java')
  };
}

function run(script, dir) {
  return execFileSync('python3', [script], { cwd: dir, encoding: 'utf8' });
}

// =============================================================================
console.log('\n1. The generator on the tree the Android workflow builds');
// =============================================================================
{
  const t = tree();
  const out = run(joblockPath, t.dir);
  const hold = fs.readFileSync(t.hold, 'utf8');
  const plugin = fs.readFileSync(t.plugin, 'utf8');
  const man = fs.readFileSync(t.manifest, 'utf8');
  const main = fs.readFileSync(t.main, 'utf8');

  ok('it writes the hold and names it', /SideCutJobHold\.java/.test(out), out.trim());

  // ---- the Java: a lock and a row, never a service ----
  ok('the hold is a plain final class, not a Service',
    /public final class SideCutJobHold \{/.test(hold) && !/extends Service/.test(hold));
  ok('it imports no service at all', !/android\.app\.Service/.test(hold) && !/ServiceInfo/.test(hold));
  ok('nothing in it calls startForeground', !/startForeground/.test(hold));
  ok('it still takes the partial wake lock',
    /PARTIAL_WAKE_LOCK/.test(hold) && /lock\.setReferenceCounted\(false\)/.test(hold) && /lock\.acquire\(\)/.test(hold));
  ok('and it still posts the run\'s row itself', /nm\.notify\(NOTIFICATION_ID/.test(hold));
  ok('the row is still a progress row', /setCategory\(NotificationCompat\.CATEGORY_PROGRESS\)/.test(hold)
    && /setOngoing\(true\)/.test(hold) && /setProgress\(100/.test(hold));
  ok('it is balanced', hold.split('{').length === hold.split('}').length, hold.length);

  // ---- the plugin: the page's questions, the same answers ----
  ok('the plugin is still the SideCutJob the page calls', /@CapacitorPlugin\(name = "SideCutJob"\)/.test(plugin));
  ok('quiet still means "no row"', /boolean quiet = Boolean\.TRUE\.equals\(call\.getBoolean\("quiet", false\)\)/.test(plugin));
  ok('the lock is taken before the row is decided',
    plugin.indexOf('SideCutJobHold.holdWake(getContext());') > 0
    && plugin.indexOf('SideCutJobHold.holdWake(getContext());') < plugin.indexOf('if (!quiet)'), 'order');
  ok('a run posts a row, a quiet hold posts none',
    /if \(!quiet\) \{[\s\S]{0,240}SideCutJobHold\.post\(/.test(plugin) && /if \(!quiet\)/.test(plugin));
  ok('the downgrade clears the row and leaves the lock', /SideCutJobHold\.clearRow\(getContext\(\)\);/.test(plugin));
  ok('release stops the row and gives the lock back', /SideCutJobHold\.stop\(getContext\(\)\);/.test(plugin));
  ok('the page\'s { running } answer is unchanged', /out\.put\("running", kept\)/.test(plugin));
  ok('it starts no service', !/startForegroundService/.test(plugin) && !/ContextCompat/.test(plugin)
    && !/Intent/.test(plugin));
  ok('and it is balanced', plugin.split('{').length === plugin.split('}').length, plugin.length);

  // ---- the manifest: one foreground-service type, the player's ----
  ok('WAKE_LOCK is in the manifest', /android\.permission\.WAKE_LOCK/.test(man));
  ok('no dataSync permission is declared', !/FOREGROUND_SERVICE_DATA_SYNC/.test(man));
  ok('no service tag for the hold', !/SideCutJobService/.test(man));
  ok('and nothing declared dataSync as a type', !/foregroundServiceType="[^"]*dataSync/.test(man));
  ok('the player\'s mediaPlayback service and permission survive',
    /android:name="\.NativePlayService"/.test(man) && /foregroundServiceType="mediaPlayback"/.test(man)
    && /FOREGROUND_SERVICE_MEDIA_PLAYBACK/.test(man));
  ok('the manifest still closes cleanly', /<\/manifest>\s*$/.test(man));

  // ---- MainActivity: one registration, the others untouched ----
  ok('the plugin is registered once', (main.match(/this\.initialPlugins\.add\(SideCutJobPlugin\.class\);/g) || []).length === 1);
  ok('and the widget and audio-focus registrations are still there',
    /SideCutWidgetPlugin\.class/.test(main) && /SideCutAudioFocusPlugin\.class/.test(main));

  // ---- a second run changes nothing ----
  const beforeHold = fs.readFileSync(t.hold, 'utf8');
  const beforeMan = fs.readFileSync(t.manifest, 'utf8');
  const again = run(joblockPath, t.dir);
  ok('a second run rewrites the same bytes', fs.readFileSync(t.hold, 'utf8') === beforeHold
    && fs.readFileSync(t.manifest, 'utf8') === beforeMan);
  ok('and does not register the plugin twice',
    (fs.readFileSync(t.main, 'utf8').match(/SideCutJobPlugin\.class/g) || []).length === 1, again.trim());
}

// =============================================================================
console.log('\n2. A tree an older generator shaped');
// =============================================================================
{
  const t = tree({ stale: true });
  ok('the tree starts with a dataSync service and its permission',
    fs.existsSync(t.service) && /FOREGROUND_SERVICE_DATA_SYNC/.test(fs.readFileSync(t.manifest, 'utf8')));
  const out = run(joblockPath, t.dir);
  const man = fs.readFileSync(t.manifest, 'utf8');
  ok('the service class is removed, not left dead in the tree', !fs.existsSync(t.service), out.trim());
  ok('its declaration is gone from the manifest', !/SideCutJobService/.test(man));
  ok('and so is the dataSync permission', !/FOREGROUND_SERVICE_DATA_SYNC/.test(man));
  ok('the player is untouched by the clean-up', /foregroundServiceType="mediaPlayback"/.test(man)
    && /android:name="\.NativePlayService"/.test(man));
}

// =============================================================================
console.log('\n3. The hand-over step proves it, and fixes a tree that disagrees');
// =============================================================================
{
  const t = tree();
  run(joblockPath, t.dir);
  const clean = run(holdtypePath, t.dir);
  ok('on a clean tree it says there is nothing to do', /already applied/.test(clean), clean.trim());
  ok('and it declares mediaPlayback as the only type', /mediaPlayback is the only/.test(clean));

  // The 90.2 shape, put back after the generator ran: this is the migration path.
  fs.appendFileSync(t.manifest, DATA_SYNC_PERM + '\n');
  fs.writeFileSync(t.manifest, fs.readFileSync(t.manifest, 'utf8').replace('</application>', SERVICE_LINE_902 + '\n    </application>'));
  const fixed = run(holdtypePath, t.dir);
  const man = fs.readFileSync(t.manifest, 'utf8');
  ok('it strips a stale dataSync permission', !/FOREGROUND_SERVICE_DATA_SYNC/.test(man), fixed.trim());
  ok('and a stale service tag', !/SideCutJobService/.test(man));
  ok('it reports what it removed', /changed:/.test(fixed), fixed.trim());
  ok('the player\'s declaration is still there', /foregroundServiceType="mediaPlayback"/.test(man));

  // A hold that tries to be a service again is a failed build, not a warning.
  const bad = tree();
  run(joblockPath, bad.dir);
  fs.writeFileSync(bad.hold, fs.readFileSync(bad.hold, 'utf8')
    .replace('if (!posted) { return; }', 'startForeground(1, null);\n        if (!posted) { return; }'));
  let status = 0, message = '';
  try { run(holdtypePath, bad.dir); } catch (e) { status = e.status; message = String(e.stdout || '') + String(e.stderr || ''); }
  ok('a hold that calls startForeground fails the step', status !== 0, String(status));
  ok('and says why (a foreground service needs the type 90.3 removed)',
    /startForeground/.test(message) && /foreground service/.test(message), message.trim());
}

// =============================================================================
console.log('\n4. One declaration left, and it is the player\'s');
// =============================================================================
{
  ok('the job plugin asks for no foreground service type',
    /PERMISSIONS = \[\n    'android\.permission\.WAKE_LOCK',\n\]/.test(joblock));
  ok('and it writes no service tag', !/<service android:name/.test(joblock));
  ok('the player still declares mediaPlayback', /foregroundServiceType="mediaPlayback"/.test(nativePlay)
    && /FOREGROUND_SERVICE_MEDIA_PLAYBACK/.test(nativePlay));
  ok('the manifest patch still brings the mediaPlayback permission',
    /FOREGROUND_SERVICE_MEDIA_PLAYBACK/.test(patchManifest));
  ok('the hand-over no longer patches a service type into the hold',
    !/FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK/.test(holdtype));
}

// =============================================================================
console.log('\n5. The page did not move');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  ok('a run still asks for the hold without the quiet flag', /var quiet = !job;/.test(page));
  ok('a song still asks for it quietly', /quiet: quiet/.test(page));
  ok('the completion notifications are untouched',
    /scNotifyProgress\('SideCut', String\(text \|\| 'Conversions finished'\), 100, true\);/.test(page)
    && /scNotifyProgress\('SideCut export', v\.label, v\.pct, v\.done\)/.test(page));
  ok('the player and the key door are untouched',
    /function scTransportPause\(/.test(page) && /window\.__scNativeKey = function\(cmd\)/.test(page));
}

// =============================================================================
console.log('\n6. This release');
// =============================================================================
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.3 or newer (' + ver + ')', atLeast(ver, '90.3'));
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.3 entry sits above 90.2', /version: '90\.3'[\s\S]{0,3000}?version: '90\.2'/.test(page));
{
  const entry = (page.split("version: '90.3'")[1] || '').slice(0, 3000);
  ok('and it says the hold is no longer a foreground service',
    /no longer runs as a foreground service|stops being a background service/.test(entry), entry.slice(0, 120));
  ok('and that the row and the notification are unchanged', /progress row|still shows its progress/.test(entry));
}
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  ok('the root manifest is this release (' + root.version + ')', atLeast(root.version, ver));
}
ok('the repo memory carries this release', /^## 90\.3 /m.test(agents));

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
