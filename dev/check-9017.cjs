// 90.1.7 harness - the wiring that makes the native key door exist at all.
//
// The owner, on a build that was fully up to date: "the fucking unpause still doesn't
// work". It was not the buds and it was not the page. The signed 90.1.6 APK was
// downloaded from its release, unzipped and read: SideCutKeys.class is in it, with all
// four 90.1.6 fields (lastState, page, pending, session), its attach/send/state methods
// and its rebind code - and NOTHING in the whole APK calls attach. MainActivity declares
// only <init> and onResume, and that onResume is dev/native-play.py's (stopping the
// native player), not the key door.
//
// WHY. dev/native-play.py writes `public void onResume()` into MainActivity before it
// calls dev/native-keys.py. 90.1.6's guard was "refuse to shadow a method the tree
// already declares" - a duplicate method is a compile error - so the guard fired on the
// normal path, returned 1 BEFORE appending onCreate, and native-play.py discarded that
// return value. Every build since has shipped a MediaSession implementation nobody
// started, so the app owned no session and a bud press reached nobody.
//
// This gate drives the fixed generator against the exact MainActivity shape the Android
// workflow produces, and reads the two files that have to agree about it.
//
//   node dev/check-9017.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { atLeast } = require('./version.cjs');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const nativeKeys = fs.readFileSync(path.join(ROOT, 'dev', 'native-keys.py'), 'utf8');
const nativePlay = fs.readFileSync(path.join(ROOT, 'dev', 'native-play.py'), 'utf8');
const keysJava = fs.readFileSync(path.join(ROOT, 'dev', 'sidecut-keys.java.txt'), 'utf8');

let pass = 0, fail = 0;
function ok(what, cond, detail) {
  if (cond) { pass++; console.log('  ok   ' + what); }
  else { fail++; console.log('  FAIL ' + what + (detail === undefined ? '' : '  [' + detail + ']')); }
}

// The MainActivity patch-widget.py writes, plus the onResume native-play.py adds - the
// shape that is on disk when native-keys.py runs in the Android workflow.
const MAIN_CI = [
  'package com.SideCut.myapp;',
  '',
  'import com.getcapacitor.BridgeActivity;',
  '',
  'public class MainActivity extends BridgeActivity {',
  '    public MainActivity() {',
  '        this.initialPlugins.add(SideCutWidgetPlugin.class);',
  '        this.initialPlugins.add(SideCutAudioFocusPlugin.class);',
  '        this.initialPlugins.add(SideCutJobPlugin.class);',
  '    }',
  '',
  '    // 83.2.0 - the app is back, so the page owns playback again.',
  '    @Override',
  '    public void onResume() {',
  '        super.onResume();',
  '        try { NativePlayService.stopIfPlaying(this); } catch (Exception ignored) {}',
  '    }',
  '}',
  ''
].join('\n');

function tree(mainSource) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sc9017-'));
  const java = path.join(dir, 'android', 'app', 'src', 'main', 'java', 'com', 'SideCut', 'myapp');
  fs.mkdirSync(java, { recursive: true });
  fs.writeFileSync(path.join(java, 'MainActivity.java'), mainSource);
  // 90.4 - the tree now needs the manifest as well, because the media-button receiver is
  // declared in it (that entry is what makes a paused session's press reachable at all).
  // This is the shape `npx cap add android` plus patch-widget.py leaves on disk.
  fs.writeFileSync(path.join(dir, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'),
    '<?xml version="1.0" encoding="utf-8"?>\n'
    + '<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n'
    + '    <application android:label="@string/app_name">\n'
    + '        <activity android:name=".MainActivity" android:exported="true" />\n'
    + '    </application>\n'
    + '</manifest>\n');
  return { dir, file: path.join(java, 'MainActivity.java'), keys: path.join(java, 'SideCutKeys.java') };
}

function run(dir) {
  return execFileSync('python3', [path.join(ROOT, 'dev', 'native-keys.py')],
    { cwd: dir, encoding: 'utf8' });
}

