## 91.7.9 ({{STAMP}}): the download card sits on top of the album popup

**THE CARD WAS UNDER THE POPUP.** 91.7.8 put a whole run into one card and made that card the only
voice: the pill and the finishing toast were gone. The card sat at z-index 181 and the album popup is at
250, so on the phone, where every album download starts from its popup, the run was drawn behind it.
The songs were saving, or failing, with nothing on screen to say so. From the outside the app simply
stopped working.

**THE POPUP SAYS IT NOW.** The card is above every popup (z-index 300), and the album popup's own line
counts the songs as they save: "Downloading 3 of 14". When the run ends that line stays as the answer
("10 saved · 4 not found") and a short message appears, so the result is never only inside a covered card.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `ota/` moves and `ota-play/` stays at
91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9179.py` applies to the 91.7.8 page and its `--check` passes (idempotent); all
inline scripts parse; `check-9172`, `check-9173`, `check-9174`, `check-9176`, `check-9177`, `check-9178`
and `check-9179` pass; with the album popup open, the card draws above it (300 over 250) and the popup line
counts "Downloading n of 3" then reads "2 saved · 1 not found"; a real download and a real two-song batch
both saved on the 91.7.8 page.
Not checked: the phone. No download was run on the device.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
