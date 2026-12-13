#!/usr/bin/env python3
"""91.7.7 - the open catalogue's own file length, and a quieter notification.

Measured on the shipped 91.7.6 page (network where YouTube will not serve):
"Flowers" by Miley Cyrus failed with "download blocked" after 18.9 s. The
search had no length for its items, so the gates let two of them through:

  * `DNALOUNGE-2023-05-18` - a DJ set whose title prints the song and the
    artist. Its MP3 is 4.5 hours long (16245.8 s); the reader pulled ranged
    requests out of it and the decode was never going to be a 3-minute song.
  * `mileycyrus_202602` - "Miley Cyrus Gets Her Flowers", a 34-minute podcast
    (2041.9 s). Its m4a also fails to come down at all.

Both were only caught after the download. The item's own metadata states the
length of every file, and the resolver already asks for it - so the length is
now read BEFORE a byte is fetched, and a file that states a length more than a
minute from the track is dropped. A file with no stated length is kept: the
decoded length still decides.

The phone notification for a run no longer repeats the search's step-by-step
text: the shade carries the count, the in-app pill keeps the detail.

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


# ---- 1. Every audio file carries its own stated length ----------------------
OLD_ROW = """        var row = { url: fileUrl,
                    mime: /ogg|vorbis/i.test(fmt) ? 'audio/ogg' : (/flac/i.test(fmt) ? 'audio/flac' : 'audio/mpeg'),
                    itag: 0, size: Number(f.size) || 0, muxed: false };
"""
NEW_ROW = """        var row = { url: fileUrl,
                    mime: /ogg|vorbis/i.test(fmt) ? 'audio/ogg' : (/flac/i.test(fmt) ? 'audio/flac' : 'audio/mpeg'),
                    // 91.7.7 - the item states this file's length in seconds.
                    // The archive walk reads it before it reads a byte.
                    duration: Number(f.length) || 0,
                    itag: 0, size: Number(f.size) || 0, muxed: false };
