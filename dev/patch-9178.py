#!/usr/bin/env python3
"""91.7.8 - many songs get a card, not a clipped pill.

The owner's screenshot of a 14-song album run shows the finished pill reading
"o songs added to your library - 4 f..." over "See the bell for details". Two
things made that:

  * the pill is two 12px/10.5px lines in a 74vw box with an ellipsis on both, so
    a real sentence cannot fit; and
  * `(\\D|^)0 songs` matched the "0 songs" inside "10 songs", so a run of ten was
    read as a run that saved nothing: the pill kept the long run sentence and
    never offered the library.

A run of songs now reports into one card instead of the pill: what it is doing,
how far it is, then Open library and Retry for the songs that did not land. The
shade stays one short line.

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


# ---- 1. The batch card itself ----------------------------------------------
CARD = r"""  // 91.7.8 - A RUN OF SONGS GETS A CARD, NOT A CLIPPED PILL.
  // The pill is two 12px/10.5px lines in a 74vw box with an ellipsis on each, so
  // a finished album read as "o songs added to your library - 4 f..." and the
  // only way in was a sentence about the bell. Many songs share one card now:
  // what the run is doing, how far it is, then Open library and Retry for the
  // songs that did not land. It is one story in one place from the first song to
  // the last, and nothing in it is cut off.
  var scBatchCardState = { el: null, timer: null, onRetry: null, onOpen: null };
  function scBatchCardClose(){
    var el = scBatchCardState.el;
    if(el && el.parentNode) el.parentNode.removeChild(el);
    scBatchCardState.el = null;
    scBatchCardState.onRetry = null;
    scBatchCardState.onOpen = null;
    if(scBatchCardState.timer){ clearTimeout(scBatchCardState.timer); scBatchCardState.timer = null; }
  }
  function scBatchCard(mode, o){
    o = o || {};
    if(mode === 'close'){ scBatchCardClose(); return; }
    var total = Math.max(0, Number(o.total) || 0);
    var done = Math.min(total, Math.max(0, Number(o.done) || 0));
    var ok = Math.max(0, Number(o.ok) || 0);
    var fail = Math.max(0, Number(o.failed) || 0);
    var pct = Math.max(0, Math.min(100, Number(o.pct) || 0));
    var fin = mode === 'done';
    var card = scBatchCardState.el;
    if(!card){
      card = document.createElement('div');
      card.id = 'scBatchCard';
      card.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:181;max-width:420px;margin:0 auto;background:var(--bg-raised);border:1px solid var(--line);border-radius:16px;padding:10px 12px 11px;box-shadow:0 14px 34px rgba(0,0,0,0.6);';
      card.innerHTML =
        '<div style="display:flex;align-items:flex-start;gap:8px;">' +
          '<div class="sc-bc-icon" style="font-size:16px;line-height:18px;flex-shrink:0;">\\u2b07</div>' +
          '<div style="flex:1;min-width:0;">' +
            '<div class="sc-bc-title" style="font-size:13px;font-weight:700;color:var(--ink);line-height:1.3;overflow-wrap:anywhere;">Saving songs</div>' +
            '<div class="sc-bc-sub" style="font-size:11px;color:var(--ink-dim);line-height:1.35;margin-top:1px;overflow-wrap:anywhere;">Starting\\u2026</div>' +
          '</div>' +
          '<button class="sc-bc-cancel" type="button" style="flex-shrink:0;padding:6px 10px;border-radius:8px;border:1px solid var(--line);background:none;color:var(--ink-dim);font-size:10.5px;font-weight:600;cursor:pointer;">Cancel</button>' +
        '</div>' +
        '<div style="height:6px;border-radius:4px;background:rgba(255,255,255,0.08);overflow:hidden;margin-top:8px;"><div class="sc-bc-bar" style="height:100%;width:0%;background:var(--coral);transition:width 0.35s ease;"></div></div>' +
        '<div class="sc-bc-acts" style="display:none;flex-wrap:wrap;gap:6px;margin-top:9px;">' +
          '<button class="sc-bc-open" type="button" style="padding:7px 12px;border-radius:9px;border:none;background:var(--coral);color:#161616;font-size:11.5px;font-weight:700;cursor:pointer;">Open library</button>' +
          '<button class="sc-bc-retry" type="button" style="padding:7px 12px;border-radius:9px;border:1px solid var(--coral);background:none;color:var(--coral);font-size:11.5px;font-weight:700;cursor:pointer;">Retry</button>' +
          '<button class="sc-bc-close" type="button" style="padding:7px 12px;border-radius:9px;border:1px solid var(--line);background:none;color:var(--ink-dim);font-size:11.5px;font-weight:600;cursor:pointer;">Close</button>' +
        '</div>';
      document.body.appendChild(card);
      scBatchCardState.el = card;
      card.querySelector('.sc-bc-cancel').onclick = function(){
        scBatchCardClose();
        try{ scCancelConversion(); }catch(_bcc){}
      };
      card.querySelector('.sc-bc-close').onclick = function(){ scBatchCardClose(); };
    }
    if(scBatchCardState.timer){ clearTimeout(scBatchCardState.timer); scBatchCardState.timer = null; }
    scBatchCardState.onRetry = (typeof o.onRetry === 'function') ? o.onRetry : null;
    scBatchCardState.onOpen = (typeof o.onOpen === 'function') ? o.onOpen : null;
    var t = card.querySelector('.sc-bc-title');
    var s = card.querySelector('.sc-bc-sub');
    var b = card.querySelector('.sc-bc-bar');
    var acts = card.querySelector('.sc-bc-acts');
    var icon = card.querySelector('.sc-bc-icon');
    var cancelB = card.querySelector('.sc-bc-cancel');
    var openB = card.querySelector('.sc-bc-open');
    var retryB = card.querySelector('.sc-bc-retry');
    if(!fin){
      if(t) t.textContent = 'Saving ' + total + ' song' + (total === 1 ? '' : 's');
      if(s) s.textContent = done + ' of ' + total
        + (ok ? ' \\u00b7 ' + ok + ' saved' : '')
        + (fail ? ' \\u00b7 ' + fail + ' not found' : '');
      if(icon) icon.textContent = '\\u2b07';
      if(cancelB) cancelB.style.display = '';
      if(acts) acts.style.display = 'none';
    } else {
      // One short sentence for what happened, then what to press. A run that
      // saved nothing says so by its own name, never by its count.
      if(o.cancelled){
        if(t) t.textContent = 'Stopped \\u2014 ' + ok + ' of ' + total + ' saved';
      } else if(fail && ok){
        if(t) t.textContent = ok + ' of ' + total + ' saved';
      } else if(fail && !ok){
        if(t) t.textContent = (total > 1 ? 'None of those ' + total + ' saved' : 'That song did not save');
      } else {
        if(t) t.textContent = (total === 1 ? 'Your song is saved' : 'All ' + total + ' songs are saved');
      }
      if(s) s.textContent = fail
        ? (fail + ' not found \\u00b7 Retry tries only ' + (fail === 1 ? 'that one' : 'those'))
        : (ok ? 'In your library \\u00b7 no ads' : 'Nothing was added');
      if(icon) icon.textContent = fail ? '\\u26a0' : '\\u2705';
      if(cancelB) cancelB.style.display = 'none';
      if(acts) acts.style.display = 'flex';
      if(openB) openB.style.display = ok ? '' : 'none';
      if(retryB){ retryB.style.display = fail ? '' : 'none'; retryB.textContent = 'Retry ' + fail; }
      openB.onclick = function(){
        var fn = scBatchCardState.onOpen;
        scBatchCardClose();
        if(typeof fn === 'function'){ try{ fn(); }catch(_bco){} }
        else { try{ scOpenLibraryAfterDownload(); }catch(_bco2){} }
      };
      retryB.onclick = function(){
        var fn = scBatchCardState.onRetry;
        scBatchCardClose();
        if(typeof fn === 'function'){ try{ fn(); }catch(_bcr){} }
      };
    }
    if(b) b.style.width = (fin ? 100 : pct) + '%';
    // The shade stays one line and one count; the card carries the rest.
    try{
      scNotifyProgress('SideCut', fin
        ? (fail ? ok + ' of ' + total + ' saved' : (total === 1 ? 'Your song is saved' : 'All ' + total + ' songs are saved'))
        : 'Saving ' + total + ' song' + (total === 1 ? '' : 's'), fin ? 100 : pct, fin);
    }catch(_bcn){}
    // A run that saved everything leaves on its own; one that lost songs stays
    // until it is read, because that is the one that needs an answer.
    if(fin && !fail && !o.cancelled){
      scBatchCardState.timer = setTimeout(function(){ scBatchCardClose(); }, 12000);
    }
  }

