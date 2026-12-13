## 91.7.3 ({{STAMP}}): a blocked network says so, and the downloads have a second source

**THE DOWNLOADS WERE NOT BROKEN - THE VIDEO HOST REFUSED THE ADDRESS.** Measured on 13 Dec 2026 from a flagged
address: `/youtubei/v1/player` answers **every** client this page knows (`ANDROID`, `IOS`, `ANDROID_VR` at
1.65.10, `WEB`, `MWEB`, `TVHTML5`, `IOS_MUSIC`, `ANDROID_MUSIC`, `WEB_CREATOR`, `ANDROID_CREATOR`, and
`TVHTML5_SIMPLY_EMBEDDED_PLAYER`) with

    LOGIN_REQUIRED  "Sign in to confirm you're not a bot"

and no `streamingData` at all. The search endpoint still answers, so every song found candidates, every player
call came back empty, and the run reported **"no matching source"** - which reads like the song is missing. It
is the network that is refused, not the song.

**THE APP NOW NAMES IT.** A `LOGIN_REQUIRED` answer (or a "sign in to confirm" reason) sets
`window.__scYtBotBlocked`. The first refusal ends that song's candidate walk, so a blocked run fails in seconds
instead of spending twenty requests per song, and the pill/toast says what happened and what to do: turn off any
VPN, switch Wi-Fi or mobile data, try again.

**A SECOND SOURCE, UNDER THE SAME GATES.** When the video host will not serve the network, the song is looked up
in the open catalogue (`archive.org`), which answers from the same address. Nothing is trusted because it came
from there: `scArchiveCandidates` drops any take that calls itself a cover, an instrumental, a karaoke track, a
live cut, a remix or a remaster, and `scArchiveTry` then applies the same title, artist and length gates the
video-host path applies - including the decoded buffer's own duration. A take more than a minute off, or by
another artist, is never saved. The catalogue is tried **last**, only when the video host produced nothing.

**THE NORMAL PATH DID NOT MOVE.** When the video host answers, it is still the first and only source; the
catalogue is never asked. A `ia:` id is resolved by `scLegalPlayer`, so both sources produce the same
`{ url, size, alts }` shape the downloader already reads.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `deploy.yml` rebuilt `ota/` and left
`ota-play/` at 91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9173.py` applies to the 91.7.2 page and its `--check` passes (idempotent); it
rebuilds the tested page byte-for-byte from a clean 91.7.2 tree; all seven inline scripts parse;
`node dev/check-9173.cjs` passes all 29 checks (cover/instrumental/live rejected, wrong length skipped, wrong
artist skipped, claimed upload skipped, the right take resolved through `scYtPlayer` with its `ia:` id and
returned with its buffer, nothing found returns null, a cancelled run asks for nothing, and the page text
carries the flag, the stop, the message and the version); `node dev/check-9172.cjs` still passes. In a real
browser on the live page, the catalogue path was exercised end to end for "Shape Of You" by Ed Sheeran: the
search answered with `shape-of-you-single`, the metadata gave an 8.5 MB VBR MP3 of 235.08 s, a ranged read
answered 206 with 1 MiB, and `decodeAudioData` gave a 235 s buffer - within 2 s of the track's 233 s.

Not checked: the phone. No download was run on the device after this release, and the archive fallback was not
driven through the app's own library write on a device. The bot check itself was measured here, not on the
owner's network - if the owner's network is NOT flagged, the app behaves exactly as 91.7.2 did.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
