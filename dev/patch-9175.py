#!/usr/bin/env python3
"""91.7.5 - the open catalogue is asked for the song, not for the album.

91.7.4's fallback searched archive.org with `title + artist + album`, and the
catalogue's search requires EVERY word to appear in an item's title or creator.
An item's own title is the track, and the album name is usually nowhere in its
metadata - "Divide" is not in "Shape Of You" by Ed Sheeran - so the strict query
returned no documents at all and the fallback never found the one upload that
was there. Measured on the shipped 91.7.4 page: "Shape of You" failed with "no
matching source" while the same search without the album found the item at once.

This patch:
  * searches with title + artist only, and falls back to the title alone when
    that finds nothing (a single whose uploader is not credited still matches);
  * keeps every gate: title, artist, stated length, decoded length, and the
    "never a cover / instrumental / karaoke / live cut" filter.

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


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


OLD_TRY = """    var query = [title, artist, album].filter(function(p){ return !!String(p || '').trim(); }).join(' ');
    var cands = await scArchiveCandidates(query, artist);
    if(!cands || !cands.length) return null;
"""
NEW_TRY = """    // 91.7.5 - the album is NOT part of the search. An item's own title is the
    // track, and the album name is often nowhere in its metadata ("Divide" is
    // not in "Shape Of You" by Ed Sheeran), so including it asked for a word
    // that does not exist and found nothing at all.
    var query = [title, artist].filter(function(p){ return !!String(p || '').trim(); }).join(' ');
    var cands = await scArchiveCandidates(query, artist);
    // Nothing under the exact title and artist: ask for the title alone, which
    // is how a single whose uploader is not credited is still found.
    if((!cands || !cands.length) && title && artist) cands = await scArchiveCandidates(title, artist);
    if(!cands || !cands.length) return null;
"""

OLD_SITE = """      if(!SC_IS_PLAY){
        var _archC = await scArchiveCandidates(query, artist);
        if(_archC && _archC.length) cands = _archC;
      }
"""
NEW_SITE = """      if(!SC_IS_PLAY){
        // 91.7.5 - title + artist, never the album: see scArchiveTry.
        var _archC = await scArchiveCandidates([title, artist].filter(function(p){ return !!String(p || '').trim(); }).join(' '), artist);
        if(_archC && _archC.length) cands = _archC;
      }
"""

out = replace(out, OLD_TRY, NEW_TRY, "scArchiveTry query")
out = replace(out, OLD_SITE, NEW_SITE, "search fallback query")
out = replace(out, "const APP_VERSION = '91.7.4';", "const APP_VERSION = '91.7.5';", "APP_VERSION")

ENTRY = """    { version: '91.7.5', date: 'December 13, 2026', title: 'The second source asks for the song, not the album', items: [
      '[FULL] The open-catalogue search no longer includes the album name, which the item metadata usually does not carry - that is why the second source found nothing.',
      '[FULL] If the exact title and artist find nothing, the title alone is asked for, so a single with an uncredited uploader is still found.',
      '[FULL] Every gate is unchanged: title, artist, stated length, decoded length, and no covers, instrumentals, karaoke or live cuts.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.4', date: 'December 13, 2026', title: 'The second source stays out of the Play build', items: [",
    ENTRY + "    { version: '91.7.4', date: 'December 13, 2026', title: 'The second source stays out of the Play build', items: [",
    "91.7.4 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.4';", "const CACHE_NAME = 'sidecut-shell-v91.7.5';", "sw cache")

if CHECK:
    need = [
        "var query = [title, artist].filter(function(p){ return !!String(p || '').trim(); }).join(' ');",
        "if((!cands || !cands.length) && title && artist) cands = await scArchiveCandidates(title, artist);",
        "var _archC = await scArchiveCandidates([title, artist].filter(function(p){ return !!String(p || '').trim(); }).join(' '), artist);",
        "const APP_VERSION = '91.7.5';",
        "{ version: '91.7.5'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.5" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.5\n", encoding="utf-8")
print("patch-9175: applied")