"""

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
OLD_TICK = r"""    var done = 0, ok = 0, failed = [];
    // One claim ledger for the album: an upload that serves one song is never
    // handed to a sibling, exactly as in a converter batch.
    var used = Object.create(null), titles = Object.create(null);
    function tick(force){
      var pct = Math.round((done / list.length) * 100);
      try{ scConvertPillUpdate('Downloading \\u00b7 ' + label, ok + ' saved \\u00b7 ' + (done - ok) + ' failed \\u00b7 ' + done + ' of ' + list.length, pct); }catch(_pu3){}
      try{ scRunJobNote(done + ' of ' + list.length + ' finished', pct); }catch(_nj2){}
      try{ if(onTick) onTick(done, list.length, ok); }catch(_ot){}
    }
"""
NEW_TICK = r"""    var done = 0, ok = 0, failed = [];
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
"""
out = replace(out, OLD_TICK, NEW_TICK, "album tick")

OLD_POOL = r"""        if(good) ok++;
        else if(!window.__scCancelDl) failed.push((r && r.trackName) || 'song');
        done++;
"""
NEW_POOL = r"""        if(good) ok++;
        else if(!window.__scCancelDl){ failed.push((r && r.trackName) || 'song'); failedItems.push(r); }
        done++;
"""
out = replace(out, OLD_POOL, NEW_POOL, "album pool")

OLD_END = r"""    result.ok = ok; result.failed = failed; result.cancelled = !!window.__scCancelDl;
    var msg = ok + ' song' + (ok === 1 ? '' : 's') + ' added to your library' + (failed.length ? ' \\u00b7 ' + failed.length + ' failed' : '');
    try{ scConvertPillDone((result.cancelled ? 'Stopped \\u2014 ' : '') + msg); }catch(_pd4){}
    return result;
