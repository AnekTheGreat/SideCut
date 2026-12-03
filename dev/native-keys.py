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
body of whichever it does. A dev/ script, like native-play.py and
native-session.py, because a release can carry dev/ and cannot carry
.github/workflows/. Run by dev/native-play.py. Idempotent.
"""

import io
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, 'sidecut-keys.java.txt')
JAVA_ROOT = os.path.join('android', 'app', 'src', 'main', 'java')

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
    if not os.path.exists(SOURCE):
        print('native-keys: missing ' + SOURCE)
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

    target = os.path.join(os.path.dirname(main_java), 'SideCutKeys.java')
    wanted = io.open(SOURCE, encoding='utf-8').read().replace('__PKG__', package)
    changed = []
    if not os.path.exists(target) or io.open(target, encoding='utf-8').read() != wanted:
        io.open(target, 'w', encoding='utf-8').write(wanted)
        changed.append('SideCutKeys.java')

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

    attaches = out.count('SideCutKeys.attach(this)')
    creates = len(METHOD_ON_CREATE.findall(out))
    resumes = len(METHOD_ON_RESUME.findall(out))
    if (attaches != 2 or creates != 1 or resumes != 1
            or out.count('class MainActivity') != 1):
        print('native-keys: the result is not what was intended (attach=%d onCreate=%d '
              'onResume=%d) - nothing written' % (attaches, creates, resumes))
        return 1
    if out != src:
        io.open(main_java, 'w', encoding='utf-8').write(out)
        changed.append('MainActivity attaching it (' + ', '.join(wired) + ')')

    if changed:
        print('native-keys: OK - ' + ', '.join(changed))
    else:
        print('native-keys: nothing to change (already applied)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
