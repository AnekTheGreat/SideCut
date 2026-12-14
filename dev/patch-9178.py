#!/usr/bin/env python3
"""91.7.8 - many songs get a card, not a clipped pill.

The owner's screenshot of a 14-song album run shows the finished pill reading
"o songs added to your library - 4 f..." over "See the bell for details". Two
things made that:

  * the pill is two 12px/10.5px lines in a 74vw box with an ellipsis on both, so
    a real sentence cannot fit; and
  * a zero-count check matched the "0 songs" inside "10 songs", so a run of ten was
    read as a run that saved nothing: the pill kept the long run sentence and
    never offered the library.

A run of songs now reports into one card instead of the pill: what it is doing,
how far it is, then Open library and Retry for the songs that did not land. The
shade stays one short line.

The card's own source lives in dev/batch-card.js. The page's own text is full of
`\u` escapes and this file must match them exactly, so every escape is written
here as a token and built by esc() below - the same reason it stays readable.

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
    for code in ["2b07", "2026", "00b7", "2014", "26a0", "2705"]:
        s = s.replace("[[" + code + "]]", BS + "u" + code)
    return s.replace("[[SS]]", BS + BS + "s").replace("[[D]]", BS + "D").replace("[[S]]", BS + "s")


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 1. The batch card itself ----------------------------------------------
CARD = (ROOT / "dev" / "batch-card.js").read_text(encoding="utf-8")

out = replace(
    out,
    """    scConvertPillState.timer = setTimeout(function(){ scConvertPill(false); }, 9000);
  }

  // Runs one track end-to-end through the single-track pipeline. Returns
""",
    """    scConvertPillState.timer = setTimeout(function(){ scConvertPill(false); }, 9000);
  }

""" + CARD + r"""  // Runs one track end-to-end through the single-track pipeline. Returns
""",
    "batch card insert",
)

# ---- 2. The album run reports into the card --------------------------------
OLD_TICK = esc(r"""    var done = 0, ok = 0, failed = [];
    // One claim ledger for the album: an upload that serves one song is never
    // handed to a sibling, exactly as in a converter batch.
    var used = Object.create(null), titles = Object.create(null);
    function tick(force){
      var pct = Math.round((done / list.length) * 100);
      try{ scConvertPillUpdate('Downloading [[00b7]] ' + label, ok + ' saved [[00b7]] ' + (done - ok) + ' failed [[00b7]] ' + done + ' of ' + list.length, pct); }catch(_pu3){}
      try{ scRunJobNote(done + ' of ' + list.length + ' finished', pct); }catch(_nj2){}
      try{ if(onTick) onTick(done, list.length, ok); }catch(_ot){}
    }
""")
NEW_TICK = esc(r"""    var done = 0, ok = 0, failed = [];
    // 91.7.8 - the songs that did not land, kept as the list to hand back to
    // Retry, not only as names for a sentence.
    var failedItems = [];
    // One claim ledger for the album: an upload that serves one song is never
    // handed to a sibling, exactly as in a converter batch.
    var used = Object.create(null), titles = Object.create(null);
    function tick(force){
      var pct = Math.round((done / list.length) * 100);
      try{ scBatchCard('run', { total: list.length, done: done, ok: ok, failed: failed.length, pct: pct }); }catch(_bc0){}
      try{ scRunJobNote(done + ' of ' + list.length + ' finished', pct); }catch(_nj2){}
      try{ if(onTick) onTick(done, list.length, ok); }catch(_ot){}
    }
""")
out = replace(out, OLD_TICK, NEW_TICK, "album tick")

OLD_POOL = esc(r"""        if(good) ok++;
        else if(!window.__scCancelDl) failed.push((r && r.trackName) || 'song');
        done++;
""")
NEW_POOL = esc(r"""        if(good) ok++;
        else if(!window.__scCancelDl){ failed.push((r && r.trackName) || 'song'); failedItems.push(r); }
        done++;
""")
out = replace(out, OLD_POOL, NEW_POOL, "album pool")

OLD_END = esc(r"""    result.ok = ok; result.failed = failed; result.cancelled = !!window.__scCancelDl;
    var msg = ok + ' song' + (ok === 1 ? '' : 's') + ' added to your library' + (failed.length ? ' [[00b7]] ' + failed.length + ' failed' : '');
    try{ scConvertPillDone((result.cancelled ? 'Stopped [[2014]] ' : '') + msg); }catch(_pd4){}
    return result;
