#!/usr/bin/env python3
"""83.4.0 - the app answers its own media keys.

The page's presses have always travelled through the media-session plugin. That
plugin's service advertises a transport action only when it holds a live
PluginCall for it, and it builds its PlaybackState actions from that same list -
so a player that is not armed publishes a session with no actions at all, and a
phone does not route a button to a session that says it can do nothing. That is
a press that reaches nobody, on any headset, which is exactly what the owner
reported while the in-app button kept working.

This writes SideCutKeys.java (dev/sidecut-keys.java.txt) beside MainActivity and
wires SideCutKeys.attach(this) into MainActivity's onCreate AND onResume: whichever
of the two the tree does not declare is added, and the call is inserted into the
body of whichever it does.

90.4 - AND THE RECEIVER A PAUSED SESSION'S PRESS IS HANDED TO. Fixing what the app
does with a press (90.1.5, 90.1.6, 90.1.7, 90.3.1) cannot help a press the platform
never delivers. From Android 8 on, a media button goes to the last app that played
audio, and a session that is no longer active is bypassed: the press goes to the
session's media button receiver, and with no receiver the system DISCARDS it. So
this writes a second class, SideCutButtons.java (dev/sidecut-button.java.txt), the
session names it with setMediaButtonReceiver (dev/sidecut-keys.java.txt), and the
manifest entry below is what makes it reachable at all. MainActivity also gets a
dispatchKeyEvent, the third door, for a press delivered to the focused window -
all three go through one SideCutKeys.acceptKey, so one press is one command.

A dev/ script, like native-play.py and native-session.py, because a release can
carry dev/ and cannot carry .github/workflows/. Run by dev/native-play.py.
Idempotent.
"""

import io
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, 'sidecut-keys.java.txt')
BUTTON_SOURCE = os.path.join(HERE, 'sidecut-button.java.txt')
JAVA_ROOT = os.path.join('android', 'app', 'src', 'main', 'java')
MANIFEST = os.path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml')

ON_CREATE = (
    '\n'
    '    // 83.4.0 - THE APP ANSWERS ITS OWN MEDIA KEYS. The plugins session\n'
    '    // only exists while its service is armed, and a session that declares\n'
    '    // no actions receives nothing: every press went nowhere on every\n'
    '    // headset. SideCutKeys owns a session of the apps own (see\n'
    '    // SideCutKeys.java and dev/keys-8340.js.txt for the page half).\n'
    '    @Override\n'
    '    public void onCreate(android.os.Bundle savedInstanceState) {\n'
    '        super.onCreate(savedInstanceState);\n'
    '        try { SideCutKeys.attach(this); } catch (Exception ignored) { }\n'
    '    }\n'
)

# 90.1.6 - AND ON EVERY RETURN, NOT JUST AT LAUNCH. SideCutKeys keeps the session and the
# WebView it hands presses to as static fields, so they outlive the activity; an activity
# rebuilt while the process lives (a configuration change, a resume after the window was
# destroyed) used to leave that cached WebView pointing at a window that no longer exists,
# and every bud press after it was evaluated into nothing. attach() rebinds whenever the
# activity's WebView is not the one it holds, so calling it here is what makes the door
# self-healing instead of blind until the app is force-stopped.
ON_RESUME = (
    '\n'
    '    // 90.1.6 - the key door is rebuilt with the window, so it is re-attached here.\n'
    '    @Override\n'
    '    public void onResume() {\n'
    '        super.onResume();\n'
    '        try { SideCutKeys.attach(this); } catch (Exception ignored) { }\n'
    '    }\n'
)

