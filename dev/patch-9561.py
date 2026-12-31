#!/usr/bin/env python3
r"""95.6.1 - Artists are separated with commas, never slashes.

The ask: "there should never be a / it should always be a , and a space between
artists because then the artist gets counted".

scArtistCredits() normalized "A & B", "A; B", "A x B" and "A feat. B" to
"A, B", but not "A / B" or "A/B". The Top artists grouping (SC_CREDIT) did not
split on "/" either, so a tag like "Artist One / Artist Two" stayed one credit
and was counted as one artist.

What this release does:
  * scArtistCredits splits on "/" as well, so every artist credit is stored and
    shown as "A, B" (comma and a space).
  * SC_CREDIT, primaryArtistName and normArtist also treat "/" (and ";" where
    missing) as a credit separator, so Top artists counts the first artist
    correctly.
  * Editing a song and the import artist prompt normalize through
    scArtistCredits too.
  * scArtistHealCredits runs once at boot: an existing song whose stored artist
    still has a "/" is rewritten to "A, B" in the library and kept in the
    sidecar (so no audio is re-written), and an album artist with a "/" is fixed
    the same way. A later full write drops the sidecar artist (persistTrackMeta)
    so an edit is never overwritten.

Idempotent. `--check` exits 0 only when the tree already carries the change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
NOTES = ROOT / "PATCH_NOTES.md"
CHECK = "--check" in sys.argv

out = PAGE.read_text(encoding="utf-8")
sw = SW.read_text(encoding="utf-8")
notes = NOTES.read_text(encoding="utf-8")


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


out = once(out, "const APP_VERSION = '95.6.0';", "const APP_VERSION = '95.6.1';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.6.0", "sidecut-shell-v95.6.1", "sw cache")

# ---------------------------------------------------------------------------
# Changelog + PATCH_NOTES.md
# ---------------------------------------------------------------------------
NOTE = """  { version: '95.6.1', date: 'December 31, 2026', title: 'Artists are separated with commas, never slashes', items: [
      'Artists that came joined with a slash, like "Artist One / Artist Two", are now written and shown as "Artist One, Artist Two" so each name is counted as its own artist in Top artists and stats.',
      'Songs already in your library are fixed the first time the app opens after this update.',
      'Editing a song, renaming an album and importing files now use the same comma rule.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.6.0'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.6.0'", CH_ANCHOR + NOTE + "  { version: '95.6.0'", 1)

PATCH_NOTE = """## 95.6.1

- Artists that came joined with a slash, like "Artist One / Artist Two", are now written and shown as "Artist One, Artist Two" so each name is counted as its own artist in Top artists and stats.
- Songs already in your library are fixed the first time the app opens after this update.
- Editing a song, renaming an album and importing files now use the same comma rule.

"""
if "## 95.6.1\n" not in notes:
    if "## 95.6.0\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.6.0\n", PATCH_NOTE + "## 95.6.0\n", 1)

# ---------------------------------------------------------------------------
# scArtistCredits: "/" is a credit separator and the output is "A, B"
# ---------------------------------------------------------------------------
out = once(out,
    '  // One artist credit, however the service spelled it. "A, B", "A & B", "A x B",\n'
    '  // "A feat. B" and "A; B" all come out as "A, B" — the comma-separated form\n',
    '  // One artist credit, however the service spelled it. "A, B", "A & B", "A x B",\n'
    '  // "A / B", "A/B", "A feat. B" and "A; B" all come out as "A, B" — the\n'
    '  // comma-separated form\n',
    "scArtistCredits comment")

out = once(out,
    "    var parts = t.split(/\\s*[,;]\\s*|\\s+(?:&|x|\\u00d7|feat\\.?|ft\\.?|featuring)\\s+/i)\n",
    "    var parts = t.split(/\\s*[,;\\/]\\s*|\\s+(?:&|x|\\u00d7|feat\\.?|ft\\.?|featuring)\\s+/i)\n",
    "scArtistCredits slash")

# ---------------------------------------------------------------------------
# The one-time library repair for stored "/" credits
# ---------------------------------------------------------------------------
HEAL = r"""  // 95.6.1 - NO SLASH BETWEEN ARTISTS, EVER. Old imports and embedded tags kept
  // "Artist One / Artist Two" as one credit, so Top artists counted the pair as
  // one person. Run once at boot: each stored artist with a "/" becomes "A, B"
  // through scArtistCredits, kept in the sidecar (no audio re-write), and album
  // artists are fixed the same way. A later full write clears the sidecar artist
  // (persistTrackMeta) so it can never win over a newer edit.
  function scArtistHealCredits(){
    try{
      var fixed = 0, albumsFixed = 0;
      allTracks.forEach(function(t){
        if(!t || !t.artist) return;
        var raw = String(t.artist);
        if(raw.indexOf('/') === -1) return;
        var next = scArtistCredits(raw);
        if(next && next !== raw){
          t.artist = next;
          try{ scSidecarSet(t.id, { artist: next }); }catch(_eHcSide){}
          fixed++;
        }
      });
      try{
        if(typeof userAlbums !== 'undefined' && userAlbums){
          Object.keys(userAlbums).forEach(function(nm){
            var alb = userAlbums[nm];
            if(alb && alb.artist && String(alb.artist).indexOf('/') !== -1){
              var na = scArtistCredits(alb.artist);
              if(na && na !== alb.artist){ alb.artist = na; albumsFixed++; }
            }
          });
        }
      }catch(_eHcAlb){}
      if(fixed || albumsFixed){
        try{ scSidecarFlush(); }catch(_eHcFlush){}
        try{ saveMeta(); }catch(_eHcSave){}
      }
      return fixed + albumsFixed;
    }catch(e){ return 0; }
  }
  try{ window.scArtistHealCredits = scArtistHealCredits; }catch(_eHealWin){}
"""
out = once(out,
    "  try{ window.scArtistCredits = scArtistCredits; }catch(_e){}\n",
    "  try{ window.scArtistCredits = scArtistCredits; }catch(_e){}\n" + HEAL,
    "scArtistHealCredits")

# ---------------------------------------------------------------------------
# Top artists grouping: split credits on "/" and ";" too
# ---------------------------------------------------------------------------
out = once(out,
    "  var SC_CREDIT = new RegExp('[,&]|' + SC_BS + 's+(feat|ft)' + SC_BS + 's*[.]?' + SC_BS + 's+|' + SC_BS + 's+with' + SC_BS + 's+', 'i');\n",
    "  var SC_CREDIT = new RegExp('[,;&/]|' + SC_BS + 's+(feat|ft)' + SC_BS + 's*[.]?' + SC_BS + 's+|' + SC_BS + 's+with' + SC_BS + 's+', 'i');\n",
    "SC_CREDIT slash")

# primaryArtistName: "A / B" -> "A"
out = once(out,
    "    const primary = name.split(/\\s*[,;&]|\\s+feat\\.?\\s+|\\s+ft\\.?\\s+|\\s+vs\\.?\\s+|\\s+x\\s+/i)[0].trim();\n",
    "    const primary = name.split(/\\s*[,;&\\/]|\\s+feat\\.?\\s+|\\s+ft\\.?\\s+|\\s+vs\\.?\\s+|\\s+x\\s+/i)[0].trim();\n",
    "primaryArtistName slash")

# normArtist (source ranking): treat "/" and ";" as spaces
out = once(out,
    "          .replace(/\\s+&\\s+/g, ' ').replace(/,/g, ' ')\n",
    "          .replace(/\\s+&\\s+/g, ' ').replace(/[,;\\/]/g, ' ')\n",
    "normArtist slash")

# ---------------------------------------------------------------------------
# Boot migration + sidecar field
# ---------------------------------------------------------------------------
out = once(out,
    "  var SC_SIDECAR_FIELDS = ['playCount', 'lastPlayedAt', 'lyricsCheckedAt', 'gain', 'waveform', 'lyricsOff', 'lyricsAiTriedAt', 'tagsRead'];\n",
    "  var SC_SIDECAR_FIELDS = ['playCount', 'lastPlayedAt', 'lyricsCheckedAt', 'gain', 'waveform', 'lyricsOff', 'lyricsAiTriedAt', 'tagsRead', 'artist'];\n",
    "sidecar artist field")

out = once(out,
    "    albumOrder = Array.isArray(metaMap.albumOrder)\n"
    "      ? metaMap.albumOrder.filter(function(n){ return typeof n === 'string'; })\n"
    "      : [];\n",
    "    albumOrder = Array.isArray(metaMap.albumOrder)\n"
    "      ? metaMap.albumOrder.filter(function(n){ return typeof n === 'string'; })\n"
    "      : [];\n"
    "    // 95.6.1 - artists stored with a \"/\" between them become \"A, B\" once, on\n"
    "    // the first boot after the update (see scArtistHealCredits).\n"
    "    try{ scArtistHealCredits(); }catch(_eHealCred2){}\n",
    "boot artist heal call")

out = once(out,
    "  async function persistTrackMeta(t){\n"
    "    const record = buildTrackRecord(t);\n",
    "  async function persistTrackMeta(t){\n"
    "    // 95.6.1 - a full write carries the artist now, so drop any one-time credit\n"
    "    // repair kept in the sidecar; otherwise it would win over a later edit.\n"
    "    try{\n"
    "      if(scSidecar && scSidecar[t && t.id] && Object.prototype.hasOwnProperty.call(scSidecar[t.id], 'artist')){\n"
    "        delete scSidecar[t.id].artist;\n"
    "        scSidecarDirty = true;\n"
    "        try{ scSidecarSave(); }catch(_eSaveArt){}\n"
    "      }\n"
    "    }catch(_eSideArt){}\n"
    "    const record = buildTrackRecord(t);\n",
    "persistTrackMeta sidecar artist clear")

# ---------------------------------------------------------------------------
# Edit Song and the import artist prompt use the same comma rule
# ---------------------------------------------------------------------------
out = once(out,
    "    const newArtist = $('editSongArtist').value.trim() || 'Unknown artist';\n"
    "    t.name = newName;\n"
    "    t.artist = newArtist;\n",
    "    const newArtist = scArtistCredits($('editSongArtist').value.trim()) || 'Unknown artist';\n"
    "    t.name = newName;\n"
    "    t.artist = newArtist;\n",
    "edit song artist credits")

out = once(out,
    "      scImportArtistAnswer = String(answer || '').trim() || null;\n",
    "      scImportArtistAnswer = scArtistCredits(String(answer || '').trim()) || null;\n",
    "import artist prompt credits")

# ---------------------------------------------------------------------------
# Write or check
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.6.1';" not in out:
        missing.append("version 95.6.1")
    if "var parts = t.split(/\\s*[,;\\/]\\s*" not in out:
        missing.append("scArtistCredits slash")
    if "function scArtistHealCredits(){" not in out:
        missing.append("heal function")
    if "try{ scArtistHealCredits(); }" not in out:
        missing.append("boot heal call")
    if "var SC_CREDIT = new RegExp('[,;&/]|'" not in out:
        missing.append("SC_CREDIT slash")
    if "'artist']; " not in out and "'artist'];" not in out:
        missing.append("sidecar artist field")
    if "scArtistCredits($('editSongArtist').value.trim())" not in out:
        missing.append("edit song credits")
    if "scImportArtistAnswer = scArtistCredits(" not in out:
        missing.append("prompt credits")
    if "sidecut-shell-v95.6.1" not in sw:
        missing.append("shell cache")
    if "version: '95.6.1'" not in out:
        missing.append("changelog")
    if "## 95.6.1" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-9561 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9561 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-9561 applied: 95.6.1")
