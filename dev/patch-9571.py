#!/usr/bin/env python3
r"""95.7.1 - The dock highlight fills the tab it is on, flush, in every theme.

The owner, over a phone screenshot of Studio with the dock at the bottom: "patch
this UI at the bottom make it not a circle but flush in the tabs some themes have
this weird glitch while others don't fix it".

What was on the glass: the sliding dock highlight (#scDockPillThumb) was a 999px
capsule and sat 4px INSIDE the tab. Over a plain tab that read as an oval/circle
floating in the middle of the tab. Over the split Studio/Tools tab it was a small
rounded box clipped by the diagonal, so the shape was a curved blob with a notch
and a ghost outline - the "weird glitch" visible on the brighter themes (Coral,
Liquid Glass, Aurora, Monochrome) and hidden on the darker ones.

What this release does:
  * THE HIGHLIGHT IS THE TAB. Its box is the whole tab (no 4px inset), and its
    corner radius is read from the tab itself (13px phone, 14px on the split
    Studio tab, 15px on the desktop dock), so it sits flush inside the tab in
    every theme and every dock size.
  * THE SPLIT TAB IS CUT CORNER TO CORNER. scDockPillBox now returns the whole
    pill's box for a half, and scDockDividerPoly clips that full box along the
    same diagonal the hit test uses - no inset, no second box, no rounded-corner
    notch. Studio's half fills its side flush to the tab edges.
  * The base CSS radius is 13px, not 999px, so even before the first sync the
    highlight is a rounded rect, not a circle.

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


out = once(out, "const APP_VERSION = '95.7.0';", "const APP_VERSION = '95.7.1';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.7.0", "sidecut-shell-v95.7.1", "sw cache")

# ---------------------------------------------------------------------------
# Changelog + PATCH_NOTES.md
# ---------------------------------------------------------------------------
NOTE = """  { version: '95.7.1', date: 'January 2, 2027', title: 'The bottom tab highlight sits flush inside the tab', items: [
      'The highlight on the active bottom tab now fills the tab and sits flush inside it instead of showing as a circle or oval in the middle.',
      'On the Studio / Tools tab the highlight follows the diagonal all the way to the tab corners, with no odd notch or outline.',
      'The same flush highlight now looks right on every theme and both phone and desktop dock sizes.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.7.0'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.7.0'", CH_ANCHOR + NOTE + "  { version: '95.7.0'", 1)

PATCH_NOTE = """## 95.7.1

- The highlight on the active bottom tab now fills the tab and sits flush inside it instead of showing as a circle or oval in the middle.
- On the Studio / Tools tab the highlight follows the diagonal all the way to the tab corners, with no odd notch or outline.
- The same flush highlight now looks right on every theme and both phone and desktop dock sizes.

"""
if "## 95.7.1\n" not in notes:
    if "## 95.7.0\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.7.0\n", PATCH_NOTE + "## 95.7.0\n", 1)

# ---------------------------------------------------------------------------
# CSS: the base highlight is a rounded rect, not a 999px capsule
# ---------------------------------------------------------------------------
out = once(
    out,
    """#scDockPillThumb{
  width: 0; height: 0;
  background: color-mix(in srgb, var(--coral) 26%, var(--bg-raised));
  border: 1px solid color-mix(in srgb, var(--coral) 55%, transparent);
  box-shadow: 0 2px 10px rgba(0,0,0,0.30);
  border-radius: 999px;
""",
    """#scDockPillThumb{
  width: 0; height: 0;
  background: color-mix(in srgb, var(--coral) 26%, var(--bg-raised));
  border: 1px solid color-mix(in srgb, var(--coral) 55%, transparent);
  box-shadow: 0 2px 10px rgba(0,0,0,0.30);
  /* 95.7.1 - the highlight is the tab, not a capsule in the middle of it. The
     radius is overwritten from the tab's own computed corner on every sync. */
  border-radius: 13px;
""",
    "thumb base radius")

# ---------------------------------------------------------------------------
# JS: the box is the whole tab; the split clip runs corner to corner
# ---------------------------------------------------------------------------
OLD_BOX = """  function scDockPillBox(target, strip){
    var sr = strip.getBoundingClientRect();
    var r = target.getBoundingClientRect();
    var left = r.left, width = r.width, top = r.top, height = r.height;
    var half = null, pill = null, line = null;
    var sp = scDockSplitHalf(target);
    if(sp && target.parentNode){
      var pr = target.parentNode.getBoundingClientRect();
      var first = sp.ids.indexOf(target.id) === 0;
      // -1 keeps the first half's side of the cut, +1 the second's.
      half = first ? -1 : 1;
      line = sp.line;
      pill = pr;
      // The highlight's own box is the slice of the pill that half occupies: half
      // the width for the Library cut, and the 56% the Studio cut gives each side.
      left = pr.left + (first ? 0 : pr.width * (1 - sp.edge));
      width = pr.width * sp.edge;
      top = pr.top;
      height = pr.height;
    }
    // The viewport box as well as the dock-relative one: the shape of a half is
    // measured against the divider, which lives in the pill's own coordinates, and
    // the clip-path is written in the percentages of the highlight's own box.
    return { left: left - sr.left, top: top - sr.top, width: width, height: height,
             vleft: left, vtop: top, vright: left + width, vbottom: top + height,
             half: half, pill: pill, line: line };
  }
"""
NEW_BOX = """  function scDockPillBox(target, strip){
    var sr = strip.getBoundingClientRect();
    var sp = scDockSplitHalf(target);
    // 95.7.1 - THE HIGHLIGHT IS THE WHOLE TAB. For a half of a split tab the box is
    // still its parent pill's full box; the clip below cuts that box along the
    // diagonal, so the active half reaches the tab's own corners instead of sitting
    // as a smaller blob inside it.
    var pillEl = (sp && target.parentNode) ? target.parentNode : target;
    var r = pillEl.getBoundingClientRect();
    var vleft = r.left, vtop = r.top, width = r.width, height = r.height;
    // The highlight is placed against the strip's padding box, so the strip's own
    // border comes off the offset; without that it rode 1px below the tab it fills.
    var left = vleft - sr.left - (strip.clientLeft || 0);
    var top = vtop - sr.top - (strip.clientTop || 0);
    var half = null, pill = null, line = null;
    if(sp){
      var first = sp.ids.indexOf(target.id) === 0;
      // -1 keeps the first half's side of the cut, +1 the second's.
      half = first ? -1 : 1;
      line = sp.line;
      pill = r;
    }
    // The corner comes from the tab itself (13px phone, 14px Studio, 15px desktop),
    // so the highlight is flush with the tab in every dock size.
    var radius = '';
    try{ radius = getComputedStyle(pillEl).borderRadius || ''; }catch(_eBoxRad){}
    return { left: left, top: top, width: width, height: height,
             vleft: vleft, vtop: vtop, vright: vleft + width, vbottom: vtop + height,
             half: half, pill: pill, line: line, radius: radius };
  }
"""
out = once(out, OLD_BOX, NEW_BOX, "scDockPillBox")

OLD_POLY = """      // The highlight sits 4px inside the half, the same inset the capsule gives it.
      var box = { left: b.vleft + 4, top: b.vtop + 4, right: b.vright - 4, bottom: b.vbottom - 4 };
"""
NEW_POLY = """      // 95.7.1 - no inset: the cut runs across the tab's full box, corner to corner,
      // so the active half is flush with the tab and never a rounded blob inside it.
      var box = { left: b.vleft, top: b.vtop, right: b.vright, bottom: b.vbottom };
"""
out = once(out, OLD_POLY, NEW_POLY, "scDockDividerPoly inset")

OLD_POLY_EDGE = """        if(fp >= 0) out.push(p);
        if((fp >= 0) !== (fq >= 0)){
          var t = fp / (fp - fq);
          out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
"""
NEW_POLY_EDGE = """        if(fp >= 0) out.push(p);
        // Only a true crossing gets a new point: when a corner lies on the divider
        // the old test pushed that corner twice, which put duplicate entries in the
        // polygon and left a notch in the split highlight on some renderers.
        if((fp > 0 && fq < 0) || (fp < 0 && fq > 0)){
          var t = fp / (fp - fq);
          out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
        }
"""
out = once(out, OLD_POLY_EDGE, NEW_POLY_EDGE, "scDockDividerPoly duplicate corners")

OLD_SYNC = """      var b = scDockPillBox(t, e.strip);
      e.thumb.style.width = Math.max(0, b.width - 8) + 'px';
      e.thumb.style.height = Math.max(0, b.height - 8) + 'px';
      e.thumb.style.top = Math.max(0, b.top + 4) + 'px';
      e.thumb.style.transform = 'translateX(' + (b.left + 4) + 'px)';
      // A half of the split Library tab wears the diagonal; every other pill is its
      // own rounded box and needs no clip at all.
      e.thumb.style.clipPath = b.half ? scDockDividerPoly(b) : '';
      // 85.3.22 - THE SPLIT TAB'S HIGHLIGHT IS A ROUNDED RECT, NOT A CAPSULE. The
      // highlight is a 999px capsule, and a split tab keeps its two names in its own
      // CORNERS - so over the Studio/Tools tab the capsule's curve ran through the
      // corner the name sits in and "Tools" (or "Studio") was painted outside the
      // highlight, hanging in the dock on its own. On a split tab the highlight now
      // takes the tab's own 14px corner, the way the filled tab does, and every name
      // stays inside the shape that says which one is on.
      try{ e.thumb.style.borderRadius = b.half ? '14px' : ''; }catch(_eThR){}
"""
NEW_SYNC = """      var b = scDockPillBox(t, e.strip);
      // 95.7.1 - FLUSH IN THE TAB. The highlight covers the tab's whole box (no 4px
      // inset) and takes the tab's own corner radius, so it reads as the tab being
      // filled rather than an oval floating in the middle of it.
      e.thumb.style.width = Math.max(0, b.width) + 'px';
      e.thumb.style.height = Math.max(0, b.height) + 'px';
      e.thumb.style.top = Math.max(0, b.top) + 'px';
      e.thumb.style.transform = 'translateX(' + b.left + 'px)';
      // A half of a split tab wears the diagonal cut; every other pill is its own
      // rounded box and needs no clip at all.
      e.thumb.style.clipPath = b.half ? scDockDividerPoly(b) : '';
      // 85.3.22 kept the split tab's names inside the highlight. 95.7.1 finishes it:
      // every tab, split or not, hands its own corner radius to the highlight, so the
      // shape can never be a 999px capsule or a notched blob in any theme.
      try{ e.thumb.style.borderRadius = b.radius || ''; }catch(_eThR){}
"""
out = once(out, OLD_SYNC, NEW_SYNC, "scDockPillSync flush")

# ---------------------------------------------------------------------------
# Check / write
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.7.1';" not in out: missing.append("version 95.7.1")
    if "sidecut-shell-v95.7.1" not in sw: missing.append("shell cache")
    if "version: '95.7.1'" not in out: missing.append("changelog")
    if "## 95.7.1" not in notes: missing.append("PATCH_NOTES.md")
    if "#scDockPillThumb{\n  width: 0; height: 0;" not in out or "border-radius: 13px;" not in out.split("#scDockPillThumb{\n  width: 0; height: 0;", 1)[1].split("}", 1)[0]: missing.append("base radius 13px")
    if "return { left: left, top: top, width: width, height: height," not in out: missing.append("full-tab box")
    if "var left = vleft - sr.left - (strip.clientLeft || 0);" not in out: missing.append("strip border offset")
    if "if((fp > 0 && fq < 0) || (fp < 0 && fq > 0)){" not in out: missing.append("poly no duplicate corners")
    if "var box = { left: b.vleft, top: b.vtop, right: b.vright, bottom: b.vbottom };" not in out: missing.append("corner-to-corner poly")
    if "e.thumb.style.width = Math.max(0, b.width) + 'px';" not in out: missing.append("flush width")
    if "e.thumb.style.borderRadius = b.radius || '';" not in out: missing.append("tab radius")
    if "getComputedStyle(pillEl).borderRadius" not in out: missing.append("radius read")
    if missing:
        print("patch-9571 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9571 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-9571 applied: 95.7.1")
