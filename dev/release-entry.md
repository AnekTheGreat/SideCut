## 91.7.11 ({{STAMP}}): a song that does not save now says why

**A FAILED RUN WAS SILENT ABOUT ITS CAUSE.** 91.7.10 showed the counts, but "None of those 4 saved" never said
what stopped the songs. The converter knows - "download blocked", "no matching source", "the sources found are
a different length than this track" - and that reason was thrown away as soon as the song returned.

**THE REASON IS CARRIED UP NOW.** Each failed song reports its reason to the run. The strip shows it in one
word ("blocked", "no source"), and a tap lists every song that did not land with its own reason, exactly as
the converter said it. A run that saved nothing is no longer a dead end that cannot be reported.

**WHAT THE REASON MEANS.** "download blocked" is the source refusing the audio file itself, not the app failing
to ask: the right upload was found and YouTube would not hand over its bytes. "no source" is no upload matching
that title and artist. The owner's next step follows from the word on the strip.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `ota/` moves and `ota-play/` stays at
91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-91711.py` applies to the 91.7.10 page and its `--check` passes (idempotent); all
inline scripts parse; `check-9172` through `check-91711` pass and the 91.7.3/91.7.4 gates pass against the
normalized copy; a real two-song run saved one song and failed one, the strip read "1 of 2 saved" with
"blocked", and a tap on the strip produced "Save Your Tears - download blocked"; a real single save of
"Starboy" completed in 23 s.
Not checked: the phone. No download was run on the device.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