// =============================================================================
console.log('\n1. The shape the Android workflow actually hands it');
// =============================================================================
{
  const t = tree(MAIN_CI);
  const out = run(t.dir);
  const after = fs.readFileSync(t.file, 'utf8');
  ok('the generator succeeds on a MainActivity that already declares onResume', /OK/.test(out), out.trim());
  ok('it says which half it added and which it wired', /onCreate added/.test(out) && /onResume wired/.test(out), out.trim());
  ok('exactly two attach calls exist', (after.match(/SideCutKeys\.attach\(this\)/g) || []).length === 2,
    (after.match(/SideCutKeys\.attach\(this\)/g) || []).length);
  ok('onCreate appears exactly once', (after.match(/void\s+onCreate\s*\(/g) || []).length === 1);
  ok('onResume appears exactly once - it is never declared twice', (after.match(/void\s+onResume\s*\(/g) || []).length === 1);
  ok('the class is declared once', (after.match(/class MainActivity/g) || []).length === 1);
  {
    const resumeAt = after.indexOf('void onResume');
    const superAt = after.indexOf('super.onResume();', resumeAt);
    const attachAt = after.indexOf('SideCutKeys.attach(this)', resumeAt);
    const nativeAt = after.indexOf('NativePlayService.stopIfPlaying', resumeAt);
    ok('the attach lands inside onResume, after the super call',
      attachAt > superAt && attachAt < nativeAt, [superAt, attachAt, nativeAt].join(' / '));
  }
  {
    const createAt = after.indexOf('void onCreate');
    const superAt = after.indexOf('super.onCreate(savedInstanceState);', createAt);
    const attachAt = after.indexOf('SideCutKeys.attach(this)', createAt);
    const bodyEnd = after.indexOf('    }', createAt);
    ok('and onCreate carries it too, after its own super call',
      createAt > 0 && attachAt > superAt && attachAt < bodyEnd,
      [createAt, superAt, attachAt, bodyEnd].join(' / '));
  }
  ok('what native-play.py put there is still there, untouched',
    /try \{ NativePlayService\.stopIfPlaying\(this\); \} catch \(Exception ignored\) \{\}/.test(after));
  ok('the plugin registrations are still in the constructor',
    (after.match(/this\.initialPlugins\.add\(/g) || []).length === 3);
  ok('the bridge class is written next to it, with the package substituted',
    fs.existsSync(t.keys) && /^package com\.SideCut\.myapp;/m.test(fs.readFileSync(t.keys, 'utf8'))
    && !/__PKG__/.test(fs.readFileSync(t.keys, 'utf8')));
  ok('and that file is the shipped 90.1.6+ door, not an older copy',
    /private static String pending;/.test(fs.readFileSync(t.keys, 'utf8'))
    && /lastState/.test(fs.readFileSync(t.keys, 'utf8')));

  // Second run: nothing to do, nothing rewritten.
  const before = fs.readFileSync(t.file, 'utf8');
  const again = run(t.dir);
  ok('a second run is a no-op', fs.readFileSync(t.file, 'utf8') === before, again.trim());
  ok('and it says so', /nothing to change|already applied/.test(again), again.trim());
}

// =============================================================================
console.log('\n2. A tree that declares both methods already');
// =============================================================================
{
  const both = MAIN_CI.replace(
    '    // 83.2.0 - the app is back, so the page owns playback again.',
    '    @Override\n' +
    '    public void onCreate(android.os.Bundle savedInstanceState) {\n' +
    '        super.onCreate(savedInstanceState);\n' +
    '    }\n' +
    '\n' +
    '    // 83.2.0 - the app is back, so the page owns playback again.');
  const t = tree(both);
  const out = run(t.dir);
  const after = fs.readFileSync(t.file, 'utf8');
  ok('both methods are wired, neither is added', /onCreate wired/.test(out) && /onResume wired/.test(out), out.trim());
  ok('still exactly two attach calls and one of each method',
    (after.match(/SideCutKeys\.attach\(this\)/g) || []).length === 2
    && (after.match(/void\s+onCreate\s*\(/g) || []).length === 1
    && (after.match(/void\s+onResume\s*\(/g) || []).length === 1);
  ok('the onCreate attach sits inside onCreate, after its super call',
    after.indexOf('SideCutKeys.attach(this)', after.indexOf('void onCreate'))
      > after.indexOf('super.onCreate(savedInstanceState);', after.indexOf('void onCreate')));
}

// =============================================================================
console.log('\n3. A refusal can never ship a door nobody opens');
// =============================================================================
{
  ok('native-play.py keeps the status native-keys.py returned',
    /_keys_status = _m2\.main\(\)/.test(nativePlay));
  ok('and fails the build when it is non-zero',
    /if _keys_status:/.test(nativePlay) && /return 1/.test(nativePlay));
  ok('the old swallow - calling main() and ignoring the result - is gone',
    !/\n        _m2\.main\(\)\n/.test(nativePlay));
  ok('the "refuse to shadow" path that caused this is gone from the generator',
    !/already declares onCreate\/onResume/.test(nativeKeys));
  ok('the generator verifies the result before it writes anything',
    /attaches != 2 or creates != 1 or resumes != 1/.test(nativeKeys));
  ok('a tree it cannot understand is still a refusal, not a silent success',
    /cannot find the end of MainActivity/.test(nativeKeys));
}

// =============================================================================
console.log('\n4. The page half of this release is unchanged, and the release is this one');
// =============================================================================
{
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) { scripts++; try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); } }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  ok('the key door the page answers is still the one in the file',
    /window\.__scNativeKey = function\(cmd\)/.test(page) && /a press arrived \(/.test(page));
  // 90.4 - repinned: the Java no longer spells `send("play")` at each key. One mapping
  // (commandFor) names the commands and one acceptKey sends them, so the receiver, the
  // callback and the window cannot disagree. The six names and the single sender are still
  // both required, which is what this assertion was always about.
  ok('the door still names every command the Java sends',
    /return "play";/.test(keysJava) && /return "pause";/.test(keysJava)
    && /return "toggle";/.test(keysJava) && /return "next";/.test(keysJava)
    && /return "prev";/.test(keysJava) && /return "stop";/.test(keysJava)
    && /send\(commandFor\(code\)\);/.test(keysJava));
}
const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
ok('the page is 90.1.7 or newer (' + ver + ')', atLeast(ver, '90.1.7'));
// 90.2 - repinned: the version rule makes the release after 90.1.9 "90.2", which is two
// numbers, so the shape is two parts or three with a single-digit third.
ok('the version is two numbers, or three with a single-digit third', /^\d+\.\d+(\.\d)?$/.test(ver), ver);
ok('the shell cache carries the same number', sw.includes('sidecut-shell-v' + ver), (sw.match(/sidecut-shell-v[\d.]+/) || [])[0]);
ok('a 90.1.7 entry sits above 90.1.6',
  /version: '90\.1\.7'[\s\S]{0,4000}?version: '90\.1\.6'/.test(page));
ok('and it says the app, not the page, was not listening',
  /never switched on/.test((page.split("version: '90.1.7'")[1] || '').slice(0, 3000)));

console.log('\n' + pass + ' assertions, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
