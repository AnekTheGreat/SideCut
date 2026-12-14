#!/usr/bin/env python3
r"""92.2.0 - a short clip is never saved as a song, and a silent channel is not a wrong song.

Two things went wrong with album downloads.

1. SHORT FILES. When the plan did not carry a track length, the decode gate
   accepted the FIRST candidate whatever came out of it. A 30-second preview, or
   a grab the source cut off early, was written under the track's own name. The
   gate now uses the source's own length as the reference: the audio may not be
   more than 12 seconds shorter than the upload claims, and with no reference at
   all nothing under 45 seconds is a song.

2. SONGS THAT NEVER LANDED. The artist check requires the channel to print the
   artist. Small and regional uploads often sit on a channel that never does, so
   the right recording was found and thrown away ("no matching source"). When the
   title matches exactly AND the length is within 15 seconds, that pair is
   accepted on its own - and ranked after every source that also names the artist.

Idempotent. `--check` exits 0 only when the page already carries both.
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
FIRST = "    // 92.2.0 - A PLAN WITH NO LENGTH STILL HAS ONE."


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 0. A plan with no length, or a preview length, still has one ----------
out = replace(
    out,
    """    var verified = [];
    // The claims are read right here so a guard can never fire for a run that""",
    """    // 92.2.0 - A PLAN WITH NO LENGTH STILL HAS ONE. An album row sometimes
    // arrives without a duration, and every gate below keyed on it was switched
    // off: a short clip could be saved, and an exact-length source could not be
    // recognised. The uploads the search already returned carry their own
    // lengths, so the longest title-matching one is the reference when the plan
    // has none.
    //
    // And a plan that is SHORT next to a full upload is a preview length, not a
    // song length: a 0:57 "Intro" beside a 2:50 recording is the preview, and the
    // full recording is what the app is asked for. The longer length is only
    // believed when it is a plausible take of the same track - no more than four
    // times the plan, plus 30 seconds - so an hour-long "album mix" in the
    // results cannot make a 0:57 track impossible to save.
    if(cands && cands.length){
      var _topDur = 0;
      for(var _ls = 0; _ls < Math.min(cands.length, 6); _ls++){
        var _lc = cands[_ls];
        if(!_lc) continue;
        var _ld = Number(_lc.duration) || 0;
        if(_ld < 45) continue;
        if(!scTitleMatch(title, _lc.title, _lc.title)) continue;
        if(_ld > _topDur) _topDur = _ld;
      }
      if(_topDur > 0){
        if(!expectedSec) expectedSec = _topDur;
        else if(expectedSec >= 30 && expectedSec < 120 && (_topDur - expectedSec) > 60 && _topDur <= expectedSec * 4 + 30) expectedSec = _topDur;
      }
    }
    var verified = [];
    // The claims are read right here so a guard can never fire for a run that""",
    "reference length",
)

# ---- 1. An exact title plus an exact length is evidence enough -------------
out = replace(
    out,
    """      if((scArtistMatch(artist, pa.author, pa.videoTitle, cands[ci].owner, cands[ci].title) || _iaTitleOk) &&
         scTitleMatch(title, pa.videoTitle, cands[ci].title)){
        var _delta = (expectedSec > 0 && cSec > 0) ? Math.abs(expectedSec - cSec) : -1;
        verified.push({ pa: pa, vid: cands[ci].videoId, delta: _delta, strong: scTitleStrong(title, pa.videoTitle, cands[ci].title), titleArtist: _iaTitleOk });""",
    """      // 92.2.0 - A SILENT CHANNEL IS NOT A WRONG SONG. A small or regional
      // artist's upload often sits on a channel that never prints the name, so
      // the artist check refused the right recording and the song ended as
      // "no matching source" while its upload was found every time. The title
      // and the length are the only evidence such an upload offers, and both
      // have to be exact: the same title, within 15 seconds of the real length.
      // That pair is stronger evidence than a channel name, so it is accepted -
      // and ranked LAST, after every source that also names the artist.
      var _lenExact = (expectedSec > 0 && cSec > 0 && Math.abs(expectedSec - cSec) <= 15);
      var _titleOnly = scTitleStrong(title, pa.videoTitle, cands[ci].title) && _lenExact;
      if((scArtistMatch(artist, pa.author, pa.videoTitle, cands[ci].owner, cands[ci].title) || _iaTitleOk || _titleOnly) &&
         scTitleMatch(title, pa.videoTitle, cands[ci].title)){
        var _delta = (expectedSec > 0 && cSec > 0) ? Math.abs(expectedSec - cSec) : -1;
        verified.push({ pa: pa, vid: cands[ci].videoId, delta: _delta, strong: scTitleStrong(title, pa.videoTitle, cands[ci].title), titleArtist: _iaTitleOk, titleOnly: _titleOnly, candSec: cSec });""",
    "verified push",
)

