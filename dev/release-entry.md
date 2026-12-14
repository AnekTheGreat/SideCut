## 92.2.0 ({{STAMP}}): A short clip is not a song, and a silent channel is not a wrong song

**SHORT FILES.** When the plan carried no track length, the decode gate accepted the first candidate whatever
came out of it. A 30-second preview, or a grab the source cut off early, was written under the track's own
name. The gate now uses the source's own length as the reference: the audio may not be more than 12 seconds
shorter than the upload claims, and with no reference at all nothing under 45 seconds is a song. A short read
is thrown away and the next candidate is tried; if all of them are short, the song is not saved and the reason
says so.

**A LENGTH IS ALWAYS KNOWN.** The uploads the search already returned state their own length, so a plan with
no duration borrows the longest title-matching one. A plan that is short (under two minutes) next to a much
longer upload of the same title is a preview length, and the full recording is what the app is asked for - with
a cap, so an hour-long mix in the results cannot make a short track impossible to save.

**SONGS THAT NEVER LANDED.** The artist check requires the channel to print the artist. A small or regional
upload often sits on a channel that never does, so the right recording was found and thrown away as "no
matching source". When the title matches exactly AND the length is within 15 seconds, that pair is accepted on
its own, and it ranks after every source that also names the artist.

Silent release: no notes on either channel.

### What was checked, and what was not

Checked: `python3 dev/patch-922.py` applies to the 92.1.0 page and its `--check` passes (idempotent); every
inline script parses; `check-9172`, `9176`, `9177`, `9179`, `91710`, `91711`, `920`, `921` and `922` pass; the
91.7.3 and 91.7.4 gates pass against a version-normalised copy; `ota-bundle.mjs` reaches a fixed point with
`notes: []`, so both channels publish no patch notes.
Not checked: the phone, and a real download through the source network. The gates are asserted in the shipped
page, not proven against a live source.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.
