## 90.1 ({{STAMP}}): the mix is a bar under the listening stats again, and it plays

**The owner's report**: "I wanted the bar type for the for you playlist that it made I
wanted thing it was before but openable ... jus move the thing from the top to below the
listening stats and make it playable". Over two screenshots of Home, one the bar and one
the bubble.

**THE BAR IS BACK.** 90.0.4 had shrunk `#homeHero` into one cell of the bubble wall (the
owner's previous instruction, taken one step too far): a 118px square with the icon
floating over the title and the two controls absolutely placed on its floor. It is a
single row across the wall again - `grid-column:1 / -1`, a 64px `--hb-s` floor, an 18px
radius - so it reads as a bar and never as another bubble. Same id, same splice point:
`renderHome()` still builds it into the grid's own markup and still inserts it straight
after the `stats` bubble (`homeOrderNow.indexOf('stats') + 1`), with the top of the wall
as the fallback when that bubble is hidden. Same `renderHomeHero()` fill, on both the
rebuild and the unchanged-markup path, so its clock and its play state move without
rebuilding the wall.

**AND THE CONTROLS ARE ITEMS IN THE ROW, NOT LAYERS OVER IT.** The bar is
`display:flex; flex-direction:row; align-items:center; gap:10px`: the round sparkle
button, then a new `.hh-text` column (`flex:1 1 auto; min-width:0`) holding the title and
the hours line, then the bookmark, then the play/pause. Both controls are
`position:static` now; the title and the label lost the `padding-right` that used to make
room for controls sitting on top of them and ellipsis instead. Nothing about the wiring
changed: the bookmark still calls `scRecSave()`, the play control still calls
`scRecToggle()` (so pressing play starts the mix, presses again to pause, and a different
queue starts this mix from its first song), and a tap anywhere else on the bar still calls
`scRecOpen()` behind the `closest('button')` guard and the Enter/Space fallback. The
`playing` class and the icon still follow `scRecIsQueued(pick)` and the live `<audio>`,
the bookmark still turns gold for a mix that is already a playlist, and an empty library
still gets a disabled control and a sentence instead of a broken mix.

**NO NEW MIX LOGIC.** The daily rotation, `scRecNoteMix`/`scRecRecent`, the hours-based
`scRecFit`, the genre rail and Save this mix in `scRecMountBar` are untouched - this
release is the card's shape and place only.

### What was checked, and what was not

Checked: `node dev/check-9004.cjs` passes **69 assertions, 0 failed**, `node
dev/check-9002.cjs` **127**, `node dev/check-9001.cjs` **75**. All three were **repinned
to this release's contract, with a note at each place**: 9004's card section now reads a
bar (`grid-column:1 / -1`, the 64px floor, `flex-direction:row`, the `.hh-text`
middle, both controls `position:static`) instead of a 118px bubble cell, 9002's section 8
reads the same bar, their release facts name `90.1` as two parts rather than three, and
the notes assertions read this entry (six lines, above 90.0.4, no word the Play channel
filters) naming the bar, its place under Listening stats, the play control, the open and
the save. Every other drive in them - the daily rotation, the history cap, the save, the
play control against a fake `<audio>`, the wrap, the lyrics pass, the video titles, the
letters - is untouched and still passes. The page is read where it sits: the shell is
built into `renderHome`'s markup and spliced after `stats`, filled after `innerHTML` and
again on the unchanged-markup path, and the whole bar is wired to `scRecOpen` behind the
button guard. Release facts: 10 inline scripts parse, the page and the shell cache are
`90.1`, one `90.1` entry sits above `90.0.4`, and both OTA bundles carry it. Both channels
rebuilt to a fixed point and verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**. Page-only: no native change,
so the APK is not rebuilt.

Not checked, and this is the honest part: **no phone, and the bar was never looked at on a
screen.** Its width, its 64px floor, the ellipsis on a long hours line and the spacing of
the two controls against the text are stylesheet rules and a read of the markup, not
pixels. In the cloud layout the other bubbles are circles and this bar stays a rounded
rectangle across the row, which is the point but is unseen here. And nobody pressed play
on a device: the control is proven to call the same `scRecToggle` the player and the Open
For You button use, not to start a particular song on a particular phone.