""")
NEW_END = esc(r"""    result.ok = ok; result.failed = failed; result.cancelled = !!window.__scCancelDl;
    // The end of the run is one card: the count, a way in, and a Retry that
    // hands back only the songs that did not land.
    try{
      scBatchCard('done', {
        total: list.length, done: done, ok: ok, failed: failed.length, cancelled: result.cancelled,
        onRetry: failedItems.length ? function(){
          var again = failedItems.slice();
          try{ window.__scDlManyTracks(again, label, onTick); }catch(_bc3){}
        } : null,
        onOpen: function(){ try{ scOpenLibraryAfterDownload(); }catch(_bc4){} }
      });
    }catch(_bc2){}
    return result;
""")
out = replace(out, OLD_END, NEW_END, "album done")

# ---- 3. Ten songs is not zero songs ----------------------------------------
out = replace(
    out,
    esc(r"""    var _opened = /library|added/i.test(_dtxt) &&
      !/could not|nothing was added|([[D]]|^)0 songs/i.test(_dtxt);
"""),
    esc(r"""    // 91.7.8 - TEN IS NOT ZERO. The old check looked for zero songs as "not a
    // digit, then 0 songs", which matched the "0 songs" inside "10 songs": a
    // ten-song run was read as a run that saved nothing, so the pill kept its
    // long sentence (clipped at "o songs added to your library - 4 f...") and
    // never offered the library. A count has to start a word.
    var _opened = /library|added/i.test(_dtxt) &&
      !/could not|nothing was added|(^|[[S]])0 songs/i.test(_dtxt);
"""),
    "_opened count regex",
)

# ---- 4. The album button stops saying "Downloading 0/0", and the toast -----
out = replace(
    out,
    esc(r"""    btn.textContent = (retryOnly ? 'Retrying ' : 'Downloading 0/') + (retryOnly ? runItems.length + '[[2026]]' : runItems.length + '[[2026]]');
"""),
    esc(r"""    btn.textContent = (retryOnly ? 'Retrying 0/' : 'Downloading 0/') + runItems.length + '[[2026]]';
"""),
    "album button label",
)

out = replace(
    out,
    esc(r"""    toast('Album download finished [[2014]] ' + res.ok + ' song' + (res.ok === 1 ? '' : 's') + ' added'
      + (failN ? ', ' + failN + ' failed (press Retry)' : ''), 4000);
"""),
    r"""    // 91.7.8 - the card above the player says all of this now. A second message
    // under it repeated the count and named a Retry button that is already there.
""",
    "album toast",
)

out = replace(out, "const APP_VERSION = '91.7.7';", "const APP_VERSION = '91.7.8';", "APP_VERSION")

ENTRY = r"""    { version: '91.7.8', date: 'December 14, 2026', title: 'Many songs, one card, and ten is not zero', items: [
      '[FULL] A download of many songs now shows one card: how many are done, how many saved, then Open library and a Retry that tries only the songs that did not land.',
      '[FULL] Its text is no longer cut off. A run of ten used to read as a run that saved nothing, so it never offered the library.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.7', date: 'December 13, 2026', title: 'A quieter notification, and a talk show is not the song', items: [",
    ENTRY + "    { version: '91.7.7', date: 'December 13, 2026', title: 'A quieter notification, and a talk show is not the song', items: [",
    "91.7.7 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.7';", "const CACHE_NAME = 'sidecut-shell-v91.7.8';", "sw cache")

if CHECK:
    need = [
        "function scBatchCard(mode, o){",
        "var scBatchCardState = { el: null, timer: null, onRetry: null, onOpen: null };",
        "try{ scBatchCard('run', { total: list.length, done: done, ok: ok, failed: failed.length, pct: pct }); }catch(_bc0){}",
        "failedItems.push(r);",
        "onRetry: failedItems.length ? function(){",
        "var again = failedItems.slice();",
        "!/could not|nothing was added|(^|" + BS + "s)0 songs/i.test(_dtxt);",
        "'Retrying 0/' : 'Downloading 0/'",
        "const APP_VERSION = '91.7.8';",
        "{ version: '91.7.8'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.8" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.8" + chr(10), encoding="utf-8")
print("patch-9178: applied")
