## 92.2.1 ({{STAMP}}): The white crop playhead has a small movable box under it

**THE PLAYHEAD COULD NOT BE GRABBED.** The Crop song sheet drew a white playhead that rode the waveform
while a preview played, but it was `pointer-events:none` and vanished the moment the preview stopped. The
only things a finger could move on the waveform were the two crop edges, and clicking the waveform dropped
the nearest edge - so moving a playhead meant changing what was kept.

**A SMALL BOX UNDER THE LINE.** `cropSongPlayHandle` is a 24 by 16 px white box under the white line, with
a tiny grip mark. Dragging it moves the playhead anywhere in the song and leaves it there; the line is no
longer hidden when a preview stops. The two crop handles (`cropSongSelEdgeL`, `cropSongSelEdgeR`) are
untouched, and a press on the box never falls through to the edge drag or the click-to-drop-edge handler.
`cropPlacePlayhead` is the one function that shows and places the line, used by the drag, the preview
runner and a reopened song.

**PAUSE FOR THE DRAG, RESUME FROM THE DROP.** If a preview is sounding when the box is grabbed, the sound
stops for the drag and starts again from the second the box was dropped at. With no preview playing,
"Preview selection" starts from the playhead when it sits inside the kept slice and from the start of the
slice otherwise.

**REAL NOTES AGAIN.** 92.2.0 was silent on both channels. This release carries a visible `items` list in
`CHANGELOG` with no private name in it, the page runs 92.2.1, and the shell cache is `sidecut-shell-v92.2.1`
- one 0.1 step on the cache, as asked. Both builds take this page.

### What was checked, and what was not

Checked: `python3 dev/patch-9221.py` applies to the 92.2.0 page and its `--check` passes (idempotent); every
inline script parses; `check-9172`, `9176`, `9177`, `9179`, `91710`, `91711`, `920`, `921`, `922` and `9221`
pass; the 91.7.3 and 91.7.4 gates pass against a version-normalised copy; `ota-bundle.mjs` reaches a fixed
point with four published notes.
Not checked: the phone. No crop sheet was opened on a device after this release.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.