# 90.4 - THE THIRD DOOR. A visible activity is the first place Android delivers a key
# to; before this, a media key that arrived there fell through to a session the system
# had already stopped choosing. It goes to the same acceptKey as the session and the
# receiver, which also means the same 300 ms de-dupe covers a press that arrives twice.
# A non-media key (volume, back) is passed straight through, and the hidden player is
# left alone: a press belongs to the window the owner is looking at.
DISPATCH = (
    '\n'
    '    // 90.4 - a media key that reached the window is a press too, and it goes to the\n'
    '    // same mapping the session and the media-button receiver use.\n'
    '    @Override\n'
    '    public boolean dispatchKeyEvent(android.view.KeyEvent event) {\n'
    '        try {\n'
    '            if (getClass() == MainActivity.class && SideCutKeys.acceptKey(event)) return true;\n'
    '        } catch (Exception ignored) { }\n'
    '        return super.dispatchKeyEvent(event);\n'
    '    }\n'
)

# 90.4 - WITHOUT THIS ENTRY THE RECEIVER CANNOT BE REACHED. Inside <application>, since a
# receiver element at the root is legal XML and ignored; exported because the system sends
# the broadcast, never another app's press.
MANIFEST_SNIPPET = (
    '        <!-- 90.4 - the door a paused session\'s press is handed to. Android\n'
    '             discards a media button when the session it chose is not active and\n'
    '             has no media button receiver, which is every unpause after a pause.\n'
    '             See dev/sidecut-button.java.txt and dev/native-keys.py. -->\n'
    '        <receiver\n'
    '            android:name=".SideCutButtons"\n'
    '            android:exported="true">\n'
    '            <intent-filter>\n'
    '                <action android:name="android.intent.action.MEDIA_BUTTON" />\n'
    '            </intent-filter>\n'
    '        </receiver>\n'
)


# 90.1.7 - THE CALL, NOT A WHOLE METHOD. A tree that already declares onCreate or
# onResume gets the attach call inserted into that method's body (right after the super
# call, which is where the bridge exists), so nothing is ever declared twice.
ATTACH_LINE = '        try { SideCutKeys.attach(this); } catch (Exception ignored) { }\n'
METHOD_ON_CREATE = re.compile(
    r'^[ \t]*(?:public|protected|private)\s+void\s+onCreate\s*'
    r'\(\s*(?:android\.os\.)?Bundle\s+\w+\s*\)\s*\{', re.M)
METHOD_ON_RESUME = re.compile(
    r'^[ \t]*(?:public|protected|private)\s+void\s+onResume\s*\(\s*\)\s*\{', re.M)


def method_end(src, opening):
    """The index of the brace that closes a method body, or -1."""
    depth = 0
    for i in range(opening, len(src)):
        if src[i] == '{':
            depth += 1
        elif src[i] == '}':
            depth -= 1
            if depth == 0:
                return i
    return -1


def write_class(source, package, target, changed):
    """Write one template beside MainActivity, package substituted, if it differs."""
    wanted = io.open(source, encoding='utf-8').read().replace('__PKG__', package)
    if not os.path.exists(target) or io.open(target, encoding='utf-8').read() != wanted:
        io.open(target, 'w', encoding='utf-8').write(wanted)
        changed.append(os.path.basename(target))


def patch_manifest(changed):
    """Declare the media-button receiver. Without it a press is discarded, not delayed."""
    src = io.open(MANIFEST, encoding='utf-8').read()
    if 'SideCutButtons' in src:
        return 0
    if '</application>' not in src:
        print('native-keys: the manifest has no </application> - nothing written')
        return 1
    out = src.replace('</application>', MANIFEST_SNIPPET + '    </application>', 1)
    if out.count('SideCutButtons') != 1 or out.count('MEDIA_BUTTON') != 1:
        print('native-keys: the manifest result is not what was intended - nothing written')
        return 1
    io.open(MANIFEST, 'w', encoding='utf-8').write(out)
    changed.append('AndroidManifest.xml (the media-button receiver)')
    return 0


def find_main_activity():
    if not os.path.isdir(JAVA_ROOT):
        return None
    for base, _dirs, files in os.walk(JAVA_ROOT):
        if 'MainActivity.java' in files:
            return os.path.join(base, 'MainActivity.java')
    return None


