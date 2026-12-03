## 90.1.7 ({{STAMP}}): the app opens the door it built

**The report**: "the fucking unpause still doesn't work nigga it's a software glitch cuz I'm
updated". It was right about the software, and 90.1.6 - which was supposed to be the release that
left the press somewhere to land - was the release that made it impossible.

**THE ANDROID BUILD SHIPPED A KEY DOOR NOBODY EVER OPENED.** 90.1.6 added a native half that only
reaches a phone inside an APK: `SideCutKeys`, the app's own `MediaSession`, which declares play,
pause, play/pause, stop, next and previous, stays active, and hands every press to
`window.__scNativeKey`. That work was real, and it compiled into the build that was published at
23:25 on 3 December. What it never got was the one line that starts it. The signed
`SideCut-5.0.55-full.apk` from that release was downloaded here, unzipped and read with a dex
parser: `Lcom/SideCut/myapp/SideCutKeys;` is in `classes.dex` with all four 90.1.6 fields
(`lastState`, `page`, `pending`, `session`), its `attach`/`send`/`state` methods, the rebind
(`w != page`, `addJavascriptInterface(new FromPage(), "SideCutKeys")`) and the held press - and
**nothing in either dex calls `SideCutKeys.attach`**. `MainActivity` declares exactly two methods,
`<init>` and `onResume`, and that `onResume` does one thing: stop the hidden native player. So the
phone never owned a session from this app, Android had nowhere to deliver a bud press, and the
pause/unpause button reached nobody. A page that ships over the air cannot fix that; only a new
APK can, which is why this release is native-only.

**WHY IT HAPPENED - TWO SCRIPTS THAT EACH LOOKED CORRECT.** `dev/native-play.py` (83.2.0) writes
`public void onResume()` into `MainActivity` to stop its hidden player when the app comes back. It
then calls `dev/native-keys.py` to wire the key door. 90.1.6 gave that script a safety rule: never
declare a method the tree already declares, because a duplicate `onResume` is a compile error and a
red Android build ships no APK at all. The rule was right and the guard was wrong: it refused the
*whole job* - returning 1 before it appended `onCreate` - whenever either method was already there.
`native-play.py` had run first, so `onResume` was always already there: the guard fired on the
normal path, on every build, from 90.1.6 onward. And `native-play.py` called `_m2.main()` without
looking at what it returned, so a refusal printed one line into a log nobody reads and the step
stayed green. The page half of 90.1.6 was real; the half that had to exist on the phone was never
started. An install that is up to date and a button that does nothing is exactly this.

**THE FIX IS TO WIRE THE METHODS THAT EXIST, NOT TO REFUSE THEM.** `dev/native-keys.py` now finds
`onCreate(Bundle)` and `onResume()` with a regex that accepts `public`, `protected` or `private`,
and for each one: if the method is absent it appends the whole method exactly as before, and if it
is present it inserts one line into that method's body - `try { SideCutKeys.attach(this); } catch
(Exception ignored) { }` - immediately after the `super` call, which is where the bridge exists and
where the state is already restored. It counts braces to find the end of the body, so the call goes
inside the method and not after it. Nothing is ever declared twice, nothing the tree wrote is
removed, and the result is verified before a byte is written: exactly two attach calls, exactly one
`onCreate`, exactly one `onResume`, exactly one `class MainActivity`, or nothing is written at all
and the script says why. A second run finds both calls already there and changes nothing.

**AND A FAILURE IS NOW A FAILED BUILD.** `dev/native-play.py` keeps what `native-keys.py` returns
and exits non-zero when it is not zero ("this build would ship a door nobody opens, so it is not
built"), and a crash in that half is a failure too instead of a line in the log. The step that used
to be able to fail green cannot any more.

### What was checked, and what was not

Checked: `node dev/check-9017.cjs` passes **31 assertions, 0 failed**, the new gate. It builds the
exact `MainActivity` the Android workflow hands the generator - `patch-widget.py`'s constructor with
three plugin registrations, then `native-play.py`'s `onResume` with `super.onResume()` and
`NativePlayService.stopIfPlaying` - runs the shipped generator on it with `python3`, and reads the
file back: it succeeds, it reports "onCreate added, onResume wired", exactly two attach calls exist,
`onCreate` and `onResume` appear once each, the attach in `onResume` sits after the super call and
before the native-player stop, the attach in the new `onCreate` sits after its own super call and
inside the method, the stop line and all three plugin registrations survive untouched, and
`SideCutKeys.java` is written beside it with the package substituted and no `__PKG__` left. A second
tree that declares **both** methods gets both wired and neither added. A second run on the first
tree writes nothing and says so. The wiring that could fail silently is read where it sits: the
generator has no "refuse to shadow" path any more, it verifies `attaches != 2 or creates != 1 or
resumes != 1` before writing, `native-play.py` keeps `_keys_status` and returns 1 on it, and the old
swallow is gone. The page's own release facts: every inline script parses, `__scNativeKey` and the
"a press arrived (" line are still there, the Java still sends play, pause, toggle, next, prev and
stop, and the page, the shell cache, the notes and both OTA channels are `90.1.7`. **Two assertions
in 90.1.6's gate were repinned to this release's contract, with a note in the file**: "MainActivity
wires it in onResume as well as onCreate" now reads the insert-into-the-body wiring instead of the
append-only one, and "and refuses to shadow a method the tree already declares" became "and never
shadows a method the tree already declares - it wires that method instead", because the old
behaviour was the defect. Every other drive in 9016 is untouched and still passes (**43**), and so
do 9015 **56**, 85310 **33**, 9001 **75**, 9002 **127** and 9004 **69**. Both OTA channels rebuilt
to a fixed point and verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.

Not checked, and this is the honest part: **the wiring is proven on a tree, not on a phone.** What
is proven is that the generator now produces a `MainActivity` with both attach calls from the exact
input the workflow gives it, and that it can no longer fail without failing the build - not that
this particular Android build compiles and runs (the build itself is the check for that, and the
APK it produces is read the same way the 90.1.6 one was: `SideCutKeys` present **and** a caller of
`attach` present, which is the assertion that was missing last time). Nothing was pressed: no
buds, no phone and no Bluetooth stack exist here. If the press still does nothing after installing
this build, the screen now says whether it arrived at all ("a press arrived (pause)"), and that one
line separates a press the phone never routed from a player that refused it - which is the next
thing worth knowing, and the reason the announcement exists.
