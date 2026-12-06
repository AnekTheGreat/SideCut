// 90.1.9 harness - the row that was still in the shade after the fix shipped.
//
// The report, over a second screenshot of the same row: "WTF IS THIS REMOVE IT". 90.1.8
// stopped GhostDiag posting a notification, and cancelled the old one whenever another
// breadcrumb was written. What it left out is that Android keeps a posted notification
// across an app update: install the fixed APK, open it, and the row the previous build
// posted can still be sitting there with nothing to clear it until a widget press.
//
// So this release clears it when the app is opened: GhostDiag.clear(), one plugin method
// that calls it, and a page that asks for it at boot and on return to the foreground.
//
// The generator is RUN here, twice, on a synthetic tree shaped like the workflow's -
// not merely read - because what the APK ships is what it writes.
//
//   node dev/check-9019.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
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

// The exact shape the Android workflow hands this generator: patch-widget.py's provider
// with its play line, a plugin with the anchor the switch block goes above, and a
// manifest with something to append the activities to.
const PROVIDER = `package com.SideCut.myapp;

public class SideCutWidgetProvider extends AppWidgetProvider {
    static void pushAll(Context ctx) {
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget);
        rv.setOnClickPendingIntent(R.id.wPlay, pi(ctx, "playpause", ""));
    }
}
`;

const PLUGIN_FRESH = `package com.SideCut.myapp;

public class SideCutWidgetPlugin extends Plugin {
    @PluginMethod
    public void getPendingPlaylist(PluginCall call) {
        call.resolve();
    }

    // Live job progress in the Android shade
    @PluginMethod
    public void notifyProgress(PluginCall call) {
        call.resolve();
    }
}
`;

const PLUGIN_OLD_PATCHED = PLUGIN_FRESH.replace(
  '    // Live job progress in the Android shade',
  `    @PluginMethod
    public void ghostAskResume(PluginCall call) {
        JSObject out = new JSObject();
        call.resolve(out);
    }

    // Live job progress in the Android shade`);

const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="SideCut">
    </application>
