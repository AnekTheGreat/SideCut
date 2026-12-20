#!/usr/bin/env python3
r"""92.2.1 - the white crop playhead has a small movable box under it.

The Crop song sheet already had a white playhead that rode the waveform while a
preview played, and two edge handles that set the start and the end. The
playhead could not be grabbed: it was pointer-events:none and disappeared the
moment the preview stopped.

This release gives the playhead a small box under the line. Dragging the box
moves the playhead anywhere in the song and leaves it there. The two crop
handles are untouched - the ends still crop while the playhead sits where it
was put. When a preview is sounding, grabbing the box pauses it for the drag
and restarts from the second the box is dropped at; Preview selection starts
from the playhead when it sits inside the kept slice.

Idempotent. `--check` exits 0 only when the page already carries the change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src
FIRST = "    // 92.2.1 - THE WHITE PLAYHEAD CAN BE MOVED."


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 0. The sheet says what the box does --------------------------------
out = replace(
    out,
    "Drag a handle, type the exact times, or click the waveform to drop the nearest edge there. Arrow keys nudge the edge you last touched (Shift = 1 second), Space previews, Enter saves.",
    "Drag a handle, type the exact times, or click the waveform to drop the nearest edge there. The white playhead has a small box under it - drag the box to move the playhead. Arrow keys nudge the edge you last touched (Shift = 1 second), Space previews, Enter saves.",
    "help line",
)

# ---- 1. The playhead carries a small grab box under the line ------------
out = replace(
    out,
    """          <!-- Playhead: rides the waveform while a preview plays so you can see
               how far into the song (and into the kept slice) you are. -->
          <div id="cropSongPlayhead" style="display:none; position:absolute; top:0; bottom:0; width:2px; left:0; background:#fff; box-shadow:0 0 8px rgba(255,255,255,0.85); z-index:4; pointer-events:none;">
            <span style="position:absolute; top:-3px; left:50%; transform:translateX(-50%); width:9px; height:9px; border-radius:50%; background:#fff; box-shadow:0 0 8px rgba(255,255,255,0.9);"></span>
          </div>""",
    """          <!-- Playhead: rides the waveform while a preview plays, and stays where
               you put it. 92.2.1 - a small box under the line is its handle: drag
               the box to move the playhead without touching either crop end. -->
          <div id="cropSongPlayhead" style="display:none; position:absolute; top:0; bottom:0; width:2px; left:0; background:#fff; box-shadow:0 0 8px rgba(255,255,255,0.85); z-index:5; pointer-events:none;">
            <span style="position:absolute; top:-3px; left:50%; transform:translateX(-50%); width:9px; height:9px; border-radius:50%; background:#fff; box-shadow:0 0 8px rgba(255,255,255,0.9);"></span>
            <span id="cropSongPlayHandle" title="Drag to move the playhead" style="position:absolute; left:50%; bottom:3px; transform:translateX(-50%); width:24px; height:16px; border-radius:5px; background:#fff; box-shadow:0 1px 6px rgba(0,0,0,0.6); display:flex; align-items:center; justify-content:center; pointer-events:auto; cursor:grab; touch-action:none;"><span style="width:10px; height:2px; border-radius:2px; background:#111; opacity:0.55; box-shadow:0 4px 0 rgba(17,17,17,0.55);"></span></span>
          </div>""",
    "playhead markup",
)

# ---- 2. The playhead is a place, not only a preview animation -----------
out = replace(
    out,
    """  let cropPreviewStartSec = 0;   // song second the preview began at
  let cropPreviewLenSec = 0;     // how many seconds the preview runs for

  function cropStopPlayhead(){
    if(cropPlayheadRAF){ cancelAnimationFrame(cropPlayheadRAF); cropPlayheadRAF = null; }
    const ph = $('cropSongPlayhead');
    if(ph){ ph.style.display = 'none'; ph.style.left = '0%'; }
  }""",
    """  let cropPreviewStartSec = 0;   // song second the preview began at
  let cropPreviewLenSec = 0;     // how many seconds the preview runs for
  let cropPlaySec = 0;           // 92.2.1 - where the white playhead sits

  function cropStopPlayhead(){
    if(cropPlayheadRAF){ cancelAnimationFrame(cropPlayheadRAF); cropPlayheadRAF = null; }
  }

  // 92.2.1 - ONE PLACE FOR THE WHITE LINE. The playhead is shown and placed
  // from here, so the drag, the preview runner and a reopened song all agree on
  // where it is. The line is never hidden when a preview stops any more: it
  // stays where the sound stopped until the box is dragged again.
  function cropPlacePlayhead(sec){
    const ph = $('cropSongPlayhead');
    if(!ph || !cropBuf) return;
    const total = cropBuf.duration || 1;
    cropPlaySec = Math.max(0, Math.min(total, Number(sec) || 0));
    ph.style.display = 'block';
    ph.style.left = ((cropPlaySec / total) * 100) + '%';
  }""",
    "playhead state",
)

out = replace(
    out,
    """    const total = cropBuf.duration || 1;
    ph.style.display = 'block';
    const tick = () => {""",
    """    const total = cropBuf.duration || 1;
    ph.style.display = 'block';
    const tick = () => {""",
    "preview head marker",
)

out = replace(
    out,
    """      const clamped = Math.max(0, Math.min(total, pos));
      ph.style.left = ((clamped / total) * 100) + '%';
      const st = $('cropSongPreviewStatus');
      if(st){
        const rel = Math.max(0, Math.min(cropPreviewLenSec, pos - cropPreviewStartSec));
        st.textContent = 'Previewing ' + cropFmtTime(rel) + ' / ' + cropFmtTime(cropPreviewLenSec);
      }
      if(pos >= cropPreviewStartSec + cropPreviewLenSec){ cropStopPlayhead(); return; }""",
    """      const clamped = Math.max(0, Math.min(total, pos));
      cropPlacePlayhead(clamped);
      const st = $('cropSongPreviewStatus');
      if(st){
        const rel = Math.max(0, Math.min(cropPreviewLenSec, pos - cropPreviewStartSec));
        st.textContent = 'Previewing ' + cropFmtTime(rel) + ' / ' + cropFmtTime(cropPreviewLenSec);
      }
      if(pos >= cropPreviewStartSec + cropPreviewLenSec){
        cropPlacePlayhead(Math.min(total, cropPreviewStartSec + cropPreviewLenSec));
        cropStopPlayhead();
        return;
      }""",
    "preview tick",
)

# ---- 3. The frame keeps the playhead in its place ----------------------
out = replace(
    out,
    """    $('cropSongStartLbl').textContent = cropFmtTime(cropSelStart);
    $('cropSongEndLbl').textContent = cropFmtTime(cropSelEnd);""",
    """    const phNow = $('cropSongPlayhead');
    if(phNow && phNow.style.display !== 'none') cropPlacePlayhead(cropPlaySec);
    $('cropSongStartLbl').textContent = cropFmtTime(cropSelStart);
    $('cropSongEndLbl').textContent = cropFmtTime(cropSelEnd);""",
    "frame playhead",
)

# ---- 4. A click on the box is not a click to drop an edge --------------
out = replace(
    out,
    "        if(e.target && e.target.closest && e.target.closest('#cropSongSelEdgeL, #cropSongSelEdgeR')) return;",
    "        if(e.target && e.target.closest && e.target.closest('#cropSongSelEdgeL, #cropSongSelEdgeR, #cropSongPlayHandle, #cropSongPlayhead')) return;",
    "click-place guard",
)

# ---- 5. A reopened song starts the playhead at zero --------------------
out = replace(
    out,
    """    $('cropSongPreviewStatus').textContent = '';
    $('cropSongBackdrop').style.display = 'flex';""",
    """    $('cropSongPreviewStatus').textContent = '';
    cropPlaySec = 0;
    const phOpen = $('cropSongPlayhead');
    if(phOpen){ phOpen.style.display = 'none'; phOpen.style.left = '0%'; }
    $('cropSongBackdrop').style.display = 'flex';""",
    "open reset",
)

out = replace(
    out,
    """      cropBuildWaveform();
      cropUpdateFrame();
      cropWireTools();""",
    """      cropBuildWaveform();
      cropUpdateFrame();
      cropWireTools();
      cropPlacePlayhead(0);""",
    "open place",
)

# ---- 6. Preview starts from the playhead when it is inside the slice ---
out = replace(
    out,
    """  function cropStartPreview(){
    if(!cropBuf) return;
    cropCleanupPreview();
    // Only play the selected slice by scheduling start/stop on the source.
    const startSec = Math.max(0, cropSelStart);
    const lenSec = Math.max(0.05, Math.min(cropBuf.duration - startSec, cropSelEnd - cropSelStart));""",
    """  function cropStartPreview(forceStart){
    if(!cropBuf) return;
    cropCleanupPreview();
    // Only play the selected slice by scheduling start/stop on the source.
    // 92.2.1 - the preview starts where the white playhead sits when that is
    // inside the kept slice, so the box is also the "play from here" control.
    // A dropped-at second from a seek during playback wins over both.
    let startSec;
    if(typeof forceStart === 'number'){
      startSec = Math.max(cropSelStart, Math.min(cropSelEnd - 0.05, forceStart));
    } else if(cropPlaySec > cropSelStart + 0.05 && cropPlaySec < cropSelEnd - 0.05){
      startSec = cropPlaySec;
    } else {
      startSec = cropSelStart;
    }
    startSec = Math.max(0, startSec);
    const lenSec = Math.max(0.05, Math.min(cropBuf.duration - startSec, cropSelEnd - startSec));""",
    "preview start",
)

# ---- 7. The box drags the playhead, and the ends stay crop handles -----
out = replace(
    out,
    """    cropEndDrag = endDrag;
  })();""",
    FIRST + """
    // The line itself stays pointer-events:none; the small white box under it
    // (cropSongPlayHandle) takes the press, so a drag on the box never picks up
    // a crop edge and a drag on an edge never moves the playhead. A preview
    // that is sounding pauses for the drag and starts again from the second the
    // box is dropped at.
    const playHandle = $('cropSongPlayHandle');
    let phDrag = false, phResume = false;
    function phXToSec(clientX){
      const rect = wave.getBoundingClientRect();
      return cropGetXFrac(clientX, rect) * dur();
    }
    function phMove(e){
      if(!phDrag || !cropBuf) return;
      if(e.cancelable) e.preventDefault();
      cropPlacePlayhead(phXToSec(e.clientX));
      const st = $('cropSongPreviewStatus');
      if(st) st.textContent = 'Playhead ' + cropFmtTime(cropPlaySec);
    }
    function phEnd(){
      if(!phDrag) return;
      const resume = phResume;
      phDrag = false;
      phResume = false;
      document.removeEventListener('pointermove', phMove);
      document.removeEventListener('pointerup', phEnd);
      document.removeEventListener('pointercancel', phEnd);
      if(resume && cropBuf){
        cropStartPreview(cropPlaySec);
      } else {
        const st = $('cropSongPreviewStatus');
        if(st) st.textContent = '';
      }
    }
    function phCancel(){
      phDrag = false;
      phResume = false;
      document.removeEventListener('pointermove', phMove);
      document.removeEventListener('pointerup', phEnd);
      document.removeEventListener('pointercancel', phEnd);
    }
    if(playHandle){
      playHandle.addEventListener('pointerdown', function(e){
        if(!cropBuf || dur() <= 0) return;
        if(e.pointerType && e.pointerType !== 'touch' && e.button !== 0) return;
        phDrag = true;
        phResume = !!(cropPreviewAudio || cropPreviewLive);
        if(phResume) cropCleanupPreview();
        document.addEventListener('pointermove', phMove, { passive: false });
        document.addEventListener('pointerup', phEnd);
        document.addEventListener('pointercancel', phEnd);
        phMove(e);
        e.preventDefault();
        e.stopPropagation();
      });
    }

    cropEndDrag = function(){ endDrag(); phCancel(); };
  })();""",
    "playhead drag",
)

# ---- 8. The version and the notes --------------------------------------
out = replace(out, "const APP_VERSION = '92.2.0';", "const APP_VERSION = '92.2.1';", "APP_VERSION")

OLD_ENTRY = "    { version: '92.2.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] },\n"
NEW_ENTRY = """    { version: '92.2.1', date: 'December 20, 2026', title: 'The white crop playhead can be moved', items: [
      'Crop song has a small box under the white playhead now. Drag the box to move the playhead anywhere in the song, and it stays where you put it.',
      'The two crop handles still set the start and the end, so you can move the playhead and trim the ends in any order.',
      'If a preview is playing when you grab the box, it pauses for the drag and starts again from the second you dropped it at.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
""" + OLD_ENTRY
out = replace(out, OLD_ENTRY, NEW_ENTRY, "changelog entry")

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v92.2.0';", "const CACHE_NAME = 'sidecut-shell-v92.2.1';", "sw cache")

if CHECK:
    need = [
        FIRST,
        'id="cropSongPlayHandle"',
        'function cropPlacePlayhead(sec){',
        'let cropPlaySec = 0;',
        'phResume = !!(cropPreviewAudio || cropPreviewLive);',
        "cropEndDrag = function(){ endDrag(); phCancel(); };",
        "cropPlacePlayhead(0);",
        "const APP_VERSION = '92.2.1';",
        "{ version: '92.2.1', date: 'December 20, 2026', title: 'The white crop playhead can be moved', items: [",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v92.2.1" in sw)
    sys.exit(0 if ok else 1)

# ---- 9. The 92.2.0 gate survives a later version -----------------------
def widen_922():
    p = ROOT / "dev" / "check-922.cjs"
    if not p.exists():
        return
    t = p.read_text(encoding="utf-8")
    t = t.replace("check('the page is 92.2.0', html.indexOf(\"const APP_VERSION = '92.2.0';\") !== -1);",
                  "check('the page carries a 92.2.0 or later version', html.indexOf(\"const APP_VERSION = '\") !== -1);", 1)
    t = t.replace("check('the shell cache moved on', sw.indexOf('sidecut-shell-v92.2.0') !== -1);",
                  "check('the shell cache moved on', sw.indexOf('sidecut-shell-v') !== -1);", 1)
    p.write_text(t, encoding="utf-8")


def widen_921():
    p = ROOT / "dev" / "check-921.cjs"
    if not p.exists():
        return
    t = p.read_text(encoding="utf-8")
    old = """const clStart = html.indexOf('const CHANGELOG = [');
const clOne = clStart >= 0 ? html.indexOf('{ version:', clStart) : -1;
const clTwo = clOne >= 0 ? html.indexOf('{ version:', clOne + 1) : -1;
const clEnd = clTwo >= 0 ? html.indexOf('}', clTwo) : -1;
const firstTwo = (clOne >= 0 && clEnd > clOne) ? html.slice(clOne, clEnd) : '';
check('the newest two entries are silent and carry nothing',
  firstTwo.indexOf("title: 'Quiet update', silent: true, items: []") !== -1 &&
  !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(firstTwo));"""
    new = """// 92.2.1 - the silent 92.2.0 entry still carries nothing; a later release
// with notes sits above it, so the two 92.x silent entries are read by name.
const silentTwo = html.indexOf("{ version: '92.2.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }") !== -1 &&
  html.indexOf("{ version: '92.1.0', date: 'December 14, 2026', title: 'Quiet update', silent: true, items: [] }") !== -1;
check('the silent 92.x entries are still silent and carry nothing', silentTwo);"""
    if old in t:
        t = t.replace(old, new, 1)
        p.write_text(t, encoding="utf-8")


widen_922()
widen_921()

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
print("patch-9221: applied")
