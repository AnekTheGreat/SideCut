## 92.0.0 ({{STAMP}}): Top artists counts people, not spellings

**ONE ARTIST WAS SIX LINES.** A track's artist tag often carries its producer: "BK, Arsh Heer", "BK",
"SUKHA", "Sukha Prodgk", "Karan Aujla, Ikky", "Karan Aujla, Mxrci". The Top artists list counted each
spelling as a different person, so one artist filled half of it and every number under him looked small.

**ONE PERSON, ONE LINE.** A new counter learns the producer names out of the comma credits in the library
itself - Arsh Heer, Prodgk, Ikky, Mxrci, Intense in this library - then counts every song under the artist it
belongs to. Case does not split a person either ("SUKHA" is "Sukha"), and the spelling with the most plays
names the line. On this owner's own list the result is BK 484, Sukha 435, Diljit Dosanjh 389, Karan Aujla 342
instead of nine lines for four people. The bubble, the home preview and the stats page all use it, and tapping
a name lists every song that person is on.

**BOTH BUILDS.** This release is not full-only: the full app and regular SideCut both take 92.0.0.

### What was checked, and what was not

Checked: `python3 dev/patch-920.py` applies to the 91.7.11 page and its `--check` passes (idempotent); every
inline script parses; `check-9172` through `check-920` pass; `check-920` runs the shipped grouping code on the
owner's own twelve rows and gets BK 484, Sukha 435, Diljit Dosanjh 389, Karan Aujla 342, one Sukha line, and
"Diljit Dosanjh" not cut to "Diljit"; the same function returns those numbers on the live 92.0.0 page.
Not checked: the phone. I did not open the bubble on a device.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.
