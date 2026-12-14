#!/usr/bin/env python3
r"""91.7.9 - a download started in an album popup has to be visible.

91.7.8 put the run in one card, and made that card the only voice: the pill and
the finishing toast were gone. The card sat at z-index 181 and the album popup
is at 250, so on the phone, where every album download starts from that popup,
the run was drawn UNDER it. Nothing moved on screen: no card, no toast, no
message. "It just does not work."

The card is above the popup now, and the popup says the count itself, where the
button was pressed. When the run ends the popup keeps a short result line and a
short message appears, so the answer is never only inside a covered card.

Idempotent. `--check` exits 0 only when the page already carries every change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
MARKER = ROOT / "dev" / "full-only-release"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src

BS = chr(92)


def esc(s):
    """Build the page's own escapes without writing a backslash in this file."""
    for code in ["2026", "00b7", "2014"]:
        s = s.replace("[[" + code + "]]", BS + "u" + code)
    return s


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 1. The card is above every popup --------------------------------------
out = replace(
    out,
    "z-index:181;max-width:420px;margin:0 auto;",
    "z-index:300;max-width:420px;margin:0 auto;",
    "card z-index",
)

# ---- 2. The popup says the count, where the button was pressed -------------
OLD_TICK = esc(r"""        res = await window.__scDlManyTracks(runItems, albumName || 'Album', function(done, total){
          btn.textContent = 'Downloading ' + Math.min(done, total) + '/' + total + '[[2026]]';
        });
""")
NEW_TICK = esc(r"""        res = await window.__scDlManyTracks(runItems, albumName || 'Album', function(done, total){
          var at = Math.min(done, total);
          btn.textContent = 'Downloading ' + at + '/' + total + '[[2026]]';
          // 91.7.9 - the album popup is open on top of the card, and this is the
          // screen the press came from, so the count is written here too.
          try{
            var sub = document.getElementById('discPopupSub');
            var ov = document.getElementById('discPopupOverlay');
            if(sub && ov && ov.style.display === 'flex'){
              sub.style.display = 'block';
              sub.textContent = 'Downloading ' + at + ' of ' + total + '[[2026]]';
            }
          }catch(_ps){}
        });
""")
out = replace(out, OLD_TICK, NEW_TICK, "popup count")

# ---- 3. The end of the run is said where it was started --------------------
OLD_END = r"""    // 91.7.8 - the card above the player says all of this now. A second message
    // under it repeated the count and named a Retry button that is already there.
"""
NEW_END = esc(r"""    // 91.7.9 - THE END OF THE RUN IS SAID TWICE, ON PURPOSE. The card above the
    // player carries the counts and the Retry; this line keeps the answer in the
    // popup that is actually on screen, and a short message makes sure the phone
    // shows something even if the card is scrolled behind a keyboard.
    try{
      var subEnd = document.getElementById('discPopupSub');
      var ovEnd = document.getElementById('discPopupOverlay');
      if(subEnd && ovEnd && ovEnd.style.display === 'flex'){
        subEnd.style.display = 'block';
        subEnd.textContent = failN
          ? (res.ok + ' saved [[00b7]] ' + failN + ' not found')
          : ('All ' + res.ok + ' saved');
      }
    }catch(_pe){}
    toast('Album done [[2014]] ' + res.ok + ' saved' + (failN ? ' [[00b7]] ' + failN + ' not found' : ''), 4000);
""")
out = replace(out, OLD_END, NEW_END, "album end line")

out = replace(out, "const APP_VERSION = '91.7.8';", "const APP_VERSION = '91.7.9';", "APP_VERSION")

ENTRY = r"""    { version: '91.7.9', date: 'December 14, 2026', title: 'The download card sits on top of the album popup', items: [
      '[FULL] A download started in an album now shows its card above that popup, and the popup itself counts the songs as they save.',
      '[FULL] When it ends the popup keeps a short result line and a short message appears, so a finished or failed run is never hidden.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.8', date: 'December 14, 2026', title: 'Many songs, one card, and ten is not zero', items: [",
    ENTRY + "    { version: '91.7.8', date: 'December 14, 2026', title: 'Many songs, one card, and ten is not zero', items: [",
    "91.7.8 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.8';", "const CACHE_NAME = 'sidecut-shell-v91.7.9';", "sw cache")

if CHECK:
    need = [
        "z-index:300;max-width:420px;margin:0 auto;",
        esc("var sub = document.getElementById('discPopupSub');"),
        esc("sub.textContent = 'Downloading ' + at + ' of ' + total + '[[2026]]';"),
        esc("toast('Album done [[2014]] ' + res.ok + ' saved'"),
        "const APP_VERSION = '91.7.9';",
        "{ version: '91.7.9'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.9" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.9" + chr(10), encoding="utf-8")
print("patch-9179: applied")
