#!/usr/bin/env python3
r"""95.5.0 - SideCut Sync: two devices, same library, no account, quiet finish.

The owner's ask: "add like a SideCut sync where if you want the same data on both
devices without an account it can just sync your stuff from both devices this
should be done quietly".

  * A new "Sync both ways" button in Settings > Link creates a normal SideCut
    Link that carries `sync: true` in its offer. Opening that link (or its code)
    on the other device automatically runs the two-way sync; no extra button or
    account is needed on the joining device.
  * The connection sends the host's library to the join device, the join device
    imports it quietly, then packs its merged library and sends it back on the
    same connection. The host imports that quietly. Both devices end with the
    union of songs, covers, playlists, albums, stats and settings.
  * The relay fallback carries both directions too: host -> join on data/ack,
    join -> host on data-r/ack-r with rbegin2.
  * Quiet means: importLibrary gets a `quiet` option that skips its toast and
    does not jump to the Library screen; sync has no finish toast and no Home
    result card. The existing progress card stays for the running transfer.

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

VERSION = "95.5.0"
OLD_VERSION = "95.4.1"


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


def between(text, start, end, new, label, marker=None):
    if marker and marker in text:
        return text
    a = text.find(start)
    b = text.find(end, a + len(start)) if a != -1 else -1
    if a == -1 or b == -1:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text[:a] + new + text[b:]


# ---------------------------------------------------------------------------
# Version, shell cache, changelog, PATCH_NOTES.md
# ---------------------------------------------------------------------------
out = once(out, "const APP_VERSION = '95.4.1';", "const APP_VERSION = '95.5.0';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.4.1", "sidecut-shell-v95.5.0", "sw cache")

NOTE = r"""  { version: '95.5.0', date: 'December 30, 2026', title: 'SideCut Sync keeps two devices the same without an account', items: [
      'SideCut Link now has a Sync both ways button. Create a sync link on one device and open it on the other: both devices send their songs, covers, playlists, albums, stats and settings to each other, and both end up with the same library.',
      'Sync needs no account and no sign-in. It runs quietly: no popup or toast when it finishes.',
      'A sync link sends in both directions over the same connection, and falls back to the relay in both directions when a direct connection is blocked.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.4.1'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.4.1'", CH_ANCHOR + NOTE + "  { version: '95.4.1'", 1)

PATCH_NOTE = """## 95.5.0

- SideCut Link now has a Sync both ways button. Create a sync link on one device and open it on the other: both devices send their songs, covers, playlists, albums, stats and settings to each other, and both end up with the same library.
- Sync needs no account and no sign-in. It runs quietly: no popup or toast when it finishes.
- A sync link sends in both directions over the same connection, and falls back to the relay in both directions when a direct connection is blocked.
- This is the page, so it arrives over the air - no new APK is needed.

"""
if "## 95.5.0\n" not in notes:
    if "## 95.4.1\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.4.1\n", PATCH_NOTE + "## 95.4.1\n", 1)

# ---------------------------------------------------------------------------
# Markup: Sync both ways button in the Link send card
# ---------------------------------------------------------------------------
out = once(out,
    "      <div class=\"sc-link-card\">\n"
    "        <div class=\"sc-link-title\">Send from this device</div>\n"
    "        <div class=\"sc-link-sub\">Create a link. On the other device, open Settings &rarr; Link, then paste the link or type the code.</div>\n"
    "        <button class=\"sc-link-btn sc-link-primary\" id=\"linkCreateBtn\">Create link</button>",
    "      <div class=\"sc-link-card\">\n"
    "        <div class=\"sc-link-title\">Send or sync from this device</div>\n"
    "        <div class=\"sc-link-sub\">Create a link to send one way, or sync both ways. On the other device, open Settings &rarr; Link, then paste the link or type the code.</div>\n"
    "        <button class=\"sc-link-btn sc-link-primary\" id=\"linkCreateBtn\">Create link</button>\n"
    "        <button class=\"sc-link-btn\" id=\"linkSyncBtn\" style=\"margin-top:8px; border-color:var(--coral); color:var(--coral); background:none;\">Sync both ways</button>\n"
    "        <div class=\"sc-link-sub\" style=\"margin-top:8px; margin-bottom:0;\">Sync has no account. It keeps the same songs, playlists, covers, stats and settings on both devices, and finishes quietly.</div>",
    "Link send/sync card")

out = once(out,
    "        <div class=\"sc-link-title\">Receive on this device</div>\n"
    "        <div class=\"sc-link-sub\">Paste the link from the other device, or type its 6-character code.</div>",
    "        <div class=\"sc-link-title\">Receive or sync on this device</div>\n"
    "        <div class=\"sc-link-sub\">Paste the link from the other device, or type its 6-character code. A sync link syncs both ways automatically.</div>",
    "Link receive/sync copy")

# ---------------------------------------------------------------------------
# State fields, active button, progress titles, reset
# ---------------------------------------------------------------------------
out = once(out,
    "    answered: false, mode: '', relayStarted: false,",
    "    answered: false, mode: '', relayStarted: false, sync: false, syncStage: '', relayRecvActive: false,",
    "scLink state sync fields")

out = once(out,
    "      var cbtn = $('linkCreateBtn');\n"
    "      if(cbtn){ cbtn.disabled = !!active; cbtn.textContent = active ? 'Link ready' : 'Create link'; }",
    "      var cbtn = $('linkCreateBtn');\n"
    "      if(cbtn){ cbtn.disabled = !!active; cbtn.textContent = (active && !scLink.sync) ? 'Link ready' : 'Create link'; }\n"
    "      var sbtn = $('linkSyncBtn');\n"
    "      if(sbtn){ sbtn.disabled = !!active; sbtn.textContent = (active && scLink.sync) ? 'Sync ready' : 'Sync both ways'; }",
    "Link active buttons")

out = once(out,
    "  function scLinkActiveRole(){\n"
    "    try{\n"
    "      if(scLink.packing) return 'send';\n"
    "      if(scLink.importing) return 'recv';\n"
    "      if(scLink.role === 'host') return scLink.finished ? '' : 'send';\n"
    "      if(scLink.role === 'join') return scLink.finished ? '' : 'recv';\n"
    "    }catch(e){}\n"
    "    return '';\n"
    "  }",
    "  function scLinkActiveRole(){\n"
    "    try{\n"
    "      if(scLink.finished) return '';\n"
    "      if(scLink.sync && scLink.syncStage === 'host-recv') return 'recv';\n"
    "      if(scLink.sync && scLink.syncStage === 'join-send') return 'send';\n"
    "      if(scLink.packing) return 'send';\n"
    "      if(scLink.importing) return 'recv';\n"
    "      if(scLink.role === 'host') return 'send';\n"
    "      if(scLink.role === 'join') return 'recv';\n"
    "    }catch(e){}\n"
    "    return '';\n"
    "  }",
    "scLinkActiveRole sync")

out = once(out,
    "          if(t) t.textContent = role === 'send' ? 'Sending your library' : 'Receiving your library';",
    "          if(t) t.textContent = scLink.sync ? 'Syncing both devices' : (role === 'send' ? 'Sending your library' : 'Receiving your library');",
    "progress card sync title")

out = once(out,
    "        var txt = scLink.statusText || (role === 'send' ? 'Packing your library…' : 'Connecting…');\n"
    "        return `\n"
    "        <div style=\"display:flex; align-items:center; gap:10px; margin-bottom:8px;\">\n"
    "          <span style=\"font-size:18px;\">${role === 'send' ? '📤' : '📥'}</span>",
    "        var txt = scLink.statusText || (scLink.sync ? 'Syncing both devices…' : (role === 'send' ? 'Packing your library…' : 'Connecting…'));\n"
    "        return `\n"
    "        <div style=\"display:flex; align-items:center; gap:10px; margin-bottom:8px;\">\n"
    "          <span style=\"font-size:18px;\">${scLink.sync ? '🔄' : (role === 'send' ? '📤' : '📥')}</span>",
    "home sync icon/text")

out = once(out,
    "              <div style=\"font-weight:600; font-size:13.5px; color:var(--coral);\">${role === 'send' ? 'SideCut Link — sending your library' : 'SideCut Link — receiving your library'}</div>",
    "              <div style=\"font-weight:600; font-size:13.5px; color:var(--coral);\">${scLink.sync ? 'SideCut Link — syncing both devices' : (role === 'send' ? 'SideCut Link — sending your library' : 'SideCut Link — receiving your library')}</div>",
    "home sync title")

out = once(out,
    "    scLink.answered = false; scLink.mode = ''; scLink.relayStarted = false;",
    "    scLink.answered = false; scLink.mode = ''; scLink.relayStarted = false;\n"
    "    scLink.sync = false; scLink.syncStage = ''; scLink.relayRecvActive = false;",
    "reset sync fields")

# ---------------------------------------------------------------------------
# scLinkCreate: sync mode, offer flag, direct host driver, receive path
# ---------------------------------------------------------------------------
out = once(out,
    "  async function scLinkCreate(){\n"
    "    scLinkReset(false);",
    "  async function scLinkCreate(syncMode){\n"
    "    scLinkReset(false);",
    "scLinkCreate signature")

out = once(out,
    "    scLink.role = 'host'; scLink.code = code; scLink.canceled = false;\n"
    "    scLink.useSink = false;",
    "    scLink.role = 'host'; scLink.code = code; scLink.canceled = false;\n"
    "    scLink.sync = !!syncMode;\n"
    "    scLink.syncStage = '';\n"
    "    scLink.useSink = scLink.sync ? ((typeof scLinkOpfsRoot === 'function') && !!scLinkOpfsRoot()) : false;",
    "scLinkCreate sync setup")

out = once(out,
    "    scLinkSetStatus('send', 'Link ready — open it on the other device.');",
    "    scLinkSetStatus('send', scLink.sync ? 'Sync ready — open it on the other device.' : 'Link ready — open it on the other device.');",
    "scLinkCreate ready text")

out = once(out,
    "        scLinkSetStatus('send', 'Connected — packing your library…');\n"
    "        scLinkSendAll(dc, gen);\n"
    "      };",
    "        scLinkSetStatus('send', scLink.sync ? 'Connected — syncing both devices…' : 'Connected — packing your library…');\n"
    "        if(scLink.sync) scLinkSyncHostDirect(dc, gen);\n"
    "        else scLinkSendAll(dc, gen);\n"
    "      };\n"
    "      dc.onmessage = function(e){\n"
    "        if(!scLinkIs(gen)) return;\n"
    "        if(scLink.sync) scLinkRecvMessage(e.data);\n"
    "      };",
    "scLinkCreate direct sync driver")

out = once(out,
    "      var offerObj = { from: 'host', to: code, t: 'offer', sdp: pc.localDescription.sdp };",
    "      var offerObj = { from: 'host', to: code, t: 'offer', sdp: pc.localDescription.sdp, sync: !!scLink.sync };",
    "scLinkCreate offer sync flag")

# ---------------------------------------------------------------------------
# Direct unavailable: host waiting for the return leg moves to reverse relay
# ---------------------------------------------------------------------------
out = once(out,
    "  function scLinkOnDirectUnavailable(which){\n"
    "    if(scLink.role === 'host'){\n"
    "      if(scLink.relayStarted || scLink.finished) return;\n"
    "      if(!scLink.answered){ scLinkFail('send', 'The link closed before the transfer finished.'); return; }",
    "  function scLinkOnDirectUnavailable(which){\n"
    "    if(scLink.importing) return;\n"
    "    if(scLink.role === 'host'){\n"
    "      if(scLink.finished) return;\n"
    "      if(scLink.sync && scLink.syncStage === 'host-recv'){\n"
    "        if(scLink.relayStarted) return;\n"
    "        scLink.relayStarted = true;\n"
    "        scLink.mode = 'relay'; scLink.connected = false;\n"
    "        scLinkClearTimer(); scLinkClearDirect(); scLinkStopRepublish();\n"
    "        try{ if(scLink.dc){ scLink.dc.onopen = null; scLink.dc.onmessage = null; scLink.dc.onclose = null; scLink.dc.onerror = null; scLink.dc.close(); } }catch(e){}\n"
    "        try{ if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.ondatachannel = null; scLink.pc.close(); } }catch(e){}\n"
    "        scLink.dc = null; scLink.pc = null;\n"
    "        scLink.relayRecvActive = false;\n"
    "        scLinkSetStatus('recv', 'Direct link closed — waiting for the relay…');\n"
    "        scLinkRelayReceiveStart(scLink.gen, { reverse: true });\n"
    "        return;\n"
    "      }\n"
    "      if(scLink.relayStarted) return;\n"
    "      if(!scLink.answered){ scLinkFail('send', 'The link closed before the transfer finished.'); return; }",
    "direct unavailable host-recv relay")

out = once(out,
    "    } else {\n"
    "      if(scLink.mode === 'relay' || scLink.finished || scLink.importing) return;\n"
    "      scLinkSetStatus('recv', 'Direct link blocked — waiting for the relay…');\n"
    "    }",
    "    } else {\n"
    "      if(scLink.mode === 'relay' || scLink.finished || scLink.importing) return;\n"
    "      if(scLink.sync && scLink.syncStage === 'join-send') return;\n"
    "      scLinkSetStatus('recv', 'Direct link blocked — waiting for the relay…');\n"
    "    }",
    "direct unavailable join-send")

# ---------------------------------------------------------------------------
# Relay send + receive: direction-aware helpers for both sync legs
# ---------------------------------------------------------------------------
NEW_RELAY_SEND = r"""  // 95.5 - move one packed backup over the relay in one direction. The caller
  // decides what happens after the last chunk (finish, or wait for the return leg).
  async function scLinkRelaySendBlob(gen, blob, opts){
    opts = opts || {};
    var reverse = !!opts.reverse;
    var dataTopic = scLinkTopic(scLink.code, reverse ? 'data-r' : 'data');
    var ackTopic = scLinkTopic(scLink.code, reverse ? 'ack-r' : 'ack');
    var beginType = reverse ? 'rbegin2' : 'rbegin';
    var total = blob && blob.size;
    if(!total) throw new Error('Your library is empty.');
    var label = opts.label || (reverse ? 'Syncing the other way over the relay…' : (scLink.sync ? 'Syncing over the relay…' : 'Sending over the relay…'));
    scLink.total = total; scLink.sent = 0;
    scLinkSetStatus('send', label);
    scLinkSetBar('send', SC_LINK_PACK_SPAN);
    scLink._tick = 0; scLink._barTick = 0; scLink._paintTick = 0;
    var waiters = {};
    var list = scLink.brokers || [];
    for(var i = 0; i < list.length; i++){
      (function(b){
        if(!b.client) return;
        try{
          b.client.subscribe(ackTopic, function(payload){
            if(!scLinkIs(gen) || scLink.finished) return;
            var idx = parseInt(scLinkDecode(payload), 10);
            if(isNaN(idx)) return;
            if(waiters[idx]){ var w = waiters[idx]; delete waiters[idx]; w(true); }
          });
        }catch(e){}
      })(list[i]);
    }
    function pickPrimary(){
      var l = scLink.brokers || [];
      for(var k = 0; k < l.length; k++){
        if(l[k] && l[k].ready && l[k].client && l[k].client.isOpen()) return l[k];
      }
      return null;
    }
    function publishOn(b, topic, payload){
      return !!(b && b.ready && b.client && b.client.isOpen() && b.client.publish(topic, payload));
    }
    function publishBegin(primary){
      return publishOn(primary, dataTopic, JSON.stringify({ from: reverse ? 'join' : 'host', to: scLink.code, t: beginType, size: total, name: 'sidecut-library.zip' }));
    }
    var primary = pickPrimary();
    if(!primary) throw new Error('The link relay is not connected.');
    publishBegin(primary);
    var totalChunks = Math.ceil(total / SC_LINK_CHUNK);
    for(var idx = 0; idx < totalChunks; idx++){
      if(!scLinkIs(gen)) return 0;
      var from = idx * SC_LINK_CHUNK;
      var chunk = new Uint8Array(await blob.slice(from, Math.min(total, from + SC_LINK_CHUNK)).arrayBuffer());
      var msgBuf = new Uint8Array(5 + chunk.length);
      msgBuf[0] = 1;
      msgBuf[1] = (idx >>> 24) & 255; msgBuf[2] = (idx >>> 16) & 255; msgBuf[3] = (idx >>> 8) & 255; msgBuf[4] = idx & 255;
      msgBuf.set(chunk, 5);
      var acked = false, tries = 0;
      while(!acked && tries < SC_LINK_ACK_TRIES){
        if(!scLinkIs(gen)) return 0;
        primary = (primary && primary.ready && primary.client && primary.client.isOpen()) ? primary : pickPrimary();
        if(!primary) throw new Error('The link relay is not connected.');
        if(idx === 0 && tries > 0) publishBegin(primary);
        var waitForAck = new Promise(function(resolve){ waiters[idx] = resolve; });
        var sentOk = publishOn(primary, dataTopic, msgBuf);
        if(sentOk){
          acked = await Promise.race([
            waitForAck,
            scLinkSleep(SC_LINK_ACK_WAIT_MS).then(function(){ return false; })
          ]);
        }
        if(!acked){ delete waiters[idx]; tries++; }
      }
      if(!acked) throw new Error('The other device stopped taking data.');
      scLink.sent = Math.min(total, from + chunk.length);
      var nowR = Date.now();
      if(nowR - (scLink._barTick || 0) > 80){
        scLink._barTick = nowR;
        scLinkSetBar('send', scLinkSendBarFrac(scLink.total ? scLink.sent / scLink.total : 0));
      }
      if(nowR - (scLink._tick || 0) > 400){
        scLink._tick = nowR;
        scLinkSetStatus('send', label + ' ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));
      }
      if(nowR - (scLink._paintTick || 0) > 80){
        scLink._paintTick = nowR;
        if(typeof scLinkYieldFrame === 'function') await scLinkYieldFrame();
      }
    }
    return total;
  }

  async function scLinkRelaySend(gen){
    if(!scLinkIs(gen) || scLink.finished) return;
    var blob;
    try{ blob = await scBuildLinkBackupBlob(); }
    catch(e){ if(scLinkIs(gen)) scLinkFail('send', (scLink.sync ? 'Could not sync your library: ' : 'Could not pack your library: ') + scLinkErr(e)); return; }
    if(!scLinkIs(gen)) return;
    try{
      await scLinkRelaySendBlob(gen, blob, {
        reverse: false,
        label: scLink.sync ? 'Syncing over the relay…' : 'Sending over the relay…'
      });
      if(!scLinkIs(gen)) return;
      if(scLink.sync && scLink.role === 'host'){
        scLink.syncStage = 'host-recv';
        scLink.relayRecvActive = false;
        scLinkSetStatus('recv', 'Waiting for the other device to sync back…');
        scLinkSetBar('recv', 0);
        scLinkRelayReceiveStart(gen, { reverse: true });
        return;
      }
      scLink.finished = true;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetBar('send', 1);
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
      }, 2500);
    }catch(e){
      if(!scLinkIs(gen)) return;
      try{ scLinkSignalPublish('h2j', { from: 'host', to: scLink.code, t: 'fail', reason: scLinkErr(e) }, 'fail-' + scLink.code + '-' + Date.now()); }catch(_eF){}
      if(scLink.sync) scLinkFail('send', 'Could not sync: ' + scLinkErr(e));
      else scLinkFail('send', 'Could not send: ' + scLinkErr(e));
    }
  }

"""
out = between(out,
    "  // The whole backup over the relay: one 64 KB chunk at a time, each one acknowledged",
    "  async function scLinkSendPiece(dc, u8, gen){",
    NEW_RELAY_SEND,
    "relay send sync helpers",
    marker="95.5 - move one packed backup over the relay")

NEW_DIRECT = r"""  async function scLinkStreamBlobOverDc(dc, blob, gen, opts){
    opts = opts || {};
    if(!scLinkIs(gen)) return 0;
    if(dc.readyState !== 'open') throw new Error('The link closed.');
    var label = opts.label || (scLink.sync ? 'Syncing your library…' : 'Sending…');
    scLink.total = blob.size; scLink.sent = 0;
    dc.send(JSON.stringify({ t: 'begin', size: blob.size, name: 'sidecut-library.zip' }));
    scLinkSetStatus('send', label + ' ' + scLinkFmt(0) + ' of ' + scLinkFmt(blob.size));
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
        scLinkSetStatus('send', label + ' ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));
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
        if(!scLinkIs(gen)) return 0;
        var step = await reader.read();
        if(step.done) break;
        if(!scLinkIs(gen)) return 0;
        var val = step.value;
        for(var o = 0; o < val.length; o += CHUNK){
          if(!scLinkIs(gen)) return 0;
          var piece = val.subarray(o, Math.min(val.length, o + CHUNK));
          await scLinkSendPiece(dc, piece, gen);
          scLink.sent += piece.byteLength;
          tickProgress();
          await paceSend();
        }
      }
    } else {
      for(var off = 0; off < blob.size; off += CHUNK){
        if(!scLinkIs(gen)) return 0;
        var buf = new Uint8Array(await blob.slice(off, Math.min(blob.size, off + CHUNK)).arrayBuffer());
        await scLinkSendPiece(dc, buf, gen);
        scLink.sent += buf.byteLength;
        tickProgress();
        await paceSend();
      }
    }
    if(!scLinkIs(gen)) return 0;
    dc.send(JSON.stringify({ t: 'done' }));
    return blob.size;
  }

  async function scLinkSendAll(dc, gen){
    if(!scLinkIs(gen)) return;
    scLinkSetStatus('send', 'Connected — packing your library…');
    var blob;
    try{ blob = await scBuildLinkBackupBlob(); }
    catch(e){
      if(scLinkIs(gen)) scLinkFail('send', 'Could not pack your library: ' + scLinkErr(e));
      return;
    }
    if(!scLinkIs(gen)) return;
    try{
      await scLinkStreamBlobOverDc(dc, blob, gen, { label: 'Sending…' });
      if(!scLinkIs(gen)) return;
      scLink.finished = true;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetBar('send', 1);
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
      }, 2500);
    }catch(e){
      if(scLinkIs(gen) && !scLink.finished) scLinkOnDirectUnavailable('send');
    }
  }

  // 95.5 - two-way direct sync: send this device's library, then wait for the
  // other device's library on the same data channel.
  async function scLinkSyncHostDirect(dc, gen){
    if(!scLinkIs(gen)) return;
    scLink.syncStage = 'host-send';
    scLinkSetStatus('send', 'Connected — packing your library to sync…');
    var blob;
    try{ blob = await scBuildLinkBackupBlob(); }
    catch(e){ if(scLinkIs(gen)) scLinkFail('send', 'Could not sync your library: ' + scLinkErr(e)); return; }
    if(!scLinkIs(gen)) return;
    try{
      await scLinkStreamBlobOverDc(dc, blob, gen, { label: 'Syncing your library…' });
      if(!scLinkIs(gen)) return;
      scLink.syncStage = 'host-recv';
      scLinkSetStatus('recv', 'Waiting for the other device to sync back…');
      scLinkSetBar('recv', 0);
    }catch(e){
      if(scLinkIs(gen) && !scLink.finished && scLink.mode !== 'relay') scLinkOnDirectUnavailable('send');
      else if(scLinkIs(gen)) scLinkFail('send', 'Could not sync: ' + scLinkErr(e));
    }
  }

  // 95.5 - the joining device finished importing the host's library; send its
  // merged library back over the same connection, or the reverse relay topics.
  async function scLinkSyncSendBack(gen){
    if(!scLinkIs(gen) || scLink.finished) return;
    scLink.syncStage = 'join-send';
    if(scLink.mode === 'relay'){
      try{
        var rblob = await scBuildLinkBackupBlob();
        if(!scLinkIs(gen)) return;
        await scLinkRelaySendBlob(gen, rblob, { reverse: true, label: 'Syncing the other way over the relay…' });
        if(!scLinkIs(gen)) return;
        scLinkFinishSyncQuiet('send', gen);
      }catch(e){ if(scLinkIs(gen)) scLinkFail('send', 'Could not sync: ' + scLinkErr(e)); }
      return;
    }
    var dc = scLink.dc;
    try{
      if(!dc || dc.readyState !== 'open') throw new Error('The link closed.');
      scLinkSetStatus('send', 'Sending your library back to sync…');
      var blob = await scBuildLinkBackupBlob();
      if(!scLinkIs(gen)) return;
      if(!scLink.dc || !dc || dc.readyState !== 'open') throw new Error('The link closed.');
      await scLinkStreamBlobOverDc(dc, blob, gen, { label: 'Syncing your library back…' });
      if(!scLinkIs(gen)) return;
      scLinkFinishSyncQuiet('send', gen);
    }catch(e){
      if(!scLinkIs(gen) || scLink.finished) return;
      if(scLink.mode === 'relay'){ scLinkFail('send', 'Could not sync: ' + scLinkErr(e)); return; }
      try{
        if(dc){ dc.onclose = null; dc.onerror = null; try{ dc.close(); }catch(_eC){} }
      }catch(_eD){}
      try{ if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.close(); } }catch(_eP){}
      scLink.dc = null; scLink.pc = null; scLink.connected = false; scLink.mode = 'relay';
      try{
        var rb = await scBuildLinkBackupBlob();
        if(!scLinkIs(gen)) return;
        await scLinkRelaySendBlob(gen, rb, { reverse: true, label: 'Syncing the other way over the relay…' });
        if(!scLinkIs(gen)) return;
        scLinkFinishSyncQuiet('send', gen);
      }catch(e2){ if(scLinkIs(gen)) scLinkFail('send', 'Could not sync: ' + scLinkErr(e2)); }
    }
  }

  // 95.5 - end a sync quietly: no toast and no Home result card.
  function scLinkFinishSyncQuiet(which, gen){
    if(scLink.gen !== gen) return;
    scLink.finished = true;
    scLink.syncStage = '';
    scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
    try{ if(scLink.stopPoll) scLink.stopPoll(); }catch(e){}
    scLink.stopPoll = null;
    scLinkSetActive('send', false);
    scLinkSetActive('recv', false);
    scLinkSetBar(which, 1);
    var msg = 'Synced — both devices now match.';
    scLink.sync = false;
    scLink.role = null;
    scLinkSetStatus(which === 'send' ? 'send' : 'recv', msg);
    try{ scLinkRefreshUI(); }catch(e){}
    var doneGen = gen;
    var doneEntry = scLink.sendEntry; scLink.sendEntry = null;
    setTimeout(function(){
      if(scLink.gen !== doneGen) return;
      try{ if(scLink.dc){ scLink.dc.onopen = null; scLink.dc.onmessage = null; scLink.dc.onclose = null; scLink.dc.onerror = null; scLink.dc.close(); } }catch(e){}
      try{ if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.ondatachannel = null; scLink.pc.close(); } }catch(e){}
      scLink.dc = null; scLink.pc = null;
      scLinkBrokersClose();
      if(doneEntry && typeof scLinkOpfsDrop === 'function') scLinkOpfsDrop(doneEntry);
    }, 1500);
  }

"""
out = between(out,
    "  async function scLinkSendAll(dc, gen){",
    "  function scLinkRecvMessage(data){",
    NEW_DIRECT,
    "direct send + sync helpers",
    marker="95.5 - two-way direct sync: send this device's library")

NEW_FINISH = r"""  async function scLinkFinishReceive(){
    if(scLink.finished || scLink.importing) return;
    var gen = scLink.gen;
    var size = scLink.gotSize, expect = scLink.expect, name = scLink.name;
    scLink.importing = true;
    var syncSendBack = false;
    try{
      if(!size) throw new Error('Nothing arrived.');
      if(expect && size !== expect){
        throw new Error('The transfer was incomplete (' + scLinkFmt(size) + ' of ' + scLinkFmt(expect) + ').');
      }
      try{ if(scLink.stopPoll) scLink.stopPoll(); }catch(e){}
      scLink.stopPoll = null;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetBar('recv', 0.99);
      scLinkSetStatus('recv', scLink.sync ? 'Syncing — applying the other device’s data… 99%' : 'Applying your data… 99%');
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
      if(scLink.sync) await importLibrary(file, null, { quiet: true });
      else await importLibrary(file);
      if(scLink.gen !== gen) return;
      // 95.5 - sync first leg: the joining device now has the union; send it back.
      if(scLink.sync && scLink.role === 'join' && scLink.syncStage !== 'join-sent'){
        syncSendBack = true;
        scLink.syncStage = 'join-recv-done';
        scLinkSetBar('recv', 1);
        scLinkSetStatus('recv', 'Synced one way — sending your library back…');
        return;
      }
      if(scLink.sync){
        scLink.importing = false;
        scLinkFinishSyncQuiet('recv', gen);
        return;
      }
      scLink.finished = true;
      var okMsg = 'Done — ' + scLinkFmt(size) + ' received and imported.';
      scLinkSetBar('recv', 1);
      scLinkSetStatus('recv', okMsg);
      toast('SideCut Link complete — your data is on this device.', 5000);
      scLinkSetActive('recv', false);
      scLink.role = null;
      if(typeof scLinkEnded === 'function') scLinkEnded(true, 'recv', okMsg);
      setTimeout(function(){
        if(scLink.gen !== gen) return;
        try{ if(scLink.dc) scLink.dc.close(); }catch(e){}
        try{ if(scLink.pc) scLink.pc.close(); }catch(e){}
        scLink.dc = null; scLink.pc = null;
        scLinkBrokersClose();
      }, 1500);
    }catch(e){
      if(scLink.gen === gen){
        if(scLink.sync) scLinkFail('recv', 'Could not sync: ' + scLinkErr(e));
        else scLinkFail('recv', 'Could not receive: ' + scLinkErr(e));
      }
    }finally{
      scLink.importing = false;
      if(syncSendBack && scLink.gen === gen) setTimeout(function(){ scLinkSyncSendBack(gen); }, 0);
    }
  }

"""
out = between(out,
    "  async function scLinkFinishReceive(){",
    "  // The receiver's side of the relay:",
    NEW_FINISH,
    "scLinkFinishReceive sync",
    marker="95.5 - sync first leg: the joining device now has the union")

NEW_RELAY_RECV = r"""  function scLinkRelayReceiveStart(gen, opts){
    opts = opts || {};
    var reverse = !!opts.reverse;
    var dataTopic = scLinkTopic(scLink.code, reverse ? 'data-r' : 'data');
    var ackTopic = scLinkTopic(scLink.code, reverse ? 'ack-r' : 'ack');
    var beginType = reverse ? 'rbegin2' : 'rbegin';
    var startLabel = scLink.sync
      ? (reverse ? 'Syncing the other way over the relay…' : 'Syncing over the relay…')
      : 'Direct link blocked — receiving over the relay…';
    var recvLabel = scLink.sync ? 'Syncing over the relay…' : 'Receiving over the relay…';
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
              if(!msg || msg.t !== beginType) return;
              if(scLink.relayRecvActive) return;
              scLink.relayRecvActive = true;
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
              scLinkSetStatus('recv', startLabel + ' 0%');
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
              scLinkSetStatus('recv', recvLabel + ' ' + scLinkFmt(bytes) + ' of ' + scLinkFmt(scLink.expect) + ' (' + Math.round(scLink.expect ? bytes / scLink.expect * 100 : 0) + '%)');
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
out = between(out,
    "  // The receiver's side of the relay: text JSON {t:'rbegin'} starts a run, then each",
    "  async function scLinkReceive(rawInput){",
    NEW_RELAY_RECV,
    "relay receive sync directions",
    marker="function scLinkRelayReceiveStart(gen, opts){")

# ---------------------------------------------------------------------------
# scLinkReceive: adopt sync from the host's offer; join-side connection hooks
# ---------------------------------------------------------------------------
out = once(out,
    "          scLinkClearTimer(); scLinkStopRepublish();\n"
    "          scLinkSetStatus('recv', 'Connected — receiving…');",
    "          scLinkClearTimer(); scLinkStopRepublish();\n"
    "          if(scLink.sync) scLink.syncStage = 'join-recv';\n"
    "          scLinkSetStatus('recv', scLink.sync ? 'Connected — syncing both devices…' : 'Connected — receiving…');",
    "join connected sync status")

out = once(out,
    "        dc.onclose = function(){\n"
    "          if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;\n"
    "          if(scLink.mode === 'relay') return;\n"
    "          scLink.connected = false;",
    "        dc.onclose = function(){\n"
    "          if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;\n"
    "          if(scLink.mode === 'relay') return;\n"
    "          if(scLink.sync && scLink.syncStage === 'join-send'){ scLink.connected = false; return; }\n"
    "          scLink.connected = false;",
    "join close during send back")

out = once(out,
    "        dc.onerror = function(){\n"
    "          if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;\n"
    "          if(scLink.mode === 'relay') return;\n"
    "          scLink.connected = false;",
    "        dc.onerror = function(){\n"
    "          if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;\n"
    "          if(scLink.mode === 'relay') return;\n"
    "          if(scLink.sync && scLink.syncStage === 'join-send'){ scLink.connected = false; return; }\n"
    "          scLink.connected = false;",
    "join error during send back")

out = once(out,
    "        if(msg.t !== 'offer' || !msg.sdp || answered) return;\n"
    "        answered = true; scLink.answered = true;",
    "        if(msg.t !== 'offer' || !msg.sdp || answered) return;\n"
    "        answered = true; scLink.answered = true;\n"
    "        if(msg.sync){\n"
    "          scLink.sync = true;\n"
    "          scLink.syncStage = 'join-recv';\n"
    "          scLink.useSink = (typeof scLinkOpfsRoot === 'function') && !!scLinkOpfsRoot();\n"
    "        }",
    "join adopt sync offer")

# ---------------------------------------------------------------------------
# quiet fail for sync (no Home result card)
# ---------------------------------------------------------------------------
out = once(out,
    "  function scLinkFail(which, text){\n"
    "    var msg = text || 'Something went wrong. Try again.';\n"
    "    var role = which === 'send' ? 'send' : 'recv';\n"
    "    scLinkReset(true);\n"
    "    scLinkSetBar(which, 0);\n"
    "    scLinkSetStatus(which, msg);\n"
    "    if(typeof scLinkEnded === 'function') scLinkEnded(false, role, msg);\n"
    "  }",
    "  function scLinkFail(which, text){\n"
    "    var msg = text || 'Something went wrong. Try again.';\n"
    "    var role = which === 'send' ? 'send' : 'recv';\n"
    "    var wasSync = !!scLink.sync;\n"
    "    scLinkReset(true);\n"
    "    scLinkSetBar(which, 0);\n"
    "    scLinkSetStatus(which, msg);\n"
    "    if(!wasSync && typeof scLinkEnded === 'function') scLinkEnded(false, role, msg);\n"
    "  }",
    "quiet sync fail")

# ---------------------------------------------------------------------------
# Wire the Sync both ways button + share text
# ---------------------------------------------------------------------------
out = once(out,
    "    on('linkCreateBtn', 'click', function(e){ e.preventDefault(); scLinkCreate(); });",
    "    on('linkCreateBtn', 'click', function(e){ e.preventDefault(); scLinkCreate(); });\n"
    "    on('linkSyncBtn', 'click', function(e){ e.preventDefault(); scLinkCreate(true); });",
    "wire sync button")

out = once(out,
    "        if(navigator.share){ await navigator.share({ title: 'SideCut Link', text: 'SideCut Link - open Settings > Link in SideCut on your other device and paste this link or its code: ' + v }); return; }",
    "        if(navigator.share){ await navigator.share({ title: scLink.sync ? 'SideCut Sync' : 'SideCut Link', text: (scLink.sync ? 'SideCut Sync - ' : 'SideCut Link - ') + 'open Settings > Link in SideCut on your other device and paste this link or its code: ' + v }); return; }",
    "share sync text")

# ---------------------------------------------------------------------------
# importLibrary: quiet option for sync
# ---------------------------------------------------------------------------
out = once(out,
    "  async function importLibrary(file, targetPlaylist){\n"
    "    // Imports use the built-in streaming zip reader first, which needs no JSZip\n"
    "    // and no network — so we don't gate on JSZip here. Only the JSZip fallback does.\n"
    "    if(window.__scMark) __scMark(targetPlaylist ? 'importing a zip into a playlist' : 'importing a backup zip');\n"
    "    toast(targetPlaylist ? `Importing into \"${targetPlaylist}\"…` : 'Importing library…', 3000);",
    "  async function importLibrary(file, targetPlaylist, opts){\n"
    "    // Imports use the built-in streaming zip reader first, which needs no JSZip\n"
    "    // and no network — so we don't gate on JSZip here. Only the JSZip fallback does.\n"
    "    var quiet = !!(opts && opts.quiet);\n"
    "    if(window.__scMark) __scMark(targetPlaylist ? 'importing a zip into a playlist' : 'importing a backup zip');\n"
    "    if(!quiet) toast(targetPlaylist ? `Importing into \"${targetPlaylist}\"…` : 'Importing library…', 3000);",
    "import quiet start")

out = once(out,
    "      if(!usingStream){\n"
    "        if(typeof JSZip === 'undefined'){\n"
    "          toast(streamErrMsg ? ('Could not open that zip: ' + streamErrMsg) : 'Import tool failed to load — check your connection and reload.', 6000);\n"
    "          return;\n"
    "        }",
    "      if(!usingStream){\n"
    "        if(typeof JSZip === 'undefined'){\n"
    "          var _noZipMsg = streamErrMsg ? ('Could not open that zip: ' + streamErrMsg) : 'Import tool failed to load — check your connection and reload.';\n"
    "          if(quiet) throw new Error(_noZipMsg);\n"
    "          toast(_noZipMsg, 6000);\n"
    "          return;\n"
    "        }",
    "import quiet no JSZip")

out = once(out,
    "        catch(zipErr){\n"
    "          const _zm = (zipErr && zipErr.message) || String(zipErr);\n"
    "          toast(/allocat|memory/i.test(_zm) ? 'This zip is too large for this device\\'s memory — try a smaller backup.' : 'Could not open that zip: ' + _zm, 6000);\n"
    "          return;\n"
    "        }",
    "        catch(zipErr){\n"
    "          const _zm = (zipErr && zipErr.message) || String(zipErr);\n"
    "          const _zmMsg = /allocat|memory/i.test(_zm) ? 'This zip is too large for this device\\'s memory — try a smaller backup.' : 'Could not open that zip: ' + _zm;\n"
    "          if(quiet) throw new Error(_zmMsg);\n"
    "          toast(_zmMsg, 6000);\n"
    "          return;\n"
    "        }",
    "import quiet zip error")

out = once(out,
    "        if(!audioEntries.length){\n"
    "          toast('That doesn\\'t look like a SideCut library file.', 6000);\n"
    "          return;\n"
    "        }",
    "        if(!audioEntries.length){\n"
    "          if(quiet) throw new Error('That does not look like a SideCut library file.');\n"
    "          toast('That doesn\\'t look like a SideCut library file.', 6000);\n"
    "          return;\n"
    "        }",
    "import quiet empty zip")

out = once(out,
    "      } else {\n"
    "        navigate('library');\n"
    "        renderTabs();\n"
    "        renderList();\n"
    "        const withPlays = (manifest.tracks || []).filter(m => m.playCount > 0).length;\n"
    "        toast(`Imported ${count} track${count===1?'':'s'}${withPlays ? ' (' + withPlays + ' with play history)' : ''}${upgradedCount ? ' — ' + upgradedCount + ' updated' : ''}${recoveredManifest ? ' — names read from the song tags' : ''}${targetPlaylist ? ` into \"${targetPlaylist}\"` : ''}${manifest.settings ? ' + all settings' : ''}`);\n"
    "      }\n"
    "    }catch(e){\n"
    "      console.error(e);\n"
    "      toast('Import failed: ' + (e.message || 'is that a valid SideCut .zip?'));\n"
    "    }",
    "      } else {\n"
    "        if(!quiet) navigate('library');\n"
    "        renderTabs();\n"
    "        renderList();\n"
    "        if(quiet){\n"
    "          try{ if(typeof renderHome === 'function') renderHome(); }catch(_eQuietHome){}\n"
    "        } else {\n"
    "          const withPlays = (manifest.tracks || []).filter(m => m.playCount > 0).length;\n"
    "          toast(`Imported ${count} track${count===1?'':'s'}${withPlays ? ' (' + withPlays + ' with play history)' : ''}${upgradedCount ? ' — ' + upgradedCount + ' updated' : ''}${recoveredManifest ? ' — names read from the song tags' : ''}${targetPlaylist ? ` into \"${targetPlaylist}\"` : ''}${manifest.settings ? ' + all settings' : ''}`);\n"
    "        }\n"
    "      }\n"
    "    }catch(e){\n"
    "      console.error(e);\n"
    "      if(quiet) throw e;\n"
    "      toast('Import failed: ' + (e.message || 'is that a valid SideCut .zip?'));\n"
    "    }",
    "import quiet finish")

# ---------------------------------------------------------------------------
# Write or check
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.5.0';" not in out:
        missing.append("version 95.5.0")
    if 'id="linkSyncBtn"' not in out:
        missing.append("sync button")
    if "async function scLinkSyncHostDirect(dc, gen){" not in out:
        missing.append("scLinkSyncHostDirect")
    if "async function scLinkSyncSendBack(gen){" not in out:
        missing.append("scLinkSyncSendBack")
    if "function scLinkFinishSyncQuiet(which, gen){" not in out:
        missing.append("scLinkFinishSyncQuiet")
    if "async function scLinkRelaySendBlob(gen, blob, opts){" not in out:
        missing.append("scLinkRelaySendBlob")
    if "var beginType = reverse ? 'rbegin2' : 'rbegin';" not in out:
        missing.append("relay receive reverse")
    if "async function importLibrary(file, targetPlaylist, opts){" not in out:
        missing.append("quiet import option")
    if "if(quiet) throw e;" not in out:
        missing.append("quiet import errors")
    if "sidecut-shell-v95.5.0" not in sw:
        missing.append("shell cache")
    if "version: '95.5.0'" not in out:
        missing.append("changelog")
    if "## 95.5.0" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-9550 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9550 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-9550 applied: " + VERSION)
