## 91.7.5 ({{STAMP}}): the second source asks for the song, not the album

**THE FALLBACK COULD NOT FIND WHAT WAS THERE.** 91.7.4's open-catalogue search asked archive.org for
`title + artist + album`, and that search requires EVERY word to appear in an item's title or creator. An
item's own title is the track, and the album name is usually nowhere in its metadata - "Divide" is not in
"Shape Of You" by Ed Sheeran - so the query returned no documents at all. Measured on the shipped 91.7.4 page
in a real browser: "Shape of You" failed with "no matching source" while the same search WITHOUT the album
found the item on the first try.

**THE QUERY IS TITLE + ARTIST NOW.** If that finds nothing, the title alone is asked for, which is how a single
whose uploader is not credited is still found. Every gate is unchanged: the title must be this song, the
uploader must be this artist, the stated length must be within a minute, the decoded length must be within a
minute, and a take that calls itself a cover, an instrumental, a karaoke track or a live cut is never a
candidate.

**MEASURED, END TO END, IN A REAL BROWSER.** On the built 91.7.5 page (the same bytes this release publishes),
`__scSaveDiscoverTrack({trackName:'Shape of You', artistName:'Ed Sheeran', collectionName:'Divide'})` returned
true in 38.5 s and the library held one track: name "Shape of You", artist "Ed Sheeran", album "Divide",
duration 235.08 s, `convertedFrom: "download"` - the real song, fetched from `shape-of-you-single` in the open
catalogue, decoded and encoded by the app's own pipeline. The video host was refused first (no native
transport in that browser, so the search could not reach it), which is exactly the blocked-network case this
fallback exists for.

**A PARSE CHECK WAS MISSING.** The first build of this release put an apostrophe inside a single-quoted
changelog string and broke the page's second script block; all three existing harnesses read strings and none
of them parsed the page. `dev/check-9175.cjs` now parses every inline script, and that failure cannot ship
again.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `deploy.yml` rebuilt `ota/` and left
`ota-play/` at 91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9175.py` applies to the 91.7.4 page and its `--check` passes (idempotent); all
seven inline scripts parse; `node dev/check-9172.cjs`, `check-9173.cjs`, `check-9174.cjs` and `check-9175.cjs`
all pass on the 91.7.5 page; the browser run above saved the right song with the right tags. Not checked: the
phone. No download was run on the device, and the fallback was not driven through the native transport.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
