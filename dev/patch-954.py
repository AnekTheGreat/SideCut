#!/usr/bin/env python3
r"""95.4.0 - SideCut Link stops crashing mid-transfer, shows a progress bar in the
Link tab and on Home, keeps running when Settings is closed, and Settings tabs scroll
with a mouse on a computer.

The owner's report: "WHY THE FUCK DID MY SODECUT CRASH WHILE TRANSFERRIGN AND WHEE IS
THE PROVRRSS BAR IT SHOUKD APPRAR IN THE LINK SECTION AND IN HOME AND I SHOULD BE ABLE
TO CLOSE OHT THE LINK SECTION AND BE FINE WITH THE TRANSFER STILL RUNNING AND WHERE IS
THE HORIZONTALS SCROLLING FOR PC ITS IMPOSSIBLE TO NAVAGATE SETTINGS FIX THAT".

  * The sender no longer builds the whole zip inside the page's memory: JSZip's
    chunk stream is written straight to a private OPFS file on disk, one chunk at
    a time (pause/resume backpressure), when the browser has one. The receiver
    writes incoming chunks straight to its own OPFS file and imports that File
    through the existing reader. Both fall back to the old in-memory path when
    OPFS is not there.
  * A dedicated progress panel (#linkProgressCard) sits at the top of the Link
    tab, with title, percent, status, a 10px bar and a note that closing Settings
    is safe. The same card is mirrored on Home through buildHomeLinkCard() and
    renderHomeExportPopup(). scLinkRefreshUI() is the one place that paints both.
  * A running transfer takes the app's job hold (scRunJobStart / scRunJobNote /
    scRunJobEnd), so the phone keeps it alive while Settings is closed or the app
    is behind another screen.
  * On a computer the Settings tab strip now has a real thin scrollbar, scrolls
    sideways with the wheel, pans with click-drag, and moves with Left/Right when
    focused (scSettingsStripWire).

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

VERSION = "95.4.0"
OLD_VERSION = "95.3.0"


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


# ---------------------------------------------------------------------------
# Version, shell cache, changelog, PATCH_NOTES.md
# ---------------------------------------------------------------------------
out = once(out, "const APP_VERSION = '95.3.0';", "const APP_VERSION = '95.4.0';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.3.0", "sidecut-shell-v95.4.0", "sw cache")

NOTE = r"""  { version: '95.4.0', date: 'December 29, 2026', title: 'SideCut Link no longer crashes, shows its progress in Link and Home, and Settings tabs scroll on a computer', items: [
      'SideCut Link no longer runs out of memory in the middle of a transfer. On a phone that can keep files on disk, the backup is packed and saved to a private file one piece at a time instead of all at once inside the app, so a big library does not close the app.',
      'A SideCut Link transfer now has a progress card at the top of Settings > Link and on Home. It shows the percent, the status, and a full-width bar that grows as the transfer moves.',
      'You can close Settings while a transfer runs. The transfer keeps going, and the same progress card stays on Home until it finishes.',
      'Settings tabs now scroll sideways with a mouse on a computer. The tab row has a visible scrollbar, the wheel scrolls it, click-drag pans it, and the Left and Right keys move it when the row has focus.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.3.0'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.3.0'", CH_ANCHOR + NOTE + "  { version: '95.3.0'", 1)

PATCH_NOTE = """## 95.4.0

- SideCut Link no longer runs out of memory in the middle of a transfer. On a phone that can keep files on disk, the backup is packed and saved to a private file one piece at a time instead of all at once inside the app, so a big library does not close the app.
- A SideCut Link transfer now has a progress card at the top of Settings > Link and on Home. It shows the percent, the status, and a full-width bar that grows as the transfer moves.
- You can close Settings while a transfer runs. The transfer keeps going, and the same progress card stays on Home until it finishes.
- Settings tabs now scroll sideways with a mouse on a computer. The tab row has a visible scrollbar, the wheel scrolls it, click-drag pans it, and the Left and Right keys move it when the row has focus.
- This is the page, so it arrives over the air - no new APK is needed.

"""
if "## 95.4.0" not in notes:
    if "## 95.3.0\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.3.0\n", PATCH_NOTE + "## 95.3.0\n", 1)

# ---------------------------------------------------------------------------
# CSS: Settings strip mouse scrolling + Link progress panel
# ---------------------------------------------------------------------------
out = once(out,
    "#settingsTabStrip::-webkit-scrollbar {\n  height: 6px;\n}",
    "#settingsTabStrip::-webkit-scrollbar {\n  height: 10px;\n}",
    "strip webkit scrollbar height")
out = once(out,
    "  -webkit-overflow-scrolling: touch;\n  scrollbar-width: none;\n  overflow-x: auto !important;",
    "  -webkit-overflow-scrolling: touch;\n  /* 95.4 - a real scrollbar on a computer: the old `none` hid the only horizontal\n     handle a mouse had, and a finger was the only way the row could move. */\n  scrollbar-width: thin;\n  scrollbar-color: color-mix(in srgb, var(--coral) 45%, transparent) transparent;\n  cursor: grab;\n  overflow-x: auto !important;",
    "strip scrollbar-width")

STRIP_DRAG_CSS = r"""/* 95.4 - the settings strip pans with a mouse: click-drag, the wheel, the scrollbar. */
#settingsTabStrip{ outline: none; }
#settingsTabStrip:focus-visible{ box-shadow: inset 0 0 0 2px var(--coral); border-radius: 8px; }
#settingsTabStrip.sc-dragging{ cursor: grabbing; scroll-behavior: auto; user-select: none; -webkit-user-select: none; }
#settingsTabStrip.sc-dragging > .tab{ pointer-events: none; }

"""
out = once(out, "/* ─── Settings pane scrollbar ─── */", STRIP_DRAG_CSS + "/* ─── Settings pane scrollbar ─── */", "strip drag CSS")

out = once(out,
    ".sc-link-track{ height:4px; border-radius:4px; background:rgba(255,255,255,0.08); overflow:hidden; margin-top:6px; }\n.sc-link-fill{ height:100%; width:0%; background:var(--coral); transition:width .2s; }",
    ".sc-link-track{ height:10px; border-radius:999px; background:rgba(255,255,255,0.08); overflow:hidden; margin-top:8px; }\n.sc-link-fill{ height:100%; width:0%; border-radius:999px; background:var(--coral); transition:width .2s; }\n/* 95.4 - one clear progress panel at the top of the Link tab. */\n.sc-link-progress{\n  border:1px solid color-mix(in srgb, var(--coral) 45%, var(--line));\n  border-radius:14px; padding:13px 14px; margin-bottom:14px;\n  background:rgba(255,255,255,0.03);\n}\n.sc-link-progress-head{ display:flex; align-items:baseline; justify-content:space-between; gap:10px; }\n.sc-link-progress-title{ font-size:13.5px; font-weight:700; }\n.sc-link-progress-pct{ font-size:14px; font-weight:800; color:var(--coral); flex-shrink:0; font-variant-numeric:tabular-nums; }\n.sc-link-progress-text{ font-size:12px; color:var(--ink-dim); line-height:1.45; margin-top:4px; min-height:16px; }\n.sc-link-progress-track{ height:10px; border-radius:999px; background:rgba(255,255,255,0.09); overflow:hidden; margin-top:8px; }\n.sc-link-progress-fill{ height:100%; width:0%; border-radius:999px; background:var(--coral); transition:width .25s; }\n.sc-link-progress-note{ font-size:10.5px; color:var(--ink-dim); line-height:1.45; margin-top:8px; }",
    "link progress CSS")

# ---------------------------------------------------------------------------
# Markup: #linkProgressCard at the top of the Link pane
# ---------------------------------------------------------------------------
LINK_INTRO = '        <div style="font-size:12px; color:var(--ink-dim); line-height:1.5;">Move all of your data from one device to another. Your songs, covers, playlists, albums, tags, stats and settings travel together. Keep both devices online.</div>\n      </div>\n'
if 'id="linkProgressCard"' not in out:
    if LINK_INTRO not in out:
        raise SystemExit("ANCHOR MISSING: Link intro")
    PROGRESS_CARD = '''      <!-- 95.4 - one progress panel for a running Link transfer, always at the top. -->
      <div id="linkProgressCard" class="sc-link-progress" style="display:none;">
        <div class="sc-link-progress-head">
          <div class="sc-link-progress-title" id="linkProgressTitle">SideCut Link</div>
          <div class="sc-link-progress-pct" id="linkProgressPct">0%</div>
        </div>
        <div class="sc-link-progress-text" id="linkProgressText"></div>
        <div class="sc-link-progress-track"><div class="sc-link-progress-fill" id="linkProgressBar"></div></div>
        <div class="sc-link-progress-note">You can close Settings — this transfer keeps running. Follow it on Home.</div>
      </div>
'''
    out = out.replace(LINK_INTRO, LINK_INTRO + PROGRESS_CARD, 1)

# ---------------------------------------------------------------------------
# JS: Link state and helpers
# ---------------------------------------------------------------------------
OLD_STATE = """  var scLink = { gen: 0, role: null, code: '', canceled: false, finished: false, importing: false, connected: false,
    answered: false, mode: '', relayStarted: false,
    sent: 0, total: 0, got: [], gotSize: 0, expect: 0, name: '',
    pc: null, dc: null, brokers: [], timer: null, directTimer: null, repubTimer: null,
    stopPoll: null, sigPending: null, relayChunks: null, relayGot: 0, relayTotal: 0 };"""
NEW_STATE = """  var scLink = { gen: 0, role: null, code: '', canceled: false, finished: false, importing: false, connected: false,
    answered: false, mode: '', relayStarted: false,
    sent: 0, total: 0, got: [], gotSize: 0, expect: 0, name: '',
    pc: null, dc: null, brokers: [], timer: null, directTimer: null, repubTimer: null,
    stopPoll: null, sigPending: null, relayChunks: null, relayGot: 0, relayTotal: 0,
    pct: 0, statusText: '', activeRole: '', held: false, packing: false, useSink: false, sink: null,
    sendEntry: null, recvChain: null, relaySeen: null, relayBytes: 0,
    endedAt: 0, endedOk: true, endedRole: '', endedText: '', doneSeen: false };"""
out = once(out, OLD_STATE, NEW_STATE, "scLink state")

OLD_SET = """  function scLinkSetStatus(which, text){
    var el = $(which === 'send' ? 'linkSendStatus' : 'linkRecvStatus');
    if(el) el.textContent = text || '';
  }
  function scLinkSetBar(which, frac){
    var el = $(which === 'send' ? 'linkSendBar' : 'linkRecvBar');
    if(el) el.style.width = Math.max(0, Math.min(100, Math.round((Number(frac) || 0) * 100))) + '%';
  }"""
NEW_SET = """  function scLinkSetStatus(which, text){
    var el = $(which === 'send' ? 'linkSendStatus' : 'linkRecvStatus');
    if(el) el.textContent = text || '';
    scLink.statusText = text || '';
    scLink.activeRole = which === 'send' ? 'send' : 'recv';
    if(typeof scLinkRefreshUI === 'function') scLinkRefreshUI();
  }
  function scLinkSetBar(which, frac){
    var el = $(which === 'send' ? 'linkSendBar' : 'linkRecvBar');
    var f = Math.max(0, Math.min(1, Number(frac) || 0));
    if(el) el.style.width = Math.round(f * 100) + '%';
    scLink.pct = f;
    if(typeof scLinkRefreshUI === 'function') scLinkRefreshUI();
  }"""
out = once(out, OLD_SET, NEW_SET, "scLinkSetStatus/Bar")

HELPERS = r"""  // 95.4 - the Link progress model. Both the Link tab panel and the Home card read
  // the same state, and both are painted by scLinkRefreshUI().
  function scLinkActiveRole(){
    try{
      if(scLink.packing) return 'send';
      if(scLink.importing) return 'recv';
      if(scLink.role === 'host') return scLink.finished ? '' : 'send';
      if(scLink.role === 'join') return scLink.finished ? '' : 'recv';
    }catch(e){}
    return '';
  }
  function scLinkHoldStart(){
    if(scLink.held) return;
    scLink.held = true;
    try{ if(typeof scRunJobStart === 'function') scRunJobStart('SideCut Link', 'Moving your library'); }catch(_eH1){}
  }
  function scLinkHoldEnd(){
    if(!scLink.held) return;
    scLink.held = false;
    try{ if(typeof scRunJobEnd === 'function') scRunJobEnd(); }catch(_eH2){}
  }
  function scLinkEnded(ok, role, msg){
    scLink.endedAt = Date.now();
    scLink.endedOk = !!ok;
    scLink.endedRole = role === 'send' ? 'send' : 'recv';
    scLink.endedText = msg || '';
    scLink.doneSeen = false;
    try{ scLinkRefreshUI(); }catch(e){}
  }
  function scLinkRefreshUI(){
    try{
      var pane = $('linkProgressCard');
      var role = scLinkActiveRole();
      var pct = Math.max(0, Math.min(100, Math.round((Number(scLink.pct) || 0) * 100)));
      var txt = scLink.statusText || '';
      if(pane){
        pane.style.display = role ? '' : 'none';
        if(role){
          var t = $('linkProgressTitle'), p = $('linkProgressPct'), s = $('linkProgressText'), b = $('linkProgressBar');
          if(t) t.textContent = role === 'send' ? 'Sending your library' : 'Receiving your library';
          if(p) p.textContent = pct + '%';
          if(s) s.textContent = txt || (role === 'send' ? 'Starting…' : 'Connecting…');
          if(b) b.style.width = pct + '%';
        }
      }
      try{ renderHomeExportPopup(); }catch(_eHp){}
    }catch(e){}
  }
  function scLinkPackingTick(pct){
    var p = Math.max(0, Math.min(99, Math.round(Number(pct) || 0)));
    scLink.activeRole = 'send';
    scLinkSetStatus('send', 'Packing your library… ' + p + '%');
    scLinkSetBar('send', p / 100);
  }
  // The Home card for a running or freshly-finished Link transfer.
  function buildHomeLinkCard(){
    try{
      var esc = function(s){ try{ return typeof escapeHtml === 'function' ? escapeHtml(String(s == null ? '' : s)) : String(s == null ? '' : s); }catch(_eEc){ return String(s == null ? '' : s); } };
      if(typeof scLink === 'undefined' || !scLink) return '';
      var role = (typeof scLinkActiveRole === 'function') ? scLinkActiveRole() : '';
      if(role){
        var pct = Math.max(0, Math.min(100, Math.round((Number(scLink.pct) || 0) * 100)));
        var txt = scLink.statusText || (role === 'send' ? 'Packing your library…' : 'Connecting…');
        return `
        <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
          <span style="font-size:18px;">${role === 'send' ? '📤' : '📥'}</span>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:baseline; justify-content:space-between; gap:8px;">
              <div style="font-weight:600; font-size:13.5px; color:var(--coral);">${role === 'send' ? 'SideCut Link — sending your library' : 'SideCut Link — receiving your library'}</div>
              <div style="font-weight:800; font-size:13px; color:var(--coral); flex-shrink:0; font-variant-numeric:tabular-nums;">${pct}%</div>
            </div>
            <div style="font-size:11.5px; color:var(--ink-dim);">${esc(txt)}</div>
          </div>
        </div>
        <div style="height:10px; background:var(--bg-raised); border-radius:999px; overflow:hidden;"><div style="height:100%; width:${pct}%; background:var(--coral); transition:width .25s;"></div></div>
        <div style="font-size:10.5px; color:var(--ink-dim); margin-top:6px;">You can close Settings — the transfer keeps running.</div>`;
      }
      if(scLink.endedAt && !scLink.doneSeen){
        var ok = !!scLink.endedOk;
        var et = scLink.endedText || (ok ? 'SideCut Link finished.' : 'SideCut Link stopped.');
        return `
        <div data-dismiss="link" title="Tap to dismiss" style="display:flex; align-items:center; gap:10px; cursor:pointer;">
          <span style="font-size:18px; color:${ok ? 'var(--coral)' : 'var(--ink-dim)'};">${ok ? '✓' : '✗'}</span>
          <div style="flex:1; min-width:0;">
            <div style="font-weight:600; font-size:13.5px; color:${ok ? 'var(--coral)' : '#ff6b6b'};">${ok ? 'SideCut Link complete' : 'SideCut Link stopped'}</div>
            <div style="font-size:11.5px; color:var(--ink-dim);">${esc(et)}</div>
          </div>
          <span style="font-size:13px; color:var(--ink-dim); flex-shrink:0;">✕</span>
        </div>`;
      }
    }catch(e){}
    return '';
  }
  // 95.4 - SideCut Link keeps its big files on disk instead of in the page's memory.
  function scLinkOpfsRoot(){
    try{
      if(typeof navigator === 'undefined' || !navigator.storage || typeof navigator.storage.getDirectory !== 'function') return null;
      return navigator.storage;
    }catch(e){ return null; }
  }
  async function scLinkOpfsOpen(kind){
    var st = scLinkOpfsRoot();
    if(!st) return null;
    var dir = await st.getDirectory();
    var name = kind === 'send' ? 'sidecut-link-send.zip' : 'sidecut-link-recv.zip';
    try{ await dir.removeEntry(name); }catch(_eRm){}
    var handle = await dir.getFileHandle(name, { create: true });
    return { kind: kind, name: name, handle: handle, dir: dir };
  }
  function scLinkOpfsDrop(entry){
    if(!entry || !entry.dir) return;
    try{
      var p = entry.dir.removeEntry(entry.name);
      if(p && typeof p.catch === 'function') p.catch(function(){});
    }catch(e){}
  }
  // Write JSZip's internal stream to a disk file one chunk at a time, pausing the
  // stream until the chunk has landed. Memory holds one ~64 KB chunk, not the zip.
  function scZipStreamToOpfs(zip, handle, onWritten){
    return new Promise(function(resolve, reject){
      var writable = null, written = 0, ended = false, pending = 0, failed = false, closing = false, lastTick = 0;
      function fail(e){
        if(failed) return;
        failed = true;
        try{ if(writable && typeof writable.abort === 'function'){ var a = writable.abort(); if(a && a.catch) a.catch(function(){}); } }catch(_eA){}
        reject(e || new Error('Could not write the backup file.'));
      }
      function finish(){
        if(failed || closing) return;
        closing = true;
        try{
          Promise.resolve(writable.close()).then(function(){ resolve(written); }, fail);
        }catch(e){ fail(e); }
      }
      function pump(){
        if(failed || closing || !ended || pending > 0) return;
        finish();
      }
      try{
        Promise.resolve(handle.createWritable()).then(function(w){
          writable = w;
          var stream;
          try{
            stream = zip.generateInternalStream({ type: 'uint8array', compression: 'STORE', streamFiles: true });
          }catch(e){ fail(e); return; }
          stream.on('data', function(chunk){
            if(failed) return;
            try{ stream.pause(); }catch(_eP){}
            var bytes;
            try{ bytes = (chunk && typeof chunk.slice === 'function') ? chunk.slice() : new Uint8Array(chunk || 0); }
            catch(e){ fail(e); return; }
            pending++;
            var wp;
            try{ wp = writable.write(bytes); }catch(e){ fail(e); return; }
            Promise.resolve(wp).then(function(){
              pending--;
              written += bytes.byteLength || 0;
              if(written > 0 && onWritten && Date.now() - lastTick > 400){
                lastTick = Date.now();
                try{ onWritten(written); }catch(_eO){}
              }
              if(pending <= 0){
                if(ended) pump();
                else { try{ stream.resume(); }catch(_eR){} }
              }
            }, fail);
          });
          stream.on('end', function(){ ended = true; pump(); });
          stream.on('error', fail);
          try{ stream.resume(); }catch(e){ fail(e); }
        }, fail);
      }catch(e){ fail(e); }
    });
  }
  function scLinkCleanup(){
    try{ scLinkHoldEnd(); }catch(_eHc){}
    var sink = scLink.sink; scLink.sink = null;
    if(sink){
      try{
        var a = (sink.writable && typeof sink.writable.abort === 'function') ? sink.writable.abort() : null;
        if(a && typeof a.catch === 'function') a.catch(function(){});
      }catch(_eCw){}
      if(typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(sink.entry);
    }
    if(scLink.sendEntry){
      if(typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(scLink.sendEntry);
      scLink.sendEntry = null;
    }
    scLink.recvChain = null; scLink.relaySeen = null; scLink.relayBytes = 0;
    try{ if(typeof window !== 'undefined') window.__scLinkPacking = false; }catch(_eWp){}
  }
  async function scLinkRecvSinkOpen(expect, name){
    scLink.expect = Number(expect) || 0;
    scLink.name = name || 'sidecut-library.zip';
    scLink.got = [];
    scLink.gotSize = 0;
    scLink.relayChunks = null;
    scLink.relaySeen = {};
    scLink.relayBytes = 0;
    var entry = null;
    if(typeof scLinkOpfsOpen === 'function'){
      try{ entry = await scLinkOpfsOpen('recv'); }catch(_eRo){ entry = null; }
    }
    if(entry){
      try{
        var writable = await entry.handle.createWritable();
        scLink.sink = { entry: entry, writable: writable, written: 0 };
      }catch(_eRw){
        scLink.sink = null;
        if(typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(entry);
      }
    }
    if(!scLink.sink) scLink.relayChunks = [];
  }
  async function scLinkRecvSinkFinish(){
    var sink = scLink.sink;
    if(!sink) return null;
    scLink.sink = null;
    var entry = sink.entry;
    try{
      await sink.writable.close();
    }catch(e){
      if(typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(entry);
      throw new Error('Could not finish writing the backup: ' + scLinkErr(e));
    }
    var file = null;
    try{ file = await entry.handle.getFile(); }
    catch(e){
      if(typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(entry);
      throw new Error('Could not read the received backup: ' + scLinkErr(e));
    }
    if(typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(entry);
    if(!file || !file.size) throw new Error('The received backup is empty.');
    return file;
  }
  function scLinkQueueMessage(data){
    var gen = scLink.gen, d = data;
    if(!scLink.recvChain) scLink.recvChain = Promise.resolve();
    scLink.recvChain = scLink.recvChain.then(function(){
      return scLinkRecvMessageSink(d, gen);
    }).catch(function(e){
      if(scLink.gen === gen && !scLink.finished && !scLink.importing) scLinkFail('recv', 'Could not save the incoming backup: ' + scLinkErr(e));
    });
  }
  async function scLinkRecvMessageSink(data, gen){
    if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;
    if(typeof data === 'string'){
      var msg = null; try{ msg = JSON.parse(data); }catch(e){ return; }
      if(!msg) return;
      if(msg.t === 'begin'){
        var exp = Number(msg.size) || 0;
        if(!exp || exp > 2147483648) throw new Error('The backup size is not valid.');
        await scLinkRecvSinkOpen(exp, msg.name || 'sidecut-library.zip');
        if(!scLinkIs(gen)) return;
        scLinkSetStatus('recv', 'Receiving… 0 B of ' + scLinkFmt(scLink.expect) + ' (0%)');
        scLinkSetBar('recv', 0);
      } else if(msg.t === 'done'){
        await scLinkFinishReceive();
      }
      return;
    }
    var ab = null;
    if(data instanceof ArrayBuffer) ab = data;
    else if(data && data.buffer instanceof ArrayBuffer && typeof data.byteLength === 'number'){
      ab = data.buffer.slice(data.byteOffset || 0, (data.byteOffset || 0) + data.byteLength);
    }
    if(!ab) return;
    var bytes = new Uint8Array(ab);
    if(scLink.sink){
      await scLink.sink.writable.write(bytes);
      scLink.sink.written = (scLink.sink.written || 0) + bytes.byteLength;
      scLink.gotSize = scLink.sink.written;
    } else {
      scLink.got.push(bytes);
      scLink.gotSize = (scLink.gotSize || 0) + bytes.byteLength;
    }
    scLinkSetBar('recv', scLink.expect ? scLink.gotSize / scLink.expect : 0);
    if(Date.now() - (scLink._rTick || 0) > 300){
      scLink._rTick = Date.now();
      var pct = scLink.expect ? Math.round(scLink.gotSize / scLink.expect * 100) : 0;
      scLinkSetStatus('recv', 'Receiving… ' + scLinkFmt(scLink.gotSize) + ' of ' + scLinkFmt(scLink.expect) + ' (' + pct + '%)');
    }
  }
  async function scLinkRelaySinkChunk(b, payload, gen, ackTopic){
    if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;
    if(!payload || payload.length < 5 || payload[0] !== 1) return;
    var idx = ((payload[1] << 24) >>> 0) + (payload[2] << 16) + (payload[3] << 8) + payload[4];
    if(!scLink.relaySeen) scLink.relaySeen = {};
    var fresh = !scLink.relaySeen[idx];
    if(fresh){
      scLink.relaySeen[idx] = 1;
      scLink.relayGot = (scLink.relayGot || 0) + 1;
      var body = payload.slice(5);
      scLink.relayBytes = (scLink.relayBytes || 0) + body.length;
      if(scLink.sink){
        await scLink.sink.writable.write({ type: 'write', position: idx * SC_LINK_CHUNK, data: body });
        scLink.sink.written = (scLink.sink.written || 0) + body.length;
        scLink.gotSize = Math.max(scLink.gotSize || 0, scLink.sink.written);
      } else {
        if(!scLink.relayChunks) scLink.relayChunks = [];
        scLink.relayChunks[idx] = body;
        scLink.got = scLink.relayChunks;
        scLink.gotSize = scLink.relayBytes;
      }
    }
    try{ b.client.publish(ackTopic, String(idx)); }catch(e){}
    if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;
    var bytes = scLink.relayBytes || 0;
    if(fresh){
      scLinkSetBar('recv', scLink.expect ? bytes / scLink.expect : 0);
      if(Date.now() - (scLink._rTick || 0) > 400){
        scLink._rTick = Date.now();
        var pct = scLink.expect ? Math.round(bytes / scLink.expect * 100) : 0;
        scLinkSetStatus('recv', 'Receiving over the relay… ' + scLinkFmt(bytes) + ' of ' + scLinkFmt(scLink.expect) + ' (' + pct + '%)');
      }
    }
    if(scLink.relayTotal && scLink.relayGot >= scLink.relayTotal && bytes >= scLink.expect){
      scLinkFinishReceive();
    }
  }
"""
out = once(out, "  function scLinkReset(silent){", HELPERS + "  function scLinkReset(silent){", "Link helpers")

# ---------------------------------------------------------------------------
# scBuildLinkBackupBlob: pack straight to a disk file when possible
# ---------------------------------------------------------------------------
OLD_BUILD = """  async function scBuildLinkBackupBlob(){
    if(typeof JSZip === 'undefined') throw new Error('The backup builder did not load. Check your connection and try again.');
    var blob = await runZipExport({
      kindLabel: 'library',
      tracks: allTracks.slice(),
      manifest: { playlists: playlists, tracks: [], settings: {}, stats: {}, version: 2 },
      filename: 'sidecut-library.zip',
      returnBlob: true,
      quiet: true,
      attachManifestExtras: scAttachLibraryExtras
    });
    if(!blob) throw new Error('Could not build the backup.');
    return blob;
  }"""
NEW_BUILD = """  async function scBuildLinkBackupBlob(){
    if(typeof JSZip === 'undefined') throw new Error('The backup builder did not load. Check your connection and try again.');
    // 95.4 - pack the zip straight to a private file on disk when the browser has one.
    // The old path built the whole archive inside the page's memory, and on a big
    // library the app ran out of memory and closed itself mid-transfer.
    var entry = null;
    if(typeof scLinkOpfsOpen === 'function'){
      try{ entry = await scLinkOpfsOpen('send'); }catch(_eOp){ entry = null; }
    }
    if(entry) scLink.sendEntry = entry;
    scLink.packing = true;
    try{ if(typeof window !== 'undefined') window.__scLinkPacking = true; }catch(_eWpx){}
    try{ scLinkPackingTick(0); }catch(_ePt0){}
    var blob = null;
    try{
      blob = await runZipExport({
        kindLabel: 'library',
        tracks: allTracks.slice(),
        manifest: { playlists: playlists, tracks: [], settings: {}, stats: {}, version: 2 },
        filename: 'sidecut-library.zip',
        returnBlob: !entry,
        opfsTarget: entry ? entry.handle : null,
        linkPack: true,
        quiet: true,
        attachManifestExtras: scAttachLibraryExtras
      });
    } finally {
      scLink.packing = false;
      try{ if(typeof window !== 'undefined') window.__scLinkPacking = false; }catch(_eWpy){}
      try{ exportState.active = false; exportState.finishedAt = 0; exportState.lastErr = ''; exportState.seen = true; }catch(_eEs){}
    }
    if(entry && !(blob && blob.__scOpfs)){
      try{ scLinkOpfsDrop(entry); }catch(_eOd){}
      if(scLink.sendEntry === entry) scLink.sendEntry = null;
    }
    if(!blob) throw new Error('Could not build the backup.');
    return blob;
  }"""
out = once(out, OLD_BUILD, NEW_BUILD, "scBuildLinkBackupBlob")

# ---------------------------------------------------------------------------
# scLinkReset / scLinkFail
# ---------------------------------------------------------------------------
OLD_RESET = """  function scLinkReset(silent){
    scLink.gen++;
    scLink.canceled = true;
    scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();"""
NEW_RESET = """  function scLinkReset(silent){
    scLink.gen++;
    scLink.canceled = true;
    if(typeof scLinkCleanup === 'function') scLinkCleanup();
    scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();"""
out = once(out, OLD_RESET, NEW_RESET, "scLinkReset head")

OLD_RESET_TAIL = """    scLink.relayChunks = null; scLink.relayGot = 0; scLink.relayTotal = 0;
    scLink.sigPending = null; scLink.name = '';
    scLinkSetActive('send', false);"""
NEW_RESET_TAIL = """    scLink.relayChunks = null; scLink.relayGot = 0; scLink.relayTotal = 0;
    scLink.sigPending = null; scLink.name = '';
    scLink.pct = 0; scLink.statusText = ''; scLink.activeRole = ''; scLink.packing = false;
    scLink.useSink = false; scLink.endedAt = 0; scLink.endedOk = true; scLink.endedRole = ''; scLink.endedText = ''; scLink.doneSeen = false;
    scLinkSetActive('send', false);"""
out = once(out, OLD_RESET_TAIL, NEW_RESET_TAIL, "scLinkReset tail")

OLD_FAIL = """  function scLinkFail(which, text){
    scLinkReset(true);
    scLinkSetBar(which, 0);
    scLinkSetStatus(which, text || 'Something went wrong. Try again.');
  }"""
NEW_FAIL = """  function scLinkFail(which, text){
    var msg = text || 'Something went wrong. Try again.';
    var role = which === 'send' ? 'send' : 'recv';
    scLinkReset(true);
    scLinkSetBar(which, 0);
    scLinkSetStatus(which, msg);
    if(typeof scLinkEnded === 'function') scLinkEnded(false, role, msg);
  }"""
out = once(out, OLD_FAIL, NEW_FAIL, "scLinkFail")

# ---------------------------------------------------------------------------
# scLinkCreate / scLinkReceive: hold the run awake, choose the receive sink
# ---------------------------------------------------------------------------
out = once(out,
    "    scLink.role = 'host'; scLink.code = code; scLink.canceled = false;\n    var url = scLinkUrl(code);",
    "    scLink.role = 'host'; scLink.code = code; scLink.canceled = false;\n    scLink.useSink = false;\n    if(typeof scLinkHoldStart === 'function') scLinkHoldStart();\n    var url = scLinkUrl(code);",
    "scLinkCreate hold")
out = once(out,
    "    scLink.role = 'join'; scLink.code = code; scLink.canceled = false;\n    scLinkSetActive('recv', true);",
    "    scLink.role = 'join'; scLink.code = code; scLink.canceled = false;\n    scLink.useSink = (typeof scLinkOpfsRoot === 'function') && !!scLinkOpfsRoot();\n    if(typeof scLinkHoldStart === 'function') scLinkHoldStart();\n    scLinkSetActive('recv', true);",
    "scLinkReceive hold/sink")

# ---------------------------------------------------------------------------
# Relay send + direct send: percent in status, success records ended + drops disk file
# ---------------------------------------------------------------------------
out = once(out,
    "          scLinkSetStatus('send', 'Sending over the relay… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));",
    "          scLinkSetStatus('send', 'Sending over the relay… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total) + ' (' + Math.round(scLink.total ? scLink.sent / scLink.total * 100 : 0) + '%)');",
    "relay send percent")

OLD_RELAY_DONE = """      scLinkSetBar('send', 1);
      scLinkSetStatus('send', 'Sent ' + scLinkFmt(scLink.total) + '. The other device is importing it now.');
      toast('Sent your library — the other device is importing it now.', 5000);
      scLinkSetActive('send', false);
      scLink.role = null;
      var doneGen = gen;
      setTimeout(function(){
        if(scLink.gen !== doneGen) return;
        scLinkBrokersClose();
      }, 2500);"""
NEW_RELAY_DONE = """      scLinkSetBar('send', 1);
      var _okMsgR = 'Sent ' + scLinkFmt(scLink.total) + '. The other device is importing it now.';
      scLinkSetStatus('send', _okMsgR);
      toast('Sent your library — the other device is importing it now.', 5000);
      scLinkSetActive('send', false);
      scLink.role = null;
      if(typeof scLinkEnded === 'function') scLinkEnded(true, 'send', _okMsgR);
      var doneGen = gen;
      var doneEntryR = scLink.sendEntry; scLink.sendEntry = null;
      setTimeout(function(){
        if(scLink.gen !== doneGen) return;
        scLinkBrokersClose();
        if(doneEntryR && typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(doneEntryR);
      }, 2500);"""
out = once(out, OLD_RELAY_DONE, NEW_RELAY_DONE, "relay send done")

out = once(out,
    "          scLinkSetStatus('send', 'Sending… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));",
    "          scLinkSetStatus('send', 'Sending… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total) + ' (' + Math.round(scLink.total ? scLink.sent / scLink.total * 100 : 0) + '%)');",
    "direct send percent")

OLD_DIRECT_DONE = """      scLinkSetBar('send', 1);
      scLinkSetStatus('send', 'Sent ' + scLinkFmt(scLink.total) + '. The other device is importing it now.');
      toast('Sent your library — the other device is importing it now.', 5000);
      scLinkSetActive('send', false);
      scLink.role = null;
      var doneGen = gen;
      setTimeout(function(){
        if(scLink.gen !== doneGen) return;
        try{ if(scLink.dc) scLink.dc.close(); }catch(e){}
        try{ if(scLink.pc) scLink.pc.close(); }catch(e){}
        scLink.dc = null; scLink.pc = null;
        scLinkBrokersClose();
      }, 2500);"""
NEW_DIRECT_DONE = """      scLinkSetBar('send', 1);
      var _okMsgD = 'Sent ' + scLinkFmt(scLink.total) + '. The other device is importing it now.';
      scLinkSetStatus('send', _okMsgD);
      toast('Sent your library — the other device is importing it now.', 5000);
      scLinkSetActive('send', false);
      scLink.role = null;
      if(typeof scLinkEnded === 'function') scLinkEnded(true, 'send', _okMsgD);
      var doneGen = gen;
      var doneEntryD = scLink.sendEntry; scLink.sendEntry = null;
      setTimeout(function(){
        if(scLink.gen !== doneGen) return;
        try{ if(scLink.dc) scLink.dc.close(); }catch(e){}
        try{ if(scLink.pc) scLink.pc.close(); }catch(e){}
        scLink.dc = null; scLink.pc = null;
        scLinkBrokersClose();
        if(doneEntryD && typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(doneEntryD);
      }, 2500);"""
out = once(out, OLD_DIRECT_DONE, NEW_DIRECT_DONE, "direct send done")

# ---------------------------------------------------------------------------
# scLinkRecvMessage: disk sink branch + percent text in the memory path
# ---------------------------------------------------------------------------
out = once(out,
    "  function scLinkRecvMessage(data){\n    if(typeof data === 'string'){",
    "  function scLinkRecvMessage(data){\n    if(scLink.useSink && typeof scLinkQueueMessage === 'function'){ scLinkQueueMessage(data); return; }\n    if(typeof data === 'string'){",
    "scLinkRecvMessage sink branch")
out = once(out,
    "        scLinkSetStatus('recv', 'Receiving… 0 B of ' + scLinkFmt(scLink.expect));",
    "        scLinkSetStatus('recv', 'Receiving… 0 B of ' + scLinkFmt(scLink.expect) + ' (0%)');",
    "recv begin percent")
out = once(out,
    "      scLinkSetStatus('recv', 'Receiving… ' + scLinkFmt(scLink.gotSize) + ' of ' + scLinkFmt(scLink.expect));",
    "      scLinkSetStatus('recv', 'Receiving… ' + scLinkFmt(scLink.gotSize) + ' of ' + scLinkFmt(scLink.expect) + ' (' + (scLink.expect ? Math.round(scLink.gotSize / scLink.expect * 100) : 0) + '%)');",
    "recv chunk percent")

# ---------------------------------------------------------------------------
# scLinkFinishReceive: import the disk file first, else the in-memory Blob; record ended
# ---------------------------------------------------------------------------
OLD_FINISH = """      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetBar('recv', 1);
      scLinkSetStatus('recv', 'Applying your data…');
      var blob = new Blob(scLink.got, { type: 'application/zip' });
      var file = blob;
      try{ if(typeof File === 'function') file = new File([blob], name || 'sidecut-library.zip', { type: 'application/zip' }); }catch(e){}
      scLink.got = []; scLink.gotSize = 0; scLink.relayChunks = null;
      await importLibrary(file);
      if(scLink.gen !== gen) return;
      scLink.finished = true;
      scLinkSetStatus('recv', 'Done — ' + scLinkFmt(size) + ' received and imported.');
      toast('SideCut Link complete — your data is on this device.', 5000);
      scLinkSetActive('recv', false);
      scLink.role = null;"""
NEW_FINISH = """      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetBar('recv', 0.99);
      scLinkSetStatus('recv', 'Applying your data… 99%');
      var file = null;
      if(typeof scLinkRecvSinkFinish === 'function'){
        file = await scLinkRecvSinkFinish();
        if(scLink.gen !== gen) return;
      }
      if(!file){
        var blob = new Blob(scLink.got, { type: 'application/zip' });
        file = blob;
        try{ if(typeof File === 'function') file = new File([blob], name || 'sidecut-library.zip', { type: 'application/zip' }); }catch(e){}
      }
      scLink.got = []; scLink.gotSize = 0; scLink.relayChunks = null;
      await importLibrary(file);
      if(scLink.gen !== gen) return;
      scLink.finished = true;
      var okMsg = 'Done — ' + scLinkFmt(size) + ' received and imported.';
      scLinkSetBar('recv', 1);
      scLinkSetStatus('recv', okMsg);
      toast('SideCut Link complete — your data is on this device.', 5000);
      scLinkSetActive('recv', false);
      scLink.role = null;
      if(typeof scLinkEnded === 'function') scLinkEnded(true, 'recv', okMsg);"""
out = once(out, OLD_FINISH, NEW_FINISH, "scLinkFinishReceive body")

# ---------------------------------------------------------------------------
# scLinkRelayReceiveStart: full replacement with sink path + running byte count
# ---------------------------------------------------------------------------
OLD_RELAY_RECV_START = "  function scLinkRelayReceiveStart(gen){"
OLD_RELAY_RECV_END = "\n  async function scLinkReceive(rawInput){"
i0 = out.find(OLD_RELAY_RECV_START)
i1 = out.find(OLD_RELAY_RECV_END)
if i0 == -1 or i1 == -1 or i1 < i0:
    raise SystemExit("ANCHOR MISSING: scLinkRelayReceiveStart bounds")
if "scLinkRelaySinkChunk(b, _pl, gen, ackTopic)" not in out[i0:i1]:
    NEW_RELAY_RECV = r"""  function scLinkRelayReceiveStart(gen){
    var dataTopic = scLinkTopic(scLink.code, 'data');
    var ackTopic = scLinkTopic(scLink.code, 'ack');
    var list = scLink.brokers || [];
    for(var i = 0; i < list.length; i++){
      (function(b){
        if(!b.client) return;
        try{
          b.client.subscribe(dataTopic, function(payload){
            if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;
            if(!payload || !payload.length) return;
            var first = payload[0];
            if(first === 123){
              var msg = null;
              try{ msg = JSON.parse(scLinkDecode(payload)); }catch(e){ return; }
              if(!msg || msg.t !== 'rbegin') return;
              if(scLink.mode === 'relay') return;
              scLink.mode = 'relay';
              scLinkClearTimer(); scLinkStopRepublish();
              try{ if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.ondatachannel = null; scLink.pc.close(); } }catch(e){}
              try{ if(scLink.dc){ scLink.dc.onopen = null; scLink.dc.onmessage = null; scLink.dc.onclose = null; scLink.dc.onerror = null; scLink.dc.close(); } }catch(e){}
              scLink.pc = null; scLink.dc = null; scLink.connected = false;
              scLink.expect = Number(msg.size) || 0;
              if(!scLink.expect || scLink.expect > 2147483648) return;
              scLink.name = msg.name || 'sidecut-library.zip';
              scLink.relayChunks = null;
              scLink.relayGot = 0;
              scLink.relaySeen = {};
              scLink.relayBytes = 0;
              scLink.relayTotal = Math.ceil(scLink.expect / SC_LINK_CHUNK);
              scLinkSetStatus('recv', 'Direct link blocked — receiving over the relay… 0%');
              scLinkSetBar('recv', 0);
              if(scLink.useSink && typeof scLinkRecvSinkOpen === 'function'){
                var _rbGen = gen;
                scLink.recvChain = (scLink.recvChain || Promise.resolve()).then(function(){
                  return scLinkRecvSinkOpen(scLink.expect, scLink.name);
                }).catch(function(e){
                  if(scLink.gen === _rbGen && !scLink.finished) scLinkFail('recv', 'Could not save the incoming backup: ' + scLinkErr(e));
                });
              } else {
                scLink.relayChunks = [];
              }
              return;
            }
            if(first !== 1 || payload.length < 5) return;
            if(scLink.useSink && typeof scLinkRelaySinkChunk === 'function'){
              var _pl = payload;
              scLink.recvChain = (scLink.recvChain || Promise.resolve()).then(function(){
                return scLinkRelaySinkChunk(b, _pl, gen, ackTopic);
              }).catch(function(e){
                if(scLink.gen === gen && !scLink.finished && !scLink.importing) scLinkFail('recv', 'Could not save the incoming backup: ' + scLinkErr(e));
              });
              return;
            }
            if(!scLink.relayChunks) return;
            var idx = ((payload[1] << 24) >>> 0) + (payload[2] << 16) + (payload[3] << 8) + payload[4];
            var fresh = false;
            if(!scLink.relayChunks[idx]){
              scLink.relayChunks[idx] = payload.slice(5);
              scLink.relayGot++;
              fresh = true;
            }
            try{ b.client.publish(ackTopic, String(idx)); }catch(e){}
            if(!fresh) return;
            scLink.relayBytes = (scLink.relayBytes || 0) + scLink.relayChunks[idx].length;
            var bytes = scLink.relayBytes;
            scLink.gotSize = bytes;
            scLinkSetBar('recv', scLink.expect ? bytes / scLink.expect : 0);
            if(Date.now() - (scLink._rTick || 0) > 400){
              scLink._rTick = Date.now();
              scLinkSetStatus('recv', 'Receiving over the relay… ' + scLinkFmt(bytes) + ' of ' + scLinkFmt(scLink.expect) + ' (' + Math.round(scLink.expect ? bytes / scLink.expect * 100 : 0) + '%)');
            }
            if(scLink.relayTotal && scLink.relayGot >= scLink.relayTotal && bytes >= scLink.expect){
              scLink.got = scLink.relayChunks;
              scLink.gotSize = bytes;
              scLink.relayChunks = null;
              scLinkFinishReceive();
            }
          });
        }catch(e){}
      })(list[i]);
    }
  }
"""
    out = out[:i0] + NEW_RELAY_RECV + out[i1:]

# ---------------------------------------------------------------------------
# renderLinkPane repaints the progress panel whenever the Link tab opens.
# ---------------------------------------------------------------------------
out = once(out,
    "      if(inp && !inp.value && scLink.code && scLink.role === 'join') inp.value = scLinkUrl(scLink.code);\n    }catch(e){}\n  }",
    "      if(inp && !inp.value && scLink.code && scLink.role === 'join') inp.value = scLinkUrl(scLink.code);\n    }catch(e){}\n    try{ if(typeof scLinkRefreshUI === 'function') scLinkRefreshUI(); }catch(_eLu){}\n  }",
    "renderLinkPane refresh")

# ---------------------------------------------------------------------------
# Settings strip mouse scrolling
# ---------------------------------------------------------------------------
STRIP_WIRE = r"""  // 95.4 - the settings tab strip is usable with a mouse on a computer: the wheel
  // scrolls it sideways, click-drag pans it, and Left/Right move it when focused.
  function scSettingsStripWire(strip){
    if(!strip || strip.__scStripWired) return;
    strip.__scStripWired = true;
    try{ strip.setAttribute('tabindex', '0'); strip.setAttribute('aria-label', 'Settings tabs, scroll sideways'); }catch(_eSa){}
    strip.addEventListener('wheel', function(e){
      if(e.ctrlKey || e.metaKey) return;
      var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if(!d) return;
      var max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      if(max <= 0) return;
      var want = Math.max(0, Math.min(max, strip.scrollLeft + d));
      if(want === strip.scrollLeft) return;
      e.preventDefault();
      strip.scrollLeft = want;
    }, { passive: false });
    var down = false, dragged = false, startX = 0, startLeft = 0, pid = null;
    strip.addEventListener('pointerdown', function(e){
      if(e.pointerType === 'touch') return;
      if(e.button !== undefined && e.button !== 0) return;
      if(e.target && e.target.closest && e.target.closest('input,textarea,select')) return;
      down = true; dragged = false; startX = e.clientX; startLeft = strip.scrollLeft; pid = e.pointerId;
    });
    strip.addEventListener('pointermove', function(e){
      if(!down) return;
      var dx = e.clientX - startX;
      if(!dragged){
        if(Math.abs(dx) < 5) return;
        dragged = true;
        try{ strip.classList.add('sc-dragging'); }catch(_eD){}
        try{ if(pid !== null && strip.setPointerCapture) strip.setPointerCapture(pid); }catch(_eC){}
      }
      var max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      strip.scrollLeft = Math.max(0, Math.min(max, startLeft - dx));
      if(e.cancelable) e.preventDefault();
    });
    function endDrag(e){
      if(!down) return;
      down = false;
      try{ strip.classList.remove('sc-dragging'); }catch(_eR){}
      try{ if(pid !== null && strip.releasePointerCapture) strip.releasePointerCapture(pid); }catch(_eRc){}
      if(dragged){
        strip.__scStripDraggedAt = Date.now();
        if(e && e.cancelable && e.type === 'pointerup') e.preventDefault();
      }
      pid = null;
    }
    strip.addEventListener('pointerup', endDrag);
    strip.addEventListener('pointercancel', endDrag);
    strip.addEventListener('pointerleave', function(e){ if(down && dragged) endDrag(e); });
    strip.addEventListener('click', function(e){
      if(strip.__scStripDraggedAt && Date.now() - strip.__scStripDraggedAt < 350){
        e.preventDefault(); e.stopPropagation();
        strip.__scStripDraggedAt = 0;
      }
    }, true);
    strip.addEventListener('keydown', function(e){
      if(e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var step = Math.max(80, Math.round(strip.clientWidth * 0.45));
      var max = Math.max(0, strip.scrollWidth - strip.clientWidth);
      if(!max) return;
      e.preventDefault();
      strip.scrollLeft = Math.max(0, Math.min(max, strip.scrollLeft + (e.key === 'ArrowRight' ? step : -step)));
    });
  }
  try{
    var _scStripEl = $('settingsTabStrip');
    if(_scStripEl) scSettingsStripWire(_scStripEl);
  }catch(_eStripWire){}

"""
out = once(out, "  function showSettingsTab(tab){", STRIP_WIRE + "  function showSettingsTab(tab){", "settings strip wire")

# ---------------------------------------------------------------------------
# runZipExport: disk pack path + return the Blob for linkPack fallback
# ---------------------------------------------------------------------------
OPFS_PACK = r"""        // 95.4 - SideCut Link writes its zip straight to a private file on disk, one
        // chunk at a time, so packing a big library never fills the page's memory.
        if(opts.opfsTarget && typeof scZipStreamToOpfs === 'function'){
          try{
            await scZipStreamToOpfs(zip, opts.opfsTarget, function(written){
              var _tot = exportState._compressTotalInput || exportState.totalBytes || 1;
              exportState.compressPct = Math.min(99, Math.round((written / _tot) * 100));
              if(Date.now() - (exportState._lastCompressTick || 0) > 400){
                exportState._lastCompressTick = Date.now();
                try{ if(typeof scLinkPackingTick === 'function') scLinkPackingTick(exportState.compressPct); }catch(_ePt){}
              }
            });
            var _opfsFile = await opts.opfsTarget.getFile();
            if(_opfsFile && _opfsFile.size > 0){
              try{ _opfsFile.__scOpfs = true; }catch(_eMk){}
              exportState.active = false;
              exportState.phase = 'done';
              exportState.finishedAt = Date.now();
              return _opfsFile;
            }
            throw new Error('The backup file came back empty.');
          }catch(_eOpfs){
            console.warn('SideCut Link disk pack unavailable, using memory:', _eOpfs);
          }
        }
"""
out = once(out,
    "        // In-memory fallback: assemble the zip from JSZip's internal stream —",
    OPFS_PACK + "        // In-memory fallback: assemble the zip from JSZip's internal stream —",
    "runZipExport disk pack")

out = once(out,
    "        // 95 - SideCut Link wants the finished zip itself, not a saved file.\n        if(opts.returnBlob){",
    "        // 95.4 - a Link pack that fell back to memory still hands the zip back.\n        if(opts.linkPack && !opts.returnBlob){\n          exportState.active = false; exportState.phase = 'done'; exportState.finishedAt = Date.now();\n          return blob;\n        }\n        // 95 - SideCut Link wants the finished zip itself, not a saved file.\n        if(opts.returnBlob){",
    "runZipExport return for linkPack")

# ---------------------------------------------------------------------------
# refreshExportNotif + Home popup: mirror the Link card, skip the export card while packing
# ---------------------------------------------------------------------------
OLD_REFRESH = """  function refreshExportNotif(){
    updateNotifBadge();
    scExportNotify();
    if($('notifBackdrop') && $('notifBackdrop').style.display === 'flex') renderNotifPanel();
    renderHomeExportPopup();
  }"""
NEW_REFRESH = """  function refreshExportNotif(){
    // 95.4 - packing for SideCut Link is not a file export: do not raise the export
    // notification or badge and do not draw the export card over the Link card.
    if(window.__scLinkPacking){
      try{ renderHomeExportPopup(); }catch(_eLp){}
      return;
    }
    updateNotifBadge();
    scExportNotify();
    if($('notifBackdrop') && $('notifBackdrop').style.display === 'flex') renderNotifPanel();
    renderHomeExportPopup();
  }"""
out = once(out, OLD_REFRESH, NEW_REFRESH, "refreshExportNotif")

out = once(out,
    "    const tasks = [];\n    if(exportState.active || (exportState.finishedAt && !exportState.seen)){\n      tasks.push(buildHomeExportCard());\n    }",
    "    const tasks = [];\n    if(!window.__scLinkPacking && (exportState.active || (exportState.finishedAt && !exportState.seen))){\n      tasks.push(buildHomeExportCard());\n    }\n    // 95.4 - the SideCut Link card: progress while a transfer runs, then its result.\n    try{ const _linkCard = buildHomeLinkCard(); if(_linkCard) tasks.push(_linkCard); }catch(_eLinkCard){}",
    "home tasks link card")

out = once(out,
    "          if(which === 'export'){ exportState.seen = true; exportState.finishedAt = 0; }",
    "          if(which === 'export'){ exportState.seen = true; exportState.finishedAt = 0; }\n          else if(which === 'link' && typeof scLink !== 'undefined' && scLink){ scLink.doneSeen = true; scLink.endedAt = 0; }",
    "home dismiss link")

out = once(out,
    "    const anyActive = exportState.active\n      || (window.coverFetchState && window.coverFetchState.active)",
    "    const anyActive = exportState.active\n      || !!((typeof scLinkActiveRole === 'function') ? scLinkActiveRole() : '')\n      || (window.coverFetchState && window.coverFetchState.active)",
    "home anyActive link")

out = once(out,
    "        if(typeof pinnedCheckState !== 'undefined' && pinnedCheckState) pinnedCheckState.seen = true;\n        const p = $('homeExportPopup');",
    "        if(typeof pinnedCheckState !== 'undefined' && pinnedCheckState) pinnedCheckState.seen = true;\n        if(typeof scLink !== 'undefined' && scLink){ scLink.doneSeen = true; scLink.endedAt = 0; }\n        const p = $('homeExportPopup');",
    "home auto-hide link")

# ---------------------------------------------------------------------------
# navigate('home') repaints the Home cards, including a running Link transfer
# ---------------------------------------------------------------------------
out = once(out,
    "    $('homeView').classList.toggle('active', isHome);\n    $('discoverView').classList.toggle('active', isDiscover);",
    "    $('homeView').classList.toggle('active', isHome);\n    if(isHome){ try{ renderHomeExportPopup(); }catch(_eHomePop){} }\n    $('discoverView').classList.toggle('active', isDiscover);",
    "navigate home popup")

# ---------------------------------------------------------------------------
# Write or check
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.4.0';" not in out:
        missing.append("version 95.4.0")
    if 'id="linkProgressCard"' not in out:
        missing.append("linkProgressCard markup")
    if "function scLinkRefreshUI(){" not in out:
        missing.append("scLinkRefreshUI")
    if "function buildHomeLinkCard(){" not in out:
        missing.append("buildHomeLinkCard")
    if "function scZipStreamToOpfs(" not in out:
        missing.append("scZipStreamToOpfs")
    if "function scSettingsStripWire(strip){" not in out:
        missing.append("scSettingsStripWire")
    if "opts.opfsTarget" not in out:
        missing.append("runZipExport opfsTarget")
    if "sidecut-shell-v95.4.0" not in sw:
        missing.append("shell cache")
    if "version: '95.4.0'" not in out:
        missing.append("changelog")
    if "## 95.4.0" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-954 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-954 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-954 applied: " + VERSION)
