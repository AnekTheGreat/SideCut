#!/usr/bin/env python3
r"""91.7.11 - a failed song says why, in the strip.

91.7.10 showed the counts but never the reason, so a run that lost every song
looked like a run that did nothing: "None of those 4 saved" with no word about
it. The converter already knows the reason ("download blocked", "no matching
source", "the sources found are a different length"). This carries it up to the
strip and to a tap that lists every song that did not land, with its reason.

Idempotent. `--check` exits 0 only when the page already says why.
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


# ---- 1. The song's own reason leaves the converter --------------------------
out = replace(
    out,
    """      if(!out || !out.ok){
        if((out && out.reason === 'cancelled') || window.__scCancelDl){""",
    """      if(!out || !out.ok){
        // 91.7.11 - the reason is not dropped on the floor any more: the run
        // hands it to the strip, so a failed song says what happened.
        if(o.box) o.box.reason = String((out && out.reason) || 'no source found');
        if((out && out.reason === 'cancelled') || window.__scCancelDl){""",
    "reason capture",
)

# ---- 2. The run keeps one reason per failed song ---------------------------
OLD_POOL = """      await scRunPool(list, scDownloadLanes(), async function(r, i){
        var good = false;
        try{ good = await window.__scSaveDiscoverTrack(r, null, { run: true, ledger: { used: used, titles: titles }, position: i + 1 }); }
        catch(_e){ good = false; }
        if(good) ok++;
        else if(!window.__scCancelDl){ failed.push((r && r.trackName) || 'song'); failedItems.push(r); }
        done++;
        tick();
      });"""
NEW_POOL = """      await scRunPool(list, scDownloadLanes(), async function(r, i){
        var good = false;
        var box = {};
        try{ good = await window.__scSaveDiscoverTrack(r, null, { run: true, ledger: { used: used, titles: titles }, position: i + 1, box: box }); }
        catch(_e){ good = false; }
        if(good) ok++;
        else if(!window.__scCancelDl){
          var _nm = (r && r.trackName) || 'song';
          failed.push(_nm); failedItems.push(r);
          // 91.7.11 - one line per song: what was tried and what stopped it.
          whyList.push(_nm + ' - ' + (box.reason || 'it did not save'));
          if(!whyFirst) whyFirst = box.reason || '';
        }
        done++;
        tick();
      });"""
out = replace(out, OLD_POOL, NEW_POOL, "pool reasons")

out = replace(
    out,
    """    var failedItems = [];""",
    """    var failedItems = [];
    // 91.7.11 - the reasons travel with the run: one short label for the strip,
    // one line per song for the tap that lists them.
    var whyList = [], whyFirst = '';""",
    "why list",
)

out = replace(
    out,
    """        total: list.length, done: done, ok: ok, failed: failed.length, cancelled: result.cancelled,""",
    """        total: list.length, done: done, ok: ok, failed: failed.length, cancelled: result.cancelled,
        why: whyFirst, whyList: whyList,""",
    "done payload",
)

# ---- 3. The strip shows the short reason and lists them on a tap -----------
out = replace(
    out,
    """      if(c){ c.textContent = ''; c.style.display = 'none'; }""",
    """      if(c){
        // 91.7.11 - when songs did not land, the small slot says why in one word,
        // and the strip itself lists them all with their own reason on a tap.
        var _w = o.why ? String(o.why) : '';
        var _short = '';
        if(o.failed && _w){
          if(/block/i.test(_w)) _short = 'blocked';
          else if(/no (matching )?source|no source/i.test(_w)) _short = 'no source';
          else if(/length|could not reach|unreach|timeout|timed out/i.test(_w)) _short = 'see why';
          else _short = 'see why';
        }
        c.textContent = _short;
        c.style.display = _short ? '' : 'none';
        if(o.whyList && o.whyList.length){
          c.textContent = _short || 'why';
          c.style.cssText += ';text-decoration:underline;cursor:pointer;pointer-events:auto;';
        }
      }""",
    "strip reason",
)

out = replace(
    out,
    """    if(b) b.style.width = (fin ? 100 : pct) + '%';""",
    """    // 91.7.11 - the strip is the report: a tap lists every song that did not
    // land with the reason the converter gave, so nothing is a dead end.
    if(fin && o.whyList && o.whyList.length){
      card.onclick = function(ev){
        try{
          if(ev && ev.target && ev.target.closest && ev.target.closest('button')) return;
          alert('Did not save:' + String.fromCharCode(10, 10) + o.whyList.join(String.fromCharCode(10)));
        }catch(_al){}
      };
      card.style.cursor = 'pointer';
    } else {
      card.onclick = null;
      card.style.cursor = '';
    }
    if(b) b.style.width = (fin ? 100 : pct) + '%';""",
    "strip tap",
)

out = replace(out, "const APP_VERSION = '91.7.10';", "const APP_VERSION = '91.7.11';", "APP_VERSION")

ENTRY = r"""    { version: '91.7.11', date: 'December 14, 2026', title: 'A song that does not save now says why', items: [
      '[FULL] When a song does not save, the small strip says why in one word - blocked, no source - and a tap lists every song that did not land with its own reason.',
      '[FULL] The reason is the word the converter gives, so a run can be reported instead of guessed at.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.10', date: 'December 14, 2026', title: 'The download strip stays above the player', items: [",
    ENTRY + "    { version: '91.7.10', date: 'December 14, 2026', title: 'The download strip stays above the player', items: [",
    "91.7.10 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.10';", "const CACHE_NAME = 'sidecut-shell-v91.7.11';", "sw cache")

if CHECK:
    need = [
        "if(o.box) o.box.reason = String((out && out.reason) || 'no source found');",
        "whyList.push(_nm + ' - ' + (box.reason || 'it did not save'));",
        "var whyList = [], whyFirst = '';",
        "why: whyFirst, whyList: whyList,",
        "alert('Did not save:'",
        "const APP_VERSION = '91.7.11';",
        "{ version: '91.7.11'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.11" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.11" + chr(10), encoding="utf-8")
print("patch-91711: applied")