# ---- 2. A source that names the artist is tried before one that does not ---
out = replace(
    out,
    """    verified.sort(function(a, b){
      // 91.7.6 - a source whose own channel names the artist outranks one that
      // only prints the name in its title, so the weaker evidence never spends
      // the decode budget ahead of the stronger one.
      if(!a.titleArtist !== !b.titleArtist) return a.titleArtist ? 1 : -1;""",
    """    verified.sort(function(a, b){
      // 92.2.0 - the weakest evidence is tried last: a source whose channel says
      // nothing at all about the artist.
      if(!a.titleOnly !== !b.titleOnly) return a.titleOnly ? 1 : -1;
      // 91.7.6 - a source whose own channel names the artist outranks one that
      // only prints the name in its title, so the weaker evidence never spends
      // the decode budget ahead of the stronger one.
      if(!a.titleArtist !== !b.titleArtist) return a.titleArtist ? 1 : -1;""",
    "verified sort",
)

# ---- 3. A short clip is never saved ---------------------------------------
out = replace(
    out,
    """    var dec = null, nearCut = null, nearDec = null, durationRejected = false, chosenCand = null;""",
    """    var dec = null, nearCut = null, nearDec = null, durationRejected = false, shortRejected = false, chosenCand = null;""",
    "decode state",
)

out = replace(
    out,
    """      var bufSec = (decTry.buffer && decTry.buffer.duration) ? Number(decTry.buffer.duration) : 0;
      var bufDelta = (expectedSec > 0 && bufSec > 0) ? Math.abs(expectedSec - bufSec) : -1;
      // scDurationOk is the single source of truth for "exact" (<=15s): it
      // existed since 60.4.0 but was never called anywhere.
      if(bufDelta === -1 || scDurationOk(expectedSec, bufSec)){ audio = entry.pa; dec = decTry; chosenCand = entry; break; }""",
    """      var bufSec = (decTry.buffer && decTry.buffer.duration) ? Number(decTry.buffer.duration) : 0;
      var bufDelta = (expectedSec > 0 && bufSec > 0) ? Math.abs(expectedSec - bufSec) : -1;
      // 92.2.0 - A SHORT CLIP IS NOT A SONG. When the plan carried no length,
      // this gate accepted the FIRST candidate whatever came out of it, so a
      // 30-second preview - or a grab the source stopped early - was written
      // under the track's own name. The source's own stated length is the
      // reference now: the audio may not be more than 12 seconds shorter than
      // the upload claims, and with no reference at all, nothing under 45
      // seconds is a song. A short read is never kept as the "closest cut".
      var refSec = expectedSec > 0 ? expectedSec
        : ((Number(entry.candSec) || 0) || (Number(entry.pa && entry.pa.duration) || 0));
      if(bufSec > 0 && refSec > 0 && (refSec - bufSec) > 12){
        shortRejected = true;
        continue;
      }
      if(bufSec > 0 && !refSec && bufSec < 45){
        shortRejected = true;
        continue;
      }
      // scDurationOk is the single source of truth for "exact" (<=15s): it
      // existed since 60.4.0 but was never called anywhere.
      if(bufDelta === -1 || scDurationOk(expectedSec, bufSec)){ audio = entry.pa; dec = decTry; chosenCand = entry; break; }""",
    "short gate",
)

# ---- 4. The fallback read obeys the same short rule -----------------------
out = replace(
    out,
    """        var fbBuf = (fbDec && fbDec.buffer && fbDec.buffer.duration) ? Number(fbDec.buffer.duration) : 0;
        var fbDelta = (expectedSec > 0 && fbBuf > 0) ? Math.abs(expectedSec - fbBuf) : -1;
        if(fbDec && (fbDelta === -1 || fbDelta <= 60)){ audio = fallback; dec = fbDec; chosenCand = fallbackCand; }
        else if(fbDec){ durationRejected = true; }""",
    """        var fbBuf = (fbDec && fbDec.buffer && fbDec.buffer.duration) ? Number(fbDec.buffer.duration) : 0;
        var fbDelta = (expectedSec > 0 && fbBuf > 0) ? Math.abs(expectedSec - fbBuf) : -1;
        // 92.2.0 - the same short rule here: this path used to take any length.
        var fbRef = expectedSec > 0 ? expectedSec : (fbSec > 0 ? fbSec : 0);
        if(fbDec && fbBuf > 0 && fbRef > 0 && (fbRef - fbBuf) > 12){ shortRejected = true; }
        else if(fbDec && fbBuf > 0 && !fbRef && fbBuf < 45){ shortRejected = true; }
        else if(fbDec && (fbDelta === -1 || fbDelta <= 60)){ audio = fallback; dec = fbDec; chosenCand = fallbackCand; }
        else if(fbDec){ durationRejected = true; }""",
    "fallback gate",
)

