## 91.7.7 ({{STAMP}}): a quieter notification, and a talk show is not the song

**A FAILED SONG SPENT THE DOWNLOAD ON THE WRONG FILE.** On the shipped 91.7.6 page, "Flowers" by Miley
Cyrus failed with "download blocked" after 18.9 s. The open catalogue's search had no length for the two
items it matched: a DJ set whose title prints the song and the artist, and a 34-minute podcast called
"Miley Cyrus Gets Her Flowers" (2041.9 s). Both passed the gates because the gates only had the search
reply, and both were caught after the download had already run.

**THE ITEM ALREADY SAYS HOW LONG EACH FILE IS.** Its metadata carries a length for every file, and the
resolver already fetches that metadata. That length is now read before a byte is downloaded: a file whose
stated length is more than a minute from the track's is dropped, and one with no stated length is kept so
the decoded length still decides. The search also asks for 25 items instead of 12.

**THE NOTIFICATION SAYS LESS.** The phone's notification for a download used to repeat every step of the
search ("Music audio comes bundled with the video - downloading that instead (a bigger file)"). It now
shows the run and its count; the floating pill in the app keeps the detail for anyone who wants it.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `ota/` moves and `ota-play/` stays at
91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9177.py` applies to the 91.7.6 page and its `--check` passes (idempotent); all
inline scripts parse; `check-9172`, `check-9173`, `check-9174`, `check-9175` (on its own page), `check-9176`
and `check-9177` pass; a six-song batch and a four-song batch run in a real browser on the built page.
Not checked: the phone. No download was run on the device.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
