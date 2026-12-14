## 92.1.0 ({{STAMP}}): A small strip that moves, a list of what landed

**THE STRIP WAS IN THE WAY.** 91.7.10's strip ran the full width of the screen and could not be moved, so it
sat on whatever was under it, and 91.7.11's reason was one word with the detail hidden behind an alert box.

**SMALL, MOVABLE, HONEST.** The strip is now a pill about 123 by 29 px: one short line, a count and the
buttons. A finger drags it anywhere and it stays where it is put; it is kept inside the screen. When the run
ends, a tap opens a list on the card itself: every song that saved (a tick and its name) and every song that
did not (a cross, its name and the converter's own reason). Names are escaped before they go into the list, and
the finger that just moved the pill is not treated as a tap.

**THE SEARCH NO LONGER STOPS AT AN EMPTY ANSWER.** Every search the converter made carried the album name or
the word "audio", so an upload that prints neither was never looked at and the song ended as "no source". When
the first search answers with nothing, the bare title is asked, then the title with the artist. Nothing is
trusted for being found: the same artist, title and length gates run on every one of those results.

**NO NOTES.** Both changelog entries for 92.x are `silent: true` with no items, and the bundler now publishes an
empty notes list for a silent entry, so no name, track or artist can reach the update card on either channel.

### What was checked, and what was not

Checked: `python3 dev/patch-921.py` applies to the 92.0.0 page and its `--check` passes (idempotent); every
inline script parses; `check-9172`, `9176`, `9177`, `9179`, `91710`, `91711`, `920` and `921` pass; the 91.7.3
and 91.7.4 gates pass against a version-normalised copy; `ota-bundle.mjs` reaches a fixed point with
`notes: []`. The strip itself was run in a browser harness at 412 by 915: the pill measured 123 by 29 px,
border-radius 999px, above the player, count 2/4; a tap opened "Saved - 2 / Did not save - 2" with each
song and reason; a pointer drag moved it to (230, 308) and it stayed there.
Not checked: the phone, and a real download through the source network.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.
