#!/usr/bin/env python3
r"""91.7.10 - the run card becomes a short strip above the player.

91.7.8's card was a panel about 90px tall, pinned 84px from the bottom. On a phone
the player bar and the tab strip are about 148px tall, so the panel was drawn on
top of the player and the bottom row of tiles: a download covered the controls of
the song you were playing.

This replaces the whole card with one 46px strip: what is happening, how far, and
one small button, plus a 3px bar. It measures #nowPlaying and sits just above it,
so it never covers the player. The classes the page wires up (.sc-bc-cancel,
.sc-bc-bar, .sc-bc-open, .sc-bc-retry, .sc-bc-title) are the same, so nothing else
has to move.

Idempotent. `--check` exits 0 only when the page already carries the strip.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
CARD = ROOT / "dev" / "card-strip.js"
MARKER = ROOT / "dev" / "full-only-release"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src
NEW = CARD.read_text(encoding="utf-8")

OLD_START = "  // 91.7.8 - A RUN OF SONGS GETS A CARD, NOT A CLIPPED PILL."
OLD_END = "  // Runs one track end-to-end through the single-track pipeline."
FIRST = "  // 91.7.10 - THE CARD IS A STRIP, NOT A PANEL."


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 1. Swap the panel for the strip ---------------------------------------
if FIRST not in out:
    if OLD_START not in out or OLD_END not in out:
        sys.exit("FATAL: the 91.7.8 card block not found")
    a = out.index(OLD_START)
    b = out.index(OLD_END, a)
    out = out[:a] + NEW + out[b:]

# ---- 2. The version, the cache and the changelog ---------------------------
out = replace(out, "const APP_VERSION = '91.7.9';", "const APP_VERSION = '91.7.10';", "APP_VERSION")

ENTRY = r"""    { version: '91.7.10', date: 'December 14, 2026', title: 'The download strip stays above the player', items: [
      '[FULL] The tall card is gone. A download is one short strip: what it is saving, how far, and one small button.',
      '[FULL] The strip sits just above the player, so it no longer covers the player or the tiles behind it.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.9', date: 'December 14, 2026', title: 'The download card sits on top of the album popup', items: [",
    ENTRY + "    { version: '91.7.9', date: 'December 14, 2026', title: 'The download card sits on top of the album popup', items: [",
    "91.7.9 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.9';", "const CACHE_NAME = 'sidecut-shell-v91.7.10';", "sw cache")

if CHECK:
    need = [
        FIRST,
        "function scBatchCardPlace(el){",
        "el.style.bottom = 'calc(' + gap + 'px + env(safe-area-inset-bottom))';",
        "var np = document.getElementById('nowPlaying');",
        "const APP_VERSION = '91.7.10';",
        "{ version: '91.7.10'",
    ]
    ok = all(n in src for n in need) and OLD_START not in src and ("sidecut-shell-v91.7.10" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.10" + chr(10), encoding="utf-8")
print("patch-91710: applied")
