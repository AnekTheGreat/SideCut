#!/usr/bin/env python3
r"""92.0.0 - one person, one line in Top artists.

"BK, Arsh Heer", "BK", "SUKHA", "Sukha Prodgk", "Karan Aujla, Ikky" and
"Karan Aujla, Mxrci" are the same people credited six ways, and the list counted
six people. This inserts one shared counter (dev/artist-groups.js) that learns the
producer names from the comma credits in the library itself, folds them into the
artist, ignores case, and shows the spelling with most plays. Every place that
counts artists uses it, and tapping a name lists every song that person is on.

The page is the same for both builds, so the Play bundle gets this too.

Idempotent. `--check` exits 0 only when the page already groups.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
GROUPS = ROOT / "dev" / "artist-groups.js"
MARKER = ROOT / "dev" / "full-only-release"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src
NEW = GROUPS.read_text(encoding="utf-8")

ANCHOR = "  function hbArtistSongs(name){"
FIRST = "  // 92.0.0 - ONE PERSON, ONE NAME IN THE TOP ARTISTS LIST."


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 1. The counter, once, in front of the bubble that shows it -------------
if FIRST not in out:
    if ANCHOR not in out:
        sys.exit("FATAL: the artist bubble not found")
    out = out.replace(ANCHOR, NEW + ANCHOR, 1)

# ---- 2. The artist bubble lists every song that person is on ---------------
out = replace(
    out,
    """  function hbArtistSongs(name){
    return allTracks.filter(function(t){ return t.artist === name; })""",
    """  function hbArtistSongs(name){
    // 92.0.0 - the name in the list is a person, not one exact tag: "BK" also
    // finds "BK, Arsh Heer", and "Sukha" also finds "Sukha Prodgk".
    var wantKey = (typeof window.scArtistKey === 'function') ? window.scArtistKey(name) : '';
    return allTracks.filter(function(t){
      if(!wantKey) return t.artist === name;
      return (typeof window.scArtistKey === 'function' ? window.scArtistKey(t.artist) : t.artist) === wantKey;
    })""",
    "artist bubble songs",
)

# ---- 3. The home preview ---------------------------------------------------
out = replace(
    out,
    """    // Top artists (preview: top 1).
    const artistCounts = {};
    allTracks.forEach(t => { if(t.artist && t.playCount) artistCounts[t.artist] = (artistCounts[t.artist]||0) + t.playCount; });
    const topArtists = Object.entries(artistCounts).sort((a,b)=>b[1]-a[1]).slice(0,5);""",
    """    // Top artists (preview: top 1). 92.0.0 - one line per person.
    const topArtists = window.scArtistTotals(allTracks).slice(0, 5);""",
    "home preview",
)

# ---- 4. The Top artists bubble list ---------------------------------------
out = replace(
    out,
    """      const artistCounts = {};
      allTracks.forEach(t => { if(t.artist && t.playCount) artistCounts[t.artist] = (artistCounts[t.artist]||0) + t.playCount; });
      const topArtists = Object.entries(artistCounts).sort((a,b)=>b[1]-a[1]).slice(0, 12);""",
    """      // 92.0.0 - one line per person: a producer credit is not a second artist.
      const topArtists = window.scArtistTotals(allTracks).slice(0, 12);""",
    "bubble list",
)

# ---- 5. The stats page ----------------------------------------------------
out = replace(
    out,
    """    // Top artists
    const artistCounts = {};
    allTracks.forEach(t => {
      if(!t.artist || !t.playCount) return;
      artistCounts[t.artist] = (artistCounts[t.artist] || 0) + t.playCount;
    });
    const topArtists = Object.entries(artistCounts).sort((a,b) => b[1]-a[1]).slice(0, 5);""",
    """    // Top artists - 92.0.0 counts one line per person, the same as the bubble.
    const topArtists = (typeof window.scArtistTotals === 'function')
      ? window.scArtistTotals(allTracks).slice(0, 5)
      : (() => {
          const artistCounts = {};
          allTracks.forEach(t => { if(t.artist && t.playCount) artistCounts[t.artist] = (artistCounts[t.artist] || 0) + t.playCount; });
          return Object.entries(artistCounts).sort((a, b) => b[1] - a[1]).slice(0, 5);
        })();""",
    "stats page",
)

out = replace(out, "const APP_VERSION = '91.7.11';", "const APP_VERSION = '92.0.0';", "APP_VERSION")

ENTRY = r"""    { version: '92.0.0', date: 'December 14, 2026', title: 'Top artists counts people, not spellings', items: [
      'The same artist is one line now: "BK, Arsh Heer" and "BK" are BK, "Sukha", "SUKHA" and "Sukha Prodgk" are Sukha.',
      'The list learns the producer names from the credits already in your library, so a producer tag is not counted as an artist.',
      'Tapping a name shows every song that person is on, not only the ones tagged exactly that way.',
      'Both builds: the full app and the regular app get this in 92.0.0.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.11', date: 'December 14, 2026', title: 'A song that does not save now says why', items: [",
    ENTRY + "    { version: '91.7.11', date: 'December 14, 2026', title: 'A song that does not save now says why', items: [",
    "91.7.11 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.11';", "const CACHE_NAME = 'sidecut-shell-v92.0.0';", "sw cache")

if CHECK:
    need = [
        FIRST,
        "window.scArtistTotals = scArtistTotals;",
        "window.scArtistKey = function(name){",
        "const topArtists = window.scArtistTotals(allTracks).slice(0, 12);",
        "const topArtists = window.scArtistTotals(allTracks).slice(0, 5);",
        "var wantKey = (typeof window.scArtistKey === 'function') ? window.scArtistKey(name) : '';",
        "window.scArtistTotals(allTracks).slice(0, 5)",
        "const APP_VERSION = '92.0.0';",
        "{ version: '92.0.0'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v92.0.0" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("92.0.0" + chr(10), encoding="utf-8")
print("patch-920: applied")