"""
NEW_END = r"""    result.ok = ok; result.failed = failed; result.cancelled = !!window.__scCancelDl;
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
"""
out = replace(out, OLD_END, NEW_END, "album done")

# ---- 3. Ten songs is not zero songs ----------------------------------------
out = replace(
    out,
    r"""    var _opened = /library|added/i.test(_dtxt) &&
      !/could not|nothing was added|(\\D|^)0 songs/i.test(_dtxt);
""",
    r"""    // 91.7.8 - TEN IS NOT ZERO. `(\\D|^)0 songs` matched the "0 songs" inside "10
    // songs", so a ten-song run was read as a run that saved nothing: the pill
    // kept the long sentence (clipped at "o songs added to your library - 4
    // f...") and never offered the library. A count has to start a word.
    var _opened = /library|added/i.test(_dtxt) &&
      !/could not|nothing was added|(^|\\s)0 songs/i.test(_dtxt);
""",
    "_opened count regex",
)

# ---- 4. The album button stops saying "Downloading 0/0", and the toast -----
out = replace(
    out,
    r"""    btn.textContent = (retryOnly ? 'Retrying ' : 'Downloading 0/') + (retryOnly ? runItems.length + '\\u2026' : runItems.length + '\\u2026');
""",
    r"""    btn.textContent = (retryOnly ? 'Retrying 0/' : 'Downloading 0/') + runItems.length + '\\u2026';
""",
    "album button label",
)

out = replace(
    out,
    r"""    toast('Album download finished \\u2014 ' + res.ok + ' song' + (res.ok === 1 ? '' : 's') + ' added'
      + (failN ? ', ' + failN + ' failed (press Retry)' : ''), 4000);
""",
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
        "!/could not|nothing was added|(^|\\\\s)0 songs/i.test(_dtxt);",
        "'Retrying 0/' : 'Downloading 0/'",
        "const APP_VERSION = '91.7.8';",
        "{ version: '91.7.8'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.8" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.8\\n", encoding="utf-8")
print("patch-9178: applied")
