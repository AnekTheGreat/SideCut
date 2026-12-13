#!/usr/bin/env python3
"""91.7.6 - the open catalogue's artist check reads the item's own title.

91.7.5 served a blocked network the open catalogue as a second source. An
archive.org item has no channel: its `creator` field is often empty, and its
title is the only place the artist is printed ("Dua Lipa Levitating",
"Ed Sheeran - Shape Of You"). The artist gate reads the uploader and the
channel, so every such item was refused and the song still ended in "no
matching source" with the right file sitting in the search results.

Measured on the shipped 91.7.5 page (network where YouTube search fails):
"Levitating" by Dua Lipa found `dua-lipa-levitating_202305` (one MP3, 204.6 s,
within 2 s of the track), fetched its metadata, and refused it; "Blinding
Lights" passed only because its item happened to carry a creator.

This patch:
  * for an open-catalogue item (id starting `ia:`), the artist gate is also
    asked about the item's own title - the same gate, the same word matching,
    with the title standing in for the channel it does not have;
  * a source whose channel names the artist still outranks one that only has
    the name in its title, so the weaker evidence never spends the decode
    budget ahead of the stronger;
  * never in the Play build, and no other gate is touched: exact title, stated
    length, decoded length, and no covers, instrumentals, karaoke, live or
    remix cuts.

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


OLD_WALK = """      if(!fallback){ fallback = pa; fallbackCand = cands[ci]; }
      if(scArtistMatch(artist, pa.author, pa.videoTitle, cands[ci].owner, cands[ci].title) &&
         scTitleMatch(title, pa.videoTitle, cands[ci].title)){
"""
NEW_WALK = """      if(!fallback){ fallback = pa; fallbackCand = cands[ci]; }
      // 91.7.6 - an open-catalogue upload has no channel to read, so its own
      // title is asked the same question in the channel's place. YouTube
      // results are unchanged, and this never runs in the Play build.
      var _iaUp = String(cands[ci].videoId || '').indexOf('ia:') === 0;
      var _iaTitleOk = !SC_IS_PLAY && _iaUp &&
        scArtistMatch(artist, pa.videoTitle, pa.videoTitle, pa.owner || cands[ci].owner, cands[ci].title);
      if((scArtistMatch(artist, pa.author, pa.videoTitle, cands[ci].owner, cands[ci].title) || _iaTitleOk) &&
         scTitleMatch(title, pa.videoTitle, cands[ci].title)){
"""
out = replace(out, OLD_WALK, NEW_WALK, "candidate walk artist gate")

OLD_PUSH = """        verified.push({ pa: pa, vid: cands[ci].videoId, delta: _delta, strong: scTitleStrong(title, pa.videoTitle, cands[ci].title) });
"""
NEW_PUSH = """        verified.push({ pa: pa, vid: cands[ci].videoId, delta: _delta, strong: scTitleStrong(title, pa.videoTitle, cands[ci].title), titleArtist: _iaTitleOk });
"""
out = replace(out, OLD_PUSH, NEW_PUSH, "verified push")

OLD_SORT = """    verified.sort(function(a, b){
      if(!!a.strong !== !!b.strong) return a.strong ? -1 : 1;
"""
NEW_SORT = """    verified.sort(function(a, b){
      // 91.7.6 - a source whose own channel names the artist outranks one that
      // only prints the name in its title, so the weaker evidence never spends
      // the decode budget ahead of the stronger one.
      if(!a.titleArtist !== !b.titleArtist) return a.titleArtist ? 1 : -1;
      if(!!a.strong !== !!b.strong) return a.strong ? -1 : 1;
"""
out = replace(out, OLD_SORT, NEW_SORT, "verified sort")

OLD_TRY = """      if(artist && !scArtistMatch(artist, c.owner, c.title, c.owner, c.title)) continue;
"""
NEW_TRY = """      // 91.7.6 - the same rule as the walk: an item has no channel, so its own
      // title is asked the artist question in the channel's place.
      if(artist && !scArtistMatch(artist, c.owner, c.title, c.owner, c.title) &&
         !scArtistMatch(artist, c.title, c.title, c.owner, c.title)) continue;
"""
out = replace(out, OLD_TRY, NEW_TRY, "scArchiveTry artist gate")

out = replace(out, "const APP_VERSION = '91.7.5';", "const APP_VERSION = '91.7.6';", "APP_VERSION")

ENTRY = """    { version: '91.7.6', date: 'December 13, 2026', title: 'The second source reads the artist from the upload title', items: [
      '[FULL] An item in the open catalogue usually has no channel, and its creator field is often empty - the artist is printed in the item title instead, so the artist check refused good matches and the song still said "no matching source".',
      '[FULL] The artist check now also reads the upload title, with the same word matching, for open-catalogue items only. YouTube results are unchanged.',
      '[FULL] A source whose channel names the artist still ranks first, so the weaker evidence never takes the download budget from the stronger.',
      '[FULL] Every other gate is unchanged: exact title, stated length, decoded length, and no cover, instrumental, karaoke, live or remix cuts.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.5', date: 'December 13, 2026', title: 'The second source asks for the song, not the album', items: [",
    ENTRY + "    { version: '91.7.5', date: 'December 13, 2026', title: 'The second source asks for the song, not the album', items: [",
    "91.7.5 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.5';", "const CACHE_NAME = 'sidecut-shell-v91.7.6';", "sw cache")

if CHECK:
    need = [
        "var _iaTitleOk = !SC_IS_PLAY && _iaUp &&",
        "|| _iaTitleOk) &&",
        "titleArtist: _iaTitleOk });",
        "if(!a.titleArtist !== !b.titleArtist) return a.titleArtist ? 1 : -1;",
        "!scArtistMatch(artist, c.title, c.title, c.owner, c.title)) continue;",
        "const APP_VERSION = '91.7.6';",
        "{ version: '91.7.6'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.6" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.6\n", encoding="utf-8")
print("patch-9176: applied")
