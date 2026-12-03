## 90.1.6 ({{STAMP}}): the headphone press has something to land on

**The report**: "doesn't work", buds in, after 90.1.5. That release fixed what the app *says*
(the state read from the sound) and what a press *does* (a press naming the state already true is
obeyed as the other one). Both of those are answers. This release is about the question: is there
still a player on the other end of the press, and can anyone see whether the press arrived at all.

**THE HEARTBEAT PROMISED SOMETHING IT DID NOT DO.** The 30-second background beat contains, in its
own words, the sentence "while a song plays this heartbeat is the one thing still running, so it is
what puts the controls back if the session was rebuilt with none while the app was away" - over a
line that only did that `if(mediaHandlersDirty)`. Nothing raises that mark during a listen: it is
raised on the way out of the app, on the way back in, after a park and after a press. So a phone
that tore the notification session down and rebuilt it in the background - the exact behaviour the
beat exists for - got a session with no play, pause, next or previous callbacks, kept the app's
state pushed into it every thirty seconds (so it stayed the freshest session, the one Android
routes a media button to), and ate every press from the buds without anything to see anywhere.
The beat now calls `refreshMediaControls()` on every tick. That function already re-registers at
most once a minute (`mediaHandlersArmedAt`), which is the cadence this file has always called
cheap, so a rebuilt session gets its buttons back inside a minute instead of never.

**AND A PRESS PUTS THEM BACK BEFORE IT IS OBEYED.** The key door used to obey the press and leave
the transport exactly as broken as it found it, so every press after the first was as dead as the
first. `window.__scNativeKey` now raises the mark and re-registers before it decides anything -
cheap, and it makes the second press of a pair the one that works when the session has to be
rebuilt on the spot.

**AND A PRESS NOW SAYS THAT IT ARRIVED.** A dead button and an obeyed one were indistinguishable
from the outside: everything this door wrote went to the transport log, which is five taps deep on
the version label. It says one short line on screen while the app is open ("a press arrived
(pause)"), so "the phone never heard the button" and "the player heard it and ignored it" stop
looking the same.

**AND A BUILD WITH NO DOOR SAYS SO.** The door only exists in an APK built since 83.4.0. A page
that ships over the air can answer presses; it cannot put a session on a build that has none. When
`window.SideCutKeys` is absent in a native build, SideCut says so once per install - "this app
build cannot hear the button - install a newer APK" - and writes the fact into the transport log,
instead of leaving the owner pressing a button that is shouting into an empty room.

**AND THE NATIVE DOOR CANNOT GO BLIND ANY MORE.** `dev/sidecut-keys.java.txt` cached the first
WebView it ever saw (`if (page == null ...)`) for the life of the process. A configuration change,
or any rebuild of the activity's Bridge/WebView while the process lives, left that field pointing
at a window that no longer exists: the session kept receiving presses and every one of them was
evaluated into a dead WebView, with the door looking perfectly healthy. `attach()` is idempotent
and rebinds whenever the activity's WebView is not the one it holds; `dev/native-keys.py` now
wires it into `onResume()` as well as `onCreate()`; a press that arrives before there is a page is
held in `pending` and delivered on the next bind instead of being dropped; and a re-attach restores
the last state the page reported instead of overwriting it with "paused". The generator refuses to
shadow an `onCreate`/`onResume` the tree already declares - a duplicate method is a compile error,
and a red Android build ships no APK at all.

### What was checked, and what was not

Checked: `node dev/check-9016.cjs` passes **43 assertions, 0 failed**, the new gate for this
release. The shipped `refreshMediaControls` is cut out of `index.html` with the page's own two
marks and run in a vm: a transport that has never been armed is armed on the first ask, that
arming clears the boot mark, an immediate second ask does not re-arm, **and a minute later it
re-arms with the dirty mark cleared** - the report's case. While a stream owns the phone the
stream's own controls are re-armed instead of the deck's. The beat itself is read where it sits:
it calls `refreshMediaControls()` and no longer hides it behind the dirty mark, and the once-a-minute
ceiling inside the function is still there. The key door is driven with a fake deck through the
same slice 90.1.5 used: a pause press re-registers the controls before it obeys anything, announces
`a press arrived (pause)` on screen, and still pauses the deck; a play press on a silent deck
announces itself and starts the song; a toggle is announced by its own name; and the re-arm and the
announcement are both inside the door, ahead of the stream delegation. The missing-door notice is
read for its native-only guard, its once-per-install key, its words and its log line. The native
half is read where it sits: the old `page == null` cache is gone, the door rebinds on a different
WebView and re-adds the bridge, a press with no page is held and flushed on the next bind, a
re-attach restores the reported state, `dev/native-keys.py` wires both `onCreate` and `onResume`
(two attaches, two overrides, one class) and refuses to shadow a method already present, and every
key name the page answers is still named. Release facts: 10 inline scripts parse, the page and the
shell cache are `90.1.6`, a `90.1.6` entry sits above 90.1.5, and both OTA channels and the root
manifest carry it (including the page inside each zip). **One assertion in 90.1.5's gate was
repinned, with a note in the file**: "the key door asks the stream before the deck" reads the same
fact through a slightly longer body now (400 to 1600 characters), because the door re-arms and
announces before it decides - the order itself is unchanged. Every other drive in 9015 is
untouched and still passes (**56**), and so do 85310 **33**, 9001 **75**, 9002 **127** and 9004
**69**. Both OTA channels rebuilt to a fixed point and verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.

**THIS IS HALF PAGE, HALF APK.** The heartbeat, the door's prologue, the announcement and the
missing-door notice ship over the air in this bundle. The native hardening does not: it only
reaches a phone in a new APK (Actions -> Build Android -> Run workflow). The last APK built is
**84.1.1** (13 November 2026), which is newer than 83.4.0, so the door exists on the device - what
it does not have is the rebind, the held press and the resume attach.

Not checked, and this is the honest part: **no phone, no Nothing Ear 3, no Bluetooth stack, and no
APK built here.** Nothing was pressed. What is proven is that the beat re-arms a transport whose
dirty mark is clear, that a press re-arms and announces, and what the native file does with a
WebView it has not seen before - on fakes and on reads, not on Android. The diagnosis itself is
the strongest available reading of the code, not an observation of the phone: if the press is
arriving at a session that is *not* this app's, or if the buds are sending a key Android never
routes to SideCut, the announcement will simply not appear - which is now the quickest way to tell
that apart, and the reason it exists.
