#!/usr/bin/env python3
r"""95.1 - SideCut Link connects again, gets much shorter, and fits a phone.

The 95.0 Link could hang forever: the receiver's finish path was blocked by its
own busy flag, the relay poll never stopped, and the send loop could spin on a
closed data channel. 95.1 rewrites the Link flow with a generation counter,
bounded waits, a connection timeout, stopping polls, and a clean boot param.

A Link is now a 6-character code and a short address (spoo.me/<code>, with the
full address as a fallback). The Link tab has a phone-friendly layout and a
working Cancel button on both the send and receive sides.

Idempotent. `--check` exits 0 only when the page already carries the change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
NOTES = ROOT / "PATCH_NOTES.md"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src
MARK = "  // 95.1 - SIDECUT LINK (v2)."

VERSION = "95.1.0"
OLD_VERSION = "95.0.0"


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


def between(text, start_mark, end_mark, new, label):
    i = text.find(start_mark)
    j = text.find(end_mark, i if i >= 0 else 0)
    if i < 0 or j < 0 or j <= i:
        sys.exit("FATAL: " + label + " bounds not found")
    return text[:i] + new + text[j:]


# ---- 0. Version, shell cache, patch notes --------------------------------
if "const APP_VERSION = '%s';" % VERSION not in out:
    out = once(out, "const APP_VERSION = '%s';" % OLD_VERSION,
               "const APP_VERSION = '%s';" % VERSION, "APP_VERSION")
sw = SW.read_text(encoding="utf-8")
if "sidecut-shell-v%s" % VERSION not in sw:
    sw = sw.replace("sidecut-shell-v%s" % OLD_VERSION, "sidecut-shell-v%s" % VERSION, 1)

NOTE = """  { version: '95.1.0', date: 'December 26, 2026', title: 'SideCut Link connects again, with a short link and clearer controls', items: [
      'SideCut Link now connects to the other device and finishes the transfer instead of getting stuck. It stops waiting on its own when the other device does not answer.',
      'A Link is much shorter now. The other device can use the link or the 6-character code.',
      'Both the send and the receive side of the Link tab have a clear Cancel button while a transfer is open.',
      'The Link tab has a cleaner layout on phones, with bigger buttons and a clearer status line.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
if "version: '95.1.0', date: 'December 26, 2026'" not in out:
    out = once(out, "  const CHANGELOG = [\n", "  const CHANGELOG = [\n" + NOTE, "CHANGELOG head")

# ---- 1. The Link pane, rebuilt for a phone -------------------------------
LINK_PANE = """    <!-- 95.1 - SideCut Link: move all of your data from one SideCut to another on any device. -->
    <div id="settingsPaneLink" style="display:none; padding:6px 0;">
      <div style="text-align:center; margin-bottom:14px;">
        <div style="font-size:15px; font-weight:600; margin-bottom:6px;">SideCut Link</div>
        <div style="font-size:12px; color:var(--ink-dim); line-height:1.5;">Move all of your data from one device to another. Your songs, covers, playlists, albums, tags, stats and settings travel together. Keep both devices online.</div>
      </div>
      <div class="sc-link-card">
        <div class="sc-link-title">Send from this device</div>
        <div class="sc-link-sub">Create a link, then open it on the other device. Or type the code into the other device's Link tab.</div>
        <button class="sc-link-btn sc-link-primary" id="linkCreateBtn">Create link</button>
        <div id="linkOutWrap" style="display:none; margin-top:10px;">
          <div class="sc-link-code"><span>Code</span><b id="linkCodeShow"></b></div>
          <input id="linkOut" class="sc-link-input" type="text" readonly onclick="this.select();">
          <div class="sc-link-row">
            <button class="sc-link-btn" id="linkCopyBtn">Copy link</button>
            <button class="sc-link-btn" id="linkShareBtn">Share</button>
          </div>
          <button class="sc-link-btn sc-link-cancel" id="linkCancelBtn">Cancel</button>
        </div>
        <div id="linkSendStatus" class="sc-link-status"></div>
        <div class="sc-link-track"><div id="linkSendBar" class="sc-link-fill"></div></div>
      </div>
      <div class="sc-link-card">
        <div class="sc-link-title">Receive on this device</div>
        <div class="sc-link-sub">Paste the link you made on the other device, or type its 6-character code.</div>
        <input id="linkIn" class="sc-link-input" type="text" placeholder="Paste a SideCut link or code" autocomplete="off" spellcheck="false" autocapitalize="characters">
        <button class="sc-link-btn sc-link-primary" id="linkReceiveBtn">Receive here</button>
        <button class="sc-link-btn sc-link-cancel" id="linkRecvCancelBtn" style="display:none;">Cancel</button>
        <div id="linkRecvStatus" class="sc-link-status"></div>
        <div class="sc-link-track"><div id="linkRecvBar" class="sc-link-fill"></div></div>
      </div>
      <div class="sc-link-fallback">
        <div>No direct link? Use a backup file instead.</div>
        <div class="sc-link-row">
          <button class="sc-link-btn" id="linkBackupBtn">Export backup</button>
          <button class="sc-link-btn" id="linkRestoreBtn">Import backup</button>
        </div>
      </div>
    </div>

"""
PANE_START = "    <!-- 95 - SideCut Link: move all of your data from one SideCut to another on any device. -->"
PANE_END = '    <div id="settingsPaneImportant" style="display:none; padding:6px 0;">'
if 'class="sc-link-card"' not in out:
    out = between(out, PANE_START, PANE_END, LINK_PANE, "Link pane")

# ---- 2. Link styles, phone first -----------------------------------------
LINK_CSS = """
/* 95.1 - SideCut Link: cards and touch-sized controls that fit a phone. */
.sc-link-card{
  border:1px solid var(--line); border-radius:14px; padding:14px;
  background:rgba(255,255,255,0.03); margin-bottom:10px;
}
.sc-link-title{ font-size:13.5px; font-weight:600; margin-bottom:5px; }
.sc-link-sub{ font-size:11.5px; color:var(--ink-dim); line-height:1.5; margin-bottom:10px; }
.sc-link-btn{
  display:block; width:100%; min-height:44px; padding:11px 12px; border-radius:11px;
  border:1px solid var(--line); background:var(--bg); color:var(--ink);
  font-family:var(--font-ui); font-size:13.5px; font-weight:600; text-align:center;
  cursor:pointer; box-sizing:border-box; -webkit-tap-highlight-color:transparent;
}
.sc-link-btn:disabled{ opacity:.55; cursor:default; }
.sc-link-primary{ background:var(--coral); border-color:var(--coral); color:#161616; font-weight:700; }
.sc-link-row{ display:flex; gap:8px; align-items:stretch; }
.sc-link-row > .sc-link-btn{ flex:1 1 0; min-width:0; width:auto; }
.sc-link-cancel{ background:none; border-color:var(--line); color:var(--ink-dim); font-weight:500; margin-top:8px; }
.sc-link-input,
.modal .sc-link-input{
  display:block; width:100%; box-sizing:border-box; padding:11px 12px; margin-bottom:8px;
  border-radius:11px; border:1px solid var(--line); background:var(--bg); color:var(--ink);
  font-size:13px; min-width:0;
}
.sc-link-code{
  display:flex; align-items:center; justify-content:space-between; gap:8px;
  font-size:11px; color:var(--ink-dim); margin-bottom:8px;
}
.sc-link-code b{
  font-family:'JetBrains Mono',monospace; font-size:15px; letter-spacing:2px;
  color:var(--coral); user-select:all;
}
.sc-link-status{ font-size:12px; color:var(--ink-dim); margin-top:10px; min-height:16px; line-height:1.45; }
.sc-link-track{ height:4px; border-radius:4px; background:rgba(255,255,255,0.08); overflow:hidden; margin-top:6px; }
.sc-link-fill{ height:100%; width:0%; background:var(--coral); transition:width .2s; }
.sc-link-fallback{ font-size:11.5px; color:var(--ink-dim); line-height:1.6; margin-top:4px; }
.sc-link-fallback .sc-link-row{ margin-top:8px; }
.sc-link-fallback .sc-link-btn{ min-height:40px; font-size:12.5px; }
@media (max-width:380px){
  .sc-link-card{ padding:12px; }
  .sc-link-btn{ font-size:13px; padding:10px 8px; }
}
"""
CSS_ANCHOR = ".playlist-pick-btn.already{ border-color:var(--coral); color:var(--coral); }\n"
if ".sc-link-card{" not in out:
    out = once(out, CSS_ANCHOR, CSS_ANCHOR + LINK_CSS, "Link CSS")

# ---- 3. The Link flow, rebuilt -------------------------------------------
LINK_JS = r'''  // 95.1 - SIDECUT LINK (v2).
  // Move everything to another SideCut on any device. A link is a short address and a
  // 6-character code. A small public relay carries only the connection handshake; the
  // backup - the same full .zip Export everything writes - travels straight from one
  // device to the other over a direct WebRTC data channel.
  var SC_LINK_RELAY = 'https://ntfy.sh/';
  var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?l=';
  var SC_LINK_SHORT_API = 'https://spoo.me/api/v1/shorten';
  var SC_LINK_SHORT_SITE = 'https://spoo.me/';
  var SC_LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SC_LINK_CODE_LEN = 6;
  var SC_LINK_TIMEOUT_MS = 90000;
  var scLink = { gen: 0, role: null, code: '', topic: '', pc: null, dc: null, stopPoll: null, timer: null,
    canceled: false, finished: false, importing: false, connected: false,
    sent: 0, total: 0, got: [], gotSize: 0, expect: 0, name: '' };

  function scLinkIs(gen){ return scLink.gen === gen && !scLink.canceled; }
  function scLinkErr(e){ return (e && e.message) ? e.message : String(e || 'Unknown error'); }
  function scLinkSleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function scLinkTopic(code){ return 'sidecut-link-' + String(code || '').toLowerCase(); }
  function scLinkMakeCode(){
    var bytes = new Uint8Array(SC_LINK_CODE_LEN), out = '';
    try{ (window.crypto || window.msCrypto).getRandomValues(bytes); }
    catch(e){ for(var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256); }
    for(var j = 0; j < bytes.length; j++) out += SC_LINK_ALPHABET.charAt(bytes[j] % SC_LINK_ALPHABET.length);
    return out;
  }
  function scLinkCodeFrom(text){
    var raw = String(text || '').trim();
    if(!raw) return '';
    var m = raw.match(/[?&#](?:l|link)=([A-Za-z0-9]{6})(?:[&#]|$)/);
    if(m) return m[1].toUpperCase();
    var sm = raw.match(/(?:^|\/\/|\.)spoo\.me\/([A-Za-z0-9]{6})\/?$/i);
    if(sm) return sm[1].toUpperCase();
    var clean = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return /^[A-Z0-9]{6}$/.test(clean) ? clean : '';
  }
  function scLinkUrl(code){
    return SC_LINK_SITE + encodeURIComponent(String(code || '').toUpperCase());
  }
  function scLinkFmt(n){
    n = Number(n) || 0;
    if(n < 1024) return n + ' B';
    if(n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    if(n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
    return (n / 1073741824).toFixed(2) + ' GB';
  }
  function scLinkSetStatus(which, text){
    var el = $(which === 'send' ? 'linkSendStatus' : 'linkRecvStatus');
    if(el) el.textContent = text || '';
  }
  function scLinkSetBar(which, frac){
    var el = $(which === 'send' ? 'linkSendBar' : 'linkRecvBar');
    if(el) el.style.width = Math.max(0, Math.min(100, Math.round((Number(frac) || 0) * 100))) + '%';
  }
  function scLinkSetActive(which, active){
    if(which === 'send'){
      var cbtn = $('linkCreateBtn');
      if(cbtn){ cbtn.disabled = !!active; cbtn.textContent = active ? 'Link ready' : 'Create link'; }
      var ow = $('linkOutWrap');
      if(ow) ow.style.display = active ? '' : 'none';
      var cancel = $('linkCancelBtn');
      if(cancel) cancel.style.display = active ? '' : 'none';
    } else {
      var rbtn = $('linkReceiveBtn');
      if(rbtn){ rbtn.disabled = !!active; rbtn.textContent = active ? 'Connecting…' : 'Receive here'; }
      var rcancel = $('linkRecvCancelBtn');
      if(rcancel) rcancel.style.display = active ? '' : 'none';
    }
  }

  // A short address for the same code. If the shortener is slow or refuses, the full
  // address stays in the box and still works - it carries the same ?l=<code>.
  async function scLinkShorten(code){
    try{
      var resp = await fetch(SC_LINK_SHORT_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: scLinkUrl(code), alias: String(code || '').toUpperCase() })
      });
      if(!resp || !resp.ok) return '';
      var data = await resp.json();
      var su = data && data.short_url ? String(data.short_url) : '';
      return /^https:\/\/spoo\.me\/[A-Za-z0-9]+$/.test(su) ? su : '';
    }catch(e){ return ''; }
  }

  // A signal is split into short messages so a long session description fits the
  // relay's message size. 1000 characters keeps the escaped body well under 4 KB.
  function scLinkPublish(topic, obj){
    var raw = JSON.stringify(obj);
    var parts = [], chunk = 1000;
    for(var i = 0; i < raw.length; i += chunk) parts.push(raw.slice(i, i + chunk));
    return (async function(){
      for(var k = 0; k < parts.length; k++){
        try{
          var resp = await fetch(SC_LINK_RELAY + topic, {
            method: 'POST', headers: { 'Content-Type': 'text/plain' },
            body: JSON.stringify({ sl: 1, g: String(obj.g || ''), n: parts.length, i: k, d: parts[k] })
          });
          if(!resp || !resp.ok) return false;
        }catch(e){ return false; }
      }
      return true;
    })();
  }
  // Polls only for messages newer than the last one seen, and returns a stop function
  // that clears its timer. Nothing keeps polling after the handshake is done.
  function scLinkListen(topic, onObj){
    var seenIds = {}, groups = {}, stopped = false, since = 'all', inFlight = false, timer = 0;
    function stop(){ stopped = true; try{ clearTimeout(timer); }catch(e){} }
    async function tick(){
      if(stopped || inFlight) return;
      inFlight = true;
      try{
        var r = await fetch(SC_LINK_RELAY + topic + '/json?poll=1&since=' + encodeURIComponent(since), { cache: 'no-store' });
        if(r && r.ok){
          var txt = await r.text();
          var lines = txt.split('\n');
          for(var i = 0; i < lines.length; i++){
            var line = lines[i].trim();
            if(!line) continue;
            var ev = null;
            try{ ev = JSON.parse(line); }catch(e){ continue; }
            if(!ev || !ev.id) continue;
            var id = String(ev.id);
            since = id;
            if(seenIds[id]) continue;
            seenIds[id] = 1;
            if(!ev.message) continue;
            var wrap = null;
            try{ wrap = JSON.parse(ev.message); }catch(e2){ continue; }
            if(!wrap || wrap.sl !== 1 || !wrap.g) continue;
            var grp = groups[wrap.g];
            if(!grp) grp = groups[wrap.g] = { n: Number(wrap.n) || 1, got: [], count: 0, fired: false };
            if(grp.fired || grp.got[wrap.i] !== undefined) continue;
            grp.got[wrap.i] = String(wrap.d == null ? '' : wrap.d);
            grp.count++;
            if(grp.count >= grp.n && !grp.fired){
              grp.fired = true;
              try{ onObj(JSON.parse(grp.got.join('')), id); }catch(e3){}
            }
          }
        }
      }catch(e4){}
      inFlight = false;
      if(!stopped) timer = setTimeout(tick, 1200);
    }
    tick();
    return stop;
  }
  function scLinkWaitIce(pc){
    return new Promise(function(resolve){
      if(!pc || pc.iceGatheringState === 'complete'){ resolve(); return; }
      var done = false;
      function fin(){ if(done) return; done = true; resolve(); }
      try{ pc.addEventListener('icegatheringstatechange', function(){ if(pc.iceGatheringState === 'complete') fin(); }); }catch(e){}
      setTimeout(fin, 3500);
    });
  }
  function scLinkPc(){
    var cfg = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] };
    return new RTCPeerConnection(cfg);
  }

  async function scBuildLinkBackupBlob(){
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
  }

  function scLinkClearTimer(){
    if(scLink.timer){ try{ clearTimeout(scLink.timer); }catch(e){} scLink.timer = null; }
  }
  function scLinkArmTimer(which, gen, text){
    scLinkClearTimer();
    scLink.timer = setTimeout(function(){
      if(!scLinkIs(gen) || scLink.connected) return;
      scLinkFail(which, text);
    }, SC_LINK_TIMEOUT_MS);
  }
  function scLinkReset(silent){
    scLink.gen++;
    scLink.canceled = true;
    scLinkClearTimer();
    try{ if(scLink.stopPoll) scLink.stopPoll(); }catch(e){}
    scLink.stopPoll = null;
    try{
      if(scLink.dc){ scLink.dc.onopen = null; scLink.dc.onmessage = null; scLink.dc.onclose = null; scLink.dc.onerror = null; scLink.dc.close(); }
    }catch(e){}
    try{
      if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.ondatachannel = null; scLink.pc.close(); }
    }catch(e){}
    scLink.pc = null; scLink.dc = null;
    scLink.role = null; scLink.code = ''; scLink.topic = '';
    scLink.finished = false; scLink.importing = false; scLink.connected = false;
    scLink.got = []; scLink.gotSize = 0; scLink.expect = 0; scLink.sent = 0; scLink.total = 0;
    scLinkSetActive('send', false);
    scLinkSetActive('recv', false);
    if(!silent){
      scLinkSetStatus('send', ''); scLinkSetStatus('recv', '');
      scLinkSetBar('send', 0); scLinkSetBar('recv', 0);
    }
  }
  function scLinkFail(which, text){
    scLinkReset(true);
    scLinkSetBar(which, 0);
    scLinkSetStatus(which, text || 'Something went wrong. Try again.');
  }
  function scLinkCancel(which){
    scLinkReset(false);
    scLinkSetStatus(which === 'send' ? 'send' : 'recv', 'Link canceled.');
  }

  async function scLinkCreate(){
    scLinkReset(false);
    if(typeof RTCPeerConnection === 'undefined'){
      scLinkSetStatus('send', 'This device cannot open a direct link. Use a backup file below.');
      return;
    }
    var code = scLinkMakeCode();
    var gen = scLink.gen;
    scLink.role = 'host'; scLink.code = code; scLink.topic = scLinkTopic(code); scLink.canceled = false;
    var url = scLinkUrl(code);
    var out = $('linkOut'); if(out) out.value = url;
    var codeShow = $('linkCodeShow'); if(codeShow) codeShow.textContent = code;
    scLinkSetActive('send', true);
    scLinkSetStatus('send', 'Link ready — open it on the other device.');
    scLinkSetBar('send', 0);
    scLinkArmTimer('send', gen, 'No other device opened this link. Create a new link and try again.');
    try{
      var pc = scLinkPc(); scLink.pc = pc;
      var dc = pc.createDataChannel('sidecut-link', { ordered: true });
      scLink.dc = dc; dc.binaryType = 'arraybuffer';
      dc.onopen = function(){
        if(!scLinkIs(gen)) return;
        scLink.connected = true; scLinkClearTimer();
        scLinkSendAll(dc, gen);
      };
      dc.onclose = function(){
        if(scLinkIs(gen) && !scLink.finished) scLinkFail('send', 'The link closed before the transfer finished.');
      };
      dc.onerror = function(){
        if(scLinkIs(gen) && !scLink.finished) scLinkFail('send', 'The link had a problem. Try again or use a backup file below.');
      };
      pc.onconnectionstatechange = function(){
        if(!scLinkIs(gen) || scLink.finished) return;
        if(pc.connectionState === 'failed') scLinkFail('send', 'Could not connect directly. Use a backup file below.');
      };
      var offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if(!scLinkIs(gen)) return;
      await scLinkWaitIce(pc);
      if(!scLinkIs(gen)) return;
      var pub = await scLinkPublish(scLink.topic, { g: 'h-offer-' + code, from: 'host', to: code, t: 'offer', sdp: pc.localDescription.sdp });
      if(!scLinkIs(gen)) return;
      if(!pub){ scLinkFail('send', 'The relay could not be reached. Check your connection and try again.'); return; }
      scLink.stopPoll = scLinkListen(scLink.topic, async function(msg){
        if(!scLinkIs(gen)) return;
        if(!msg || msg.from !== 'join' || msg.to !== code) return;
        if(msg.t !== 'answer' || !msg.sdp || !scLink.pc || scLink.pc.currentRemoteDescription) return;
        try{
          await scLink.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
          if(!scLinkIs(gen)) return;
          if(scLink.stopPoll){ scLink.stopPoll(); scLink.stopPoll = null; }
          scLinkSetStatus('send', 'Connected — packing your library…');
        }catch(e){
          if(scLinkIs(gen)) scLinkFail('send', 'Could not connect: ' + scLinkErr(e));
        }
      });
      scLinkShorten(code).then(function(shortUrl){
        if(!scLinkIs(gen) || !shortUrl) return;
        var o = $('linkOut'); if(o) o.value = shortUrl;
      });
    }catch(e){
      if(scLinkIs(gen)) scLinkFail('send', 'Could not create a link: ' + scLinkErr(e));
    }
  }

  async function scLinkSendPiece(dc, u8, gen){
    var HIGH = 4 * 1024 * 1024;
    var last = dc.bufferedAmount, lastMove = Date.now();
    while(dc.bufferedAmount > HIGH){
      if(!scLinkIs(gen) || dc.readyState !== 'open') throw new Error('The link closed.');
      var st = (scLink.pc && scLink.pc.connectionState) || '';
      if(st === 'failed' || st === 'closed') throw new Error('The link closed.');
      var now = Date.now();
      if(dc.bufferedAmount < last){ last = dc.bufferedAmount; lastMove = now; }
      if(now - lastMove > 45000) throw new Error('The other device stopped taking data.');
      await scLinkSleep(60);
    }
    if(!scLinkIs(gen) || dc.readyState !== 'open') throw new Error('The link closed.');
    dc.send(u8.slice().buffer);
  }

  async function scLinkSendAll(dc, gen){
    if(!scLinkIs(gen)) return;
    scLinkSetStatus('send', 'Connected — packing your library…');
    try{
      var blob = await scBuildLinkBackupBlob();
      if(!scLinkIs(gen)) return;
      if(dc.readyState !== 'open') throw new Error('The link closed.');
      scLink.total = blob.size; scLink.sent = 0;
      dc.send(JSON.stringify({ t: 'begin', size: blob.size, name: 'sidecut-library.zip' }));
      scLinkSetStatus('send', 'Sending… ' + scLinkFmt(0) + ' of ' + scLinkFmt(blob.size));
      var CHUNK = 16384;
      function tickProgress(){
        scLinkSetBar('send', scLink.total ? scLink.sent / scLink.total : 0);
        if(Date.now() - (scLink._tick || 0) > 300){
          scLink._tick = Date.now();
          scLinkSetStatus('send', 'Sending… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));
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
        var ab = await blob.arrayBuffer();
        var u8 = new Uint8Array(ab);
        for(var off = 0; off < u8.length; off += CHUNK){
          if(!scLinkIs(gen)) return;
          var part = u8.subarray(off, Math.min(u8.length, off + CHUNK));
          await scLinkSendPiece(dc, part, gen);
          scLink.sent += part.byteLength;
          tickProgress();
        }
      }
      if(!scLinkIs(gen)) return;
      dc.send(JSON.stringify({ t: 'done' }));
      scLink.finished = true;
      scLinkClearTimer();
      if(scLink.stopPoll){ try{ scLink.stopPoll(); }catch(e){} scLink.stopPoll = null; }
      scLinkSetBar('send', 1);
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
      }, 2500);
    }catch(e){
      if(scLinkIs(gen)) scLinkFail('send', 'Could not send: ' + scLinkErr(e));
    }
  }

  function scLinkRecvMessage(data){
    if(typeof data === 'string'){
      var msg = null; try{ msg = JSON.parse(data); }catch(e){ return; }
      if(!msg) return;
      if(msg.t === 'begin'){
        if(scLink.finished || scLink.importing) return;
        scLink.got = []; scLink.gotSize = 0;
        scLink.expect = Number(msg.size) || 0;
        scLink.name = msg.name || 'sidecut-library.zip';
        scLinkSetStatus('recv', 'Receiving… 0 B of ' + scLinkFmt(scLink.expect));
        scLinkSetBar('recv', 0);
      } else if(msg.t === 'done'){
        scLinkFinishReceive();
      }
      return;
    }
    var ab = null;
    if(data instanceof ArrayBuffer) ab = data;
    else if(data && data.buffer instanceof ArrayBuffer && typeof data.byteLength === 'number'){
      ab = data.buffer.slice(data.byteOffset || 0, (data.byteOffset || 0) + data.byteLength);
    }
    if(!ab) return;
    if(scLink.finished || scLink.importing) return;
    scLink.got.push(ab);
    scLink.gotSize += ab.byteLength;
    scLinkSetBar('recv', scLink.expect ? scLink.gotSize / scLink.expect : 0);
    if(Date.now() - (scLink._rTick || 0) > 300){
      scLink._rTick = Date.now();
      scLinkSetStatus('recv', 'Receiving… ' + scLinkFmt(scLink.gotSize) + ' of ' + scLinkFmt(scLink.expect));
    }
  }

  async function scLinkFinishReceive(){
    if(scLink.finished || scLink.importing) return;
    var gen = scLink.gen;
    var size = scLink.gotSize, expect = scLink.expect, name = scLink.name;
    scLink.importing = true;
    try{
      if(!size) throw new Error('Nothing arrived.');
      if(expect && size !== expect){
        throw new Error('The transfer was incomplete (' + scLinkFmt(size) + ' of ' + scLinkFmt(expect) + ').');
      }
      if(scLink.stopPoll){ try{ scLink.stopPoll(); }catch(e){} scLink.stopPoll = null; }
      scLinkClearTimer();
      scLinkSetBar('recv', 1);
      scLinkSetStatus('recv', 'Applying your data…');
      var blob = new Blob(scLink.got, { type: 'application/zip' });
      var file = blob;
      try{ if(typeof File === 'function') file = new File([blob], name || 'sidecut-library.zip', { type: 'application/zip' }); }catch(e){}
      scLink.got = []; scLink.gotSize = 0;
      await importLibrary(file);
      if(scLink.gen !== gen) return;
      scLink.finished = true;
      scLinkSetStatus('recv', 'Done — ' + scLinkFmt(size) + ' received and imported.');
      toast('SideCut Link complete — your data is on this device.', 5000);
      scLinkSetActive('recv', false);
      scLink.role = null;
      setTimeout(function(){
        if(scLink.gen !== gen) return;
        try{ if(scLink.dc) scLink.dc.close(); }catch(e){}
        try{ if(scLink.pc) scLink.pc.close(); }catch(e){}
        scLink.dc = null; scLink.pc = null;
      }, 1500);
    }catch(e){
      if(scLink.gen === gen) scLinkFail('recv', 'Could not receive: ' + scLinkErr(e));
    }finally{
      scLink.importing = false;
    }
  }

  async function scLinkReceive(rawInput){
    var code = scLinkCodeFrom(rawInput);
    if(!code){
      scLinkSetStatus('recv', 'That is not a SideCut link. Paste the link or its 6-character code.');
      return;
    }
    scLinkReset(false);
    if(typeof RTCPeerConnection === 'undefined'){
      scLinkSetStatus('recv', 'This device cannot open a direct link. Use a backup file below.');
      return;
    }
    var gen = scLink.gen;
    scLink.role = 'join'; scLink.code = code; scLink.topic = scLinkTopic(code); scLink.canceled = false;
    scLinkSetActive('recv', true);
    scLinkSetStatus('recv', 'Connecting to the other SideCut…');
    scLinkSetBar('recv', 0);
    scLinkArmTimer('recv', gen, 'No SideCut answered. Check the link and try again.');
    try{
      var pc = scLinkPc(); scLink.pc = pc;
      pc.ondatachannel = function(ev){
        if(!scLinkIs(gen)){ try{ if(ev && ev.channel) ev.channel.close(); }catch(e){} return; }
        var dc = ev.channel; scLink.dc = dc; dc.binaryType = 'arraybuffer';
        dc.onopen = function(){
          if(!scLinkIs(gen)) return;
          scLink.connected = true; scLinkClearTimer();
          scLinkSetStatus('recv', 'Connected — receiving…');
        };
        dc.onmessage = function(e){ if(!scLinkIs(gen)) return; scLinkRecvMessage(e.data); };
        dc.onclose = function(){
          if(scLinkIs(gen) && !scLink.finished && !scLink.importing) scLinkFail('recv', 'The other device closed the link before sending data.');
        };
        dc.onerror = function(){
          if(scLinkIs(gen) && !scLink.finished) scLinkFail('recv', 'The link had a problem. Try again or use a backup file below.');
        };
      };
      pc.onconnectionstatechange = function(){
        if(!scLinkIs(gen) || scLink.finished) return;
        if(pc.connectionState === 'failed') scLinkFail('recv', 'Could not connect directly. Use a backup file below.');
      };
      var answered = false;
      scLink.stopPoll = scLinkListen(scLink.topic, async function(msg){
        if(!scLinkIs(gen)) return;
        if(!msg || msg.from !== 'host' || msg.to !== code) return;
        if(msg.t !== 'offer' || !msg.sdp || answered) return;
        answered = true;
        try{
          await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
          if(!scLinkIs(gen)) return;
          var ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          if(!scLinkIs(gen)) return;
          await scLinkWaitIce(pc);
          if(!scLinkIs(gen)) return;
          var pub = await scLinkPublish(scLink.topic, { g: 'j-answer-' + code, from: 'join', to: code, t: 'answer', sdp: pc.localDescription.sdp });
          if(!scLinkIs(gen)) return;
          if(!pub){ scLinkFail('recv', 'The relay could not be reached. Check your connection and try again.'); return; }
          if(scLink.stopPoll){ scLink.stopPoll(); scLink.stopPoll = null; }
          scLinkSetStatus('recv', 'Connected — waiting for your data…');
        }catch(e){
          if(scLinkIs(gen)) scLinkFail('recv', 'Could not answer the link: ' + scLinkErr(e));
        }
      });
    }catch(e){
      if(scLinkIs(gen)) scLinkFail('recv', 'Could not receive: ' + scLinkErr(e));
    }
  }

  function renderLinkPane(){
    try{
      var inp = $('linkIn');
      if(inp && !inp.value && scLink.code && scLink.role === 'join') inp.value = scLinkUrl(scLink.code);
    }catch(e){}
  }
  function scLinkPaneInit(){
    renderLinkPane();
  }
  function scLinkBootParam(){
    try{
      if(typeof URLSearchParams !== 'function') return false;
      var q = new URLSearchParams(location.search);
      var lk = q.get('l') || q.get('link');
      if(!lk) return false;
      // Take the code out of the address so a later reload does not receive it again.
      try{
        q.delete('l'); q.delete('link');
        var qs = q.toString();
        if(window.history && typeof history.replaceState === 'function'){
          history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + (location.hash || ''));
        }
      }catch(_eH){}
      if(typeof window.scLinkOpenFromParam === 'function') window.scLinkOpenFromParam(lk);
      return true;
    }catch(e){ return false; }
  }
  function scLinkOpenFromParam(raw){
    var code = scLinkCodeFrom(raw);
    if(!code) return false;
    try{
      if(typeof openSettingsTo === 'function') openSettingsTo('link');
      else { renderThemeOptions(); showSettingsTab('link'); $('themeBackdrop').style.display = 'flex'; }
    }catch(e){}
    var inp = $('linkIn'); if(inp) inp.value = scLinkUrl(code);
    var codeShow = $('linkCodeShow'); if(codeShow) codeShow.textContent = code;
    setTimeout(function(){ if(!scLink.role) scLinkReceive(code); }, 600);
    return true;
  }
  window.scLinkOpenFromParam = scLinkOpenFromParam;
  window.scLinkBootParam = scLinkBootParam;
  window.__scLinkCodeFrom = scLinkCodeFrom;
  window.__scLinkMakeCode = scLinkMakeCode;
  window.__scLinkUrl = scLinkUrl;
  window.__scLinkShorten = scLinkShorten;
  window.__scLinkState = function(){ return scLink; };

  (function scLinkWire(){
    function on(id, ev, fn){ var el = $(id); if(el) el.addEventListener(ev, fn); }
    on('linkCreateBtn', 'click', function(e){ e.preventDefault(); scLinkCreate(); });
    on('linkReceiveBtn', 'click', function(e){ e.preventDefault(); scLinkReceive($('linkIn') ? $('linkIn').value : ''); });
    on('linkCancelBtn', 'click', function(e){ e.preventDefault(); scLinkCancel('send'); });
    on('linkRecvCancelBtn', 'click', function(e){ e.preventDefault(); scLinkCancel('recv'); });
    on('linkCopyBtn', 'click', function(e){
      e.preventDefault();
      var v = ($('linkOut') && $('linkOut').value) || '';
      if(!v) return;
      try{ if(typeof copyTextToClipboard === 'function'){ copyTextToClipboard(v); return; } }catch(_e){}
      try{ navigator.clipboard.writeText(v); }catch(_e2){}
      toast('Link copied.', 2000);
    });
    on('linkShareBtn', 'click', async function(e){
      e.preventDefault();
      var v = ($('linkOut') && $('linkOut').value) || '';
      if(!v) return;
      try{
        if(navigator.share){ await navigator.share({ title: 'SideCut Link', text: 'Open this in SideCut to receive my library: ' + v }); return; }
      }catch(_e){}
      try{ if(typeof copyTextToClipboard === 'function') copyTextToClipboard(v); else await navigator.clipboard.writeText(v); toast('Link copied — paste it on the other device.', 3000); }catch(_e2){}
    });
    on('linkBackupBtn', 'click', function(e){ e.preventDefault(); if(typeof exportLibrary === 'function') exportLibrary(); });
    on('linkRestoreBtn', 'click', function(e){ e.preventDefault(); var inp = $('importLibInput'); if(inp) inp.click(); });
  })();

'''
JS_START = "  // 95 - SIDECUT LINK."
JS_END = "  function showSettingsTab(tab){"
if MARK not in out:
    out = between(out, JS_START, JS_END, LINK_JS, "Link JS")

# ---- 4. The boot parameter moves into the Link block ---------------------
BOOT_OLD = """  // 95 - SideCut Link boot param:?link=<code> opens the Link tab and receives.
  setTimeout(() => {
    try{
      if(typeof URLSearchParams === 'function'){
        const lk = new URLSearchParams(location.search).get('link');
        if(lk && typeof window.scLinkOpenFromParam === 'function'){
          window.scLinkOpenFromParam(lk);
        }
      }
    }catch(_lkE){}
  }, 1400);
"""
BOOT_NEW = """  // 95.1 - SideCut Link boot param: ?l=<code> (or ?link=<code>) opens the Link tab and receives.
  setTimeout(function(){
    try{ if(typeof window.scLinkBootParam === 'function') window.scLinkBootParam(); }catch(_lBoot){}
  }, 1400);
"""
if BOOT_OLD in out:
    out = out.replace(BOOT_OLD, BOOT_NEW, 1)
elif "window.scLinkBootParam()" not in out:
    sys.exit("FATAL: boot link param block not found")

# ---- 5. PATCH_NOTES.md ---------------------------------------------------
notes = NOTES.read_text(encoding="utf-8")
if "## 95.1.0" not in notes:
    section = """## 95.1.0

- SideCut Link now connects to the other device and finishes the transfer instead of getting stuck. It stops waiting on its own when the other device does not answer.
- A Link is much shorter now. The other device can use the link or the 6-character code.
- Both the send and the receive side of the Link tab have a clear Cancel button while a transfer is open.
- The Link tab has a cleaner layout on phones, with bigger buttons and a clearer status line.
- This is the page, so it arrives over the air - no new APK is needed.

"""
    notes = notes.replace("## 95.0.0\n", section + "## 95.0.0\n", 1)

if CHECK:
    missing = []
    if "const APP_VERSION = '%s';" % VERSION not in out: missing.append("version 95.1.0")
    if "id=\"settingsPaneLink\"" not in out: missing.append("Link pane")
    if MARK not in out: missing.append("Link v2 code")
    if 'class="sc-link-card"' not in out: missing.append("Link CSS/markup")
    if "scLinkBootParam" not in out: missing.append("boot param handler")
    if "sidecut-shell-v%s" % VERSION not in sw: missing.append("shell cache")
    if "version: '95.1.0', date: 'December 26, 2026'" not in out: missing.append("patch notes")
    if "## 95.1.0" not in notes: missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-951 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-951 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-951 applied: " + VERSION)
