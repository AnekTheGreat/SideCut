#!/usr/bin/env python3
r"""95 - SideCut Link moves everything to another device, and Wrap waits for a real account.

SideCut Link is a new Settings tab right after Donate. Create link makes a
16-character code and a SideCut link. The other device opens the link (or pastes
it into the same tab) and receives the complete backup - songs, covers, playlists,
albums, tags, listening stats, settings and every stored value - over a direct
WebRTC link. A small public relay carries only the connection handshake.

The Wrap no longer opens by itself (or shows its Settings tab) on an account that
was just created. It waits until the account is a week old and has counted at
least one play, then appears as usual in December.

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
MARK = "  // 95 - SIDECUT LINK"


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 0. Version, shell cache, patch notes --------------------------------
if "const APP_VERSION = '95.0.0';" not in out:
    out = once(out, "const APP_VERSION = '92.2.8';", "const APP_VERSION = '95.0.0';", "APP_VERSION")
sw = SW.read_text(encoding="utf-8")
if "sidecut-shell-v95.0.0" not in sw:
    sw = sw.replace("sidecut-shell-v92.2.8", "sidecut-shell-v95.0.0", 1)

NOTE = """  { version: '95.0.0', date: 'December 26, 2026', title: 'SideCut Link moves your data to another device, and Wrap waits for a new account', items: [
      'Settings has a new Link tab, right after Donate. Create a link on one device, open it (or paste it into the Link tab) on another device, and your songs, covers, playlists, albums, tags, listening stats and settings move across.',
      'The link works between any two devices that are online, and your data travels straight from one device to the other.',
      'If a direct link cannot connect, the same tab has one button to export a backup file and one to import it.',
      'Wrap no longer opens on a brand new account. It waits until the account is a week old and has some plays, then appears as usual in December.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
if "version: '95.0.0', date: 'December 26, 2026'" not in out:
    out = once(out, "  const CHANGELOG = [\n", "  const CHANGELOG = [\n" + NOTE, "CHANGELOG head")

# ---- 1. The Link tab, right after Donate ---------------------------------
out = once(
    out,
    '      <button class="tab" id="settingsTabDonate" style="min-width:100px; padding:12px 18px; text-align:center; white-space:nowrap; font-size:13px;">Donate</button>\n',
    '      <button class="tab" id="settingsTabDonate" style="min-width:100px; padding:12px 18px; text-align:center; white-space:nowrap; font-size:13px;">Donate</button>\n'
    '      <button class="tab" id="settingsTabLink" style="min-width:100px; padding:12px 18px; text-align:center; white-space:nowrap; font-size:13px;">Link</button>\n',
    "Link tab button",
)

LINK_PANE = """    <!-- 95 - SideCut Link: move all of your data from one SideCut to another on any device. -->
    <div id="settingsPaneLink" style="display:none; padding:6px 0;">
      <div style="text-align:center; margin-bottom:16px;">
        <div style="font-size:15px; font-weight:600; margin-bottom:6px;">SideCut Link</div>
        <div style="font-size:12px; color:var(--ink-dim); line-height:1.5;">Move all of your data from one SideCut to another on any device. Your songs, covers, playlists, albums, tags, listening stats and every setting travel together. Keep both devices online while it runs.</div>
      </div>
      <div style="border:1px solid var(--line); border-radius:12px; padding:14px 16px; background:rgba(255,255,255,0.03); margin-bottom:12px;">
        <div style="font-size:13px; font-weight:600; margin-bottom:6px;">Send from this device</div>
        <div style="font-size:11.5px; color:var(--ink-dim); line-height:1.5; margin-bottom:10px;">Create a link, then open it (or paste it) in SideCut on the other device.</div>
        <button class="playlist-pick-btn" id="linkCreateBtn" style="width:100%; text-align:center; font-weight:700;">Create link</button>
        <div id="linkOutWrap" style="display:none; margin-top:10px;">
          <input id="linkOut" type="text" readonly onclick="this.select();" style="width:100%; box-sizing:border-box; padding:9px 10px; border-radius:8px; border:1px solid var(--line); background:var(--bg); color:var(--ink); font-size:11px; margin-bottom:8px;">
          <div style="display:flex; gap:8px;">
            <button class="playlist-pick-btn" id="linkCopyBtn" style="flex:1; text-align:center;">Copy link</button>
            <button class="playlist-pick-btn" id="linkShareBtn" style="flex:1; text-align:center;">Share</button>
            <button class="playlist-pick-btn" id="linkCancelBtn" style="flex:0 0 auto; text-align:center;">Cancel</button>
          </div>
        </div>
        <div id="linkSendStatus" style="font-size:11.5px; color:var(--coral); margin-top:10px; min-height:16px; line-height:1.4;"></div>
        <div style="height:4px; border-radius:4px; background:rgba(255,255,255,0.08); overflow:hidden; margin-top:4px;"><div id="linkSendBar" style="height:100%; width:0%; background:var(--coral); transition:width 0.2s;"></div></div>
      </div>
      <div style="border:1px solid var(--line); border-radius:12px; padding:14px 16px; background:rgba(255,255,255,0.03); margin-bottom:12px;">
        <div style="font-size:13px; font-weight:600; margin-bottom:6px;">Receive on this device</div>
        <div style="font-size:11.5px; color:var(--ink-dim); line-height:1.5; margin-bottom:10px;">Paste the link you created on the other device. Your songs, playlists, albums, stats and settings arrive here when the other SideCut finishes packing them.</div>
        <input id="linkIn" type="text" placeholder="Paste a SideCut Link or its code..." autocomplete="off" spellcheck="false" style="width:100%; box-sizing:border-box; padding:9px 10px; border-radius:8px; border:1px solid var(--line); background:var(--bg); color:var(--ink); font-size:11.5px; margin-bottom:8px;">
        <button class="playlist-pick-btn" id="linkReceiveBtn" style="width:100%; text-align:center; font-weight:700;">Receive here</button>
        <div id="linkRecvStatus" style="font-size:11.5px; color:var(--coral); margin-top:10px; min-height:16px; line-height:1.4;"></div>
        <div style="height:4px; border-radius:4px; background:rgba(255,255,255,0.08); overflow:hidden; margin-top:4px;"><div id="linkRecvBar" style="height:100%; width:0%; background:var(--coral); transition:width 0.2s;"></div></div>
      </div>
      <div style="font-size:11px; color:var(--ink-dim); line-height:1.5; margin-top:4px;">No direct link? Use a backup file instead: <button id="linkBackupBtn" style="padding:5px 10px; border-radius:8px; border:1px solid var(--line); background:none; color:var(--ink); font-size:11px; cursor:pointer;">Export backup</button> <button id="linkRestoreBtn" style="padding:5px 10px; border-radius:8px; border:1px solid var(--line); background:none; color:var(--ink); font-size:11px; cursor:pointer;">Import backup</button></div>
    </div>

"""
if 'id="settingsPaneLink"' not in out:
    out = once(out, '    <div id="settingsPaneImportant" style="display:none; padding:6px 0;">',
               LINK_PANE + '    <div id="settingsPaneImportant" style="display:none; padding:6px 0;">', "Link pane")

# ---- 2. showSettingsTab wiring -------------------------------------------
out = once(
    out,
    "    if(tab === 'wrap' && !scWrapTabVisible()) tab = 'theme';\n",
    "    if(tab === 'wrap' && !scWrapTabVisible()) tab = 'theme';\n"
    "    // 95 - a brand new account does not see the Wrap tab until it has some history.\n"
    "    if(tab === 'wrap' && !scWrapAccountReady()) tab = 'theme';\n",
    "wrap fallback",
)
out = once(
    out,
    "    $('settingsPaneDonate').style.display = tab === 'donate' ? '' : 'none';\n",
    "    $('settingsPaneDonate').style.display = tab === 'donate' ? '' : 'none';\n"
    "    $('settingsPaneLink').style.display = tab === 'link' ? '' : 'none';\n",
    "Link pane display",
)
out = once(
    out,
    "    if(tab === 'wrap') renderWrapPane();\n",
    "    if(tab === 'wrap') renderWrapPane();\n"
    "    if(tab === 'link') renderLinkPane();\n",
    "Link render call",
)
out = once(
    out,
    "    $('settingsTabDonate').classList.toggle('active', tab === 'donate');\n",
    "    $('settingsTabDonate').classList.toggle('active', tab === 'donate');\n"
    "    $('settingsTabLink').classList.toggle('active', tab === 'link');\n",
    "Link active toggle",
)
out = once(
    out,
    "    if(tab === 'donate') initDonateTab();\n",
    "    if(tab === 'donate') initDonateTab();\n"
    "    if(tab === 'link') scLinkPaneInit();\n",
    "Link init call",
)
out = once(
    out,
    "$('settingsTabDonate').addEventListener('click', () => showSettingsTab('donate'));\n",
    "$('settingsTabDonate').addEventListener('click', () => showSettingsTab('donate'));\n"
    "$('settingsTabLink').addEventListener('click', () => showSettingsTab('link'));\n",
    "Link click listener",
)

# ---- 3. Wrap waits for a real account ------------------------------------
WRAP_ACCOUNT = """  // 95 - A NEW ACCOUNT DOES NOT GET THE WRAP ON DAY ONE.
  // The first time this build opens it remembers when the account began. An install that
  // already has history seeds that date from its oldest song, its ledger or its last wrap,
  // so an old account is not treated as new. The wrap auto-opens and its Settings tab shows
  // once the account is a week old and has counted at least one play.
  var SC_FIRST_OPEN_KEY = 'sidecut_firstOpenAt';
  var SC_WRAP_MIN_AGE_DAYS = 7;
  function scAccountFirstAt(seed){
    var now = Date.now();
    try{
      var raw = Number(localStorage.getItem(SC_FIRST_OPEN_KEY));
      if(isFinite(raw) && raw > 0) return raw;
    }catch(_eFa){}
    var oldest = 0;
    function keep(ms){ var n = Number(ms) || 0; if(n > 0 && n <= now && (!oldest || n < oldest)) oldest = n; }
    try{
      var list = (typeof allTracks !== 'undefined' && allTracks) ? allTracks : [];
      for(var i = 0; i < list.length; i++){
        var t = list[i] || {};
        keep(scWrapWhen(t.dateAdded));
        keep(scWrapWhen(t.lastPlayedAt));
      }
    }catch(_eFb){}
    try{
      var all = scYearLedgerRead();
      for(var y in (all.years || {})){
        var rec = all.years[y] || {};
        keep(Number(rec.startedAt) || 0);
        try{ for(var d in (rec.days || {})){ keep(Date.parse(String(d) + 'T12:00:00')); break; } }catch(_eFd){}
      }
    }catch(_eFc){}
    try{
      var seen = scWrapSeenYear();
      if(seen) keep(new Date(Number(seen) || now, 0, 1).getTime());
    }catch(_eFe){}
    try{
      if(!oldest && typeof listenedDates !== 'undefined' && listenedDates && listenedDates.forEach){
        listenedDates.forEach(function(k){
          var m = String(k).match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
          if(m) keep(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12).getTime());
        });
      }
    }catch(_eFf){}
    if(!oldest){
      // No history at all: this is a brand new account. Remember when it started.
      if(!seed) return 0;
      oldest = now;
    }
    try{ localStorage.setItem(SC_FIRST_OPEN_KEY, String(oldest)); }catch(_eFg){}
    return oldest;
  }
  function scWrapAccountReady(d){
    var now = (d || new Date()).getTime();
    var first = scAccountFirstAt(false);
    if(!first) return false;
    if((now - first) < SC_WRAP_MIN_AGE_DAYS * 86400000) return false;
    var plays = 0;
    try{ plays = Number(totalPlays) || 0; }catch(_eRa){}
    if(!plays){ try{ plays = Number(totalListenSeconds) || 0; }catch(_eRb){} }
    if(!plays){
      try{
        var list = (typeof allTracks !== 'undefined' && allTracks) ? allTracks : [];
        for(var i = 0; i < list.length; i++){ if((Number(list[i] && list[i].playCount) || 0) > 0){ plays = 1; break; } }
      }catch(_eRc){}
    }
    if(!plays){
      try{
        var all = scYearLedgerRead();
        for(var y in (all.years || {})){ if((Number((all.years[y] || {}).plays) || 0) > 0){ plays = 1; break; } }
      }catch(_eRd){}
    }
    return plays > 0;
  }
"""
if "SC_FIRST_OPEN_KEY" not in out:
    out = once(out, "  var scWrapAt = 0, scWrapDeck = [], scWrapTries = 0;\n",
               "  var scWrapAt = 0, scWrapDeck = [], scWrapTries = 0;\n" + WRAP_ACCOUNT, "wrap account funcs")

out = once(
    out,
    """  function scWrapTabSync(){
    var tab = $('settingsTabWrap');
    if(!tab) return false;
    var live = scWrapTabVisible();
    tab.style.display = live ? '' : 'none';
    return live;
  }""",
    """  function scWrapTabSync(){
    var tab = $('settingsTabWrap');
    if(!tab) return false;
    // 95 - a brand new account does not see it - and a gate that lifts this one
    // function on its own still sees the December rule.
    var live = scWrapTabVisible() && (typeof scWrapAccountReady === 'function' ? scWrapAccountReady() : true);
    tab.style.display = live ? '' : 'none';
    return live;
  }""",
    "scWrapTabSync",
)
out = once(
    out,
    """  function scWrapBootCheck(){
    try{
      if(!scWrapShouldBoot()) return;
      var bd = $('wrapBackdrop');""",
    """  function scWrapBootCheck(){
    try{
      if(!scWrapShouldBoot()) return;
      // 95 - not on a brand new account: wait for a week and a play.
      if(!scWrapAccountReady()) return;
      var bd = $('wrapBackdrop');""",
    "scWrapBootCheck gate",
)
out = once(
    out,
    """    if(btn){
      btn.disabled = !dec;
      btn.textContent = dec ? 'Open my wrap' : 'Opens on December 1';
      btn.style.opacity = dec ? '' : '0.5';
    }
    if(lock){
      if(!dec) lock.textContent = 'SideCut Wrap comes back with December.';""",
    """    if(btn){
      btn.disabled = !dec;
      btn.textContent = dec ? 'Open my wrap' : 'Opens on December 1';
      btn.style.opacity = dec ? '' : '0.5';
      // 95 - a brand new account waits for its first week and its first plays.
      if(dec && !scWrapAccountReady()){
        btn.disabled = true;
        btn.textContent = 'Opens after your first week';
        btn.style.opacity = '0.5';
      }
    }
    if(lock){
      if(!dec) lock.textContent = 'SideCut Wrap comes back with December.';
      else if(!scWrapAccountReady()) lock.textContent = 'Your wrap opens once this account is a week old and has played some songs.';""",
    "renderWrapPane gate",
)

# seed the account date at boot once the library is loaded, and sync the tab
out = once(
    out,
    "      if(!loaded && !scLibraryReadOk && typeof window.__scStorageTroublePanel === 'function'){",
    "      // 95 - remember when this account began (or read its oldest history) and settle the Wrap tab.\n"
    "      try{ scAccountFirstAt(true); }catch(_eFirst95){}\n"
    "      try{ scWrapTabSync(); }catch(_eWrapTab95){}\n"
    "      if(!loaded && !scLibraryReadOk && typeof window.__scStorageTroublePanel === 'function'){",
    "boot account seed",
)

# ---- 4. The Link boot parameter (?link=<code>) ---------------------------
out = once(
    out,
    """  // ---- Old-install transfer mode (?transfer=1 inside the app): this page on""",
    """  // 95 - SideCut Link boot param:?link=<code> opens the Link tab and receives.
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

  // ---- Old-install transfer mode (?transfer=1 inside the app): this page on""",
    "boot link param",
)

# ---- 5. Extract the backup's settings block for reuse --------------------
if "function scAttachLibraryExtras(manifest){" not in out:
    start_mark = "        attachManifestExtras: async (manifest) => {\n"
    end_mark = "        },\n      });\n    });\n  }\n\n  async function importLibrary"
    i = out.find(start_mark)
    j = out.find(end_mark, i)
    if i < 0 or j < 0:
        sys.exit("FATAL: exportLibrary extras block not found")
    body = out[i + len(start_mark):j]
    newfunc = "  // 95 - THE BACKUP'S OWN SETTINGS BLOCK, SHARED BY EXPORT EVERYTHING AND SIDECUT LINK.\n" \
              "  async function scAttachLibraryExtras(manifest){\n" + body + "  }\n\n"
    out = out[:i] + "        attachManifestExtras: scAttachLibraryExtras,\n" + out[j + len("        },\n"):]
    out = once(out, "  async function exportLibrary(){\n", newfunc + "  async function exportLibrary(){\n", "extras function")

# runZipExport can return the blob instead of saving it (for the Link transfer)
out = once(
    out,
    "    toast('Exporting — keep playing music! Progress shows on Home 📦', 4000);\n    if(btn){ btn.disabled = true; btn.textContent = 'Zipping…'; }",
    "    if(!opts.quiet) toast('Exporting — keep playing music! Progress shows on Home 📦', 4000);\n    if(btn && !opts.quiet){ btn.disabled = true; btn.textContent = 'Zipping…'; }",
    "runZipExport quiet start",
)
out = once(
    out,
    "        if(typeof streamZipToCapacitor === 'function'){",
    "        if(!opts.returnBlob && typeof streamZipToCapacitor === 'function'){",
    "runZipExport skip native stream",
)
out = once(
    out,
    "        try{ exportState.phase = 'saving'; exportState.compressPct = 0; exportState._saveTotalBytes = blob.size; exportState._saveDoneBytes = 0; refreshExportNotif(); }catch(_e){}",
    "        // 95 - SideCut Link wants the finished zip itself, not a saved file.\n"
    "        if(opts.returnBlob){\n"
    "          exportState.active = false; exportState.phase = 'done'; exportState.finishedAt = Date.now();\n"
    "          return blob;\n"
    "        }\n"
    "        try{ exportState.phase = 'saving'; exportState.compressPct = 0; exportState._saveTotalBytes = blob.size; exportState._saveDoneBytes = 0; refreshExportNotif(); }catch(_e){}",
    "runZipExport return blob",
)
out = once(
    out,
    "      if(btn){ btn.disabled = false; btn.textContent = opts.songsOnly ? 'Export songs only' : 'Export everything'; }",
    "      if(btn && !opts.quiet){ btn.disabled = false; btn.textContent = opts.songsOnly ? 'Export songs only' : 'Export everything'; }",
    "runZipExport quiet end",
)

# ---- 6. SideCut Link itself ----------------------------------------------
LINK_JS = r'''  // 95 - SIDECUT LINK.
  // Move everything to another SideCut on any device. Create link makes a 16-character
  // code and a SideCut link. A small public relay carries only the connection handshake;
  // the backup itself - the same full .zip Export everything writes - travels straight
  // from one device to the other over a direct WebRTC data channel.
  var SC_LINK_RELAY = 'https://ntfy.sh/';
  var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?link=';
  var scLink = { role: null, code: '', topic: '', pc: null, dc: null, stopPoll: null,
    canceled: false, sent: 0, total: 0, got: [], gotSize: 0, expect: 0, name: '', busy: false };

  function scLinkTopic(code){ return 'sidecut-link-' + String(code || '').toLowerCase(); }
  function scLinkMakeCode(){
    var bytes = new Uint8Array(8), hex = '';
    try{ (window.crypto || window.msCrypto).getRandomValues(bytes); }
    catch(e){ for(var i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256); }
    for(var j = 0; j < bytes.length; j++) hex += ('0' + bytes[j].toString(16)).slice(-2);
    return hex.toUpperCase();
  }
  function scLinkCodeFrom(text){
    var raw = String(text || '').trim();
    if(!raw) return '';
    var m = raw.match(/[?&#]link=([A-Fa-f0-9]{16})/);
    if(m) return m[1].toUpperCase();
    var clean = raw.replace(/[^A-Fa-f0-9]/g, '').toUpperCase();
    return /^[A-F0-9]{16}$/.test(clean) ? clean : '';
  }
  function scLinkUrl(code){
    var base = SC_LINK_SITE;
    return base + encodeURIComponent(String(code || '').toUpperCase());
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

  // A signal is split into short messages so a long session description always fits
  // the relay's message size. Each chunk carries the group it belongs to.
  function scLinkPublish(topic, obj){
    var raw = JSON.stringify(obj);
    var parts = [];
    for(var i = 0; i < raw.length; i += 2200) parts.push(raw.slice(i, i + 2200));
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
  function scLinkListen(topic, onObj){
    var seenIds = {}, groups = {}, stopped = false;
    async function tick(){
      if(stopped) return;
      try{
        var r = await fetch(SC_LINK_RELAY + topic + '/json?poll=1&since=all', { cache: 'no-store' });
        if(r.ok){
          var txt = await r.text();
          var lines = txt.split('\n');
          for(var i = 0; i < lines.length; i++){
            var line = lines[i].trim();
            if(!line) continue;
            var ev = null;
            try{ ev = JSON.parse(line); }catch(e){ continue; }
            if(!ev || !ev.id || !ev.message) continue;
            if(seenIds[ev.id]) continue;
            seenIds[ev.id] = 1;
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
              try{ onObj(JSON.parse(grp.got.join('')), ev.id); }catch(e3){}
            }
          }
        }
      }catch(e4){}
      if(!stopped) setTimeout(tick, 1300);
    }
    tick();
    return function(){ stopped = true; };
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

  function scLinkReset(silent){
    scLink.canceled = true;
    try{ if(scLink.stopPoll) scLink.stopPoll(); }catch(e){}
    scLink.stopPoll = null;
    try{ if(scLink.dc) scLink.dc.close(); }catch(e){}
    try{ if(scLink.pc) scLink.pc.close(); }catch(e){}
    scLink.pc = null; scLink.dc = null;
    scLink.role = null; scLink.busy = false;
    scLink.got = []; scLink.gotSize = 0; scLink.expect = 0; scLink.sent = 0; scLink.total = 0;
    var createBtn = $('linkCreateBtn'); if(createBtn){ createBtn.disabled = false; createBtn.textContent = 'Create link'; }
    var recvBtn = $('linkReceiveBtn'); if(recvBtn){ recvBtn.disabled = false; recvBtn.textContent = 'Receive here'; }
    var outWrap = $('linkOutWrap'); if(outWrap) outWrap.style.display = 'none';
    if(!silent){
      scLinkSetStatus('send', ''); scLinkSetStatus('recv', '');
      scLinkSetBar('send', 0); scLinkSetBar('recv', 0);
    }
  }

  async function scLinkCreate(){
    if(scLink.busy){ return; }
    scLinkReset(true);
    if(typeof RTCPeerConnection === 'undefined'){
      scLinkSetStatus('send', 'This device cannot open a direct link. Use the backup file buttons below.');
      return;
    }
    scLink.busy = true; scLink.role = 'host'; scLink.canceled = false;
    var code = scLinkMakeCode();
    scLink.code = code; scLink.topic = scLinkTopic(code);
    var url = scLinkUrl(code);
    var out = $('linkOut'); if(out) out.value = url;
    var outWrap = $('linkOutWrap'); if(outWrap) outWrap.style.display = '';
    var createBtn = $('linkCreateBtn'); if(createBtn){ createBtn.disabled = true; createBtn.textContent = 'Link ready'; }
    scLinkSetStatus('send', 'Waiting for the other SideCut to open this link…');
    scLinkSetBar('send', 0);
    try{
      var pc = scLinkPc(); scLink.pc = pc;
      var dc = pc.createDataChannel('sidecut-link', { ordered: true });
      scLink.dc = dc; dc.binaryType = 'arraybuffer';
      dc.onopen = function(){ scLinkSendAll(dc); };
      dc.onclose = function(){ if(!scLink.canceled) scLinkSetStatus('send', 'The link closed.'); };
      dc.onerror = function(){ scLinkSetStatus('send', 'The link had a problem. Try again or use a backup file below.'); };
      pc.onconnectionstatechange = function(){
        if(pc.connectionState === 'failed') scLinkSetStatus('send', 'Could not connect directly. Use a backup file below.');
      };
      var offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await scLinkWaitIce(pc);
      await scLinkPublish(scLink.topic, { g: 'h-offer-' + code, from: 'host', to: code, t: 'offer', sdp: pc.localDescription.sdp });
      scLink.stopPoll = scLinkListen(scLink.topic, function(msg){
        if(!msg || msg.from !== 'join' || msg.to !== code) return;
        if(msg.t === 'answer' && msg.sdp && scLink.pc && !scLink.pc.currentRemoteDescription){
          try{ scLink.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp }); }catch(e){ scLinkSetStatus('send', 'Could not connect: ' + ((e && e.message) || e)); }
        } else if(msg.t === 'bye'){
          scLinkSetStatus('send', 'The other device closed the link.');
        }
      });
    }catch(e){
      scLink.busy = false;
      scLinkSetStatus('send', 'Could not create a link: ' + ((e && e.message) || e));
    }
  }

  async function scLinkSendPiece(dc, u8){
    while(dc.bufferedAmount > 4 * 1024 * 1024){
      if(scLink.canceled) return;
      await new Promise(function(r){ setTimeout(r, 40); });
    }
    // Copy out of the shared reader buffer before handing it to the channel.
    dc.send(u8.slice().buffer);
  }

  async function scLinkSendAll(dc){
    if(scLink.canceled) return;
    scLinkSetStatus('send', 'Packing your library…');
    try{
      var blob = await scBuildLinkBackupBlob();
      if(scLink.canceled) return;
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
          if(scLink.canceled) break;
          var step = await reader.read();
          if(step.done) break;
          var val = step.value;
          for(var o = 0; o < val.length; o += CHUNK){
            if(scLink.canceled) break;
            var piece = val.subarray(o, Math.min(val.length, o + CHUNK));
            await scLinkSendPiece(dc, piece);
            scLink.sent += piece.byteLength;
            tickProgress();
          }
        }
      } else {
        var ab = await blob.arrayBuffer();
        var u8 = new Uint8Array(ab);
        for(var off = 0; off < u8.length; off += CHUNK){
          if(scLink.canceled) break;
          var part = u8.subarray(off, Math.min(u8.length, off + CHUNK));
          await scLinkSendPiece(dc, part);
          scLink.sent += part.byteLength;
          tickProgress();
        }
      }
      if(scLink.canceled){ scLinkSetStatus('send', 'Link canceled.'); return; }
      dc.send(JSON.stringify({ t: 'done' }));
      scLinkSetBar('send', 1);
      scLinkSetStatus('send', 'Sent ' + scLinkFmt(scLink.total) + '. The other SideCut is importing it now.');
      toast('Sent your library — the other SideCut is importing it.', 5000);
    }catch(e){
      scLinkSetStatus('send', 'Could not send: ' + ((e && e.message) || e));
    }
  }

  function scLinkRecvMessage(data){
    if(typeof data === 'string'){
      var msg = null; try{ msg = JSON.parse(data); }catch(e){ return; }
      if(!msg) return;
      if(msg.t === 'begin'){
        scLink.got = []; scLink.gotSize = 0;
        scLink.expect = Number(msg.size) || 0;
        scLink.name = msg.name || 'sidecut-library.zip';
        scLinkSetStatus('recv', 'Receiving… 0 B of ' + scLinkFmt(scLink.expect));
        scLinkSetBar('recv', 0);
      } else if(msg.t === 'done'){
        scLinkFinishReceive();
      }
    } else if(data instanceof ArrayBuffer){
      scLink.got.push(data);
      scLink.gotSize += data.byteLength;
      scLinkSetBar('recv', scLink.expect ? scLink.gotSize / scLink.expect : 0);
      if(Date.now() - (scLink._rTick || 0) > 300){
        scLink._rTick = Date.now();
        scLinkSetStatus('recv', 'Receiving… ' + scLinkFmt(scLink.gotSize) + ' of ' + scLinkFmt(scLink.expect));
      }
    }
  }

  async function scLinkFinishReceive(){
    if(scLink.busy) return;
    scLink.busy = true;
    try{
      if(!scLink.gotSize) throw new Error('Nothing arrived.');
      if(scLink.expect && scLink.gotSize !== scLink.expect){
        throw new Error('The transfer was incomplete (' + scLinkFmt(scLink.gotSize) + ' of ' + scLinkFmt(scLink.expect) + ').');
      }
      scLinkSetBar('recv', 1);
      scLinkSetStatus('recv', 'Applying your data…');
      var blob = new Blob(scLink.got, { type: 'application/zip' });
      var file = blob;
      try{ if(typeof File === 'function') file = new File([blob], scLink.name || 'sidecut-library.zip', { type: 'application/zip' }); }catch(e){}
      scLink.got = [];
      await importLibrary(file);
      scLinkSetStatus('recv', 'Done — ' + scLinkFmt(scLink.gotSize) + ' received and imported.');
      toast('SideCut Link complete — your data is on this device.', 5000);
    }catch(e){
      scLinkSetStatus('recv', 'Could not receive: ' + ((e && e.message) || e));
    }finally{
      scLink.busy = false;
      scLink.got = [];
    }
  }

  async function scLinkReceive(rawInput){
    var code = scLinkCodeFrom(rawInput);
    if(!code){
      scLinkSetStatus('recv', 'That is not a SideCut Link. Paste the whole link or its 16-character code.');
      return;
    }
    scLinkReset(true);
    if(typeof RTCPeerConnection === 'undefined'){
      scLinkSetStatus('recv', 'This device cannot open a direct link. Use the backup file buttons below.');
      return;
    }
    scLink.busy = true; scLink.role = 'join'; scLink.canceled = false;
    scLink.code = code; scLink.topic = scLinkTopic(code);
    var inp = $('linkIn'); if(inp) inp.value = scLinkUrl(code);
    var recvBtn = $('linkReceiveBtn'); if(recvBtn){ recvBtn.disabled = true; recvBtn.textContent = 'Looking for the link…'; }
    scLinkSetStatus('recv', 'Connecting to the other SideCut…');
    scLinkSetBar('recv', 0);
    try{
      var pc = scLinkPc(); scLink.pc = pc;
      pc.ondatachannel = function(ev){
        var dc = ev.channel; scLink.dc = dc; dc.binaryType = 'arraybuffer';
        dc.onmessage = function(e){ scLinkRecvMessage(e.data); };
        dc.onopen = function(){ scLinkSetStatus('recv', 'Connected — waiting for your data…'); };
        dc.onclose = function(){ if(!scLink.canceled) scLinkSetStatus('recv', 'The link closed.'); };
        dc.onerror = function(){ scLinkSetStatus('recv', 'The link had a problem. Try again or use a backup file below.'); };
      };
      pc.onconnectionstatechange = function(){
        if(pc.connectionState === 'failed') scLinkSetStatus('recv', 'Could not connect directly. Use a backup file below.');
      };
      var answered = false;
      scLink.stopPoll = scLinkListen(scLink.topic, async function(msg){
        if(!msg || msg.from !== 'host' || msg.to !== code) return;
        if(msg.t === 'offer' && msg.sdp && !answered){
          answered = true;
          try{
            await pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
            var ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            await scLinkWaitIce(pc);
            await scLinkPublish(scLink.topic, { g: 'j-answer-' + code, from: 'join', to: code, t: 'answer', sdp: pc.localDescription.sdp });
            scLinkSetStatus('recv', 'Connected — waiting for your data…');
          }catch(e){
            scLinkSetStatus('recv', 'Could not answer the link: ' + ((e && e.message) || e));
          }
        }
      });
    }catch(e){
      scLink.busy = false;
      scLinkSetStatus('recv', 'Could not receive: ' + ((e && e.message) || e));
    }
  }

  function renderLinkPane(){
    try{
      if(!scLink.busy && !scLink.role){
        var s = $('linkSendStatus'), r = $('linkRecvStatus');
        if(s) s.textContent = '';
        if(r) r.textContent = '';
      }
    }catch(e){}
  }
  function scLinkPaneInit(){
    renderLinkPane();
    try{ var inp = $('linkIn'); if(inp && !inp.value) inp.value = ''; }catch(e){}
  }
  function scLinkOpenFromParam(raw){
    var code = scLinkCodeFrom(raw);
    if(!code) return false;
    try{
      if(typeof openSettingsTo === 'function') openSettingsTo('link');
      else { renderThemeOptions(); showSettingsTab('link'); $('themeBackdrop').style.display = 'flex'; }
    }catch(e){}
    var inp = $('linkIn'); if(inp) inp.value = scLinkUrl(code);
    setTimeout(function(){ scLinkReceive(code); }, 700);
    return true;
  }
  window.scLinkOpenFromParam = scLinkOpenFromParam;
  window.__scLinkCodeFrom = scLinkCodeFrom;
  window.__scLinkMakeCode = scLinkMakeCode;
  window.__scLinkUrl = scLinkUrl;

  (function scLinkWire(){
    function on(id, ev, fn){ var el = $(id); if(el) el.addEventListener(ev, fn); }
    on('linkCreateBtn', 'click', function(e){ e.preventDefault(); scLinkCreate(); });
    on('linkReceiveBtn', 'click', function(e){ e.preventDefault(); scLinkReceive($('linkIn') ? $('linkIn').value : ''); });
    on('linkCancelBtn', 'click', function(e){ e.preventDefault(); scLinkReset(false); });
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
    on('linkIn', 'change', function(){ var c = scLinkCodeFrom(this.value); if(c && this.value !== scLinkUrl(c)) this.value = scLinkUrl(c); });
  })();

'''
if MARK not in out:
    out = once(out, "  function showSettingsTab(tab){\n", LINK_JS + "  function showSettingsTab(tab){\n", "Link JS block")

if CHECK:
    missing = []
    if "const APP_VERSION = '95.0.0';" not in out: missing.append("version 95")
    if "id=\"settingsTabLink\"" not in out: missing.append("Link tab")
    if "id=\"settingsPaneLink\"" not in out: missing.append("Link pane")
    if MARK not in out: missing.append("Link code")
    if "scWrapAccountReady" not in out: missing.append("Wrap account gate")
    if "version: '95.0.0', date: 'December 26, 2026'" not in out: missing.append("patch notes")
    if "sidecut-shell-v95.0.0" not in sw: missing.append("shell cache")
    if missing:
        print("patch-95 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-95 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
print("patch-95 applied: 95")
