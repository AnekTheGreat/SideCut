## 90.1.9 ({{STAMP}}): the widget row leaves the shade when the app is opened

**The report**: another screenshot of the shade, the same row again - "SideCut widget / page ->
copy -> the copy is 4835024 of 3626261 bytes" - and one line: "WTF IS THIS REMOVE IT". 90.1.8 had
already stopped GhostDiag *posting* one of these. So what was still putting it there?

**NOTHING WAS POSTING IT - THE PHONE WAS STILL HOLDING IT.** The screenshot's own clock is 8:01 on
3 December, three minutes after 90.1.8 was committed and before its APK existed (an Android build is
about four minutes), and the byte counts are different from the row in the first report, so it is a
fresh breadcrumb written by a build that predates the fix. That is the honest reading, and it also
names the gap 90.1.8 left: `GhostDiag.note()` cancels the old notification id (`7712`) and deletes
the `sidecut_ghost` channel every time a breadcrumb is written - and **Android keeps a posted
notification across an app update**. So the sequence "install the fixed APK, open it, look at the
shade" could still show the row the *previous* build had posted, with nothing left to clear it until
a widget press, a trampoline, or the hidden player happened to write another line. The one thing the
owner was going to do after installing - open the app - was the one thing that did not clear it.

**SO THE APP CLEARS IT WHEN IT IS OPENED.** `GhostDiag` gains a public `clear(Context)`, which is the
same cancel-and-delete-the-channel `silence()` narrowed to one line, and the widget plugin gains one
method that calls it:

    @PluginMethod
    public void clearGhostDiag(PluginCall call) {
        try { GhostDiag.clear(getContext()); } catch (Exception ignored) { }
        call.resolve();
    }

The page calls it once as it boots and again whenever it comes back to the foreground. Two details
are deliberate. It is asked for from a new `scGhostClearRow()`, **not** from the pending-resume check
that already runs at boot: that check stands down while a song is playing (`if(!activeAudio().paused)
return;`), and "a song is playing" is exactly the state the row was sitting in. And the call is
guarded in both directions - a build without the method rejects it and the page swallows that, so an
install that has not taken this APK yet behaves exactly as it did, and the web build never asks at
all. Nothing is reported, toasted or logged: the row leaving is the whole confirmation.

**THE TRAIL IS NOT PART OF THIS.** Settings -> Widget still shows the same twelve lines and
`getGhostDiag` still hands them over; the trampoline, the hidden player and every `GhostDiag.note`
call site are untouched, so a press that does nothing still says where it stopped. The song
notification is untouched too - it is the media session's own control, which is what the buds'
transport and the lock screen are built on, and removing it would break the two releases before this
one.

### What was checked, and what was not

Checked: `node dev/check-9019.cjs` passes **42 assertions, 0 failed**, the new gate. It
does not read the generator and hope: it **runs it**, twice, on a synthetic Android tree shaped like
the one the workflow builds (`patch-widget.py`'s provider with the play line, a plugin carrying the
`// Live job progress` anchor, a manifest with `</application>`). On a fresh tree it writes
`GhostDiag.java` with a public `clear(Context ctx)` that hands off to `silence(ctx)`, a plugin with
`clearGhostDiag` wired to `GhostDiag.clear(getContext())` **and** the 83.x switch methods, and a
provider whose play button goes through the trampoline. On a tree an older generator already
patched (it has `ghostAskResume`, no `clearGhostDiag`) it adds the clear **once** and does not add
the switch block a second time - `ghostAskResume` still appears exactly once. A second run on the
fresh tree changes nothing and says so. The rest is read where it sits: no `notify(NOTIF)`, no
`createNotificationChannel`, no `setContentTitle("SideCut widget")`, no `BigTextStyle` and no
`post()` anywhere; `silence` still cancels `NOTIF` (`7712`) and deletes `CHANNEL`
(`sidecut_ghost`); the trail write and its twelve-line cap are untouched. The page is read and
driven: `scGhostClearRow` checks for the method, catches the rejection, is called at boot and from
the existing `visibilitychange` handler, and the resume check it deliberately does not use still
stands down while audio plays. All ten inline scripts parse, `__scNativeKey` and the
"a press arrived (" line are intact, and the Settings -> Widget trail box (`#widgetGhostDiag`,
`getGhostDiag`) is still wired. Release facts: the page and the shell cache are `90.1.9`, a `90.1.9`
entry sits above 90.1.8 and names the row it removes, and the root manifest carries it. The
neighbouring gates still pass unchanged: 9018 **22**, 9017 **31**, 9016 **43**, 9015 **56**, 85310
**33**, 9001 **75**, 9002 **127**, 9004 **69**. Both OTA channels rebuilt to a fixed point and
verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.

**THIS ONE IS THE APK.** The clear is native, so it can only reach a phone in a new APK; the page
half of it is a call that a build without the method ignores. Nothing about listening, the player,
the widget's own controls or the buds changed.

Not checked, and this is the honest part: **no phone, no shade, nothing installed.** What is proven
is that the generator now produces a plugin that clears the row, and that the page asks for it on
open and on return - not that this particular phone has dropped the row it is showing. That happens
when the APK is installed and the app is next opened (or the row is swiped, which always worked).
And the reading of the screenshot - a build from before 90.1.8, not a new post - is inference from
the clock in its status bar and the byte counts, not something that could be confirmed from here.
