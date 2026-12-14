## 91.7.10 ({{STAMP}}): the download strip stays above the player

**THE CARD COVERED THE PLAYER.** 91.7.9 put the run card above every popup, but the card itself was a
panel about 90px tall, pinned 84px from the bottom of the screen. On a phone the player bar and the tab strip
are about 148px tall, so the panel was drawn on top of the player and the bottom row of tiles: a download
covered the controls of the song you were playing and the tiles you scroll with.

**ONE SHORT STRIP NOW.** A download is a 46px strip: the arrow, what it is saving, the count, one small
button and a 3px bar. The strip measures `#nowPlaying` and sits 8px above it, so it never covers the player.
When the run ends the strip keeps its short answer and two small buttons - Library and Retry - in the same
line.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `ota/` moves and `ota-play/` stays at
91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-91710.py` replaces the 91.7.8 panel on the 91.7.9 page and its `--check` passes
(idempotent); all inline scripts parse; `check-9172`, `check-9173`, `check-9174`, `check-9176`,
`check-9177`, `check-9178`, `check-9179` and `check-91710` pass; at a 390x844 phone size the strip is 340px
wide and 48px tall and its bottom edge sits 8px above the player (640-688 against a player that starts at
696), while running and when finished; the running strip reads "Saving 4 songs 0/4", the finished strip
reads "3 of 4 saved" with Library and Retry 1.
Not checked: the phone. No download was run on the device.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
