#!/usr/bin/env python3
"""
Inject the SideCutJob plugin: the native half of "a conversion keeps going in the
background".

WHY THIS EXISTS, in Android's own terms. A batch of songs is minutes of work, and the
owner starts it and puts the phone down. From that moment the app is in the background,
and Android does this to a backgrounded app that a download cannot survive:

  * with the screen off, the CPU sleeps. Nothing runs - not the WebView's timers, not a
    range read in flight - unless something holds a wake lock.

So the web layer asks for a "hold" for the length of a run (index.html: scRunJobStart /
scRunJobNote / scRunJobEnd), and this plugin answers it with a PARTIAL_WAKE_LOCK and the
run's own progress row in the notification shade.

90.3 - IT IS NO LONGER A FOREGROUND SERVICE. It was one: a dataSync service whose
notification carried the run's progress. Google Play then wants a declaration for every
foreground-service type an app uses - a description, a use case and a VIDEO, per type -
and FOREGROUND_SERVICE_DATA_SYNC sat on that list beside the player's mediaPlayback,
which is a second video for work the owner never sees. The service was bought for one
thing the wake lock does not give: an app running a foreground service is not frozen and
not killed. A run that is killed loses what it had not finished.

So the trade is written down here instead of hidden. THE ROW STAYS, THE SERVICE GOES:
hold() still takes the lock, and a run still gets its progress row - posted with
NotificationManager, not startForeground - so nothing the owner asked to be told about
was lost, and the shade looks exactly as it did. What is gone is the guarantee against a
low-memory kill in the middle of an album: the lock keeps the CPU awake, and it cannot
keep a cached process alive on its own. That is the price of one foreground-service
declaration instead of two, and it is the whole of the change.

WHAT IT DELIBERATELY DOES NOT DO. It never throws at the web layer and never fails a
conversion: every call is wrapped. It also stops the moment the run ends - the row and
the lock are released together, so a finished album costs nothing. A browser has no such
plugin and never calls it (the page holds a Web Lock instead), and a build older than
this one simply does not answer, which the page treats as "no native hold here".

WHAT IT WRITES INTO THE MANIFEST: WAKE_LOCK, and nothing else. No <service>, no
FOREGROUND_SERVICE_DATA_SYNC - the one foreground service left in the app is the
player's (dev/native-play.py, mediaPlayback). dev/native-holdtype.py used to hand this
hold a mediaPlayback type; it is now the step that proves the hold is not a service.

Runs AFTER `npx cap add android` and AFTER patch-widget.py (this extends the plugin
registration that writes). Idempotent and safe to re-run. Paths are resolved from the
working directory, which is the tree being built - that is also how dev/check-903.cjs
drives it against a synthetic tree.
"""
import os
import sys