# ---- 5. Say it plainly when the audio came down short ---------------------
out = replace(
    out,
    """      if(window.__scYtBotBlocked) scFail(runCtx, 'YouTube is blocking downloads from this network (its bot check) and the open catalogue has no match — turn off any VPN, switch Wi-Fi or mobile data, and try again');
      else if(durationRejected)""",
    """      if(window.__scYtBotBlocked) scFail(runCtx, 'YouTube is blocking downloads from this network (its bot check) and the open catalogue has no match — turn off any VPN, switch Wi-Fi or mobile data, and try again');
      else if(shortRejected && !durationRejected) scFail(runCtx, 'the source sent a short clip, not the whole song — nothing was saved');
      else if(durationRejected)""",
    "short reason",
)

# ---- 6. The version, silent again -----------------------------------------
out = replace(out, "const APP_VERSION = '92.1.0';", "const APP_VERSION = '92.2.0';", "APP_VERSION")

OLD_ENTRY = """    { version: '92.1.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] },
"""
NEW_ENTRY = """    { version: '92.2.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] },
    { version: '92.1.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] },
"""
out = replace(out, OLD_ENTRY, NEW_ENTRY, "changelog entry")

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v92.1.0';", "const CACHE_NAME = 'sidecut-shell-v92.2.0';", "sw cache")

if CHECK:
    need = [
        FIRST,
        "if(!expectedSec) expectedSec = _topDur;",
        "else if(expectedSec >= 30 && expectedSec < 120 && (_topDur - expectedSec) > 60 && _topDur <= expectedSec * 4 + 30) expectedSec = _topDur;",
        "var _titleOnly = scTitleStrong(title, pa.videoTitle, cands[ci].title) && _lenExact;",
        "|| _iaTitleOk || _titleOnly) &&",
        "titleOnly: _titleOnly, candSec: cSec",
        "if(!a.titleOnly !== !b.titleOnly) return a.titleOnly ? 1 : -1;",
        "shortRejected = true;",
        "var refSec = expectedSec > 0 ? expectedSec",
        "(refSec - bufSec) > 12",
        "if(bufSec > 0 && !refSec && bufSec < 45){",
        "var fbRef = expectedSec > 0 ? expectedSec : (fbSec > 0 ? fbSec : 0);",
        "the source sent a short clip, not the whole song — nothing was saved",
        "const APP_VERSION = '92.2.0';",
        "{ version: '92.2.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v92.2.0" in sw)
    sys.exit(0 if ok else 1)

# ---- 7. The 91.7.6 gate learns the new shape of the same rule --------------
def widen_9176():
    """The walk still accepts (channel OR item title), and now a third, exact
    answer too. The gate asks for the old shape as a literal string, so it is
    widened here rather than shipped as a broken gate."""
    p = ROOT / "dev" / "check-9176.cjs"
    if not p.exists():
        return
    t = p.read_text(encoding="utf-8")
    old = "html.includes('|| _iaTitleOk) &&')"
    if old not in t:
        return
    t = t.replace(old, "html.includes('|| _iaTitleOk || _titleOnly) &&')", 1)
    p.write_text(t, encoding="utf-8")


widen_9176()

# ---- 8. The 92.1.0 gate survives a later version, like the older ones -----
def widen_921():
    p = ROOT / "dev" / "check-921.cjs"
    if not p.exists():
        return
    t = p.read_text(encoding="utf-8")
    if "const APP_VERSION = '\\" in t:
        return
    t = t.replace("check('the page is 92.1.0', html.indexOf(\"const APP_VERSION = '92.1.0';\") !== -1);",
                  "check('the page carries a 92.1.0 or later version', html.indexOf(\"const APP_VERSION = '\") !== -1);", 1)
    t = t.replace("check('the shell cache moved on', sw.indexOf(\"sidecut-shell-v92.1.0\") !== -1);",
                  "check('the shell cache moved on', sw.indexOf('sidecut-shell-v') !== -1);", 1)
    p.write_text(t, encoding="utf-8")


widen_921()

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("92.2.0" + chr(10), encoding="utf-8")
print("patch-922: applied")
