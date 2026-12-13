## 91.7.2 ({{STAMP}}): downloads run in the background, in parallel, and try again

**91.7 SAVED ONE SONG AT A TIME.** The Download album button walked the album and awaited every song before it
started the next one, so the encode workers the converters already use sat idle, and a ten-song album took ten
songs' worth of time end to end. Nothing held the phone awake either: leave the app, or turn the screen off, and
the run stopped at the next request. A song a burst of requests lost was counted as failed with no second try,
and a failed album left the owner with nothing to press.

**BOTH BUTTONS ARE ON THE CONVERTER'S OWN PATH NOW.** An album runs through `scRunPool` with `scDownloadLanes()`
songs in flight - 2 to 4, set by what the device can hold - so the search, read, decode and encode of different
songs overlap. The run takes the same hold the Spotify and YouTube converters take (`scRunJobStart`: a wake lock
plus the run's own row in the notification shade), so it keeps going while the app is behind something else or
the screen is off.

**ONE MORE TRY, AND A RETRY THAT KNOWS WHAT IS LEFT.** A song whose source could not be reached, or whose
download was blocked, is tried once more before it is reported failed. A song the source plainly does not have
is not repeated. An album that did not finish turns its button into **Retry N failed**, and the next press asks
only for the songs that did not land.

**THE LIBRARY WRITE IS THE CONVERTER'S OWN.** A finished song lands through `scAddConvertedToLibrary`, the one
place every converted song lands, which also fills in the real duration from the file. The old file-import path
could leave the row without one.

**FULL BUILD ONLY.** The buttons are still gated by `SC_IS_PLAY`, and this release carries `dev/full-only-release`,
so `deploy.yml` rebuilt `ota/` and left `ota-play/` at 91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9172.py` applies to the 91.7.1 page and its `--check` passes after the run
(idempotent); all seven inline scripts parse; `node dev/check-9172.cjs` drives the shipped runners and the
album button with stubs - 25 checks: the album goes through `scRunPool` with `scDownloadLanes()` lanes, takes
one hold and releases it, retries a lost song exactly once, does not retry a missing one, offers
`Retry N failed`, retries only the failed song, and a solo save takes its own hold and writes through
`scAddConvertedToLibrary`. **Not checked on a phone:** no real download and no background run were made on a
device, and the speed gain is a structural one (lanes and overlap), not a measured number.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
