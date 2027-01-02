# Patch notes

The in-app notes are the source of truth: an installed copy shows them under Settings → What's new,
taken from the `CHANGELOG` in `index.html`, and a release is not cut without an entry at its head.
This file mirrors the newest release for anyone reading the repository, and `FIX_NOTES.md` holds the
long form of a fix — what was wrong, why it was wrong, and what changed.

## 95.7.2

- Importing a backup now shows a progress card with a bar, the percent and the song it is on, so a large first-time import no longer looks stuck.
- Install now in the update notification now installs the new build right away, even when a song is playing or paused on the player.
- The Library now opens on Playlists by default. The three-dot menu in Albums or Playlists can set which view opens on launch.

## 95.7.1

- The highlight on the active bottom tab now fills the tab and sits flush inside it instead of showing as a circle or oval in the middle.
- On the Studio / Tools tab the highlight follows the diagonal all the way to the tab corners, with no odd notch or outline.
- The same flush highlight now looks right on every theme and both phone and desktop dock sizes.

## 95.7.0

- When your library is empty, SideCut now opens on one clean startup page with one place to add music. The zero-stat dashboard and the second welcome screen that stacked under it are gone.
- Add music from that page and the Home tab becomes the real Home - listening stats, For You, Top artists and the rest.
- The Library tab shows a small empty message instead of a copy of the welcome page, and the empty player bar stays out of the way until you have songs.
- The startup page has its own layout for a phone and for a computer, with big buttons and a short list of what the app does.

## 95.6.1

- Artists that came joined with a slash, like "Artist One / Artist Two", are now written and shown as "Artist One, Artist Two" so each name is counted as its own artist in Top artists and stats.
- Songs already in your library are fixed the first time the app opens after this update.
- Editing a song, renaming an album and importing files now use the same comma rule.

## 95.6.0

- Take your headphones off and the song pauses. Put them back on and it carries on from the same second, like Spotify, even after a short or long pause.
- Opening SideCut no longer reloads the page while a song is waiting on the player, so your pause and resume is not wiped.
- The headphone detection uses the phone's own headphone connection and needs the newest Android build. The page half arrives over the air now.

## 95.5.0

- SideCut Link now has a Sync both ways button. Create a sync link on one device and open it on the other: both devices send their songs, covers, playlists, albums, stats and settings to each other, and both end up with the same library.
- Sync needs no account and no sign-in. It runs quietly: no popup or toast when it finishes.
- A sync link sends in both directions over the same connection, and falls back to the relay in both directions when a direct connection is blocked.
- This is the page, so it arrives over the air - no new APK is needed.

## 95.4.1

- The SideCut Link progress bar now grows for the whole transfer. It moves while the backup is packed and keeps moving while the backup is sent.
- A fast device-to-device transfer now lets the screen draw between chunks, so the bar and percent no longer stay at 0% and jump straight to the finish.
- On devices without a private disk file, packing now reports progress instead of leaving the bar at 0% until sending starts.
- This is the page, so it arrives over the air - no new APK is needed.

## 95.4.0

- SideCut Link no longer runs out of memory in the middle of a transfer. On a phone that can keep files on disk, the backup is packed and saved to a private file one piece at a time instead of all at once inside the app, so a big library does not close the app.
- A SideCut Link transfer now has a progress card at the top of Settings > Link and on Home. It shows the percent, the status, and a full-width bar that grows as the transfer moves.
- You can close Settings while a transfer runs. The transfer keeps going, and the same progress card stays on Home until it finishes.
- Settings tabs now scroll sideways with a mouse on a computer. The tab row has a visible scrollbar, the wheel scrolls it, click-drag pans it, and the Left and Right keys move it when the row has focus.
- This is the page, so it arrives over the air - no new APK is needed.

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
