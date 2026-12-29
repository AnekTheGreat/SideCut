#!/usr/bin/env python3
r"""95.2 - SideCut Link connects again and finishes the transfer.

95.1's handshake was published to ntfy.sh. ntfy.sh now refuses every publish
that carries a browser Origin header (HTTP 403, code 40399), so the offer was
never sent and neither the link nor the 6-character code could join two
devices. This release moves the handshake (and the fallback for the backup
itself) to public MQTT brokers over secure WebSocket, adds a data relay for
when a direct WebRTC connection cannot be made, and tells the user where to
paste the link or code on the other device.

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
NEWJS = r"""  // 95.2 - SIDECUT LINK (v3).
  // Move everything to another SideCut on any device. A link is a short address and a
  // 6-character code. The public ntfy relay refuses browser publishes now (HTTP 403,
  // code 40399), so the handshake rides on public MQTT brokers over secure WebSocket
  // instead. The backup - the same full .zip Export everything writes - travels straight
  // from one device to the other over a direct WebRTC data channel, and through the
  // same brokers when a direct connection is not possible.
  var SC_LINK_BROKERS = [
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://broker.emqx.io:8084/mqtt'
  ];
  var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?l=';
  var SC_LINK_SHORT_API = 'https://spoo.me/api/v1/shorten';
  var SC_LINK_SHORT_SITE = 'https://spoo.me/';
  var SC_LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SC_LINK_CODE_LEN = 6;
  var SC_LINK_TIMEOUT_MS = 90000;
  var SC_LINK_DIRECT_MS = 9000;
  var SC_LINK_REPUBLISH_MS = 2500;
  var SC_LINK_CHUNK = 65536;
  var SC_LINK_SIG_CHUNK = 900;
  var SC_LINK_ACK_WAIT_MS = 2500;
  var SC_LINK_ACK_TRIES = 6;
  var scLink = { gen: 0, role: null, code: '', canceled: false, finished: false, importing: false, connected: false,
    answered: false, mode: '', relayStarted: false,
    sent: 0, total: 0, got: [], gotSize: 0, expect: 0, name: '',
    pc: null, dc: null, brokers: [], timer: null, directTimer: null, repubTimer: null,
    stopPoll: null, sigPending: null, relayChunks: null, relayGot: 0, relayTotal: 0 };

  function scLinkIs(gen){ return scLink.gen === gen && !scLink.canceled; }
  function scLinkErr(e){ return (e && e.message) ? e.message : String(e || 'Unknown error'); }
  function scLinkSleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
  function scLinkTopic(code, dir){ return 'sidecut-link/' + String(code || '').toLowerCase() + '/' + dir; }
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

  // ---- The relay bus: a very small MQTT 3.1.1 client over secure WebSocket. -------
  // Only what the Link needs: CONNECT, SUBSCRIBE (QoS 0), PUBLISH (QoS 0), PING.
  function scLinkBytes(parts){
    var n = 0, i;
    for(i = 0; i < parts.length; i++) n += parts[i].length;
    var out = new Uint8Array(n), off = 0;
    for(i = 0; i < parts.length; i++){ out.set(parts[i], off); off += parts[i].length; }
    return out;
  }
  function scLinkEncLen(n){
    var o = [];
    do{ var d = n % 128; n = Math.floor(n / 128); if(n > 0) d |= 128; o.push(d); } while(n > 0);
    return o;
  }
  function scLinkUtf8(s){
    s = String(s == null ? '' : s);
    try{ return new TextEncoder().encode(s); }
    catch(e){
      var b = unescape(encodeURIComponent(s)), o = new Uint8Array(b.length);
      for(var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i);
      return o;
    }
  }
  function scLinkDecode(u8){
    try{ return new TextDecoder().decode(u8); }
    catch(e){
      var s = '';
      for(var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
      try{ return decodeURIComponent(escape(s)); }catch(_e){ return s; }
    }
  }
  function scLinkEncStr(s){
    var b = scLinkUtf8(s);
    return scLinkBytes([new Uint8Array([b.length >> 8, b.length & 255]), b]);
  }
  function scLinkMqttPacket(type, parts){
    var body = scLinkBytes(parts);
    return scLinkBytes([new Uint8Array([type].concat(scLinkEncLen(body.length))), body]);
  }
  function scLinkMqttOpen(url, onReady, onLost){
    var ws = null, alive = false, closed = false, lostOnce = false, buf = new Uint8Array(0), handlers = {}, queue = [], ping = null;
    var client = {
      url: url,
      isOpen: function(){ return alive && !!ws && ws.readyState === 1; },
      publish: function(topic, payload){
        if(!ws || ws.readyState !== 1) return false;
        var body = (typeof payload === 'string') ? scLinkUtf8(payload) : payload;
        try{ ws.send(scLinkMqttPacket(0x30, [scLinkEncStr(topic), body])); return true; }catch(e){ return false; }
      },
      subscribe: function(topic, fn){
        handlers[topic] = fn;
        if(alive && ws && ws.readyState === 1){
          try{ ws.send(scLinkMqttPacket(0x82, [new Uint8Array([0, 1]), scLinkEncStr(topic), new Uint8Array([0])])); }catch(e){}
        } else queue.push(topic);
      },
      close: function(){
        closed = true; alive = false;
        if(ping){ try{ clearInterval(ping); }catch(e){} ping = null; }
        try{ if(ws) ws.close(); }catch(e){}
      }
    };
    function lost(){
      alive = false;
      if(closed || lostOnce) return;
      lostOnce = true;
      try{ if(ws) ws.close(); }catch(e){}
      if(onLost) onLost();
    }
    function feed(chunk){
      if(!chunk || !chunk.length) return;
      buf = scLinkBytes([buf, chunk]);
      for(;;){
        if(buf.length < 2) return;
        var type = buf[0], mult = 1, len = 0, i = 1, digit = 0;
        for(;;){
          if(i >= buf.length) return;
          digit = buf[i++];
          len += (digit & 127) * mult;
          mult *= 128;
          if(!(digit & 128)) break;
        }
        if(buf.length < i + len) return;
        var body = buf.slice(i, i + len);
        buf = buf.slice(i + len);
        handle(type, body);
      }
    }
    function handle(type, body){
      var kind = type & 0xf0;
      if(type === 0x20){
        if(body.length > 1 && body[1] !== 0){ lost(); return; }
        alive = true;
        var q = queue; queue = [];
        for(var qi = 0; qi < q.length; qi++){
          try{ ws.send(scLinkMqttPacket(0x82, [new Uint8Array([0, 1]), scLinkEncStr(q[qi]), new Uint8Array([0])])); }catch(e){}
        }
        if(ping){ try{ clearInterval(ping); }catch(e){} }
        ping = setInterval(function(){ if(ws && ws.readyState === 1){ try{ ws.send(new Uint8Array([0xC0, 0])); }catch(e){} } }, 25000);
        if(onReady) onReady();
      } else if(kind === 0x30){
        if(body.length < 2) return;
        var tl = (body[0] << 8) | body[1];
        var topic = scLinkDecode(body.slice(2, 2 + tl));
        var payload = body.slice(2 + tl);
        var fn = handlers[topic];
        if(fn){ try{ fn(payload, topic); }catch(e){} }
      }
    }
    try{
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      ws.onopen = function(){
        var cid = 'sidecut-' + Math.random().toString(36).slice(2, 12);
        try{ ws.send(scLinkMqttPacket(0x10, [new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 45]), scLinkEncStr(cid)])); }catch(e){}
      };
      ws.onmessage = function(ev){
        if(closed) return;
        var data = ev.data;
        if(data && typeof data === 'object' && typeof data.arrayBuffer === 'function'){
          data.arrayBuffer().then(function(ab){ if(!closed) feed(new Uint8Array(ab)); }, function(){});
          return;
        }
        try{ feed(new Uint8Array(data)); }catch(e){}
      };
      ws.onerror = function(){ lost(); };
      ws.onclose = function(){
        alive = false;
        if(ping){ try{ clearInterval(ping); }catch(e){} ping = null; }
        lost();
      };
    }catch(e){ lost(); }
    return client;
  }
  function scLinkBrokersClose(){
    var list = scLink.brokers || [];
    for(var i = 0; i < list.length; i++){
      try{ if(list[i] && list[i].client) list[i].client.close(); }catch(e){}
    }
    scLink.brokers = [];
  }
  function scLinkBusOpen(gen, onBrokerReady){
    scLinkBrokersClose();
    var list = [];
    scLink.brokers = list;
    if(typeof WebSocket === 'undefined') return;
    for(var i = 0; i < SC_LINK_BROKERS.length; i++){
      (function(url){
        var b = { url: url, ready: false, dead: false, client: null };
        list.push(b);
        b.client = scLinkMqttOpen(url, function(){
          if(!scLinkIs(gen)){ b.client.close(); return; }
          b.ready = true;
          if(onBrokerReady) onBrokerReady(b);
        }, function(){
          b.ready = false; b.dead = true;
          if(!scLinkIs(gen)) return;
          var allDead = true;
          for(var j = 0; j < list.length; j++){ if(!list[j].dead) allDead = false; }
          if(allDead) scLinkFail(scLink.role === 'host' ? 'send' : 'recv', 'Could not reach the link relay. Check your connection and try again.');
        });
      })(SC_LINK_BROKERS[i]);
    }
  }
  // A signal is split into short JSON messages; the same group id is reused when a
  // message is sent again, so a late reader ignores a copy it has already seen.
  function scLinkSignalSend(b, dir, obj, group){
    if(!b || !b.ready || !b.client || !b.client.isOpen()) return false;
    var raw = JSON.stringify(obj);
    var n = Math.max(1, Math.ceil(raw.length / SC_LINK_SIG_CHUNK));
    var topic = scLinkTopic(scLink.code, dir);
    for(var i = 0; i < n; i++){
      var part = raw.slice(i * SC_LINK_SIG_CHUNK, (i + 1) * SC_LINK_SIG_CHUNK);
      var ok = b.client.publish(topic, JSON.stringify({ sl: 2, g: group, n: n, i: i, d: part }));
      if(!ok) return false;
    }
    return true;
  }
  function scLinkSignalPublish(dir, obj, group){
    var any = false, list = scLink.brokers || [];
    for(var i = 0; i < list.length; i++){ if(scLinkSignalSend(list[i], dir, obj, group)) any = true; }
    return any;
  }
  function scLinkSignalListen(dir, onObj){
    var groups = {}, closed = false, topic = scLinkTopic(scLink.code, dir);
    function onPayload(payload){
      if(closed) return;
      var wrap = null;
      try{ wrap = JSON.parse(scLinkDecode(payload)); }catch(e){ return; }
      if(!wrap || wrap.sl !== 2 || !wrap.g) return;
      var grp = groups[wrap.g];
      if(!grp) grp = groups[wrap.g] = { n: Math.max(1, Number(wrap.n) || 1), got: [], count: 0, fired: false };
      if(grp.fired || grp.got[wrap.i] !== undefined) return;
      grp.got[wrap.i] = String(wrap.d == null ? '' : wrap.d);
      grp.count++;
      if(grp.count >= grp.n && !grp.fired){
        grp.fired = true;
        var msg = null;
        try{ msg = JSON.parse(grp.got.join('')); }catch(e2){ return; }
        try{ onObj(msg); }catch(e3){}
      }
    }
    var list = scLink.brokers || [];
    for(var i = 0; i < list.length; i++){
      try{ if(list[i] && list[i].client) list[i].client.subscribe(topic, onPayload); }catch(e){}
    }
    return function(){ closed = true; };
  }

  function scLinkWaitIce(pc){
    return new Promise(function(resolve){
      if(!pc || pc.iceGatheringState === 'complete'){ resolve(); return; }
      var done = false;
      function fin(){ if(done) return; done = true; resolve(); }
      try{ pc.addEventListener('icegatheringstatechange', function(){ if(pc.iceGatheringState === 'complete') fin(); }); }catch(e){}
      try{ pc.addEventListener('icecandidate', function(ev){ if(ev && !ev.candidate) fin(); }); }catch(e){}
      setTimeout(fin, 5000);
    });
  }
  function scLinkPc(){
    var cfg = { iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: 'stun:global.stun.twilio.com:3478' }
    ] };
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
  function scLinkStopRepublish(){
    if(scLink.repubTimer){ try{ clearInterval(scLink.repubTimer); }catch(e){} scLink.repubTimer = null; }
  }
  function scLinkClearDirect(){
    if(scLink.directTimer){ try{ clearTimeout(scLink.directTimer); }catch(e){} scLink.directTimer = null; }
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
    scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
    try{ if(scLink.stopPoll) scLink.stopPoll(); }catch(e){}
    scLink.stopPoll = null;
    scLinkBrokersClose();
    try{
      if(scLink.dc){ scLink.dc.onopen = null; scLink.dc.onmessage = null; scLink.dc.onclose = null; scLink.dc.onerror = null; scLink.dc.close(); }
    }catch(e){}
    try{
      if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.ondatachannel = null; scLink.pc.close(); }
    }catch(e){}
    scLink.pc = null; scLink.dc = null;
    scLink.role = null; scLink.code = '';
    scLink.finished = false; scLink.importing = false; scLink.connected = false;
    scLink.answered = false; scLink.mode = ''; scLink.relayStarted = false;
    scLink.got = []; scLink.gotSize = 0; scLink.expect = 0; scLink.sent = 0; scLink.total = 0;
    scLink.relayChunks = null; scLink.relayGot = 0; scLink.relayTotal = 0;
    scLink.sigPending = null; scLink.name = '';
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
    var code = scLink.code, role = scLink.role;
    if(code && role){
      var dir = role === 'host' ? 'h2j' : 'j2h';
      var from = role === 'host' ? 'host' : 'join';
      try{ scLinkSignalPublish(dir, { from: from, to: code, t: 'cancel' }, 'cancel-' + code + '-' + Date.now()); }catch(e){}
      scLink.canceled = true;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetStatus(which, 'Canceling…');
      setTimeout(function(){
        scLinkReset(false);
        scLinkSetStatus(which === 'send' ? 'send' : 'recv', 'Link canceled.');
      }, 250);
      return;
    }
    scLinkReset(false);
    scLinkSetStatus(which === 'send' ? 'send' : 'recv', 'Link canceled.');
  }

  // The direct data channel could not be opened (or dropped). The host moves the whole
  // backup over the relay instead; the receiver waits for it on the data topic.
  function scLinkOnDirectUnavailable(which){
    if(scLink.role === 'host'){
      if(scLink.relayStarted || scLink.finished) return;
      if(!scLink.answered){ scLinkFail('send', 'The link closed before the transfer finished.'); return; }
      scLink.relayStarted = true;
      scLink.mode = 'relay';
      scLink.connected = false;
      scLinkClearTimer(); scLinkClearDirect(); scLinkStopRepublish();
      try{ if(scLink.dc){ scLink.dc.onopen = null; scLink.dc.onmessage = null; scLink.dc.onclose = null; scLink.dc.onerror = null; scLink.dc.close(); } }catch(e){}
      try{ if(scLink.pc){ scLink.pc.onconnectionstatechange = null; scLink.pc.ondatachannel = null; scLink.pc.close(); } }catch(e){}
      scLink.dc = null; scLink.pc = null;
      scLinkRelaySend(scLink.gen);
    } else {
      if(scLink.mode === 'relay' || scLink.finished || scLink.importing) return;
      scLinkSetStatus('recv', 'Direct link blocked — waiting for the relay…');
    }
  }

  async function scLinkCreate(){
    scLinkReset(false);
    if(typeof RTCPeerConnection === 'undefined' || typeof WebSocket === 'undefined'){
      scLinkSetStatus('send', 'This device cannot open a link. Use a backup file below.');
      return;
    }
    var code = scLinkMakeCode();
    var gen = scLink.gen;
    scLink.role = 'host'; scLink.code = code; scLink.canceled = false;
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
        scLink.connected = true; scLink.mode = 'direct';
        scLinkClearTimer(); scLinkClearDirect(); scLinkStopRepublish();
        scLinkSetStatus('send', 'Connected — packing your library…');
        scLinkSendAll(dc, gen);
      };
      dc.onclose = function(){
        if(!scLinkIs(gen) || scLink.finished) return;
        scLinkOnDirectUnavailable('send');
      };
      dc.onerror = function(){
        if(!scLinkIs(gen) || scLink.finished) return;
        scLinkOnDirectUnavailable('send');
      };
      pc.onconnectionstatechange = function(){
        if(!scLinkIs(gen) || scLink.finished) return;
        if(pc.connectionState === 'failed' && scLink.answered) scLinkOnDirectUnavailable('send');
      };
      var offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if(!scLinkIs(gen)) return;
      await scLinkWaitIce(pc);
      if(!scLinkIs(gen)) return;
      var offerObj = { from: 'host', to: code, t: 'offer', sdp: pc.localDescription.sdp };
      scLink.sigPending = { dir: 'h2j', obj: offerObj, group: 'offer-' + code };
      scLinkBusOpen(gen, function(b){ if(scLinkIs(gen) && !scLink.answered) scLinkSignalPublish('h2j', offerObj, 'offer-' + code); });
      scLink.stopPoll = scLinkSignalListen('j2h', async function(msg){
        if(!scLinkIs(gen) || !msg || msg.to !== code || msg.from !== 'join') return;
        if(msg.t === 'cancel'){ scLinkFail('send', 'The other device canceled the link.'); return; }
        if(msg.t !== 'answer' || !msg.sdp || scLink.answered) return;
        if(!scLink.pc || scLink.pc.currentRemoteDescription) return;
        scLink.answered = true;
        try{
          await scLink.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
          if(!scLinkIs(gen)) return;
          scLinkStopRepublish();
          scLinkClearTimer();
          scLinkArmTimer('send', gen, 'The other device did not finish connecting. Try again.');
          scLinkSetStatus('send', 'Other device found — connecting…');
          scLink.directTimer = setTimeout(function(){
            if(!scLinkIs(gen) || scLink.connected || scLink.finished) return;
            scLinkOnDirectUnavailable('send');
          }, SC_LINK_DIRECT_MS);
        }catch(e){
          if(scLinkIs(gen)) scLinkFail('send', 'Could not connect: ' + scLinkErr(e));
        }
      });
      scLink.repubTimer = setInterval(function(){
        if(!scLinkIs(gen) || scLink.answered || !scLink.sigPending) return;
        scLinkSignalPublish(scLink.sigPending.dir, scLink.sigPending.obj, scLink.sigPending.group);
      }, SC_LINK_REPUBLISH_MS);
      scLinkShorten(code).then(function(shortUrl){
        if(!scLinkIs(gen) || !shortUrl) return;
        var o = $('linkOut'); if(o) o.value = shortUrl;
      });
    }catch(e){
      if(scLinkIs(gen)) scLinkFail('send', 'Could not create a link: ' + scLinkErr(e));
    }
  }

  // The whole backup over the relay: one 64 KB chunk at a time, each one acknowledged
  // by the receiver before the next is sent. The chunk goes on whichever broker is up.
  async function scLinkRelaySend(gen){
    if(!scLinkIs(gen) || scLink.finished) return;
    var dataTopic = scLinkTopic(scLink.code, 'data');
    var ackTopic = scLinkTopic(scLink.code, 'ack');
    var waiters = {};
    var blob;
    try{ blob = await scBuildLinkBackupBlob(); }
    catch(e){ if(scLinkIs(gen)) scLinkFail('send', 'Could not pack your library: ' + scLinkErr(e)); return; }
    if(!scLinkIs(gen)) return;
    try{
      var total = blob.size;
      if(!total) throw new Error('Your library is empty.');
      scLink.total = total; scLink.sent = 0;
      scLinkSetStatus('send', 'Direct link blocked — sending over the relay…');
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
      var primary = pickPrimary();
      if(!primary) throw new Error('The link relay is not connected.');
      publishOn(primary, dataTopic, JSON.stringify({ from: 'host', to: scLink.code, t: 'rbegin', size: total, name: 'sidecut-library.zip' }));
      var totalChunks = Math.ceil(total / SC_LINK_CHUNK);
      for(var idx = 0; idx < totalChunks; idx++){
        if(!scLinkIs(gen)) return;
        var from = idx * SC_LINK_CHUNK;
        var chunk = new Uint8Array(await blob.slice(from, Math.min(total, from + SC_LINK_CHUNK)).arrayBuffer());
        var msgBuf = new Uint8Array(5 + chunk.length);
        msgBuf[0] = 1;
        msgBuf[1] = (idx >>> 24) & 255; msgBuf[2] = (idx >>> 16) & 255; msgBuf[3] = (idx >>> 8) & 255; msgBuf[4] = idx & 255;
        msgBuf.set(chunk, 5);
        var acked = false, tries = 0;
        while(!acked && tries < SC_LINK_ACK_TRIES){
          if(!scLinkIs(gen)) return;
          primary = (primary && primary.ready && primary.client && primary.client.isOpen()) ? primary : pickPrimary();
          if(!primary) throw new Error('The link relay is not connected.');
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
        scLinkSetBar('send', scLink.total ? scLink.sent / scLink.total : 0);
        if(Date.now() - (scLink._tick || 0) > 400){
          scLink._tick = Date.now();
          scLinkSetStatus('send', 'Sending over the relay… ' + scLinkFmt(scLink.sent) + ' of ' + scLinkFmt(scLink.total));
        }
      }
      if(!scLinkIs(gen)) return;
      scLink.finished = true;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
      scLinkSetBar('send', 1);
      scLinkSetStatus('send', 'Sent ' + scLinkFmt(scLink.total) + '. The other device is importing it now.');
      toast('Sent your library — the other device is importing it now.', 5000);
      scLinkSetActive('send', false);
      scLink.role = null;
      var doneGen = gen;
      setTimeout(function(){
        if(scLink.gen !== doneGen) return;
        scLinkBrokersClose();
      }, 2500);
    }catch(e){
      if(!scLinkIs(gen)) return;
      try{ scLinkSignalPublish('h2j', { from: 'host', to: scLink.code, t: 'fail', reason: scLinkErr(e) }, 'fail-' + scLink.code + '-' + Date.now()); }catch(_eF){}
      scLinkFail('send', 'Could not send: ' + scLinkErr(e));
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
    var blob;
    try{ blob = await scBuildLinkBackupBlob(); }
    catch(e){
      if(scLinkIs(gen)) scLinkFail('send', 'Could not pack your library: ' + scLinkErr(e));
      return;
    }
    if(!scLinkIs(gen)) return;
    try{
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
        for(var off = 0; off < blob.size; off += CHUNK){
          if(!scLinkIs(gen)) return;
          var buf = new Uint8Array(await blob.slice(off, Math.min(blob.size, off + CHUNK)).arrayBuffer());
          await scLinkSendPiece(dc, buf, gen);
          scLink.sent += buf.byteLength;
          tickProgress();
        }
      }
      if(!scLinkIs(gen)) return;
      dc.send(JSON.stringify({ t: 'done' }));
      scLink.finished = true;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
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
        scLinkBrokersClose();
      }, 2500);
    }catch(e){
      if(scLinkIs(gen) && !scLink.finished) scLinkOnDirectUnavailable('send');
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
    scLink.got.push(new Uint8Array(ab));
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
      try{ if(scLink.stopPoll) scLink.stopPoll(); }catch(e){}
      scLink.stopPoll = null;
      scLinkClearTimer(); scLinkStopRepublish(); scLinkClearDirect();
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
      scLink.role = null;
      setTimeout(function(){
        if(scLink.gen !== gen) return;
        try{ if(scLink.dc) scLink.dc.close(); }catch(e){}
        try{ if(scLink.pc) scLink.pc.close(); }catch(e){}
        scLink.dc = null; scLink.pc = null;
        scLinkBrokersClose();
      }, 1500);
    }catch(e){
      if(scLink.gen === gen) scLinkFail('recv', 'Could not receive: ' + scLinkErr(e));
    }finally{
      scLink.importing = false;
    }
  }

  // The receiver's side of the relay: text JSON {t:'rbegin'} starts a run, then each
  // binary chunk has five header bytes and its index. Every chunk is acknowledged on
  // the broker it arrived on; the run ends when every byte is in.
  function scLinkRelayReceiveStart(gen){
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
              scLink.relayChunks = [];
              scLink.relayGot = 0;
              scLink.relayTotal = Math.ceil(scLink.expect / SC_LINK_CHUNK);
              scLinkSetStatus('recv', 'Direct link blocked — receiving over the relay…');
              scLinkSetBar('recv', 0);
              return;
            }
            if(first !== 1 || payload.length < 5) return;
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
            var bytes = 0, ci;
            for(ci = 0; ci < scLink.relayChunks.length; ci++){ if(scLink.relayChunks[ci]) bytes += scLink.relayChunks[ci].length; }
            scLink.gotSize = bytes;
            scLinkSetBar('recv', scLink.expect ? bytes / scLink.expect : 0);
            if(Date.now() - (scLink._rTick || 0) > 400){
              scLink._rTick = Date.now();
              scLinkSetStatus('recv', 'Receiving over the relay… ' + scLinkFmt(bytes) + ' of ' + scLinkFmt(scLink.expect));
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

  async function scLinkReceive(rawInput){
    var code = scLinkCodeFrom(rawInput);
    if(!code){
      scLinkSetStatus('recv', 'That is not a SideCut link. Paste the link or its 6-character code.');
      return;
    }
    scLinkReset(false);
    if(typeof RTCPeerConnection === 'undefined' || typeof WebSocket === 'undefined'){
      scLinkSetStatus('recv', 'This device cannot open a link. Use a backup file below.');
      return;
    }
    var gen = scLink.gen;
    scLink.role = 'join'; scLink.code = code; scLink.canceled = false;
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
          scLink.connected = true;
          if(scLink.mode !== 'relay') scLink.mode = 'direct';
          scLinkClearTimer(); scLinkStopRepublish();
          scLinkSetStatus('recv', 'Connected — receiving…');
        };
        dc.onmessage = function(e){ if(!scLinkIs(gen)) return; scLinkRecvMessage(e.data); };
        dc.onclose = function(){
          if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;
          if(scLink.mode === 'relay') return;
          scLink.connected = false;
          scLinkSetStatus('recv', 'Direct link closed — waiting for the relay…');
          scLinkArmTimer('recv', gen, 'The other device stopped sending. Try again.');
        };
        dc.onerror = function(){
          if(!scLinkIs(gen) || scLink.finished || scLink.importing) return;
          if(scLink.mode === 'relay') return;
          scLink.connected = false;
          scLinkSetStatus('recv', 'Direct link closed — waiting for the relay…');
          scLinkArmTimer('recv', gen, 'The other device stopped sending. Try again.');
        };
      };
      pc.onconnectionstatechange = function(){
        if(!scLinkIs(gen) || scLink.finished || scLink.mode === 'relay') return;
        if(pc.connectionState === 'failed' && scLink.answered) scLinkSetStatus('recv', 'Direct link blocked — waiting for the relay…');
      };
      var answered = false;
      scLink.sigPending = null;
      scLinkBusOpen(gen, function(b){
        if(scLink.sigPending && !scLink.connected && scLink.mode !== 'relay'){
          scLinkSignalPublish('j2h', scLink.sigPending.obj, scLink.sigPending.group);
        }
      });
      scLink.stopPoll = scLinkSignalListen('h2j', async function(msg){
        if(!scLinkIs(gen) || !msg || msg.to !== code || msg.from !== 'host') return;
        if(msg.t === 'cancel'){ scLinkFail('recv', 'The other device canceled the link.'); return; }
        if(msg.t === 'fail'){ scLinkFail('recv', 'The other device could not send: ' + (msg.reason || 'it stopped.')); return; }
        if(msg.t !== 'offer' || !msg.sdp || answered) return;
        answered = true; scLink.answered = true;
        try{
          await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
          if(!scLinkIs(gen)) return;
          var ans = await pc.createAnswer();
          await pc.setLocalDescription(ans);
          if(!scLinkIs(gen)) return;
          await scLinkWaitIce(pc);
          if(!scLinkIs(gen)) return;
          var answerObj = { from: 'join', to: code, t: 'answer', sdp: pc.localDescription.sdp };
          scLink.sigPending = { dir: 'j2h', obj: answerObj, group: 'answer-' + code };
          scLinkSignalPublish('j2h', answerObj, 'answer-' + code);
          scLinkSetStatus('recv', 'Other device found — connecting…');
        }catch(e){
          if(scLinkIs(gen)) scLinkFail('recv', 'Could not answer the link: ' + scLinkErr(e));
        }
      });
      scLinkRelayReceiveStart(gen);
      scLink.repubTimer = setInterval(function(){
        if(!scLinkIs(gen) || scLink.connected || scLink.finished || scLink.mode === 'relay') return;
        if(scLink.sigPending) scLinkSignalPublish('j2h', scLink.sigPending.obj, scLink.sigPending.group);
      }, SC_LINK_REPUBLISH_MS);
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
        if(navigator.share){ await navigator.share({ title: 'SideCut Link', text: 'SideCut Link - open Settings > Link in SideCut on your other device and paste this link or its code: ' + v }); return; }
      }catch(_e){}
      try{ if(typeof copyTextToClipboard === 'function') copyTextToClipboard(v); else await navigator.clipboard.writeText(v); toast('Link copied — paste it on the other device.', 3000); }catch(_e2){}
    });
    on('linkBackupBtn', 'click', function(e){ e.preventDefault(); if(typeof exportLibrary === 'function') exportLibrary(); });
    on('linkRestoreBtn', 'click', function(e){ e.preventDefault(); var inp = $('importLibInput'); if(inp) inp.click(); });
  })();
