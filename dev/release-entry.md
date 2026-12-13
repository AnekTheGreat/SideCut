## 91.7 ({{STAMP}}): Album History downloads a whole album, and Singles downloads a song

**ALBUM HISTORY HAD A PREVIEW BUTTON AND NOTHING ELSE.** An expanded album listed its songs and offered
"Download preview" - 30 seconds of each track. The full app now also has **Download album**: it walks the
loaded track list, saves every song through the same on-device converter a Spotify link uses, and puts each
finished file in the library. The button counts the songs as it goes and says when the run is done.

**SINGLES HAD NO DOWNLOAD AT ALL.** Every song row in Singles now carries a download button. It saves
that one song through the same converter and adds it to the library. It is not a preview.

**BOTH CONTROLS ARE FOR THE FULL BUILD ONLY.** `SC_IS_PLAY` gates the enhancer and both actions, and the
Play build hides the two new classes. The Play page has no new button and no new download path. The
existing preview button is untouched.

**CACHED LISTS GET THE CONTROLS TOO.** Album History and Singles can open from their 24-hour saved body.
The popup enhancer runs on every open, so a saved list gets the album button and the per-song button even
when it was written before this release. The album button is added only to the album's own track list, not
to the artist group above it, so it downloads one album and not every album by that artist.

### What was checked, and what was not

Checked: `python3 dev/patch-917.py` applies to the 91.6.2 page and its `--check` passes after the run
(one release patch, idempotent). All seven inline scripts parse. A jsdom drive against the shipped popup
code added one album button and one single button, ran one song from a single row, ran two tracks from an
album, and refused to add either button with `SC_IS_PLAY` true. The live full page (`?full=1`, v91.7)
showed one album button, one single button, a wrapped album toolbar and no `.sc-play-build` class; the
album press called the converter for both tracks and restored the button. **Not checked on a phone:** the
converter was stubbed in these drives, so a real download was not run on a device.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.
