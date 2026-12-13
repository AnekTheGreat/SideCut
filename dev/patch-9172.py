#!/usr/bin/env python3
"""91.7.2 - the two download buttons in 91.7 become a run, not a tap.

91.7 gave Album History a "Download album" button and every Singles row a
download button. Both called the converter once and awaited it, so:

  * an album was saved one song at a time, with the encode worker pool idle;
  * nothing held the phone awake, so leaving the app or turning the screen off
    stopped the run at the next request;
  * a song a burst of requests lost was reported failed with no second try, and
    a failed album gave the owner nothing to press.

91.7.2 puts both buttons on the path the Spotify and YouTube converters already
use: scRunPool with scDownloadLanes() songs in flight, scRunJobStart for the
wake lock and the run's own row in the shade, one more try for a song that was
lost in transit, the canonical library write (scAddConvertedToLibrary), and a
"Retry N failed" state on the album button.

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


def splice(text, start, end, new, label):
    """Replace the text between `start` and `end`, keeping both anchors."""
    i = text.find(start)
    if i < 0:
        sys.exit("FATAL: start of " + label + " not found")
    j = text.find(end, i + len(start))
    if j < 0:
        sys.exit("FATAL: end of " + label + " not found")
    return text[:i] + new + text[j:]


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


NEW_SAVE = r'''  // 91.7.2 - A SONG YOU ASKED FOR IS A RUN, AND A RUN IS NOT A TAP.
  //
  // The first version of the two download buttons (91.7) called the converter
  // once per row and awaited it: an album went one song at a time, with the
  // encode workers idle, and nothing held the phone awake while it worked. This
  // is the path the Spotify and YouTube converters already use - a pool of
  // lanes, a wake-lock hold for the length of the run, the run's own row in the
  // shade, and one more try for a song a burst of requests lost.
  window.__scSaveDiscoverTrack = async function(r, btn, opts){
    var o = opts || {};
    r = r || {};
    var solo = !o.run;
    var title = r.trackName || 'song';
    var oldLabel = btn ? btn.textContent : 'Save';
    if(btn){ btn.disabled = true; btn.textContent = 'Getting\u2026'; }
    var fmt = 'mp3';   // MP3 unless the converter's format picker says otherwise
    if(solo){
      window.__scCancelDl = false;
      try{ scConvertPillResetCancel(); }catch(_pr){}
      // The hold is what keeps a download alive with the app behind something
      // else or the screen off. A pooled album run takes it once for the album.
      try{ scRunJobStart('Saving \u00b7 ' + title, 'Finding the audio\u2026'); }catch(_rj){}
    }
    try{
      try{ var _sel = document.getElementById('spFmtDisc'); if(_sel && _sel.value) fmt = _sel.value; }catch(_e){}
      if(solo) toast('Finding "' + title + '"\u2026', 2500);
      var meta = {
        title: r.trackName || '',
        artist: r.artistName || '',
        album: r.collectionName || '',
        thumb: (r.artworkUrl100 || '').replace('/100x100bb.jpg', '/600x600bb.jpg'),
        year: r.releaseDate ? String(r.releaseDate).slice(0, 4) : '',
        genre: r.primaryGenreName || '', track: '', position: o.position || 0,
        seconds: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : 0
      };
      function status(txt){
        if(!txt) return;
        if(solo){ try{ scConvertPillUpdate('Saving \u00b7 ' + title, txt); }catch(_pu){} }
        try{ scRunJobNote(txt, 0); }catch(_nj){}
      }
      var ledger = o.ledger || null;
      var ctx = ledger ? { used: ledger.used, titles: ledger.titles, reason: '', fail: function(m){ ctx.reason = m; } } : null;
      if(solo){ try{ scConvertPillUpdate('Saving \u00b7 ' + title, 'Finding the audio\u2026', 15); }catch(_pu2){} }
      var out = null;
      // 91.7.2 - TWO TRIES FOR A SONG THAT WAS IN TRANSIT WHEN IT DIED. A run of
      // songs is a burst of requests, and a search in the middle of one can come
      // back blocked or rate-limited instead of empty. A song the source plainly
      // does not have is not repeated: that only costs the owner time.
      for(var attempt = 1; attempt <= 2; attempt++){
        if(attempt > 1){
          status('Trying that song once more\u2026');
          await new Promise(function(res){ setTimeout(res, 600); });
        }
        out = await scConvertOneTrack(meta, fmt, status, ctx);
        if(out && out.ok) break;
        if((out && out.reason === 'cancelled') || window.__scCancelDl) break;
        if(attempt >= 2) break;
        if(!/unreach|blocked|could not reach|no matching source|no source|search|timed out|timeout/i.test(String((out && out.reason) || ''))) break;
      }
      if(!out || !out.ok){
        if((out && out.reason === 'cancelled') || window.__scCancelDl){
          if(solo){ try{ scConvertPillDone('Cancelled \u2014 nothing was added'); }catch(_pd){} }
          return false;
        }
        if(solo){
          var why = (out && out.reason) ? String(out.reason) : 'no source found';
          try{ scConvertPillDone('Could not get "' + title + '" \u2014 ' + why); }catch(_pd2){}
          try{ toast('Could not get "' + title + '" \u2014 ' + why, 3500); }catch(_t){} }
        return false;
      }
      // 91.7.2 - THE LIBRARY WRITE IS THE CONVERTER'S OWN, not the file dialog's:
      // scAddConvertedToLibrary is where every converted song lands, and it fills
      // in the real duration from the file itself. The import path could leave the
      // row without one.
      var added = null;
      try{
        added = scAddConvertedToLibrary(out.blob, {
          title: meta.title, artist: meta.artist, album: meta.album,
          genre: meta.genre, artBytes: out.artBytes, artMime: out.artMime
        }, { fileName: out.fName, fmt: fmt, source: 'download' });
      }catch(_ae){ added = null; }
      if(!added){
        var ftype = fmt === 'flac' ? 'audio/flac' : (fmt === 'wav' ? 'audio/wav' : (fmt === 'aiff' ? 'audio/aiff' : 'audio/mpeg'));
        var file = new File([out.blob], out.fName, { type: ftype });
        if(typeof window.__handleFileImport === 'function'){
          window.__handleFileImport([file], { __artistPrompted: true });
        } else {
          var savedOk = false;
          try{ savedOk = await scNativeSaveBlob(out.blob, out.fName); }catch(_se){}
          if(!savedOk) scDownloadBlob(out.blob, out.fName);
          toast('Saved "' + title + '" \u2014 import it via + Add songs.', 4000);
        }
      }
      if(solo){ try{ scConvertPillDone(title + ' is in your library'); }catch(_pd3){} }
      return true;
    }catch(e){
      if(solo){ try{ toast('Get song failed \u2014 ' + ((e && e.message) || 'try again.'), 3500); }catch(_t2){} }
      return false;
    }finally{
      if(btn){ btn.disabled = false; btn.textContent = oldLabel; }
      if(solo){ try{ scRunJobEnd(); }catch(_re){} }
    }
  };

  // 91.7.2 - MANY SONGS, MANY LANES.
  // The album button used to await one song at a time. This is the converter's
  // own pool (scRunPool), the converter's own lane count (2-4 songs in flight,
  // measured against what the device can hold), and the same hold - so the album
  // keeps going while the app is behind something else or the screen is off, and
  // the search, read, decode and encode of different songs overlap instead of
  // queueing behind each other.
  window.__scDlManyTracks = async function(items, title, onTick){
    var list = (items || []).slice();
    var result = { ok: 0, failed: [], cancelled: false };
    if(!list.length) return result;
    var label = title || 'Download';
    window.__scCancelDl = false;
    try{ scConvertPillResetCancel(); }catch(_pr2){}
    try{ scRunJobStart(label, 'Downloading ' + list.length + ' song' + (list.length === 1 ? '' : 's')); }catch(_rj2){}
    var done = 0, ok = 0, failed = [];
    // One claim ledger for the album: an upload that serves one song is never
    // handed to a sibling, exactly as in a converter batch.
    var used = Object.create(null), titles = Object.create(null);
    function tick(force){
      var pct = Math.round((done / list.length) * 100);
      try{ scConvertPillUpdate('Downloading \u00b7 ' + label, ok + ' saved \u00b7 ' + (done - ok) + ' failed \u00b7 ' + done + ' of ' + list.length, pct); }catch(_pu3){}
      try{ scRunJobNote(done + ' of ' + list.length + ' finished', pct); }catch(_nj2){}
      try{ if(onTick) onTick(done, list.length, ok); }catch(_ot){}
    }
    tick();
    try{
      await scRunPool(list, scDownloadLanes(), async function(r, i){
        var good = false;
        try{ good = await window.__scSaveDiscoverTrack(r, null, { run: true, ledger: { used: used, titles: titles }, position: i + 1 }); }
        catch(_e){ good = false; }
        if(good) ok++;
        else if(!window.__scCancelDl) failed.push((r && r.trackName) || 'song');
        done++;
        tick();
      });
    }catch(_pe2){
      // A cancelled pool unwinds through its own checks; nothing here may throw
      // at the button that started it.
    }finally{
      try{ scRunJobEnd(); }catch(_re2){}
    }
    result.ok = ok; result.failed = failed; result.cancelled = !!window.__scCancelDl;
    var msg = ok + ' song' + (ok === 1 ? '' : 's') + ' added to your library' + (failed.length ? ' \u00b7 ' + failed.length + ' failed' : '');
    try{ scConvertPillDone((result.cancelled ? 'Stopped \u2014 ' : '') + msg); }catch(_pd4){}
    return result;
  };
'''

NEW_ALBUM = r'''    btn.dataset.busy = '1'; btn.disabled = true;
    // A press after a partial run retries only the songs that did not land.
    var retryOnly = (btn.__scRetryItems && btn.__scRetryItems.length) ? btn.__scRetryItems.slice() : null;
    var runItems = retryOnly || items;
    btn.__scRetryItems = null;
    btn.textContent = (retryOnly ? 'Retrying ' : 'Downloading 0/') + (retryOnly ? runItems.length + '\u2026' : runItems.length + '\u2026');
    var res = { ok: 0, failed: [] };
    try{
      if(typeof window.__scDlManyTracks === 'function'){
        // 91.7.2 - the pool, the hold and the retry live in the page's first
        // script block, with the converter they run.
        res = await window.__scDlManyTracks(runItems, albumName || 'Album', function(done, total){
          btn.textContent = 'Downloading ' + Math.min(done, total) + '/' + total + '\u2026';
        });
      } else {
        // Never a dead button: without the runner, one song after another.
        for(var i = 0; i < runItems.length; i++){
          btn.textContent = 'Downloading ' + (i + 1) + '/' + runItems.length + '\u2026';
          var good = false;
          try{ good = await window.__scSaveDiscoverTrack(runItems[i], null); }catch(_e){ good = false; }
          if(good) res.ok++; else res.failed.push(runItems[i].trackName || 'song');
        }
      }
    }catch(eRun){
      toast('Album download failed \u2014 ' + ((eRun && eRun.message) || 'try again.'), 3500);
    }
    delete btn.dataset.busy; btn.disabled = false;
    var failN = (res.failed && res.failed.length) || 0;
    if(failN){
      // Keep the songs that did not land, so the next press retries them and not
      // the ones already in the library.
      var names = res.failed;
      btn.__scRetryItems = items.filter(function(it){ return names.indexOf(it.trackName) !== -1; });
      btn.textContent = '\u21bb Retry ' + failN + ' failed';
    } else {
      btn.textContent = '\u2b07 Download album';
    }
    toast('Album download finished \u2014 ' + res.ok + ' song' + (res.ok === 1 ? '' : 's') + ' added'
      + (failN ? ', ' + failN + ' failed (press Retry)' : ''), 4000);
  }

'''

NEW_MARK = "window.__scDlManyTracks = async function(items, title, onTick){"

if NEW_MARK not in out:
    out = splice(
        out,
        "  window.__scSaveDiscoverTrack = async function(r, btn){",
        '  // "Get song" belongs in the Spotify app, not inside SideCut.',
        NEW_SAVE,
        "__scSaveDiscoverTrack",
    )
    out = splice(
        out,
        "    btn.dataset.busy = '1'; btn.disabled = true;",
        "\nfunction openDiscoverPopup(title, bodyHTML, subtitle){",
        "\n" + NEW_ALBUM,
        "scDlAlbumFromPopup body",
    )

out = replace(out, "const APP_VERSION = '91.7.1';", "const APP_VERSION = '91.7.2';", "APP_VERSION")

ENTRY = """    { version: '91.7.2', date: 'December 13, 2026', title: 'Downloads run in the background, in parallel, and try again', items: [
      '[FULL] Download album saves up to 4 songs at the same time instead of one after another, so a full album finishes much sooner.',
      '[FULL] A download keeps going when you leave the app or turn the screen off: the run holds the phone awake and shows its progress in the notification.',
      '[FULL] A song a burst of requests lost is tried once more before it is reported failed.',
      '[FULL] An album that did not finish offers "Retry N failed", and the next press asks only for the songs that did not land.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.1', date: 'December 13, 2026', title: 'The update no longer crashes the app when it loads', items: [",
    ENTRY + "    { version: '91.7.1', date: 'December 13, 2026', title: 'The update no longer crashes the app when it loads', items: [",
    "91.7.1 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.1';", "const CACHE_NAME = 'sidecut-shell-v91.7.2';", "sw cache")

if CHECK:
    need = [
        "window.__scSaveDiscoverTrack = async function(r, btn, opts){",
        NEW_MARK,
        "scRunPool(list, scDownloadLanes()",
        "const APP_VERSION = '91.7.2';",
        "{ version: '91.7.2'",
        "__scRetryItems",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.2" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.2\n", encoding="utf-8")
print("patch-9172: applied")
