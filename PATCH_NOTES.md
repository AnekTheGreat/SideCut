# Patch notes

The in-app notes are the source of truth: an installed copy shows them under Settings → What's new,
taken from the `CHANGELOG` in `index.html`, and a release is not cut without an entry at its head.
This file mirrors the newest release for anyone reading the repository, and `FIX_NOTES.md` holds the
long form of a fix — what was wrong, why it was wrong, and what changed.

## 95.3.0

- A music video no longer stops about a minute in. When a copy of the video is cut short, or its sound copy runs out early, the tab moves to the same video's whole copy instead, or to the next upload of the song that has the whole film, and keeps playing from the same second.
- If the picture stops moving forward because the site stopped serving that copy, the tab treats that size as failed and lands on the sharpest size that plays the whole video, instead of sitting still.
- This is the page, so it arrives over the air - no new APK is needed.

## 95.2.0

- SideCut Link works again. The relay was refusing the connection request from the app, so neither the link nor the 6-character code could join two devices. The handshake now uses a relay that accepts it.
- If a direct device-to-device connection cannot be made, the backup still moves over the relay, so the transfer finishes either way.
- The Link tab now says to open Settings > Link on the other device and paste the link or type the code.
- This is the page, so it arrives over the air - no new APK is needed.

## 95.1.0

- SideCut Link now connects to the other device and finishes the transfer instead of getting stuck. It stops waiting on its own when the other device does not answer.
- A Link is much shorter now. The other device can use the link or the 6-character code.
- Both the send and the receive side of the Link tab have a clear Cancel button while a transfer is open.
- The Link tab has a cleaner layout on phones, with bigger buttons and a clearer status line.
- This is the page, so it arrives over the air - no new APK is needed.

## 95.0.0

- Settings has a new Link tab, right after Donate. Create a link on one device, open it (or paste it into the Link tab) on another device, and your songs, covers, playlists, albums, tags, listening stats and settings move across.
- The link works between any two devices that are online, and your data travels straight from one device to the other.
- If a direct link cannot connect, the same tab has one button to export a backup file and one to import it.
- Wrap no longer opens on a brand new account. It waits until the account is a week old and has some plays, then appears as usual in December.
- This is the page, so it arrives over the air - no new APK is needed.

## 92.2.1

- Crop song has a small box under the white playhead now. Drag the box to move the playhead anywhere in the song, and it stays where you put it.
- The two crop handles still set the start and the end, so you can move the playhead and trim the ends in any order.
- If a preview is playing when you grab the box, it pauses for the drag and starts again from the second you dropped it at.
- This is the page, so it arrives over the air - no new APK is needed.