"""
out = replace(out, OLD_ROW, NEW_ROW, "scLegalPlayer row")

OLD_RET = """      return { url: pool[0].url, mime: pool[0].mime, itag: 0, size: pool[0].size, muxed: false,
               alts: alts, videoTitle: title, author: creator,
"""
NEW_RET = """      return { url: pool[0].url, mime: pool[0].mime, itag: 0, size: pool[0].size, muxed: false,
               duration: pool[0].duration,
               alts: alts, videoTitle: title, author: creator,
"""
out = replace(out, OLD_RET, NEW_RET, "scLegalPlayer return")

# ---- 2. The stated length is read before the download ----------------------
OLD_TRY = """      var pa = await scYtPlayer(c.videoId);
      if(!pa) continue;
      var dec = await scFetchDecode(pa, onStatus);
"""
NEW_TRY = """      var pa = await scYtPlayer(c.videoId);
      if(!pa) continue;
      // 91.7.7 - WHAT THE ITEM'S OWN FILES SAY ABOUT THEIR LENGTH, BEFORE A BYTE
      // IS READ. A podcast episode, a talk show or a DJ set can print the song's
      // name and the artist in its title and carry no length in the search reply,
      // so it used to spend the download on a 34-minute file that cannot be this
      // song. A file that states a length more than a minute from the track's is
      // dropped here; a file that states none is kept, and the decoded length
      // still decides.
      if(expectedSec > 0){
        var _iaFiles = [{ url: pa.url, size: pa.size, muxed: pa.muxed, duration: pa.duration }].concat(pa.alts || []);
        var _iaKeep = [];
        for(var _fi = 0; _fi < _iaFiles.length; _fi++){
          var _ff = _iaFiles[_fi] || {};
          if(!_ff.url) continue;
          if(_ff.duration > 0 && Math.abs(expectedSec - _ff.duration) > 60) continue;
          _iaKeep.push(_ff);
        }
        if(!_iaKeep.length) continue;
        pa = { url: _iaKeep[0].url, size: _iaKeep[0].size, muxed: _iaKeep[0].muxed,
               alts: _iaKeep.slice(1), videoTitle: pa.videoTitle, author: pa.author,
               license: pa.license, duration: _iaKeep[0].duration };
      }
      var dec = await scFetchDecode(pa, onStatus);
"""
out = replace(out, OLD_TRY, NEW_TRY, "scArchiveTry length gate")

# ---- 2b. The same gate in the walk that handles a blocked network -----------
# When the host refuses the address, the catalogue's items are merged into the
# main candidate list, so the walk (not only scArchiveTry) is what downloads
# them. Measured on 91.7.7's first build: the DJ set still came down from here.
OLD_WALK = """      if(runSiblings && pa.videoTitle && scSourceClaimsSibling(pa.videoTitle, title, myTitleKey, runSiblings)) continue;
      if(!fallback){ fallback = pa; fallbackCand = cands[ci]; }
"""
NEW_WALK = """      if(runSiblings && pa.videoTitle && scSourceClaimsSibling(pa.videoTitle, title, myTitleKey, runSiblings)) continue;
      // 91.7.7 - the same file-length gate as the archive walk, for an
      // open-catalogue id only: a file that states its own length and is more
      // than a minute from the track's is not this song, and it is dropped
      // before the fallback keeps it or the decode reads it. YouTube results
      // are unchanged.
      if(expectedSec > 0 && String(cands[ci].videoId || '').indexOf('ia:') === 0){
        var _iaWalk = [{ url: pa.url, size: pa.size, muxed: pa.muxed, duration: pa.duration }].concat(pa.alts || []);
        var _iaNear = [];
        for(var _wi = 0; _wi < _iaWalk.length; _wi++){
          var _wf = _iaWalk[_wi] || {};
          if(!_wf.url) continue;
          if(_wf.duration > 0 && Math.abs(expectedSec - _wf.duration) > 60) continue;
          _iaNear.push(_wf);
        }
        if(!_iaNear.length) continue;
        pa = { url: _iaNear[0].url, size: _iaNear[0].size, muxed: _iaNear[0].muxed,
               alts: _iaNear.slice(1), videoTitle: pa.videoTitle, author: pa.author,
               license: pa.license, duration: _iaNear[0].duration };
      }
      if(!fallback){ fallback = pa; fallbackCand = cands[ci]; }
"""
out = replace(out, OLD_WALK, NEW_WALK, "candidate walk file-length gate")

# ---- 3. The search asks for more items -------------------------------------
OLD_ROWS = "&sort%5B%5D=downloads%20desc&rows=12&page=1&output=json"
NEW_ROWS = "&sort%5B%5D=downloads%20desc&rows=25&page=1&output=json"
out = replace(out, OLD_ROWS, NEW_ROWS, "search rows")

# ---- 4. The shade carries the count, not the search text -------------------
OLD_STATUS = """        if(solo){ try{ scConvertPillUpdate('Saving \\u00b7 ' + title, txt); }catch(_pu){} }
        try{ scRunJobNote(txt, 0); }catch(_nj){}
"""
NEW_STATUS = """        if(solo){ try{ scConvertPillUpdate('Saving \\u00b7 ' + title, txt); }catch(_pu){} }
        // 91.7.7 - THE SHADE SAYS WHAT THE RUN IS DOING, NOT WHAT THE SEARCH IS
        // DOING. Every step used to be posted there ("Music audio comes bundled
        // with the video - downloading that instead (a bigger file)"), which is a
        // paragraph in a notification. The pill keeps the detail; the shade keeps
        // the count the pool reports.
        try{ scRunJobNote('Finding the audio', 0); }catch(_nj){}
"""
out = replace(out, OLD_STATUS, NEW_STATUS, "status shade line")

out = replace(out, "const APP_VERSION = '91.7.6';", "const APP_VERSION = '91.7.7';", "APP_VERSION")

ENTRY = """    { version: '91.7.7', date: 'December 13, 2026', title: 'A quieter notification, and a talk show is not the song', items: [
      '[FULL] The phone notification for a download shows the count now, not the step-by-step search text.',
      '[FULL] The second source reads each file\\u2019s own length before it downloads it, so a podcast, talk show or DJ set with the song name no longer spends the download.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.6', date: 'December 13, 2026', title: 'The second source reads the artist from the upload title', items: [",
    ENTRY + "    { version: '91.7.6', date: 'December 13, 2026', title: 'The second source reads the artist from the upload title', items: [",
    "91.7.6 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.6';", "const CACHE_NAME = 'sidecut-shell-v91.7.7';", "sw cache")

if CHECK:
    need = [
        "duration: Number(f.length) || 0,",
        "duration: pool[0].duration,",
        "if(_ff.duration > 0 && Math.abs(expectedSec - _ff.duration) > 60) continue;",
        "var _iaWalk = [{ url: pa.url, size: pa.size, muxed: pa.muxed, duration: pa.duration }].concat(pa.alts || []);",
        "if(_wf.duration > 0 && Math.abs(expectedSec - _wf.duration) > 60) continue;",
        "var dec = await scFetchDecode(pa, onStatus);",
        "rows=25&page=1&output=json",
        "try{ scRunJobNote('Finding the audio', 0); }catch(_nj){}",
        "const APP_VERSION = '91.7.7';",
        "{ version: '91.7.7'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.7" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.7\n", encoding="utf-8")
print("patch-9177: applied")
