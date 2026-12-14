#!/usr/bin/env python3
r"""92.1.0 - a small strip the owner can move, a list of what landed, and a wider search.

The 91.7.10 strip was one line across the whole screen, and 91.7.11's "why" was a
single word with the detail hidden behind an alert box. This makes the strip a
small pill: short, draggable, and, when the run ends, a list of every song it
touched - the ones that saved and the ones that did not, each with its reason.

The converter also gave up too early: when the first search came back empty, the
looser searches never ran at all, so a track whose upload does not print the
album name ended as "no source". The bare title and title + artist are now asked
too, and every result still passes the same artist, title and length gates.

The version is silent: no patch notes on either channel.

Idempotent. `--check` exits 0 only when the page already carries all of this.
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
FIRST = "  // 92.1.0 - A SMALL STRIP, A LIST OF WHAT LANDED, AND A WIDER SEARCH."


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 1. The strip becomes a small pill that moves --------------------------
NEW_CARD = r"""  // 92.1.0 - A SMALL STRIP, A LIST OF WHAT LANDED, AND A WIDER SEARCH.
  // The 91.7.10 strip ran the full width and could not be moved, so it sat on
  // whatever was under it. This one is a pill: one short line, a count, and the
  // buttons. A finger can drag it anywhere, and a drag is not a tap, so moving
  // it never opens the list by accident.
  var scBatchCardPos = null;
  function scBatchCardEsc(s){
    return String(s == null ? '' : s).replace(/[&<>]/g, function(ch){
      return ch === '&' ? '&amp;' : (ch === '<' ? '&lt;' : '&gt;');
    });
  }
  function scBatchCardDrag(el){
    var drag = null;
    function pt(ev){ return (ev && ev.touches && ev.touches[0]) || ev || {}; }
    function down(ev){
      if(ev && ev.target && ev.target.closest && ev.target.closest('button')) return;
      var p = pt(ev), r = el.getBoundingClientRect();
      drag = { dx: (p.clientX || 0) - r.left, dy: (p.clientY || 0) - r.top, w: r.width, h: r.height, moved: false };
      el.style.cursor = 'grabbing';
    }
    function move(ev){
      if(!drag) return;
      var p = pt(ev);
      if(!p || p.clientX == null) return;
      var w = drag.w || el.offsetWidth || 200, h = drag.h || el.offsetHeight || 34;
      var x = Math.max(4, Math.min(window.innerWidth - w - 4, p.clientX - drag.dx));
      var y = Math.max(4, Math.min(window.innerHeight - h - 4, p.clientY - drag.dy));
      el.style.left = x + 'px';
      el.style.top = y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      scBatchCardPos = { left: x, top: y };
      drag.moved = true;
      if(ev.cancelable) ev.preventDefault();
    }
    function up(){
      if(!drag) return;
      if(drag.moved) el.__scDraggedAt = Date.now();
      drag = null;
      el.style.cursor = 'grab';
    }
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
"""

ANCHOR_CARD = "  var scBatchCardState = { el: null, timer: null, onRetry: null, onOpen: null };"
out = replace(
    out,
    ANCHOR_CARD,
    NEW_CARD + "  var scBatchCardState = { el: null, timer: null, onRetry: null, onOpen: null, open: false };",
    "strip state",
)

out = replace(
    out,
    """  function scBatchCardPlace(el){
    var gap = 96;""",
    """  function scBatchCardPlace(el){
    // A strip the owner has moved stays where it was put; the player can move
    // under it without the strip jumping back.
    if(scBatchCardPos){
      el.style.left = scBatchCardPos.left + 'px';
      el.style.top = scBatchCardPos.top + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
      return;
    }
    var gap = 96;""",
    "strip place",
)

out = replace(
    out,
    """      card.style.cssText = 'position:fixed;left:10px;right:10px;z-index:300;max-width:340px;margin:0 auto;background:var(--bg-raised);border:1px solid var(--line);border-radius:13px;padding:8px 9px 7px;box-shadow:0 8px 20px rgba(0,0,0,0.5);';""",
    """      scBatchCardPos = null;
      scBatchCardState.open = false;
      card.style.cssText = 'position:fixed;left:10px;z-index:300;width:max-content;max-width:min(300px, calc(100vw - 20px));background:var(--bg-raised);border:1px solid var(--line);border-radius:999px;padding:4px 7px;box-shadow:0 6px 16px rgba(0,0,0,0.45);touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none;';""",
    "strip size",
)

out = replace(
    out,
    """          '<span class="sc-bc-title" style="font-size:12px;font-weight:700;color:var(--ink);line-height:1.2;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Saving songs</span>' +
          '<span class="sc-bc-count" style="font-size:10.5px;color:var(--ink-dim);line-height:1;flex-shrink:0;">0/0</span>' +""",
    """          '<span class="sc-bc-title" style="font-size:11px;font-weight:700;color:var(--ink);line-height:1.2;flex:1;min-width:0;max-width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Saving songs</span>' +
          '<span class="sc-bc-count" style="font-size:10px;color:var(--ink-dim);line-height:1;flex-shrink:0;">0/0</span>' +""",
    "strip title",
)

out = replace(
    out,
    """        '<div style="height:3px;border-radius:2px;background:rgba(255,255,255,0.09);overflow:hidden;margin-top:6px;"><div class="sc-bc-bar" style="height:100%;width:0%;background:var(--coral);transition:width 0.35s ease;"></div></div>';""",
    """        '<div style="height:2px;border-radius:2px;background:rgba(255,255,255,0.09);overflow:hidden;margin-top:4px;"><div class="sc-bc-bar" style="height:100%;width:0%;background:var(--coral);transition:width 0.35s ease;"></div></div>' +
        '<div class="sc-bc-list" style="display:none;max-height:36vh;overflow-y:auto;margin-top:6px;font-size:10px;line-height:1.5;color:var(--ink);text-align:left;white-space:normal;"></div>';""",
    "strip list",
)

out = replace(
    out,
    """      document.body.appendChild(card);
      scBatchCardState.el = card;""",
    """      document.body.appendChild(card);
      scBatchCardState.el = card;
      scBatchCardDrag(card);""",
    "strip drag",
)

# ---- 2. The count and the list of every song ------------------------------
out = replace(
    out,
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
    """      if(c){
        // 92.1.0 - the pill counts what landed, and the list under it names
        // every song the run touched: saved, or not saved with its own reason.
        // The one-word guess of 91.7.11 is gone; the reason is the reason.
        c.textContent = ok + '/' + total;
        c.style.display = total ? '' : 'none';
        c.style.textDecoration = '';
      }
      var _listEl = card.querySelector('.sc-bc-list');
      if(_listEl){
        var _lines = [];
        if(o.okList && o.okList.length){
          _lines.push('<b style="color:var(--ink);">Saved - ' + o.okList.length + '</b>');
          for(var _i1 = 0; _i1 < o.okList.length; _i1++){
            _lines.push('<span style="color:var(--coral);">' + String.fromCharCode(0x2713) + '</span> ' + scBatchCardEsc(o.okList[_i1]));
          }
        }
        if(o.whyList && o.whyList.length){
          _lines.push('<b style="color:var(--ink);">Did not save - ' + o.whyList.length + '</b>');
          for(var _i2 = 0; _i2 < o.whyList.length; _i2++){
            _lines.push('<span style="color:var(--ink-dim);">' + String.fromCharCode(0x2717) + '</span> ' + scBatchCardEsc(o.whyList[_i2]));
          }
        }
        if(fin && _lines.length){
          _listEl.innerHTML = _lines.join('<br>');
          _listEl.style.display = scBatchCardState.open ? '' : 'none';
          if(c){ c.style.textDecoration = 'underline'; c.style.cursor = 'pointer'; }
        } else {
          _listEl.innerHTML = '';
          _listEl.style.display = 'none';
        }
        card.style.borderRadius = (scBatchCardState.open && fin && _lines.length) ? '12px' : '999px';
      }""",
    "strip count",
)

# ---- 3. A tap opens the list; a drag does not -----------------------------
out = replace(
    out,
    """    if(fin && o.whyList && o.whyList.length){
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
    }""",
    """    if(fin && ((o.whyList && o.whyList.length) || (o.okList && o.okList.length))){
      card.onclick = function(ev){
        try{
          if(ev && ev.target && ev.target.closest && ev.target.closest('button')) return;
          // The finger that just moved the pill is not asking for the list.
          if(Date.now() - (card.__scDraggedAt || 0) < 350) return;
          var _l = card.querySelector('.sc-bc-list');
          if(!_l || !_l.innerHTML) return;
          scBatchCardState.open = !scBatchCardState.open;
          _l.style.display = scBatchCardState.open ? '' : 'none';
          card.style.borderRadius = scBatchCardState.open ? '12px' : '999px';
        }catch(_al){}
      };
      card.style.cursor = 'grab';
    } else {
      card.onclick = null;
      card.style.cursor = 'grab';
    }""",
    "strip tap",
)

# ---- 4. The run keeps the songs that DID land -----------------------------
out = replace(
    out,
    """    var whyList = [], whyFirst = '';""",
    """    var whyList = [], whyFirst = '';
    // 92.1.0 - what landed travels too, so the pill can name every song.
    var okList = [];""",
    "okList",
)

out = replace(
    out,
    """        if(good) ok++;""",
    """        if(good){ ok++; okList.push((r && r.trackName) || 'song'); }""",
    "okList push",
)

out = replace(
    out,
    """        why: whyFirst, whyList: whyList,""",
    """        why: whyFirst, whyList: whyList, okList: okList,""",
    "okList pass",
)

# ---- 5. A search that answers with nothing is asked again, wider ----------
out = replace(
    out,
    """    if(!cands || !cands.length){
      // 91.7.3 - ask the catalogue before the song is called a miss. 91.7.4 -""",
    """    if(!cands || !cands.length){
      // 92.1.0 - A SEARCH THAT ANSWERS WITH NOTHING IS NOT A MISS YET. The
      // searches above all carry the album name or the word "audio", so an
      // upload that prints neither was never looked at - four tracks of one
      // album said "no source" while their uploads sat in the same catalogue.
      // The bare title is asked, then the title with the artist. Nothing is
      // trusted for being found: the artist, title and length gates below run
      // on every one of these results exactly as they do on the first search.
      if(title && !window.__scCancelDl){
        try{ cands = await scYtSearch(title, artist, '') || []; }catch(_e5){ cands = []; }
        if((!cands || !cands.length) && artist && !window.__scCancelDl){
          await new Promise(function(r){ setTimeout(r, 500); });
          try{ cands = await scYtSearch(title + ' ' + artist, artist, '') || []; }catch(_e6){ cands = []; }
        }
      }
      // 91.7.3 - ask the catalogue before the song is called a miss. 91.7.4 -""",
    "loose search",
)

# ---- 6. The version, silent, and no notes on either channel ---------------
out = replace(out, "const APP_VERSION = '92.0.0';", "const APP_VERSION = '92.1.0';", "APP_VERSION")

OLD_ENTRY = """    { version: '92.0.0', date: 'December 14, 2026', title: 'Top artists counts people, not spellings', items: [
      'The same artist is one line now: "BK, Arsh Heer" and "BK" are BK, "Sukha", "SUKHA" and "Sukha Prodgk" are Sukha.',
      'The list learns the producer names from the credits already in your library, so a producer tag is not counted as an artist.',
      'Tapping a name shows every song that person is on, not only the ones tagged exactly that way.',
      'Both builds: the full app and the regular app get this in 92.0.0.'
    ] },
"""
NEW_ENTRY = """    { version: '92.1.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] },
    { version: '92.0.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] },
"""
out = replace(out, OLD_ENTRY, NEW_ENTRY, "changelog entry")

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v92.0.0';", "const CACHE_NAME = 'sidecut-shell-v92.1.0';", "sw cache")

if CHECK:
    need = [
        FIRST,
        "var scBatchCardPos = null;",
        "function scBatchCardDrag(el){",
        "card.style.cssText = 'position:fixed;left:10px;z-index:300;width:max-content;",
        '<div class="sc-bc-list"',
        "var okList = [];",
        "why: whyFirst, whyList: whyList, okList: okList,",
        "cands = await scYtSearch(title, artist, '') || [];",
        "cands = await scYtSearch(title + ' ' + artist, artist, '') || [];",
        "const APP_VERSION = '92.1.0';",
        "{ version: '92.1.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }",
        "{ version: '92.0.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v92.1.0" in sw)
    sys.exit(0 if ok else 1)

# ---- 7. A silent release publishes no notes, on either channel ------------
def silent_notes(path):
    """A silent release has no notes, so the bundle carries an empty list.

    The bundler refused an empty notes list because every release used to have
    one. A silent entry is allowed to have none - that is the whole point - and
    its date still travels.
    """
    p = ROOT / path
    if not p.exists():
        return
    t = p.read_text(encoding="utf-8")
    if "e.silent" in t:
        return
    t = t.replace(
        "const { notes, date } = readNotes(html, version);",
        "const { notes, date, silent } = readNotes(html, version);", 1)
    t = t.replace(
        "|| !man.notes.length) problems.push('",
        "|| (!man.notes.length && !silent)) problems.push('", 1)
    t = t.replace(
        "  if (!e) return { notes: [], date: '' };",
        "  if (!e) return { notes: [], date: '' };" + chr(10)
        + "  // 92.1.0 - a silent release publishes no notes: nothing personal has a" + chr(10)
        + "  // way into the bundle." + chr(10)
        + "  if (e.silent) return { notes: [], date: e.date ? String(e.date) : '', silent: true };", 1)
    p.write_text(t, encoding="utf-8")


silent_notes("dev/ota-bundle.mjs")
silent_notes("dev/ota-bundle-play.mjs")

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("92.1.0" + chr(10), encoding="utf-8")
print("patch-921: applied")
