// 90.4 harness - the door a paused session's press is handed to, and the patch that
// puts it in the app.
//
// Named 9040 because dev/check-904.cjs is already 90.3.1's gate; the version is 90.4.
//
// The owner's report, for the fifth time: the press that undoes a pause on headphones
// does nothing. 90.1.5, 90.1.6, 90.1.7 and 90.3.1 all changed what the app DOES with a
// press - and every one of them assumes a press arrives. The platform rule for this
// exact state says it does not:
//
//   developer.android.com/guide/topics/media-apps/mediabuttons - from Android 8 the
//   system sends a media button to the last app whose session played audio; "if the
//   session is not active and it has a media button receiver, Android sends the event
//   to the receiver ... If the session does not have a media button receiver the system
//   discards the media button event and nothing will happen."
//
// A paused player is not the active session, so the pause was delivered while the app
// was playing and the play was thrown away. `SideCutKeys` never called
// setMediaButtonReceiver, so there was no door to hand it to.
//
// What is checked here:
//   * the shipped Java templates carry that door, one mapping and a de-dupe;
//   * dev/native-keys.py really writes both classes, the manifest receiver and the
//     window catcher into a project, and a second run changes not one byte;
//   * the page's key door still answers the commands the Java sends, stop included;
//   * this release's facts (page, shell cache, one notes entry, both bundles).
//
// Nothing here is a copy of the shipped code: the Java is read where it sits, and the
// python half is RUN against a fake project made for the test.
//
//   node dev/check-9040.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const keysJava = fs.readFileSync(path.join(ROOT, 'dev', 'sidecut-keys.java.txt'), 'utf8');
const buttonJava = fs.readFileSync(path.join(ROOT, 'dev', 'sidecut-button.java.txt'), 'utf8');
const patchPy = fs.readFileSync(path.join(ROOT, 'dev', 'native-keys.py'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
// `window.__scNativeKey = function(cmd){ ... };` is an assignment, not a declaration.
function grabAssign(expr) {
  const i = page.indexOf(expr);
  if (i < 0) throw new Error('missing assignment ' + expr);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', i + expr.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(i, k + 2); }
  }
  throw new Error('unterminated assignment ' + expr);
}

// =============================================================================
console.log('\n1. The app\'s own session names a door for a press it is not chosen for');
// =============================================================================
ok('the session sets a media button receiver',
  /s\.setMediaButtonReceiver\(PendingIntent\.getBroadcast\(/.test(keysJava));
ok('the receiver intent is android.intent.action.MEDIA_BUTTON',
  /setAction\(Intent\.ACTION_MEDIA_BUTTON\)/.test(keysJava));
ok('it targets SideCutButtons', /new Intent\(activity, SideCutButtons\.class\)/.test(keysJava));
ok('the pending intent cannot be spoofed by another app (FLAG_IMMUTABLE)',
  /PendingIntent\.FLAG_IMMUTABLE/.test(keysJava));
ok('and it is update-current, so one receiver exists per app',
  /PendingIntent\.FLAG_UPDATE_CURRENT/.test(keysJava));
ok('the session is still kept active and still declares every transport action',
  /s\.setActive\(true\);/.test(keysJava) &&
  /PlaybackState\.ACTION_PLAY \| PlaybackState\.ACTION_PAUSE/.test(keysJava) &&
  /PlaybackState\.ACTION_SKIP_TO_NEXT/.test(keysJava) &&
  /PlaybackState\.ACTION_SKIP_TO_PREVIOUS/.test(keysJava));
ok('the receiver is named when the session is created, not after it exists',
  keysJava.indexOf('setMediaButtonReceiver(') < keysJava.indexOf('session = s;'));
ok('a refused receiver can never stop the session being created',
  /try \{[\s\S]{0,900}?setMediaButtonReceiver[\s\S]{0,400}?\} catch \(Exception ignored\) \{ \}/.test(keysJava));

// =============================================================================
console.log('\n2. One press, one mapping, whichever door it came through');
// =============================================================================
ok('there is one mapping function', /public static boolean acceptKey\(KeyEvent e\)/.test(keysJava));
ok('the session callback goes through it',
  /onMediaButtonEvent\(Intent intent\)[\s\S]{0,1000}?SideCutKeys\.acceptKey\(\(KeyEvent\) extra\)/.test(keysJava));
ok('the callback still answers the framework, so a press is never acted on twice',
  /onMediaButtonEvent\(Intent intent\)[\s\S]{0,900}?return true;/.test(keysJava));
{
  const map = keysJava.slice(keysJava.indexOf('private static String commandFor('),
                              keysJava.indexOf('private static void send('));
  ok('HEADSETHOOK and PLAY_PAUSE are a toggle',
    /KEYCODE_HEADSETHOOK:\s*\n\s*case KeyEvent\.KEYCODE_MEDIA_PLAY_PAUSE:\s*\n\s*return "toggle";/.test(map));
  ok('MEDIA_PLAY is play', /case KeyEvent\.KEYCODE_MEDIA_PLAY:\s*\n\s*return "play";/.test(map));
  ok('MEDIA_PAUSE is pause', /case KeyEvent\.KEYCODE_MEDIA_PAUSE:\s*\n\s*return "pause";/.test(map));
  ok('MEDIA_NEXT is next', /case KeyEvent\.KEYCODE_MEDIA_NEXT:\s*\n\s*return "next";/.test(map));
  ok('MEDIA_PREVIOUS is prev', /case KeyEvent\.KEYCODE_MEDIA_PREVIOUS:\s*\n\s*return "prev";/.test(map));
  ok('a stop is still a stop, the 90.1.5 rule, not a second pause',
    /case KeyEvent\.KEYCODE_MEDIA_STOP:\s*\n\s*return "stop";/.test(map));
}
ok('a non-media key is left alone (the window catcher cannot eat volume or back)',
  /private static boolean isTransportKey\(int code\)/.test(keysJava) &&
  /default:\s*\n\s*return false;/.test(keysJava.slice(keysJava.indexOf('private static boolean isTransportKey'),
                                                      keysJava.indexOf('private static String commandFor'))));
ok('a key-up is swallowed, so nothing downstream acts on the same press twice',
  /if \(e\.getAction\(\) == KeyEvent\.ACTION_UP\) return true;/.test(keysJava));
ok('a held key is not a new press', /if \(e\.getRepeatCount\(\) > 0\) return true;/.test(keysJava));
ok('the same key twice inside 300 ms is answered once',
  /SAME_KEY_MS = 300/.test(keysJava) &&
  /if \(code == lastKeyCode && \(now - lastKeyAt\) < SAME_KEY_MS\) return true;/.test(keysJava));
ok('the guard is stamped before the command is sent, not after',
  keysJava.indexOf('lastKeyAt = now;') < keysJava.indexOf('send(commandFor(code));'));
ok('the press still lands on the page door, by name',
  /window\.__scNativeKey&&window\.__scNativeKey\('" \+ cmd \+ "'\)/.test(keysJava));
ok('the page is written to on the UI thread', /w\.post\(new Runnable\(\)/.test(keysJava));
ok('the page state bridge is unchanged', /addJavascriptInterface\(new FromPage\(\), "SideCutKeys"\)/.test(keysJava));
ok('the patch script writes BOTH classes and names the receiver',
  /BUTTON_SOURCE/.test(patchPy) && /SideCutButtons\.java/.test(patchPy) &&
  /setMediaButtonReceiver/.test(keysJava));

// =============================================================================
console.log('\n3. The receiver the system hands the press to');
// =============================================================================
ok('SideCutButtons is a BroadcastReceiver', /public final class SideCutButtons extends BroadcastReceiver/.test(buttonJava));
ok('it answers only a media-button intent',
  /Intent\.ACTION_MEDIA_BUTTON\.equals\(intent\.getAction\(\)\)/.test(buttonJava));
ok('it reads the key out of the intent', /intent\.getParcelableExtra\(Intent\.EXTRA_KEY_EVENT\)/.test(buttonJava));
ok('it hands the key to the one mapping', /SideCutKeys\.acceptKey\(\(KeyEvent\) extra\)/.test(buttonJava));
ok('it aborts an ordered broadcast once the press is obeyed',
  /if \(isOrderedBroadcast\(\)\) abortBroadcast\(\);/.test(buttonJava));
ok('it can never take the process down',
  /catch \(Exception ignored\) \{[\s\S]{0,300}?\n    \}/.test(buttonJava));
ok('it plays no audio itself', !/MediaPlayer|startService|\.play\(/.test(buttonJava));

// =============================================================================
console.log('\n4. The patch that puts them into a real project');
// =============================================================================
const MAIN_TMPL = 'package com.SideCut.myapp;\n\n'
  + 'import android.os.Bundle;\n'
  + 'import com.getcapacitor.BridgeActivity;\n'
  + 'import java.util.ArrayList;\n'
  + 'import java.util.List;\n\n'
  + 'public class MainActivity extends BridgeActivity {\n'
  + '    public MainActivity() {\n'
  + '        this.initialPlugins.add(SideCutWidgetPlugin.class);\n'
  + '    }\n'
  + '}\n';
const MANIFEST_TMPL = '<?xml version="1.0" encoding="utf-8"?>\n'
  + '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n'
  + '    <application\n'
  + '        android:allowBackup="true"\n'
  + '        android:label="@string/app_name">\n'
  + '        <activity android:name=".MainActivity" android:exported="true" />\n'
  + '    </application>\n'
  + '</manifest>\n';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-keys-'));
const javaDir = path.join(tmp, 'android', 'app', 'src', 'main', 'java', 'com', 'SideCut', 'myapp');
const mainManifest = path.join(tmp, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
fs.mkdirSync(javaDir, { recursive: true });
fs.writeFileSync(path.join(javaDir, 'MainActivity.java'), MAIN_TMPL);
fs.writeFileSync(mainManifest, MANIFEST_TMPL);

function runPatch() {
  return execFileSync('python3', [path.join(ROOT, 'dev', 'native-keys.py')],
    { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

let first = '', second = '';
let threw = null;
try { first = runPatch(); } catch (e) { threw = e; }
ok('the patch runs against a fresh project', !threw, threw && (threw.stderr || threw.message));
if (!threw) {
  const keysFile = path.join(javaDir, 'SideCutKeys.java');
  const buttonFile = path.join(javaDir, 'SideCutButtons.java');
  const writtenKeys = fs.existsSync(keysFile) ? fs.readFileSync(keysFile, 'utf8') : '';
  const writtenButton = fs.existsSync(buttonFile) ? fs.readFileSync(buttonFile, 'utf8') : '';
  const writtenMain = fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8');
  const writtenManifest = fs.readFileSync(mainManifest, 'utf8');

  ok('SideCutKeys.java is written', writtenKeys.length > 1000, writtenKeys.length);
  ok('the package placeholder is replaced', writtenKeys.includes('package com.SideCut.myapp;') && !writtenKeys.includes('__PKG__'));
  ok('the written session names the receiver', /setMediaButtonReceiver\(PendingIntent\.getBroadcast\(/.test(writtenKeys));
  ok('SideCutButtons.java is written', writtenButton.includes('class SideCutButtons'));
  ok('its package is replaced too', writtenButton.includes('package com.SideCut.myapp;') && !writtenButton.includes('__PKG__'));

  ok('MainActivity attaches the session on create and on every return',
    (writtenMain.match(/SideCutKeys\.attach\(this\)/g) || []).length === 2);
  ok('MainActivity keeps exactly one onCreate', (writtenMain.match(/public void onCreate\(/g) || []).length === 1);
  ok('and one onResume', (writtenMain.match(/public void onResume\(\)/g) || []).length === 1);
  ok('and one window catcher', (writtenMain.match(/public boolean dispatchKeyEvent\(/g) || []).length === 1);
  ok('the window catcher goes through the same mapping', /SideCutKeys\.acceptKey\(event\)/.test(writtenMain));
  ok('a non-media key still reaches the rest of the app', /return super\.dispatchKeyEvent\(event\);/.test(writtenMain));
  ok('the hidden player is not given the keys (only the real window answers)',
    /getClass\(\) == MainActivity\.class && SideCutKeys\.acceptKey\(event\)/.test(writtenMain));
  ok('the base class still runs first', /super\.onCreate\(savedInstanceState\);/.test(writtenMain));
  ok('the plugin list the widget installs is untouched', /initialPlugins\.add\(SideCutWidgetPlugin\.class\);/.test(writtenMain));
  ok('the class still closes', writtenMain.trimEnd().endsWith('}'));
  {
    let depth = 0, balanced = true;
    for (const c of writtenKeys) { if (c === '{') depth++; else if (c === '}') { depth--; if (depth < 0) balanced = false; } }
    ok('SideCutKeys.java is brace-balanced', balanced && depth === 0, 'depth=' + depth);
    let d2 = 0, bal2 = true;
    for (const c of writtenButton) { if (c === '{') d2++; else if (c === '}') { d2--; if (d2 < 0) bal2 = false; } }
    ok('SideCutButtons.java is brace-balanced', bal2 && d2 === 0, 'depth=' + d2);
  }

  ok('the manifest declares the receiver exactly once',
    (writtenManifest.match(/SideCutButtons/g) || []).length === 1);
  ok('it is exported, because the sender is the system',
    /android:name="\.SideCutButtons"\s*\n\s*android:exported="true"/.test(writtenManifest));
  ok('it filters android.intent.action.MEDIA_BUTTON',
    /<intent-filter>\s*\n\s*<action android:name="android\.intent\.action\.MEDIA_BUTTON" \/>/.test(writtenManifest));
  ok('the filter closes and the receiver is a whole element',
    /<\/intent-filter>\s*\n\s*<\/receiver>/.test(writtenManifest));
  ok('it is inside the application element',
    writtenManifest.indexOf('SideCutButtons') < writtenManifest.indexOf('</application>'));
  ok('the rest of the manifest survives',
    writtenManifest.includes('.MainActivity') && writtenManifest.trimEnd().endsWith('</manifest>'));

  const snapshot = [writtenKeys, writtenButton, writtenMain, writtenManifest];
  try { second = runPatch(); } catch (e) { threw = e; }
  ok('a second run is not an error', !threw, threw && (threw.stderr || threw.message));
  ok('a second run says there was nothing to do', /nothing to change/.test(second), second.trim());
  const after = [fs.readFileSync(keysFile, 'utf8'), fs.readFileSync(buttonFile, 'utf8'),
                 fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8'),
                 fs.readFileSync(mainManifest, 'utf8')];
  ok('and it changes not one byte', snapshot.every((s, i) => s === after[i]));

  // A project that has no MainActivity is refused rather than half-patched.
  const bare = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-keys-bare-'));
  let refused = null;
  try { execFileSync('python3', [path.join(ROOT, 'dev', 'native-keys.py')], { cwd: bare, encoding: 'utf8' }); }
  catch (e) { refused = e; }
  ok('a project with no MainActivity is refused', !!refused, refused ? 'exit ' + refused.status : 'it succeeded');
  ok('the refusal names the missing half', refused && /no MainActivity\.java/.test(String(refused.stdout || '') + String(refused.stderr || '')),
    refused && (refused.stdout || '').trim());
  try { fs.rmSync(bare, { recursive: true, force: true }); } catch (e) { }
}
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { }

// =============================================================================
console.log('\n5. The page half still speaks the commands the Java sends');
// =============================================================================
{
  const door = grabAssign('window.__scNativeKey = function(cmd)');
  for (const cmd of ['play', 'pause', 'next', 'prev', 'stop', 'toggle']) {
    ok("the key door answers '" + cmd + "'", new RegExp("what === '" + cmd + "'").test(door));
  }
  ok('a play press goes through the one door that wakes the mixer',
    /what === 'play'\)\{[\s\S]{0,1600}?scTransportPlay\('the headphones'\)/.test(door));
  ok('a pause press on a sounding deck goes through the shared pause',
    /scTransportPause\('the headphones'\)/.test(door));
  ok('a stop press goes back to the top of the song',
    /what === 'stop'\)\{[\s\S]{0,700}?currentTime = 0/.test(door));
  ok('the page reports what the sound is really doing back to the native session',
    /window\.SideCutKeys\.state\(_keyPlaying \? 'playing' : 'paused'\)/.test(page));
  ok('the page tells BOTH sessions, not just the app\'s own (90.3.1, unchanged)',
    /window\.SideCutKeys\.state\(_keyPlaying \? 'playing' : 'paused'\)/.test(page) &&
    /mediaSetPlaybackState\(/.test(page));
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
ok('the page is on 90.4 or newer', atLeast(vPage, '90.4'), vPage);
ok('the shell cache is on the same version', sw.includes('sidecut-shell-v' + vPage), vPage);
ok('the version is two numbers, with no third one', /^\d+\.\d+$/.test(vPage), vPage);
ok('the notes carry the 90.4 entry', page.includes("version: '90.4'"));
ok('the new entry is above 90.3.1',
  page.indexOf("version: '90.4'") < page.indexOf("version: '90.3.1'"));
{
  const entry = page.slice(page.indexOf("version: '90.4'"), page.indexOf("version: '90.3.1'"));
  ok('the new entry avoids the words the Play channel filters',
    !/(streaming|streams?\b|from the source|pinned artist|download)/i.test(entry), entry.slice(0, 140));
  ok('the entry says the fix is native, so the page alone is not promised to fix it',
    /native/i.test(entry));
  ok('and it names the press as what changed', /press/i.test(entry));
}
for (const bundle of ['ota/updates.json', 'ota-play/updates.json']) {
  let v = null;
  try { v = JSON.parse(fs.readFileSync(path.join(ROOT, bundle), 'utf8')).version; } catch (e) { }
  ok('the bundle in ' + bundle + ' is this release', v === vPage, v);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
