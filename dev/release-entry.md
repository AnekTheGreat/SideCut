## 91.7.8 ({{STAMP}}): many songs, one card, and ten is not zero

**A RUN OF SONGS READ AS A CLIPPED FRAGMENT.** The owner's screenshot of a 14-song album shows the finished
pill saying "o songs added to your library - 4 f..." over "See the bell for details". The pill is two lines
of 12px and 10.5px in a box three quarters of a screen wide, with an ellipsis on each line, so a run's own
sentence cannot fit there.

**TEN SONGS COUNTED AS NONE.** The finished pill decides whether it may offer the library by looking for
"0 songs" in its own sentence. The old check read any character before "0 songs" as proof of zero, so it
matched inside "10 songs" too, and a run of ten was read as a run that saved nothing: the long sentence
stayed, and the library was never offered. A count now has to start a word, so ten, twenty and a hundred
read as what they are.

**MANY SONGS NOW SHARE ONE CARD.** While it runs, the card says "Saving 14 songs" and "3 of 14 · 2 saved",
with a bar under it and a Cancel button. When it ends it says what happened in one short sentence, then
Open library, a Retry that hands back only the songs that did not land, and Close. A run that saved
everything leaves on its own after a few seconds; one that lost songs stays until it is read. The phone
notification stays one line with one count. The second toast under the card is gone: it repeated the count
and named a Retry button that is already there.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `ota/` moves and `ota-play/` stays at
91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9178.py` applies to the 91.7.7 page and its `--check` passes (idempotent); all
inline scripts parse; `check-9172`, `check-9173`, `check-9174`, `check-9176`, `check-9177` and `check-9178`
pass; a multi-song batch runs in a real browser on the built page and its card was looked at.
Not checked: the phone. No download was run on the device.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