PKG_PATH = 'com/SideCut/myapp'
APP_ID = 'com.SideCut.myapp'
BASE = os.path.abspath('.')
JAVA_DIR = os.path.join(BASE, 'android', 'app', 'src', 'main', 'java', PKG_PATH)
MAIN_ACTIVITY = os.path.join(JAVA_DIR, 'MainActivity.java')
MANIFEST = os.path.join(BASE, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')

HOLD_FILE = os.path.join(JAVA_DIR, 'SideCutJobHold.java')
SERVICE_FILE = os.path.join(JAVA_DIR, 'SideCutJobService.java')


HOLD_JAVA = """package %s;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

/**
 * The hold a conversion run takes: a wake lock and a row in the shade.
 *
 * An app with the screen off is suspended by Android, and a suspended app does not read
 * a range; the lock is what keeps the CPU awake for the length of a run. The row is the
 * run's own progress, so the owner can see it is still working.
 *
 * 90.3 - A NOTIFICATION IS NOT A SERVICE. This used to be a dataSync foreground service,
 * which is what a row like this normally rides on. A foreground service survives the
 * low-memory killer, and it also costs the app a Google Play declaration - a second
 * description and a second video - for work that is not playback. So the service is
 * gone and the row is posted directly: the lock and the notification are both still
 * here, the protection against being killed is not. Stopping the run (release) cancels
 * the row and gives the lock back; a song that is still playing keeps its lock (90.2).
 */
public final class SideCutJobHold {

    public static final int NOTIFICATION_ID = 9001;
    private static final String CHANNEL_ID = "sidecut_job";
    private static final String CHANNEL_NAME = "Conversions";
    private static final String WAKE_TAG = "SideCut:conversion";

    private static PowerManager.WakeLock wakeLock = null;
    private static boolean posted = false;
    private static String title = "SideCut";
    private static String detail = "";

    private SideCutJobHold() { }

    /** Is the run's row up? The plugin answers the page's hold() with this. */
    public static synchronized boolean isPosted() { return posted; }

    public static synchronized void setText(String t, String d) {
        if (t != null && t.length() > 0) { title = t; }
        if (d != null) { detail = d; }
    }

    /** The CPU must not sleep under a run. Idempotent: one lock per hold, not per call. */
    public static synchronized void holdWake(Context ctx) {
        if (wakeLock != null) { return; }
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm == null) { return; }
            PowerManager.WakeLock lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, WAKE_TAG);
            // Not reference counted: hold()/release() are a pair from the web layer, and a
            // count that drifted would leave the phone awake for ever.
            lock.setReferenceCounted(false);
            lock.acquire();
            wakeLock = lock;
        } catch (Exception e) {
            wakeLock = null;
        }
    }

    public static synchronized void releaseWake() {
        PowerManager.WakeLock lock = wakeLock;
        wakeLock = null;
        if (lock != null) {
            try { lock.release(); } catch (Exception e) { }
        }
    }

    /** Put the run's row up. A phone that will not take a notification just gets none. */
    public static synchronized void post(Context ctx, int pct) {
        if (!postNotice(ctx, pct)) { return; }
        posted = true;
    }

    /**
     * The run's own numbers, into a row that is already up.
     *
     * 90.2 - A PROGRESS REFRESH IS NOT A REASON TO APPEAR. Only a run owns this row, so
     * a quiet hold (a song) can never post one by having its numbers refreshed.
     */
    public static synchronized void refresh(Context ctx, int pct) {
        if (!posted) { return; }
        postNotice(ctx, pct);
    }

    /**
     * 90.2's downgrade, without a service: the row goes, and the lock taken just before
     * it stays where it is, because a song is still playing.
     */
    public static synchronized void clearRow(Context ctx) {
        posted = false;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) { nm.cancel(NOTIFICATION_ID); }
        } catch (Exception e) { }
    }

    /** The run is over: the row goes and the CPU may sleep again. */
    public static void stop(Context ctx) {
        clearRow(ctx);
        releaseWake();
    }

    private static boolean postNotice(Context ctx, int pct) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) { return false; }
            nm.notify(NOTIFICATION_ID, build(ctx, pct));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static Notification build(Context ctx, int pct) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && nm.getNotificationChannel(CHANNEL_ID) == null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_LOW);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        } catch (Exception e) { }
        String text = detail == null ? "" : detail;
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(text)
                // A framework drawable: this project ships no drawable by that name, and a
                // notification with no icon is not built at all.
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_PROGRESS);
        if (pct >= 0) {
            b.setProgress(100, Math.max(0, Math.min(100, pct)), false);
        } else {
            b.setProgress(100, 0, true);
        }
        return b.build();
    }
}
""" % APP_ID

PLUGIN_JAVA = """package %s;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The web layer's side of "a conversion keeps going in the background".
 *
 * hold()    - for the length of a run: wake lock + the run's progress row.
 *             With { quiet: true } it is the lock ALONE, no row - which is what a
 *             playing song asks for (90.2).
 * update()  - the run's progress, into the row that is already up
 * release() - the run is over: both go back
 *
 * 90.3 - NO FOREGROUND SERVICE. A run used to start one, so Android would not kill the
 * process; that service is what pushed a second Google Play permission declaration (and
 * a second video) onto the app. The row is now posted by SideCutJobHold itself. The page
 * asks the same questions and gets the same answers - { running: true } means the row is
 * up - and a phone that refuses the notification still gets the wake lock.
 *
 * Every method resolves. None of them may fail a conversion.
 */
@CapacitorPlugin(name = "SideCutJob")
public class SideCutJobPlugin extends Plugin {

    /** Is the run's row this plugin's to take down? */
    private boolean shown = false;

    @PluginMethod
    public void hold(PluginCall call) {
        boolean kept = false;
        try {
            String title = call.getString("title", "SideCut");
            String sub = call.getString("sub", "");
            // 90.2 - A SONG ASKS FOR THE LOCK, NOT THE ROW.
            //
            // The row named the song ("Playing on SideCut") for as long as the app was
            // away, and the owner does not want a row about what is playing, so playback
            // asks for this hold quietly: the wake lock is taken either way (that is what
            // keeps the CPU awake and the song going), and nothing is posted. A run - a
            // download, an export, a conversion - asks for it without the flag and gets
            // its progress row exactly as before.
            boolean quiet = Boolean.TRUE.equals(call.getBoolean("quiet", false));
            SideCutJobHold.setText(title, sub);
            SideCutJobHold.holdWake(getContext());
            if (!quiet) {
                if (!shown || !SideCutJobHold.isPosted()) {
                    SideCutJobHold.post(getContext(), -1);
                }
                shown = SideCutJobHold.isPosted();
            } else if (shown) {
                // 90.2 - a run ended while a song plays: the row goes, the lock taken just
                // above stays. This is the downgrade, in one call.
                shown = false;
                SideCutJobHold.clearRow(getContext());
            }
            kept = SideCutJobHold.isPosted();
        } catch (Exception e) {
            kept = false;
        }
        JSObject out = new JSObject();
        out.put("running", kept);
        call.resolve(out);
    }

    @PluginMethod
    public void update(PluginCall call) {
        try {
            String title = call.getString("title");
            String sub = call.getString("sub");
            Integer pct = call.getInt("pct");
            SideCutJobHold.setText(title, sub);
            SideCutJobHold.refresh(getContext(), pct == null ? -1 : pct.intValue());
        } catch (Exception e) { }
        call.resolve();
    }

    @PluginMethod
    public void release(PluginCall call) {
        try {
            shown = false;
            SideCutJobHold.stop(getContext());
        } catch (Exception e) { }
        call.resolve();
    }
}
""" % APP_ID

WIDGET_LINE = '        this.initialPlugins.add(SideCutWidgetPlugin.class);'
FOCUS_LINE = '        this.initialPlugins.add(SideCutAudioFocusPlugin.class);'
JOB_LINE = '        this.initialPlugins.add(SideCutJobPlugin.class);'

# WAKE_LOCK is the whole manifest cost of this plugin (90.3). Not FOREGROUND_SERVICE and
# not FOREGROUND_SERVICE_DATA_SYNC: the hold is not a service any more, and the one
# foreground service the app still has is the player's, declared by dev/native-play.py
# with mediaPlayback - which is the only type Google Play is asked to declare now.
PERMISSIONS = [
    'android.permission.WAKE_LOCK',
]

# A tree built by the 90.2 generator carries this. It is removed on sight: the service
# class is not written any more, and a declaration for it would keep the dataSync
# permission (and its Play declaration) alive.
STALE_SERVICE_MARKERS = [
    'SideCutJobService',
    'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
]

changed = []


def patch_main_activity():
    with open(MAIN_ACTIVITY) as f:
        src = f.read()
    if 'SideCutJobPlugin' in src:
        print('already patched: MainActivity registers the job plugin')
        return
    if WIDGET_LINE in src:
        src = src.replace(WIDGET_LINE, WIDGET_LINE + '\n' + JOB_LINE, 1)
    elif FOCUS_LINE in src:
        src = src.replace(FOCUS_LINE, FOCUS_LINE + '\n' + JOB_LINE, 1)
    elif 'initialPlugins.add' in src:
        # Some other plugin was registered — append next to it, keeping the list inside
        # the constructor (Capacitor consumes it before super.onCreate()).
        lines = src.split('\n')
        for i, line in enumerate(lines):
            if 'initialPlugins.add' in line:
                indent = line[:len(line) - len(line.lstrip())]
                lines.insert(i + 1, indent + 'this.initialPlugins.add(SideCutJobPlugin.class);')
                break
        src = '\n'.join(lines)
    else:
        sys.exit('FATAL: MainActivity has no plugin registration to extend — '
                 'run patch-widget.py first (it writes MainActivity).')
    with open(MAIN_ACTIVITY, 'w') as f:
        f.write(src)
    changed.append('android/app/src/main/java/%s/MainActivity.java' % PKG_PATH)


def patch_manifest():
    with open(MANIFEST) as f:
        src = f.read()
    added = 0
    for perm in PERMISSIONS:
        # The Q U O T E D declaration, not the bare name: "...FOREGROUND_SERVICE" is a
        # substring of "...FOREGROUND_SERVICE_MEDIA_PLAYBACK", so a bare-name check said
        # a permission was already there when only a different one was.
        if 'android:name="%s"' % perm in src:
            print('already present: %s' % perm)
            continue
        head = src.index('<manifest')
        close = src.index('>', head) + 1
        src = src[:close] + '\n    <uses-permission android:name="%s" />' % perm + src[close:]
        added += 1
    # 90.3 - TAKE THE OLD SERVICE OUT OF A TREE THAT HAS ONE. Lines, not a regex: the
    # declaration the 90.2 generator wrote is a single line, and removing a permission
    # this file itself no longer adds is the migration for a tree built before it.
    kept = []
    for line in src.split('\n'):
        if any(marker in line for marker in STALE_SERVICE_MARKERS):
            print('removed: %s' % line.strip())
            added += 1
            continue
        kept.append(line)
    src = '\n'.join(kept)
    with open(MANIFEST, 'w') as f:
        f.write(src)
    changed.append('android/app/src/main/AndroidManifest.xml (%d change(s))' % added)


def main():
    for path in (JAVA_DIR, MAIN_ACTIVITY, MANIFEST):
        if not os.path.exists(path):
            print('ERROR: missing %s — run this after `npx cap add android`' % path)
            sys.exit(1)
    with open(HOLD_FILE, 'w') as f:
        f.write(HOLD_JAVA)
    changed.append('android/app/src/main/java/%s/SideCutJobHold.java' % PKG_PATH)
    # The service this plugin used to be. A new tree has never seen it; a tree that has
    # is cleaned rather than left with a class nobody starts and a type nobody declares.
    if os.path.exists(SERVICE_FILE):
        os.remove(SERVICE_FILE)
        changed.append('removed android/app/src/main/java/%s/SideCutJobService.java' % PKG_PATH)
    with open(os.path.join(JAVA_DIR, 'SideCutJobPlugin.java'), 'w') as f:
        f.write(PLUGIN_JAVA)
    changed.append('android/app/src/main/java/%s/SideCutJobPlugin.java' % PKG_PATH)
    if 'SideCutJobHold' not in HOLD_JAVA or 'SideCutJobPlugin' not in PLUGIN_JAVA:
        sys.exit('FATAL: the generated Java does not declare what it says it does')
    # The release this is: a hold with no foreground service in it at all.
    if 'startForeground' in HOLD_JAVA or 'FOREGROUND_SERVICE_TYPE' in HOLD_JAVA:
        sys.exit('FATAL: the hold still tries to become a foreground service')
    patch_main_activity()
    patch_manifest()
    for c in changed:
        print('wrote', c)
    print('job hold injected (%d file(s))' % len(changed))


if __name__ == '__main__':
    main()
