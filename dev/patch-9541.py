#!/usr/bin/env python3
r"""95.4.1 - SideCut Link progress bar moves for the whole transfer.

The owner's report: "the stupid link transfer bar never goes up it doesn't work"

Two causes on the 95.4.0 page:

  * The in-memory pack path (used when the browser has no private disk file)
    updated exportState.compressPct and never told scLinkPackingTick, so the
    Link card sat at 0% for the whole packing stage. The same path generated
    the zip synchronously, so the screen had no chance to draw a frame.
  * A fast WebRTC data channel sends the whole backup in one microtask burst:
    scLinkSendPiece awaits nothing while bufferedAmount stays below 4 MB, so
    the page never painted between chunks. The progress bar stayed at its old
    value and then vanished when the transfer finished. Updating the DOM for
    every 16 KB chunk also rebuilt the Home card thousands of times.

The fix:

  * A yield helper (setTimeout 0 while the page is visible, nothing while
    hidden) lets the browser paint between chunks. The direct send loop uses
    it and updates the bar at most every 80 ms.
  * The in-memory zip stream now reports Link progress and pauses briefly
    every 70 ms so the bar can paint; the OPFS path also keeps its tick.
  * The bar has one scale: packing fills the first 20%, sending fills the
    rest. It never drops back to 0% when sending starts.

Idempotent. `--check` exits 0 only when the page already carries the change.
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

VERSION = "95.4.1"
OLD_VERSION = "95.4.0"


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


# ---------------------------------------------------------------------------
# Version, shell cache, changelog, PATCH_NOTES.md
# ---------------------------------------------------------------------------
out = once(out, "const APP_VERSION = '95.4.0';", "const APP_VERSION = '95.4.1';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.4.0", "sidecut-shell-v95.4.1", "sw cache")

NOTE = r"""  { version: '95.4.1', date: 'December 30, 2026', title: 'SideCut Link shows the progress bar moving for the whole transfer', items: [
      'The SideCut Link progress bar now grows for the whole transfer. It moves while the backup is packed and keeps moving while the backup is sent.',
      'A fast device-to-device transfer now lets the screen draw between chunks, so the bar and percent no longer stay at 0% and jump straight to the finish.',
      'On devices without a private disk file, packing now reports progress instead of leaving the bar at 0% until sending starts.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.4.0'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.4.0'", CH_ANCHOR + NOTE + "  { version: '95.4.0'", 1)

PATCH_NOTE = """## 95.4.1

- The SideCut Link progress bar now grows for the whole transfer. It moves while the backup is packed and keeps moving while the backup is sent.
- A fast device-to-device transfer now lets the screen draw between chunks, so the bar and percent no longer stay at 0% and jump straight to the finish.
- On devices without a private disk file, packing now reports progress instead of leaving the bar at 0% until sending starts.
- This is the page, so it arrives over the air - no new APK is needed.

"""
if "## 95.4.1\n" not in notes:
    if "## 95.4.0\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.4.0\n", PATCH_NOTE + "## 95.4.0\n", 1)

# ---------------------------------------------------------------------------
# Paint helpers and one progress scale for packing + sending
# ---------------------------------------------------------------------------
out = once(out,
    "  function scLinkSleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }",
    "  function scLinkSleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }\n"
    "  // 95.4.1 - let the screen draw a frame during a Link transfer. A fast data\n"
    "  // channel sends the whole backup in one microtask burst, so without this the\n"
    "  // progress bar was never painted before the transfer was already over.\n"
    "  function scLinkCanPaint(){\n"
    "    try{ return !(typeof document !== 'undefined' && document.visibilityState === 'hidden'); }catch(e){ return true; }\n"
    "  }\n"
    "  function scLinkYieldFrame(){\n"
    "    if(!scLinkCanPaint()) return Promise.resolve();\n"
    "    return new Promise(function(r){ setTimeout(r, 0); });\n"
    "  }\n"
    "  // 95.4.1 - packing fills the first fifth of the bar, sending fills the rest,\n"
    "  // so the bar never drops back to 0% when the data starts to move.\n"
    "  var SC_LINK_PACK_SPAN = 0.2;\n"
    "  function scLinkSendBarFrac(frac){\n"
    "    var f = Math.max(0, Math.min(1, Number(frac) || 0));\n"
    "    return SC_LINK_PACK_SPAN + (1 - SC_LINK_PACK_SPAN) * f;\n"
    "  }",
    "scLink paint helpers")

out = once(out,
    "  function scLinkPackingTick(pct){\n"
    "    var p = Math.max(0, Math.min(99, Math.round(Number(pct) || 0)));\n"
    "    scLink.activeRole = 'send';\n"
    "    scLinkSetStatus('send', 'Packing your library… ' + p + '%');\n"
    "    scLinkSetBar('send', p / 100);\n"
    "  }",
    "  function scLinkPackingTick(pct){\n"
    "    var p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));\n"
    "    scLink.activeRole = 'send';\n"
    "    scLinkSetStatus('send', 'Packing your library…');\n"
    "    scLinkSetBar('send', (p / 100) * SC_LINK_PACK_SPAN);\n"
    "  }",
    "scLinkPackingTick scale")

# ---------------------------------------------------------------------------
# Relay send: scaled progress, throttled paint, yield between chunks
# ---------------------------------------------------------------------------
out = once(out,
    "      scLink.total = total; scLink.sent = 0;\n"
    "      scLinkSetStatus('send', 'Direct link blocked — sending over the relay…');",
    "      scLink.total = total; scLink.sent = 0;\n"
    "      scLinkSetStatus('send', 'Direct link blocked — sending over the relay…');\n"
    "      scLinkSetBar('send', SC_LINK_PACK_SPAN);\n"
    "      scLink._tick = 0; scLink._barTick = 0; scLink._paintTick = 0;",
    "relay send start bar")

out = once(out,
    "        scLink.sent = Math.min(total, from + chunk.length);\n"
    "        scLinkSetBar('send', scLink.total ? scLink.sent / scLink.total : 0);\n"
    "        if(Date.now() - (scLink._tick || 0) > 400){\n"
    "          scLink._tick = Date.now();\n"
    "          scLinkSetStatus('send', 'Sending over the relay… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total) + ' (' + Math.round(scLink.total ? scLink.sent / scLink.total * 100 : 0) + '%)');\n"
    "        }",
    "        scLink.sent = Math.min(total, from + chunk.length);\n"
    "        var nowR = Date.now();\n"
    "        if(nowR - (scLink._barTick || 0) > 80){\n"
    "          scLink._barTick = nowR;\n"
    "          scLinkSetBar('send', scLinkSendBarFrac(scLink.total ? scLink.sent / scLink.total : 0));\n"
    "        }\n"
    "        if(nowR - (scLink._tick || 0) > 400){\n"
    "          scLink._tick = nowR;\n"
    "          scLinkSetStatus('send', 'Sending over the relay… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));\n"
    "        }\n"
    "        if(nowR - (scLink._paintTick || 0) > 80){\n"
    "          scLink._paintTick = nowR;\n"
    "          if(typeof scLinkYieldFrame === 'function') await scLinkYieldFrame();\n"
    "        }",
    "relay send progress")

# ---------------------------------------------------------------------------
# Direct send: scaled progress, throttled paint, yield between chunks
# ---------------------------------------------------------------------------
OLD_DIRECT = """      scLink.total = blob.size; scLink.sent = 0;
      dc.send(JSON.stringify({ t: 'begin', size: blob.size, name: 'sidecut-library.zip' }));
      scLinkSetStatus('send', 'Sending… ' + scLinkFmt(0) + ' of ' + scLinkFmt(blob.size));
      var CHUNK = 16384;
      function tickProgress(){
        scLinkSetBar('send', scLink.total ? scLink.sent / scLink.total : 0);
        if(Date.now() - (scLink._tick || 0) > 300){
          scLink._tick = Date.now();
          scLinkSetStatus('send', 'Sending… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total) + ' (' + Math.round(scLink.total ? scLink.sent / scLink.total * 100 : 0) + '%)');
        }
      }
      if(blob.stream){
        var reader = blob.stream().getReader();
        for(;;){
          if(!scLinkIs(gen)) return;
          var step = await reader.read();
          if(step.done) break;
          if(!scLinkIs(gen)) return;
          var val = step.value;
          for(var o = 0; o < val.length; o += CHUNK){
            if(!scLinkIs(gen)) return;
            var piece = val.subarray(o, Math.min(val.length, o + CHUNK));
            await scLinkSendPiece(dc, piece, gen);
            scLink.sent += piece.byteLength;
            tickProgress();
          }
        }
      } else {
        for(var off = 0; off < blob.size; off += CHUNK){
          if(!scLinkIs(gen)) return;
          var buf = new Uint8Array(await blob.slice(off, Math.min(blob.size, off + CHUNK)).arrayBuffer());
          await scLinkSendPiece(dc, buf, gen);
          scLink.sent += buf.byteLength;
          tickProgress();
        }
      }"""
NEW_DIRECT = """      scLink.total = blob.size; scLink.sent = 0;
      dc.send(JSON.stringify({ t: 'begin', size: blob.size, name: 'sidecut-library.zip' }));
      scLinkSetStatus('send', 'Sending… ' + scLinkFmt(0) + ' of ' + scLinkFmt(blob.size));
      scLinkSetBar('send', SC_LINK_PACK_SPAN);
      scLink._tick = 0; scLink._barTick = 0; scLink._paintTick = 0;
      var CHUNK = 16384;
      function tickProgress(force){
        var nowP = Date.now();
        if(!force && nowP - (scLink._barTick || 0) < 80) return;
        scLink._barTick = nowP;
        scLinkSetBar('send', scLinkSendBarFrac(scLink.total ? scLink.sent / scLink.total : 0));
        if(force || nowP - (scLink._tick || 0) > 300){
          scLink._tick = nowP;
          scLinkSetStatus('send', 'Sending… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));
        }
      }
      async function paceSend(){
        if(!scLinkCanPaint()) return;
        var nowY = Date.now();
        if(nowY - (scLink._paintTick || 0) < 80) return;
        scLink._paintTick = nowY;
        await scLinkYieldFrame();
      }
      if(blob.stream){
        var reader = blob.stream().getReader();
        for(;;){
          if(!scLinkIs(gen)) return;
          var step = await reader.read();
          if(step.done) break;
          if(!scLinkIs(gen)) return;
          var val = step.value;
          for(var o = 0; o < val.length; o += CHUNK){
            if(!scLinkIs(gen)) return;
            var piece = val.subarray(o, Math.min(val.length, o + CHUNK));
            await scLinkSendPiece(dc, piece, gen);
            scLink.sent += piece.byteLength;
            tickProgress();
            await paceSend();
          }
        }
      } else {
        for(var off = 0; off < blob.size; off += CHUNK){
          if(!scLinkIs(gen)) return;
          var buf = new Uint8Array(await blob.slice(off, Math.min(blob.size, off + CHUNK)).arrayBuffer());
          await scLinkSendPiece(dc, buf, gen);
          scLink.sent += buf.byteLength;
          tickProgress();
          await paceSend();
        }
      }"""
out = once(out, OLD_DIRECT, NEW_DIRECT, "direct send progress")

# ---------------------------------------------------------------------------
# Reset the paint throttles with the rest of the run
# ---------------------------------------------------------------------------
out = once(out,
    "    scLink.pct = 0; scLink.statusText = ''; scLink.activeRole = ''; scLink.packing = false;",
    "    scLink.pct = 0; scLink.statusText = ''; scLink.activeRole = ''; scLink.packing = false;\n"
    "    scLink._tick = 0; scLink._barTick = 0; scLink._paintTick = 0;",
    "reset paint ticks")

# ---------------------------------------------------------------------------
# Packing: report progress and let the screen paint on the memory path too
# ---------------------------------------------------------------------------
out = once(out,
    "            await scZipStreamToOpfs(zip, opts.opfsTarget, function(written){\n"
    "              var _tot = exportState._compressTotalInput || exportState.totalBytes || 1;\n"
    "              exportState.compressPct = Math.min(99, Math.round((written / _tot) * 100));\n"
    "              if(Date.now() - (exportState._lastCompressTick || 0) > 400){\n"
    "                exportState._lastCompressTick = Date.now();\n"
    "                try{ if(typeof scLinkPackingTick === 'function') scLinkPackingTick(exportState.compressPct); }catch(_ePt){}\n"
    "              }\n"
    "            });",
    "            await scZipStreamToOpfs(zip, opts.opfsTarget, function(written){\n"
    "              var _tot = exportState._compressTotalInput || exportState.totalBytes || 1;\n"
    "              exportState.compressPct = Math.min(99, Math.round((written / _tot) * 100));\n"
    "              var _nowOp = Date.now();\n"
    "              if(opts.linkPack && _nowOp - (exportState._lastLinkPackTick || 0) > 150){\n"
    "                exportState._lastLinkPackTick = _nowOp;\n"
    "                try{ if(typeof scLinkPackingTick === 'function') scLinkPackingTick(exportState.compressPct); }catch(_ePt){}\n"
    "              }\n"
    "              exportState._lastCompressTick = _nowOp;\n"
    "            });",
    "opfs pack tick")

out = once(out,
    "            stream.on('data', (data) => {\n"
    "              // Slice to the exact bytes so we don't keep the stream's shared backing\n"
    "              // buffer alive across chunks.\n"
    "\n"
    "              let chunk = data;\n"
    "              if(data && data.buffer && data.byteLength < data.buffer.byteLength){\n"
    "                chunk = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));\n"
    "              }\n"
    "              parts.push(chunk);\n"
    "              written += chunk.byteLength;\n"
    "              var _tB2 = exportState._compressTotalInput || exportState.totalBytes || (exportState.total || 1);\n"
    "              exportState.compressPct = Math.min(99, Math.round((written / _tB2) * 100));\n"
    "                if(Date.now() - (exportState._lastCompressTick || 0) > 500){ exportState._lastCompressTick = Date.now(); refreshExportNotif(); }\n"
    "            });",
    "            let lastPackPaint = 0;\n"
    "            stream.on('data', (data) => {\n"
    "              // Slice to the exact bytes so we don't keep the stream's shared backing\n"
    "              // buffer alive across chunks.\n"
    "\n"
    "              let chunk = data;\n"
    "              if(data && data.buffer && data.byteLength < data.buffer.byteLength){\n"
    "                chunk = new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));\n"
    "              }\n"
    "              parts.push(chunk);\n"
    "              written += chunk.byteLength;\n"
    "              var _tB2 = exportState._compressTotalInput || exportState.totalBytes || (exportState.total || 1);\n"
    "              exportState.compressPct = Math.min(99, Math.round((written / _tB2) * 100));\n"
    "              var _nowPk = Date.now();\n"
    "              // 95.4.1 - the memory path packs the whole zip in one synchronous stream.\n"
    "              // Tell the Link card where packing is and pause briefly so the bar paints.\n"
    "              if(opts.linkPack && _nowPk - (exportState._lastLinkPackTick || 0) > 150){\n"
    "                exportState._lastLinkPackTick = _nowPk;\n"
    "                try{ if(typeof scLinkPackingTick === 'function') scLinkPackingTick(exportState.compressPct); }catch(_eLpt){}\n"
    "              }\n"
    "              if(_nowPk - (exportState._lastCompressTick || 0) > 500){ exportState._lastCompressTick = _nowPk; refreshExportNotif(); }\n"
    "              try{\n"
    "                if((typeof scLinkCanPaint !== 'function' || scLinkCanPaint()) && _nowPk - lastPackPaint > 70){\n"
    "                  lastPackPaint = _nowPk;\n"
    "                  try{ stream.pause(); }catch(_eSp){}\n"
    "                  setTimeout(function(){ try{ stream.resume(); }catch(_eSr){} }, 0);\n"
    "                }\n"
    "              }catch(_eYld){}\n"
    "            });",
    "memory pack tick and yield")

# ---------------------------------------------------------------------------
# Write or check
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.4.1';" not in out:
        missing.append("version 95.4.1")
    if "function scLinkCanPaint(){" not in out:
        missing.append("scLinkCanPaint")
    if "function scLinkYieldFrame(){" not in out:
        missing.append("scLinkYieldFrame")
    if "function scLinkSendBarFrac(frac){" not in out:
        missing.append("scLinkSendBarFrac")
    if "async function paceSend(){" not in out:
        missing.append("paceSend")
    if "scLinkPackingTick(exportState.compressPct); }catch(_eLpt){}" not in out:
        missing.append("memory pack Link tick")
    if "stream.pause(); }catch(_eSp){}" not in out:
        missing.append("memory pack paint pause")
    if "sidecut-shell-v95.4.1" not in sw:
        missing.append("shell cache")
    if "version: '95.4.1'" not in out:
        missing.append("changelog")
    if "## 95.4.1" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-9541 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9541 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-9541 applied: " + VERSION)
