#!/usr/bin/env python3
"""91.7.4 - the open-catalogue fallback stays out of the Play build.

91.7.3 added archive.org as a second source for a network the video host
refuses. Both of its call sites live in scSpToBuffer, which the Play build
shares, and scArchiveCandidates is NOT license-filtered - while the Play page
promises openly-licensed catalogs only. Guard both sites with !SC_IS_PLAY, so a
Play page built from this page can never save an upload that is not licensed.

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


OLD_SEARCH = """    if(!cands || !cands.length){
      // 91.7.3 - ask the catalogue before the song is called a miss.
      var _archC = await scArchiveCandidates(query, artist);
      if(_archC && _archC.length) cands = _archC;
    }
"""
NEW_SEARCH = """    if(!cands || !cands.length){
      // 91.7.3 - ask the catalogue before the song is called a miss. 91.7.4 -
      // NOT in the Play build: that page promises openly-licensed catalogs only,
      // and this search is not license-filtered.
      if(!SC_IS_PLAY){
        var _archC = await scArchiveCandidates(query, artist);
        if(_archC && _archC.length) cands = _archC;
      }
    }
"""

OLD_SECOND = """    if((!audio || !dec) && !(cands.length && String(cands[0].videoId || '').indexOf('ia:') === 0)){
"""
NEW_SECOND = """    if(!SC_IS_PLAY && (!audio || !dec) && !(cands.length && String(cands[0].videoId || '').indexOf('ia:') === 0)){
"""

out = replace(out, OLD_SEARCH, NEW_SEARCH, "search fallback guard")
out = replace(out, OLD_SECOND, NEW_SECOND, "second-source guard")
out = replace(out, "const APP_VERSION = '91.7.3';", "const APP_VERSION = '91.7.4';", "APP_VERSION")

ENTRY = """    { version: '91.7.4', date: 'December 13, 2026', title: 'The second source stays out of the Play build', items: [
      '[FULL] The downloads are unchanged in this build: the same second source, under the same title, artist and length gates.',
      '[PLAY] The openly-licensed promise holds: the second source is never asked in the Play build, so it can never save an upload that is not licensed.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.3', date: 'December 13, 2026', title: 'A blocked network says so, and the downloads have a second source', items: [",
    ENTRY + "    { version: '91.7.3', date: 'December 13, 2026', title: 'A blocked network says so, and the downloads have a second source', items: [",
    "91.7.3 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.3';", "const CACHE_NAME = 'sidecut-shell-v91.7.4';", "sw cache")

if CHECK:
    need = [
        "if(!SC_IS_PLAY){\n        var _archC = await scArchiveCandidates(query, artist);",
        "if(!SC_IS_PLAY && (!audio || !dec) && !(cands.length",
        "var _archHit = await scArchiveTry(meta, expectedSec, onStatus, runUsed);",
        "const APP_VERSION = '91.7.4';",
        "{ version: '91.7.4'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.4" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.4\n", encoding="utf-8")
print("patch-9174: applied")