def main():
    main_java = find_main_activity()
    if not main_java:
        print('native-keys: no MainActivity.java - run patch-widget.py first')
        return 1
    if not os.path.exists(SOURCE) or not os.path.exists(BUTTON_SOURCE):
        print('native-keys: missing ' + SOURCE + ' or ' + BUTTON_SOURCE)
        return 1
    if not os.path.exists(MANIFEST):
        print('native-keys: no AndroidManifest.xml - run patch-widget.py first')
        return 1

    src = io.open(main_java, encoding='utf-8').read()
    package = ''
    for line in src.splitlines():
        if line.startswith('package ') and line.rstrip().endswith(';'):
            package = line[len('package '):].rstrip().rstrip(';').strip()
            break
    if not package:
        print('native-keys: MainActivity has no package line')
        return 1

    target_dir = os.path.dirname(main_java)
    changed = []

    # 90.1.7 - WIRE THE METHODS THAT EXIST, ADD THE ONES THAT DO NOT. 90.1.6 refused to
    # do anything at all when the tree already declared onCreate or onResume ("a duplicate
    # method is a compile error"), and dev/native-play.py writes an onResume into this same
    # class BEFORE this script runs - so that refusal was the normal path, not the rare one:
    # SideCutKeys.java was written, MainActivity was left exactly as it was, no attach call
    # existed anywhere, and dev/native-play.py threw the non-zero return away. Every APK
    # built since carried a key door nobody ever opened, which is the owner's "the unpause
    # still doesn't work" on a build that was up to date: the press had nowhere to land.
    out = src
    wired = []
    for name, pattern, addition in (('onCreate', METHOD_ON_CREATE, ON_CREATE),
                                    ('onResume', METHOD_ON_RESUME, ON_RESUME)):
        match = pattern.search(out)
        if not match:
            cut = out.rindex('}')
            out = out[:cut] + addition + out[cut:]
            wired.append(name + ' added')
            continue
        opening = match.end() - 1
        closing = method_end(out, opening)
        if closing < 0:
            print('native-keys: cannot find the end of MainActivity.' + name
                  + ' - nothing written')
            return 1
        body = out[opening:closing]
        if 'SideCutKeys.attach(this)' in body:
            continue
        super_call = re.search(r'^[ \t]*super\.\w+\([^;]*\);[ \t]*\n', body, re.M)
        at = opening + (super_call.end() if super_call else 1)
        out = out[:at] + ATTACH_LINE + out[at:]
        wired.append(name + ' wired')

    # 90.4 - the third door, added once and only when the activity has none.
    if 'dispatchKeyEvent' not in out:
        cut = out.rindex('}')
        out = out[:cut] + DISPATCH + out[cut:]
        wired.append('dispatchKeyEvent added')

    attaches = out.count('SideCutKeys.attach(this)')
    creates = len(METHOD_ON_CREATE.findall(out))
    resumes = len(METHOD_ON_RESUME.findall(out))
    doors = out.count('public boolean dispatchKeyEvent(')
    if (attaches != 2 or creates != 1 or resumes != 1 or doors != 1
            or out.count('SideCutKeys.acceptKey(event)') != 1
            or out.count('class MainActivity') != 1):
        print('native-keys: the result is not what was intended (attach=%d onCreate=%d '
              'onResume=%d dispatchKeyEvent=%d) - nothing written'
              % (attaches, creates, resumes, doors))
        return 1

    write_class(SOURCE, package, os.path.join(target_dir, 'SideCutKeys.java'), changed)
    # 90.4 - the receiver the session names; a press with no door is discarded.
    write_class(BUTTON_SOURCE, package,
                os.path.join(target_dir, 'SideCutButtons.java'), changed)
    if out != src:
        io.open(main_java, 'w', encoding='utf-8').write(out)
        changed.append('MainActivity attaching it (' + ', '.join(wired) + ')')

    refused = patch_manifest(changed)
    if refused:
        return refused

    if changed:
        print('native-keys: OK - ' + ', '.join(changed))
    else:
        print('native-keys: nothing to change (already applied)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
