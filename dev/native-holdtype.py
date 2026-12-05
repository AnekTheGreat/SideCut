#!/usr/bin/env python3
"""
The hold is not a foreground service any more. Prove it - and fix a tree that says otherwise.

WHAT CHANGED. 90.2 gave the hold a foreground-service type: SideCutJobService was declared
`mediaPlayback|dataSync`, startForeground asked mediaPlayback first and fell back to dataSync,
because a song was living on that service and a dataSync job is among the first things an OEM
battery manager stops. 90.3 takes the service out of the app entirely - hold() is a
PARTIAL_WAKE_LOCK plus the run's own progress row, posted with NotificationManager - so the
only foreground service left is the player's, and the only type Google Play is asked to
declare is mediaPlayback (dev/native-play.py writes that one).

WHAT GOOGLE PLAY READS IS THE MERGED MANIFEST, so that is what this step is about: no
dataSync type, no FOREGROUND_SERVICE_DATA_SYNC, no <service> tag for the hold - and the
player's mediaPlayback declaration still present, because that is the one declaration the app
still owes. A tree built by the 90.2 generator carries all of the old pieces, so this REMOVES
them instead of only complaining; a second run finds nothing to remove and says so.

Fatal, never silent: a build whose manifest still asks Play to declare dataSync is the bug
this step exists to prevent - patch-sdk.py fails the build on a non-zero exit.

WHY IT LIVES IN dev/. The service used to be written by .github/workflows/patch-joblock.py,
and nothing under .github/workflows/ can be reached by a release commit - GitHub refuses an
Actions token there, which is the same reason dev/widget-sizes.py, dev/ghost-host.py,
dev/ghost-route.py and dev/native-play.py exist. It runs from patch-sdk.py, the last step
before the build, against the working directory as the tree being built.

Idempotent: a second run prints "already applied" and changes nothing.
"""
import os
import sys

ANDROID = os.path.abspath('android')
PKG = os.path.join(ANDROID, 'app', 'src', 'main', 'java', 'com', 'SideCut', 'myapp')
HOLD = os.path.join(PKG, 'SideCutJobHold.java')
MANIFEST = os.path.join(ANDROID, 'app', 'src', 'main', 'AndroidManifest.xml')

MEDIA_PERMISSION = 'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK'
MEDIA_TYPE = 'android:foregroundServiceType="mediaPlayback"'

# What a 90.2 tree still carries. Each of these is a line Play would read as "declare
# dataSync too", so each of them goes.
STALE = [
    'FOREGROUND_SERVICE_DATA_SYNC',
    'SideCutJobService',
]

if not os.path.exists(MANIFEST):
    sys.exit('FATAL: %s missing - run `npx cap add android` first.' % MANIFEST)

changed = []

src = open(MANIFEST).read()

# ---- 1) the hold is not a service, so neither its tag nor its permission survives ----
kept = []
for line in src.split('\n'):
    if any(marker in line for marker in STALE):
        changed.append('AndroidManifest.xml: removed %s' % line.strip())
        continue
    kept.append(line)
src = '\n'.join(kept)

# ---- 2) the one foreground service left is the player's, and it must still be there ----
if MEDIA_TYPE not in src:
    sys.exit('FATAL: the player\'s mediaPlayback service is not declared in %s - run '
             'dev/native-play.py first.' % MANIFEST)
if 'android:name="%s"' % MEDIA_PERMISSION not in src:
    head = src.index('</manifest>')
    src = src[:head] + '    <uses-permission android:name="%s" />\n' % MEDIA_PERMISSION + src[head:]
    changed.append('AndroidManifest.xml: %s' % MEDIA_PERMISSION)

open(MANIFEST, 'w').write(src)

# ---- 3) and the Java that takes the hold may not try to become one ----
if os.path.exists(HOLD):
    java = open(HOLD).read()
    if 'startForeground' in java or 'FOREGROUND_SERVICE_TYPE' in java:
        sys.exit('FATAL: %s still calls startForeground - a foreground service needs a '
                 'declared type, which is the thing 90.3 removed.' % HOLD)
    depth = java.count('{') - java.count('}')
    parens = java.count('(') - java.count(')')
    if depth or parens:
        sys.exit('FATAL: %s is unbalanced (braces %d, parens %d)' % (HOLD, depth, parens))
else:
    sys.exit('FATAL: %s missing - run patch-joblock.py first.' % HOLD)

# ---- 4) the result says what Play will read ----
after = open(MANIFEST).read()
if any(marker in after for marker in STALE):
    sys.exit('FATAL: the manifest still declares a dataSync foreground service')
if MEDIA_TYPE not in after or MEDIA_PERMISSION not in after:
    sys.exit('FATAL: the mediaPlayback declaration did not survive')

if not changed:
    print('already applied: the hold is a lock and a row, and mediaPlayback is the only '
          'foreground-service type declared')
for c in changed:
    print('changed: %s' % c)
print('the hold: no foreground service, no dataSync (%d change(s))' % len(changed))