</manifest>
`;

function makeTree(pluginSrc) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc9019-'));
  const dev = path.join(dir, 'dev');
  const java = path.join(dir, 'android', 'app', 'src', 'main', 'java', 'com', 'SideCut', 'myapp');
  fs.mkdirSync(dev, { recursive: true });
  fs.mkdirSync(java, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'dev', 'ghost-host.py'), path.join(dev, 'ghost-host.py'));
  fs.writeFileSync(path.join(dir, 'capacitor.config.json'),
    JSON.stringify({ appId: 'com.SideCut.myapp' }) + '\n');
  fs.writeFileSync(path.join(dir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), MANIFEST);
  fs.writeFileSync(path.join(java, 'SideCutWidgetProvider.java'), PROVIDER);
  fs.writeFileSync(path.join(java, 'SideCutWidgetPlugin.java'), pluginSrc);
  return { dir, java, dev };
}

function runGenerator(tree) {
  return execFileSync('python3', [path.join(tree.dev, 'ghost-host.py')],
    { cwd: tree.dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

// =============================================================================
console.log('\n1. The generator produces a row-clearing app');
// =============================================================================
{
  const tree = makeTree(PLUGIN_FRESH);
  let out = '', err = null;
  try { out = runGenerator(tree); } catch (e) { err = e; }
  ok('the generator runs on a tree shaped like the workflow\'s', err === null, err && err.message);

  const diag = fs.existsSync(path.join(tree.java, 'GhostDiag.java'))
    ? fs.readFileSync(path.join(tree.java, 'GhostDiag.java'), 'utf8') : '';
  const plugin = fs.readFileSync(path.join(tree.java, 'SideCutWidgetPlugin.java'), 'utf8');
  const provider = fs.readFileSync(path.join(tree.java, 'SideCutWidgetProvider.java'), 'utf8');

  ok('GhostDiag.java is written beside the plugin', diag.length > 0);
  ok('it has a public clear(Context) the plugin can call',
    /public static void clear\(Context ctx\) \{\s*silence\(ctx\);\s*\}/.test(diag));
  ok('clear() is the same cancel as silence(), not a second way of doing it',
    (diag.match(/nm\.cancel\(NOTIF\)/g) || []).length === 1);
  ok('nothing in GhostDiag builds a notification',
    !/\.notify\(NOTIF/.test(diag) && !/createNotificationChannel/.test(diag)
    && !/setContentTitle\("SideCut widget"\)/.test(diag) && !/BigTextStyle/.test(diag));
  ok('the ids it names are still the ones the old builds posted',
    /NOTIF = 7712/.test(diag) && /CHANNEL = "sidecut_ghost"/.test(diag));
  ok('the trail Settings -> Widget reads is written exactly as before',
    /sp\.edit\(\)\.putString\("ghostDiag", sb\.toString\(\)\)\.apply\(\)/.test(diag));

  ok('the plugin gained a clearGhostDiag method',
    /public void clearGhostDiag\(PluginCall call\)/.test(plugin));
  ok('and it is a @PluginMethod, so the page can reach it',
    /@PluginMethod\s+public void clearGhostDiag\(PluginCall call\)/.test(plugin));
  ok('it calls GhostDiag.clear on the plugin\'s own context',
    /GhostDiag\.clear\(getContext\(\)\);/.test(plugin));
  ok('it resolves even when the clear throws',
    /catch \(Exception ignored\) \{\s*\}\s*call\.resolve\(\);/.test(plugin));
  ok('the switch methods this file has always added are still added',
    /public void ghostAskResume\(PluginCall call\)/.test(plugin)
    && /public void getGhostDiag\(PluginCall call\)/.test(plugin)
    && /public void setGhostPlay\(PluginCall call\)/.test(plugin));
  ok('the play button still goes through the trampoline',
    /ghostPlayOn\(ctx\) \? ghostPi\(ctx\) : pi\(ctx, "playpause", ""\)/.test(provider));
  ok('the hidden player and the trampoline are still declared',
    /GhostHostActivity/.test(fs.readFileSync(
      path.join(tree.dir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8')));
  ok('the run says what it wrote', /ghost-host: OK - /.test(out), out.trim());

  // A second run is a fixed point, not another copy of the block.
  let second = '';
  try { second = runGenerator(tree); } catch (e) { second = 'FAILED: ' + e.message; }
  ok('a second run changes nothing', /nothing to change/.test(second), second.trim());
  ok('and ghostAskResume was not written twice',
    (plugin.match(/public void ghostAskResume\(PluginCall call\)/g) || []).length === 1);
  ok('and clearGhostDiag was not written twice',
    (plugin.match(/public void clearGhostDiag\(PluginCall call\)/g) || []).length === 1);
}

// =============================================================================
console.log('\n2. A tree an older generator patched still gets the clear');
// =============================================================================
{
  const tree = makeTree(PLUGIN_OLD_PATCHED);
  let out = '', err = null;
  try { out = runGenerator(tree); } catch (e) { err = e; }
  ok('the generator runs on an already-patched tree', err === null, err && err.message);
  const plugin = fs.readFileSync(path.join(tree.java, 'SideCutWidgetPlugin.java'), 'utf8');
  ok('the clear is added', /public void clearGhostDiag\(PluginCall call\)/.test(plugin));
  ok('the switch block is not added a second time',
    (plugin.match(/public void ghostAskResume\(PluginCall call\)/g) || []).length === 1,
    (plugin.match(/public void ghostAskResume\(PluginCall call\)/g) || []).length);
  ok('and clearGhostDiag is there exactly once',
    (plugin.match(/public void clearGhostDiag\(PluginCall call\)/g) || []).length === 1);
}

// =============================================================================
console.log('\n3. The page asks for it when the app is opened');
// =============================================================================
{
  ok('there is one scGhostClearRow()', (page.match(/function scGhostClearRow\(\)/g) || []).length === 1);
  ok('it only asks when the plugin has the method',
    /if\(!P \|\| typeof P\.clearGhostDiag !== 'function'\) return;/.test(page));
  ok('it swallows the rejection an older APK answers with',
    /P\.clearGhostDiag\(\{\}\);\s*if\(p && typeof p\.catch === 'function'\) p\.catch\(function\(\)\{\}\);/.test(page));
  ok('it is called as the app boots', /window\.__scGhostClearRow = scGhostClearRow;\s*try\{ scGhostClearRow\(\); \}/.test(page));
  ok('and again when the app comes back to the foreground',
    /visibilityState !== 'visible'\) return;\s*\/\/ 90\.1\.9[\s\S]{0,200}scGhostClearRow\(\);/.test(page));
  // 90.7 - THE MARKER THIS LOOKED FOR IS GONE, AND ITS PREMISE WITH IT.
  // This asked whether `if(!activeAudio().paused) return;` existed - the pending-resume
  // check standing down while the deck played - and whether the shade clear sat behind it.
  // 90.7 took that early return out of the resume check on purpose: it now reads the
  // request every time and obeys it only when nothing is sounding, because a request left
  // pending in the plugin was answered later and started a song by itself. So the marker
  // cannot be the test any more; the intent is stated directly instead - the shade clear
  // never sits behind a playback test of any kind, and never inside the resume check.
  ok('it is NOT the pending-resume check, which no longer stands down at all',
    !/if\(!activeAudio\(\)\.paused\) return;/.test(page)
    && !/clearGhostDiag[\s\S]{0,200}?scKeySoundPlaying/.test(page)
    && !/scKeySoundPlaying[\s\S]{0,200}?clearGhostDiag/.test(page));
  ok('it says nothing, toasts nothing and logs nothing',
    !/scGhostClearRow[\s\S]{0,200}?toast\(/.test(page)
    && !/clearGhostDiag[\s\S]{0,200}?ghostStep/.test(page));
}

// =============================================================================
console.log('\n4. Nothing else moved');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  ok('the key door and its announcement are untouched',
    /window\.__scNativeKey = function\(cmd\)/.test(page) && /a press arrived \(/.test(page));
  ok('the widget settings pane still has its trail', /id="widgetGhostDiag"/.test(page));
  ok('and still reads it from getGhostDiag', /getGhostDiag/.test(page));
  ok('the page still reports its own steps to the trail', /function scGhostStep\(txt\)/.test(page));
  ok('there is still no notification posting for the trail',
    !/new Notification\([\s\S]{0,80}SideCut widget/.test(page));
}

// =============================================================================
console.log('\n5. This release');
// =============================================================================
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.1.9 or newer (' + ver + ')', atLeast(ver, '90.1.9'));
// 90.2 - repinned: the version rule makes the release after 90.1.9 "90.2", which is two
// numbers, so the shape is two parts or three with a single-digit third.
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.1.9 entry sits above 90.1.8',
  /version: '90\.1\.9'[\s\S]{0,4000}?version: '90\.1\.8'/.test(page));
ok('and it names the row it takes out of the shade',
  /SideCut widget/.test((page.split("version: '90.1.9'")[1] || '').slice(0, 3000)));
ok('and says the song notification is not it',
  /is untouched|not a diagnostic/.test((page.split("version: '90.1.9'")[1] || '').slice(0, 3000)));
{
  const root = JSON.parse(fs.readFileSync(path.join(ROOT, 'updates.json'), 'utf8'));
  ok('the root manifest is this release (' + root.version + ')', atLeast(root.version, ver));
}

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
