## 90.1.8 ({{STAMP}}): the widget keeps its notes to itself

**The report**: a screenshot of the notification shade with two SideCut rows in it - the song, and
under it "SideCut widget / page -> copy -> the copy is 10896032 of 8172009 bytes" - and one line:
"also I don't need thede specific notifacations remove them".

**THAT ROW WAS A BREADCRUMB WEARING A NOTIFICATION.** 83.0.8 built `GhostDiag`: every branch of a
widget press writes one line - the switch, which way the trampoline went, the player booting, the
page's own report, whether audio arrived, why it stopped - so that a press that does nothing can say
why without anyone opening the app. That trail is good and it is still there: it lives in the
widget's own preferences and Settings -> Widget shows it (`getGhostDiag`), which is where it is
looked at on purpose. The other half of 83.0.8 was a courtesy that aged badly: the newest line was
also *posted as a notification* on its own channel, so a diagnostic read like "the copy is 10896032
of 8172009 bytes" sat in the shade beside the song, at low importance, forever refreshed. Nobody
opening Settings ever needed it there, and the owner does not want it.

**THE POST IS GONE, AND THE OLD ONE IS TAKEN AWAY.** `GhostDiag.note()` still writes the trail and
now calls `silence(ctx)`, which cancels the notification id the old builds used (`7712`) and deletes
the `sidecut_ghost` channel on API 26+. So a phone that already has one of these rows gets it
removed the next time anything in the widget chain runs, and the "SideCut widget" category leaves
the notification settings with it - no leftover channel a future line could be posted on. The
channel id and the notification id are kept as constants precisely so the old rows can be named and
cancelled. Nothing else in the chain changed: the trampoline, the hidden player, the widget's own
play intent and every `GhostDiag.note` call site are exactly as they were.

**AND THE SONG NOTIFICATION STAYS.** The other row in that screenshot - the cover, the title,
"Playing on SideCut", with play/pause - is the player's own media notification, which is what the
lock screen and the buds' transport are built on. Removing it would break the thing the last two
releases were fixing, so it is untouched.

### What was checked, and what was not

Checked: `node dev/check-9018.cjs` passes **22 assertions, 0 failed**, the new gate. It reads the
Java generator where it sits, because the APK is compiled from what it writes: no `notify(NOTIF)`,
no `createNotificationChannel`, no `setContentTitle("SideCut widget")`, no `BigTextStyle`, no
`post()` method and no call to one; `note()` hands off to `silence(ctx)`; `silence` cancels `NOTIF`
and deletes `CHANNEL`; the ids it has to name are still constants (`NOTIF = 7712`, `CHANNEL =
"sidecut_ghost"`); the trail write Settings -> Widget reads is untouched
(`putString("ghostDiag", ...)`, twelve lines); every call is still inside a `catch`; and the file
says why the shade is not a log. The page is read for the things this release must not disturb: all
ten inline scripts parse, `__scNativeKey` and its "a press arrived (" line are intact, and the
Settings -> Widget trail box (`#widgetGhostDiag`, `getGhostDiag`) is still wired. Release facts: the
page and the shell cache are `90.1.8`, a `90.1.8` entry sits above 90.1.7 and names the notification
it removed, and the root manifest carries it. The neighbouring gates still pass unchanged: 9017
**31**, 9016 **43**, 9015 **56**, 85310 **33**, 9001 **75**, 9002 **127**, 9004 **69**. Both OTA
channels rebuilt to a fixed point and verify with `--check`.

Bundles on this release, both channels rebuilt to their fixed point: `ota/update.zip`
**{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.

Not checked, and this is the honest part: **no phone and no shade.** What is proven is that the
generator no longer contains a notification post and does contain the cancel, not that Android has
already dropped the row this phone is showing - that happens on the first widget-chain run after the
APK is installed, or when the owner swipes it. The trail still has twelve lines and still holds
whatever the last press wrote; nothing was deleted out of it. And the song notification was left
alone on purpose: if the owner meant that one too, it is a different piece of work, because it is
the media session's foreground notification rather than a diagnostic.
