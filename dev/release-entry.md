## 90.2 ({{STAMP}}): a song no longer puts a row in the shade

**The report**: another screenshot of the shade with "SideCut Full" open on two rows - the widget
breadcrumb, and "ASK 'EM · Sukha, Prodg / Playing on SideCut" with a progress bar - and one line:
"I don't need a notifacation for what song is playing the ONLY TIME I need a notifacation is a
download finishing smth added to a library or a new release FIX THIS".

**THAT ROW WAS NOT THE MEDIA CARD.** It looked like it, and the release before this one left it
alone on the grounds that the song's card is the transport. It is not that card: the card is built by
`@jofr/capacitor-media-session` and carries cover art and play/pause, and it is opt-in behind
Settings. The row in the screenshot is `SideCutJobService` - the hold 80.9 gave a playing song: a
`PARTIAL_WAKE_LOCK` **and** a `dataSync` foreground service whose notification carries the track's
name and an indeterminate bar. `scHoldSync()` asked for that hold the moment a song started, so
listening put a work-in-progress notification in the shade for as long as the app was away.

**A FOREGROUND SERVICE CANNOT EXIST WITHOUT A NOTIFICATION.** That is the platform rule, and it is
why this row could never be hidden while the service ran - hiding it was never on the table, only
not having the service. So the hold is split along the line the owners already drew: **a run needs the
service, a song does not.** `hold` now takes a `quiet` flag. Without it, nothing changed - a
download, an export or a conversion starts the `dataSync` service and its progress row exactly as
before. With it, the wake lock is taken and no service is started, so nothing is posted: the CPU
stays awake with the screen off (which is what keeps the song going) and the shade stays empty.
`SideCutJobService.refresh()` is also guarded on `running`, so a progress refresh can never post from
a service that is not up.

**AND IT DOWNGRADES IN ONE CALL.** The interesting state is the transition, and it happens in both
directions: a run that starts while a song plays has to take the hold *again*, with the service, or
the download loses its keep-alive; a run that ends while the song carries on has to take it again
*without*, or the service - and the row - would sit there for the rest of the album. Both are the
same one call site: `scHoldSync()` states what the current owners need, and the plugin does the part
that only it can (start the service, or stop it and leave the lock alone - new
`SideCutJobService.stopService()`). The page restates nothing when the state already matches, so a
second song or a progress tick costs nothing.

**THE NOTIFICATIONS THAT WERE ASKED FOR ARE UNTOUCHED.** A finished download, an export or a
conversion still says so (`scNotifyProgress(..., 100, true)`), and a new release from a pinned artist
still announces through the widget plugin's one-shot. Nothing else in the app posts: the widget
breadcrumb has had no notification since 90.1.8 and no longer even survives an app update since
90.1.9, and the opt-in notification player is still off unless it is turned on in Settings.

### What was checked, and what was not

Checked: `node dev/check-902.cjs` passes **44 assertions, 0 failed**, the new gate. It cuts the
shipped hold block out of `index.html` - from the bridge helpers, so `scJobCall` comes with it - and
drives it against a fake plugin: a playing song takes exactly one hold and it is **quiet**, with the
song's name still on it; asking twice holds nothing twice; the song ending gives the lock back and
posts nothing on the way out; a downloaded song does the same with the deck's name. A run takes the
hold **without** quiet and carries the run's name and no playback subtitle; a run joining a song
re-takes the hold with the service and the run's name, and the song ending under it neither releases
nor re-holds; the run ending downgrades that same hold to quiet and names the song that is still
playing; a song joining a run's service takes no second hold; the last owner releases once; an owner
that is not a thing holds nothing; and a build with no plugin cannot throw. The Java generator is
read where it sits: it reads the flag, starts no service when it is set, still takes the lock either
way, guards `refresh()` on `running`, keeps `FOREGROUND_SERVICE_TYPE_DATA_SYNC` and
`startForeground`, still stops and releases on `release()`, and still tags progress as
`CATEGORY_PROGRESS`. The notifications the owner does want are read for still being there. The page's
own facts: all ten inline scripts parse, the transport and the key door are untouched, and the
widget trail box is untouched. Release facts: the page and the shell cache are `90.2`, a `90.2` entry
sits above 90.1.9 and says a song no longer adds a notification, and the root manifest carries it.
**Six gates were repinned, each with a note at the assertion**, because the contract genuinely
changed: 9015-9019's "the version is three parts with a single-digit third" became "two numbers, or
three with a single-digit third" (the rule makes the release after 90.1.9 `90.2`); 813's
"a conversion joining does not take a second hold" became "a run joining a song re-takes the hold,
because a run needs the service", its "a new song takes it again" and "an unknown owner is ignored"
moved by the one extra call, and its sandbox declares the second flag; 809's "two owners take one
hold" became "two owners take the holds their work needs" (a run first is one call, a song first is
two). Every other drive in both is untouched and still passes, and 813/809 fail only their own
old-version facts, exactly as every historical gate in this tree does. The rest of the current set
still passes unchanged: 9019 **42**, 9018 **22**, 9017 **31**, 9016 **43**, 9015 **56**, 9004 **69**,
9002 **127**, 9001 **75**. Both OTA channels rebuilt to a fixed point and verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.

**THE PAGE HALF SHIPS OVER THE AIR; THE FLAG IS NATIVE.** An older APK ignores `quiet` (it starts the
service exactly as it did) and the page keeps working, so the bundle alone changes nothing until the
APK is installed - which is why this release has one.

Not checked, and this is the honest part: **no phone, no shade, nothing installed, no song played.**
What is proven is that the page asks for a quiet hold for a song and a service hold for a run, and
that the Java generator only starts the service when it is not quiet - not that a particular Android
build keeps a WebView's audio alive with the screen off once the service is gone. That is the real
trade of this release and it belongs on the record: the wake lock (the CPU-stays-awake half) is
untouched, an app that is making sound is not a cached process, and a low-memory kill is the one
guarantee a foreground service would have added and this no longer has. If a song ever dies with the
screen off on this build, the thing to do is put that song's hold back on the service - one flag -
and accept the row; that is a decision for whoever sees it happen, not something to guess at here.
