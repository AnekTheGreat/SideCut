## 91.7.6 ({{STAMP}}): the second source reads the artist from the upload title

**THE FALLBACK FOUND THE FILE AND THEN THREW IT AWAY.** An item in the open catalogue has no channel. Its
`creator` field is often empty, and its title is the only place the artist is printed - "Dua Lipa Levitating",
"Ed Sheeran - Shape Of You". The artist gate reads the uploader and the channel, so every such item was
refused. Measured on the shipped 91.7.5 page in a real browser on a network where the video host cannot be
reached: "Levitating" by Dua Lipa found `dua-lipa-levitating_202305` (one MP3, 204.6 s - 1.6 s from the
track's own length), fetched its metadata, and refused it; the song ended in "no matching source" 7.8 s after
it started. "Blinding Lights" passed in the same run only because its item happened to carry a creator. That
is the exact report this release answers: a run of songs that all fail with "no matching source".

**THE SAME GATE IS ASKED ABOUT THE ITEM'S OWN TITLE.** For an open-catalogue item (an id starting `ia:`) the
artist check is also run with the upload's title standing in for the channel it does not have. It is the same
function, the same word matching, never a substring, and it never runs in the Play build. A source whose own
channel names the artist still ranks ahead of one that only prints the name in its title, so the weaker
evidence never spends the decode budget ahead of the stronger one.

**MEASURED, END TO END, IN A REAL BROWSER.** On the built 91.7.6 page (the bytes this release publishes),
`__scSaveDiscoverTrack` returned true for four songs, one after another: "Levitating" 24.7 s, "Blinding Lights"
19.1 s, "As It Was" 43.1 s, "Sunflower" 20.1 s. On the 91.7.5 page, the same calls refused "Levitating" with
"no matching source". The video host was unreachable in that browser (`net::ERR_FAILED` on every search), so
this is the blocked-network path, which is the path that was failing.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `deploy.yml` rebuilds `ota/` and leaves
`ota-play/` at 91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9176.py` applies to the 91.7.5 page and its `--check` passes (idempotent); all
seven inline scripts parse; `node dev/check-9172.cjs`, `check-9173.cjs`, `check-9174.cjs`, `check-9175.cjs`
(on the 91.7.5 page, before 91.7.6 applies) and `check-9176.cjs` pass; the browser run above saved four songs.
Not checked: the phone. No download was run on the device, and the fallback was not driven through the native
transport.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