"""

VERSION = "95.2.0"
OLD_VERSION = "95.1.0"
MARK = "  // 95.2 - SIDECUT LINK (v3)."
SIG_START = "  // 95.1 - SIDECUT LINK (v2)."
SIG_END = "  function showSettingsTab(tab){"

NOTE = """  { version: '95.2.0', date: 'December 28, 2026', title: 'SideCut Link connects again and finishes the transfer', items: [
      'SideCut Link works again. The relay was refusing the connection request from the app, so neither the link nor the 6-character code could join two devices. The handshake now uses a relay that accepts it.',
      'If a direct device-to-device connection cannot be made, the backup still moves over the relay, so the transfer finishes either way.',
      'The Link tab now says to open Settings > Link on the other device and paste the link or type the code.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 0. Version, shell cache, patch notes --------------------------------
if "const APP_VERSION = '%s';" % VERSION not in out:
    out = once(out, "const APP_VERSION = '%s';" % OLD_VERSION,
               "const APP_VERSION = '%s';" % VERSION, "APP_VERSION")
sw = SW.read_text(encoding="utf-8")
if "sidecut-shell-v%s" % VERSION not in sw:
    sw = sw.replace("sidecut-shell-v%s" % OLD_VERSION, "sidecut-shell-v%s" % VERSION, 1)

if "version: '95.2.0', date: 'December 28, 2026'" not in out:
    out = once(out, "  const CHANGELOG = [\n", "  const CHANGELOG = [\n" + NOTE, "CHANGELOG head")

# ---- 1. The Link engine: ntfy handshake out, MQTT bus + relay in ----------
if MARK not in out:
    i = out.find(SIG_START)
    j = out.find(SIG_END, i if i >= 0 else 0)
    if i < 0 or j < 0 or j <= i:
        sys.exit("FATAL: Link JS bounds not found")
    out = out[:i] + NEWJS + "\n" + out[j:]

# ---- 2. The Link tab copy says how to bring the link to the other device --
out = once(
    out,
    "Create a link, then open it on the other device. Or type the code into the other device's Link tab.",
    "Create a link. On the other device, open Settings &rarr; Link, then paste the link or type the code.",
    "send card copy",
)
out = once(
    out,
    "Paste the link you made on the other device, or type its 6-character code.",
    "Paste the link from the other device, or type its 6-character code.",
    "receive card copy",
)

# ---- 3. PATCH_NOTES.md ---------------------------------------------------
notes = NOTES.read_text(encoding="utf-8")
if "## 95.2.0" not in notes:
    section = """## 95.2.0

- SideCut Link works again. The relay was refusing the connection request from the app, so neither the link nor the 6-character code could join two devices. The handshake now uses a relay that accepts it.
- If a direct device-to-device connection cannot be made, the backup still moves over the relay, so the transfer finishes either way.
- The Link tab now says to open Settings > Link on the other device and paste the link or type the code.
- This is the page, so it arrives over the air - no new APK is needed.

"""
    notes = notes.replace("## 95.1.0\n", section + "## 95.1.0\n", 1)

if CHECK:
    missing = []
    if "const APP_VERSION = '%s';" % VERSION not in out:
        missing.append("version 95.2.0")
    if MARK not in out:
        missing.append("Link v3 code")
    if "var SC_LINK_BROKERS = [" not in out:
        missing.append("MQTT broker list")
    if "https://ntfy.sh/" in out:
        missing.append("old ntfy relay still present")
    if "sidecut-shell-v%s" % VERSION not in sw:
        missing.append("shell cache")
    if "version: '95.2.0', date: 'December 28, 2026'" not in out:
        missing.append("patch notes")
    if "## 95.2.0" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-952 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-952 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-952 applied: " + VERSION)
