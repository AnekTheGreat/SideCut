#!/usr/bin/env python3
r"""95.6.0 - Headphones pause the song and bring it back.

The owner's ask: "make the audio be able to resume with headphones if I take
them off and on with some pauses like Spotify it should be able to work
flawlessly there smth blocking it tho because whenever I open the app it
refreshes".

What this release does:

  * Native (SideCutAudioFocusPlugin, next APK build): watches the headphone /
    Bluetooth audio route and ACTION_AUDIO_BECOMING_NOISY, sends a
    `headsetChange` event (unplug / plug) to the page, answers `headsetState()`
    and includes `headset` in its facts. No permission is needed.
  * Page (ships over the air): on unplug it pauses the sounding song and writes
    a `sidecut_headset_pause` mark (via = unplug), setting userPaused first so
    the heartbeat, the platform-pause undo and the focus hand-back leave the
    pause alone. On plug (after a settle delay) it puts the same song back from
    the same second. Earbud key pauses also write the mark (via = key) so a
    press after a reload or a real reconnect resumes; a pause made by an earbud
    key while the link stayed up only resumes on a press, not on a page boot.
  * Page: the boot check asks the phone whether headphones are connected now,
    so a reload / WebView restart in between still resumes when they are back,
    and a play press that arrives before boot finishes is remembered.
  * OTA (dev/native-updates.js, page): the automatic boot install no longer
    reloads the WebView while a song is waiting on the player (paused on
    purpose / headset-paused). The bundle stays staged and installs on the next
    real app close, instead of "whenever I open the app it refreshes".

Idempotent. `--check` exits 0 only when the tree already carries the change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
NOTES = ROOT / "PATCH_NOTES.md"
OTA = ROOT / "dev" / "native-updates.js"
FOCUS = ROOT / ".github" / "workflows" / "patch-audiofocus.py"
CHECK = "--check" in sys.argv

out = PAGE.read_text(encoding="utf-8")
sw = SW.read_text(encoding="utf-8")
notes = NOTES.read_text(encoding="utf-8")
ota = OTA.read_text(encoding="utf-8")
focus = FOCUS.read_text(encoding="utf-8")

VERSION = "95.6.0"
OLD_VERSION = "95.5.0"


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


# ---------------------------------------------------------------------------
# Version, shell cache, changelog, PATCH_NOTES.md
# ---------------------------------------------------------------------------
out = once(out, "const APP_VERSION = '95.5.0';", "const APP_VERSION = '95.6.0';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.5.0", "sidecut-shell-v95.6.0", "sw cache")

NOTE = r"""  { version: '95.6.0', date: 'December 31, 2026', title: 'Headphones pause the song and bring it back', items: [
      'Take your headphones off and the song pauses. Put them back on and it carries on from the same second, like Spotify, even after a short or long pause.',
      'Opening SideCut no longer reloads the page while a song is waiting on the player, so your pause and resume is not wiped.',
      'The headphone detection uses the phone\'s own headphone connection and needs the newest Android build. The page half arrives over the air now.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.5.0'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.5.0'", CH_ANCHOR + NOTE + "  { version: '95.5.0'", 1)

PATCH_NOTE = """## 95.6.0

- Take your headphones off and the song pauses. Put them back on and it carries on from the same second, like Spotify, even after a short or long pause.
- Opening SideCut no longer reloads the page while a song is waiting on the player, so your pause and resume is not wiped.
- The headphone detection uses the phone's own headphone connection and needs the newest Android build. The page half arrives over the air now.

"""
if "## 95.6.0\n" not in notes:
    if "## 95.5.0\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.5.0\n", PATCH_NOTE + "## 95.5.0\n", 1)

# ---------------------------------------------------------------------------
# index.html - the headset controller (in the audio-focus block)
# ---------------------------------------------------------------------------
HEADSET_BLOCK = r"""  // ─── 95.6 - THE HEADPHONES COME OFF AND GO BACK ON ─────────────────────────
  //
  // The owner's ask: "make the audio be able to resume with headphones if I take
  // them off and on with some pauses like Spotify". Taking a headset off (or its
  // Bluetooth link dropping) is a fact the phone publishes: ACTION_AUDIO_BECOMING_NOISY
  // reaches this app first, and when they go back on the audio route returns
  // (ACTION_HEADSET_PLUG / an output device added). The native half
  // (SideCutAudioFocusPlugin, .github/workflows/patch-audiofocus.py) forwards both
  // as `headsetChange` and answers `headsetState()`. No permission is needed.
  //
  // What this block does with that fact:
  //   • unplug: pause the song that is sounding and mark it, with userPaused set
  //     first so the background heartbeat, the platform-pause undo and the focus
  //     hand-back all leave the pause alone - the speaker never gets the song;
  //   • plug (after a short settle): if the mark is still there and the same song
  //     is on the player, clear it and put the song back from the same second;
  //   • reopen / reload: the mark lives in localStorage for 24 hours, and the boot
  //     check asks the phone whether headphones are connected now, so a page that
  //     was reloaded in between (an OTA hand-over, a WebView restart) still
  //     resumes when they come back. A pause made by an earbud key while the link
  //     stayed up only resumes on a press or a real reconnect, not on a boot;
  //   • a play press that arrives while the page is still booting is kept as
  //     `scHeadsetResumeWanted`, so the boot check answers it once the library is
  //     ready. A stale mark (another song, or the user paused or played
  //     something else) is dropped instead of starting the wrong song.
  var SC_HEADSET_PAUSE_KEY = 'sidecut_headset_pause';
  var SC_HEADSET_PAUSE_TTL_MS = 24 * 60 * 60 * 1000;
  var scHeadsetResumeTimer = null;
  var scBootFinished = false;
  var scHeadsetResumeWanted = false;
  var scHeadsetConnectedKnown = null;
  function scHeadsetReadMark(){
    try{
      var raw = null;
      try{ raw = localStorage.getItem(SC_HEADSET_PAUSE_KEY); }catch(_eHrLs){ raw = null; }
      if(!raw) return null;
      var m = JSON.parse(raw);
      if(!m || !m.at) return null;
      if((Date.now() - (Number(m.at) || 0)) > SC_HEADSET_PAUSE_TTL_MS){
        try{ localStorage.removeItem(SC_HEADSET_PAUSE_KEY); }catch(_eHrOld){}
        return null;
      }
      return m;
    }catch(e){ return null; }
  }
  function scHeadsetClearMark(){
    try{ localStorage.removeItem(SC_HEADSET_PAUSE_KEY); }catch(e){}
  }
  function scHeadsetWriteMark(kind, via){
    try{
      var mark = { at: Date.now(), via: String(via || 'unplug'), kind: String(kind || 'deck'), trackId: '', streamId: '', pos: 0 };
      if(mark.kind === 'stream'){
        mark.streamId = String((typeof scStreamState !== 'undefined' && scStreamState && scStreamState.curId) || '');
        var s = (typeof scStreamState !== 'undefined' && scStreamState) ? scStreamState.audio : null;
        try{ mark.pos = Number(s && s.currentTime) || 0; }catch(_eHwS){ mark.pos = 0; }
        if(!mark.streamId) return false;
      } else {
        mark.trackId = (typeof queueIndex === 'number' && queueIndex >= 0 && typeof queue !== 'undefined' && queueIndex < queue.length) ? String(queue[queueIndex]) : '';
        var a = (typeof activeAudio === 'function') ? activeAudio() : null;
        try{ mark.pos = Number(a && a.currentTime) || 0; }catch(_eHwD){ mark.pos = 0; }
        if(!mark.trackId) return false;
      }
      localStorage.setItem(SC_HEADSET_PAUSE_KEY, JSON.stringify(mark));
      return true;
    }catch(e){ return false; }
  }
  function scHeadsetAskConnected(done){
    var finished = false;
    function answer(v){ if(finished) return; finished = true; try{ done(v); }catch(e){} }
    try{
      var P = capAudioFocus;
      var p = null;
      if(P && typeof P.headsetState === 'function') p = P.headsetState({});
      else {
        var C = window.Capacitor;
        if(C && typeof C.nativePromise === 'function'){ try{ p = C.nativePromise('SideCutAudioFocus', 'headsetState', {}); }catch(_eHAsk){ p = null; } }
      }
      if(!p){ answer(null); return; }
      if(typeof p.then === 'function'){
        p.then(function(r){
          var v = (r && typeof r.connected === 'boolean') ? !!r.connected : null;
          if(v !== null) scHeadsetConnectedKnown = v;
          answer(v);
        }, function(){ answer(null); });
        return;
      }
      if(typeof p === 'object' && typeof p.connected === 'boolean'){
        scHeadsetConnectedKnown = !!p.connected;
        answer(!!p.connected);
        return;
      }
      answer(null);
    }catch(e){ answer(null); }
  }
  function scHeadsetPauseForUnplug(reason){
    try{
      var stream = (typeof scStreamPhoneOwns === 'function' && scStreamPhoneOwns());
      var playing = false;
      if(stream){
        var s = scStreamState.audio;
        if(s && !s.paused && !s.ended && !scStreamState.userPaused){
          playing = true;
          scStreamState.userPaused = true;
          try{ s.pause(); }catch(_eHpS){}
          try{ scStreamState.playing = false; scStreamBarSync(); }catch(_eHpS2){}
          try{ scTransportKeyState('paused'); }catch(_eHpS3){}
        }
      } else if(!window.__scVideoSoundOwn){
        var a = activeAudio();
        if(a && !a.paused && !a.ended && queueIndex >= 0 && queueIndex < queue.length && !userPaused){
          playing = true;
          try{ scPauseDeck(); }catch(_eHpD){}
          try{ scTransportKeyState('paused'); }catch(_eHpD2){}
        }
      }
      if(playing){
        scHeadsetWriteMark(stream ? 'stream' : 'deck', 'unplug');
        recordPlaybackStop('headphones removed — paused for when they return (' + String(reason || 'unplug') + ')');
      }
      return playing;
    }catch(e){ return false; }
  }
  function scHeadsetResumeAttempt(why){
    try{
      if(scHeadsetResumeTimer){ clearTimeout(scHeadsetResumeTimer); scHeadsetResumeTimer = null; }
      var m = scHeadsetReadMark();
      if(!m) return false;
      var streamReady = (m.kind === 'stream' && typeof scStreamPhoneOwns === 'function' && scStreamPhoneOwns());
      if(!streamReady && (!scBootFinished || !allTracks.length || queueIndex < 0 || queueIndex >= queue.length)){
        scHeadsetResumeWanted = true;
        return false;
      }
      if(typeof scInCall === 'function' && scInCall()) return false;
      scHeadsetAskConnected(function(conn){
        try{
          if(conn === false) return;
          var mine = scHeadsetReadMark();
          if(!mine) return;
          if(conn === null && mine.via !== 'key' && !scHeadsetResumeWanted) return;
          if(typeof scKeySoundPlaying === 'function' && scKeySoundPlaying()){ scHeadsetClearMark(); return; }
          if(typeof scInCall === 'function' && scInCall()) return;
          if(mine.kind === 'stream'){
            if(typeof scStreamPhoneOwns === 'function' && scStreamPhoneOwns() && String(scStreamState.curId) === String(mine.streamId)){
              scHeadsetResumeWanted = false;
              scHeadsetClearMark();
              try{ scTransportPress(); }catch(_eHrP){}
              try{ scStreamResumeFromPhone(); }catch(_eHrS){}
              recordPlaybackStop('headphones back — the stream resumes');
              return;
            }
            scHeadsetClearMark(); return;
          }
          var a = activeAudio();
          var curId = (queueIndex >= 0 && queueIndex < queue.length) ? String(queue[queueIndex]) : '';
          if(!a || !curId){ scHeadsetResumeWanted = true; return; }
          if(String(curId) !== String(mine.trackId)){ scHeadsetClearMark(); return; }
          if(!a.paused || a.ended){ scHeadsetClearMark(); return; }
          scHeadsetResumeWanted = false;
          scHeadsetClearMark();
          try{ scTransportPlay(why || 'headphones returned'); }catch(_eHrT){}
          recordPlaybackStop('headphones back — resuming the song');
        }catch(e){}
      });
      return true;
    }catch(e){ return false; }
  }
  function scHeadsetBootDone(){
    scBootFinished = true;
    var m = scHeadsetReadMark();
    if(!m) return;
    if(m.kind === 'stream' && !(typeof scStreamPhoneOwns === 'function' && scStreamPhoneOwns())){
      scHeadsetClearMark();
      return;
    }
    scHeadsetAskConnected(function(conn){
      try{
        if(conn === false) return;
        if(conn === null && !scHeadsetResumeWanted) return;
        if(m.via === 'key' && !scHeadsetResumeWanted) return;
        scHeadsetResumeAttempt('headphones connected at boot');
      }catch(e){}
    });
  }
  function scHeadsetOnNative(d){
    try{
      var ev = String((d && d.event) || '');
      if(typeof d.connected === 'boolean') scHeadsetConnectedKnown = !!d.connected;
      if(!ev) return;
      recordPlaybackStop('headset ' + ev + ' (' + String((d && d.reason) || ev) + ')');
      if(ev === 'unplug' || ev === 'noisy'){
        scHeadsetPauseForUnplug(String((d && d.reason) || ev));
      } else if(ev === 'plug'){
        if(scHeadsetResumeTimer){ clearTimeout(scHeadsetResumeTimer); }
        scHeadsetResumeTimer = setTimeout(function(){
          scHeadsetResumeTimer = null;
          if(!scHeadsetReadMark()) return;
          scHeadsetAskConnected(function(conn){
            if(conn === false) return;
            scHeadsetResumeAttempt('headphones connected');
          });
        }, 600);
      }
    }catch(e){}
  }
  try{
    if(capAudioFocus && typeof capAudioFocus.addListener === 'function'){
      capAudioFocus.addListener('headsetChange', scHeadsetOnNative);
    }
  }catch(_eHeadsetListen){}
  try{
    document.addEventListener('visibilitychange', function(){
      if(document.hidden) return;
      var m = scHeadsetReadMark();
      if(!m) return;
      scHeadsetAskConnected(function(conn){
        if(conn === false) return;
        if(conn === null && !scHeadsetResumeWanted) return;
        if(m.via === 'key' && !scHeadsetResumeWanted) return;
        scHeadsetResumeAttempt('back in the app with headphones');
      });
    });
  }catch(_eHeadsetVis){}
  // 95.6 - THE UPDATE WAITS WHILE A SONG IS ON THE PLAYER. This is what the OTA
  // boot check asks before it reloads the WebView (dev/native-updates.js): a
  // restored or headset-paused song is a song the owner can hear again in one
  // press, and a reload in that moment is the "it refreshes whenever I open it"
  // report and takes the resume with it.
  window.__scResumeHoldForUpdate = function(){
    try{
      if(scHeadsetReadMark()) return true;
      var a = (typeof activeAudio === 'function') ? activeAudio() : null;
      if(a && a.src && a.paused && !a.ended && queueIndex >= 0 && queueIndex < queue.length && userPaused) return true;
      if(typeof scStreamPhoneOwns === 'function' && scStreamPhoneOwns()) return true;
    }catch(e){}
    return false;
  };
  window.__scHeadset = {
    mark: function(){ return scHeadsetReadMark(); },
    clear: function(){ scHeadsetClearMark(); },
    bootDone: function(){ scHeadsetBootDone(); },
    connected: function(){ return scHeadsetConnectedKnown; },
    pauseForUnplug: function(r){ return scHeadsetPauseForUnplug(r); },
    event: function(d){ return scHeadsetOnNative(d); },
    resume: function(w){ return scHeadsetResumeAttempt(w || 'harness'); },
    hold: function(){ return window.__scResumeHoldForUpdate(); }
  };

"""
out = once(out,
    "  // 85.3.5 - published for the harness that drives this release: is the app waiting\n",
    HEADSET_BLOCK + "  // 85.3.5 - published for the harness that drives this release: is the app waiting\n",
    "headset controller block")

# onPlayEvt: any deck start consumes a headset pause mark
out = once(out,
    "  function onPlayEvt(e){\n"
    "    if(e.target !== activeAudio()) return;\n"
    "    userPaused = false; // playback is (re)starting — clear any prior deliberate-stop marker\n",
    "  function onPlayEvt(e){\n"
    "    if(e.target !== activeAudio()) return;\n"
    "    userPaused = false; // playback is (re)starting — clear any prior deliberate-stop marker\n"
    "    try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_ePlayHead){}\n",
    "onPlayEvt headset clear")

# scPauseDeck: a user pause clears a headset mark (our own unplug/key pause writes it after)
out = once(out,
    "  function scPauseDeck(){\n"
    "    userPaused = true;\n"
    "    const midFade = crossfadeTriggered || !!crossfadeRAF || pendingNextIndex != null;\n",
    "  function scPauseDeck(){\n"
    "    userPaused = true;\n"
    "    try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_ePauseHead){}\n"
    "    const midFade = crossfadeTriggered || !!crossfadeRAF || pendingNextIndex != null;\n",
    "scPauseDeck headset clear")

# scTransportPause: remember a headphone pause (deck) after pausing
out = once(out,
    "  function scTransportPause(why, fromSession){\n"
    "    // The mark FIRST: the pause event that follows reads it in the same tick.\n"
    "    try{ scTransportPaused = true; }catch(_eTpMark){}\n"
    "    const _a = activeAudio();\n"
    "    if(fromSession && _a && !_a.paused && blockSpuriousStop('media-session')) return true;\n"
    "    if(_a && !_a.paused) recordPlaybackStop(String(why || 'transport-pause'));\n"
    "    scPauseDeck();\n"
    "    return true;\n"
    "  }\n",
    "  function scTransportPause(why, fromSession){\n"
    "    // The mark FIRST: the pause event that follows reads it in the same tick.\n"
    "    try{ scTransportPaused = true; }catch(_eTpMark){}\n"
    "    const _a = activeAudio();\n"
    "    let _wasSounding = false;\n"
    "    try{ _wasSounding = (typeof scKeySoundPlaying === 'function') ? !!scKeySoundPlaying() : !!(_a && !_a.paused); }catch(_eTpHear){ _wasSounding = !!(_a && !_a.paused); }\n"
    "    if(fromSession && _a && !_a.paused && blockSpuriousStop('media-session')) return true;\n"
    "    if(_a && !_a.paused) recordPlaybackStop(String(why || 'transport-pause'));\n"
    "    scPauseDeck();\n"
    "    // 95.6 - a pause from the headphones is remembered, so the same press later,\n"
    "    // a reload in between, or the headphones coming back can put the song back.\n"
    "    try{\n"
    "      if(!fromSession && _wasSounding && /headphone|headset|earbud/i.test(String(why || '')) && typeof scHeadsetWriteMark === 'function'){\n"
    "        scHeadsetWriteMark('deck', 'key');\n"
    "      }\n"
    "    }catch(_eTpHead){}\n"
    "    return true;\n"
    "  }\n",
    "scTransportPause headset mark")

# scNativeKeyStream: clear mark on play/next/prev/stop, mark stream pause from earbuds
out = once(out,
    "      var start = function(){\n"
    "        scStreamState.userPaused = false;\n"
    "        try{ scTransportPress(); }catch(_eKS1){}\n",
    "      var start = function(){\n"
    "        scStreamState.userPaused = false;\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKSHeadP){}\n"
    "        try{ scTransportPress(); }catch(_eKS1){}\n",
    "scNativeKeyStream start clear")

out = once(out,
    "      if(what === 'pause'){\n"
    "        scStreamState.userPaused = true;\n"
    "        if(playing){ try{ s.pause(); }catch(_eKS3){} }\n"
    "        scTransportNote('the headphones -> the stream paused');\n"
    "        scTransportKeyState('paused');\n"
    "        return true;\n"
    "      }\n",
    "      if(what === 'pause'){\n"
    "        scStreamState.userPaused = true;\n"
    "        if(playing){ try{ s.pause(); }catch(_eKS3){} }\n"
    "        try{ if(playing && typeof scHeadsetWriteMark === 'function') scHeadsetWriteMark('stream', 'key'); }catch(_eKSHead){}\n"
    "        scTransportNote('the headphones -> the stream paused');\n"
    "        scTransportKeyState('paused');\n"
    "        return true;\n"
    "      }\n",
    "scNativeKeyStream pause mark")

out = once(out,
    "      if(what === 'next'){\n"
    "        scStreamState.userPaused = false;\n"
    "        scStreamNext(1);\n",
    "      if(what === 'next'){\n"
    "        scStreamState.userPaused = false;\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKSNextHead){}\n"
    "        scStreamNext(1);\n",
    "scNativeKeyStream next clear")

out = once(out,
    "      if(what === 'prev'){\n"
    "        scStreamState.userPaused = false;\n"
    "        if(s && (Number(s.currentTime) || 0) > 3){\n",
    "      if(what === 'prev'){\n"
    "        scStreamState.userPaused = false;\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKSPrevHead){}\n"
    "        if(s && (Number(s.currentTime) || 0) > 3){\n",
    "scNativeKeyStream prev clear")

out = once(out,
    "      if(what === 'stop'){\n"
    "        scStreamState.userPaused = true;\n"
    "        if(s){ try{ s.pause(); s.currentTime = 0; }catch(_eKS6){} }\n",
    "      if(what === 'stop'){\n"
    "        scStreamState.userPaused = true;\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKSStopHead){}\n"
    "        if(s){ try{ s.pause(); s.currentTime = 0; }catch(_eKS6){} }\n",
    "scNativeKeyStream stop clear")

out = once(out,
    "      if(playing){\n"
    "        scStreamState.userPaused = true;\n"
    "        try{ s.pause(); }catch(_eKS7){}\n"
    "        scTransportNote('the headphones -> the stream paused');\n"
    "        scTransportKeyState('paused');\n"
    "      } else {\n"
    "        scTransportNote('the headphones -> the stream asking for sound');\n"
    "        start();\n"
    "      }\n",
    "      if(playing){\n"
    "        scStreamState.userPaused = true;\n"
    "        try{ s.pause(); }catch(_eKS7){}\n"
    "        try{ if(typeof scHeadsetWriteMark === 'function') scHeadsetWriteMark('stream', 'key'); }catch(_eKSToggleHead){}\n"
    "        scTransportNote('the headphones -> the stream paused');\n"
    "        scTransportKeyState('paused');\n"
    "      } else {\n"
    "        scTransportNote('the headphones -> the stream asking for sound');\n"
    "        start();\n"
    "      }\n",
    "scNativeKeyStream toggle mark")

# __scNativeKey: remember a play press during boot, clear mark on next/prev/stop
out = once(out,
    "  window.__scNativeKey = function(cmd){\n"
    "    const what = String(cmd || 'toggle');\n",
    "  window.__scNativeKey = function(cmd){\n"
    "    const what = String(cmd || 'toggle');\n"
    "    // 95.6 - a play press that lands while the page is still booting is kept as a\n"
    "    // headset resume: the boot check puts the song back once the library is ready.\n"
    "    try{\n"
    "      if(typeof scBootFinished !== 'undefined' && !scBootFinished && (what === 'play' || what === 'toggle') && typeof scHeadsetReadMark === 'function' && scHeadsetReadMark()){\n"
    "        scHeadsetResumeWanted = true;\n"
    "      }\n"
    "    }catch(_eKeyBootHead){}\n",
    "__scNativeKey boot headset flag")

out = once(out,
    "      if(what === 'next'){\n"
    "        try{ scTransportPress(); }catch(_eKeyNext){}\n"
    "        hardAdvance(1, true);\n",
    "      if(what === 'next'){\n"
    "        try{ scTransportPress(); }catch(_eKeyNext){}\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKeyNextHead){}\n"
    "        hardAdvance(1, true);\n",
    "__scNativeKey next clear")

out = once(out,
    "      if(what === 'prev'){\n"
    "        try{ scTransportPress(); }catch(_eKeyPrev){}\n"
    "        const ap = activeAudio();\n",
    "      if(what === 'prev'){\n"
    "        try{ scTransportPress(); }catch(_eKeyPrev){}\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKeyPrevHead){}\n"
    "        const ap = activeAudio();\n",
    "__scNativeKey prev clear")

out = once(out,
    "        scTransportPause('the headphones');\n"
    "        const as = activeAudio();\n"
    "        if(as){ try{ as.currentTime = 0; }catch(_eKeyStop){} }\n"
    "        scTransportKeyState('paused');\n"
    "        scTransportNote('the headphones -> stopped');\n",
    "        scTransportPause('the headphones');\n"
    "        try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eKeyStopHead){}\n"
    "        const as = activeAudio();\n"
    "        if(as){ try{ as.currentTime = 0; }catch(_eKeyStop){} }\n"
    "        scTransportKeyState('paused');\n"
    "        scTransportNote('the headphones -> stopped');\n",
    "__scNativeKey stop clear")

# scStreamToggle / scStreamQuiet: a tap in the app is the user's own pause/play
out = once(out,
    "    if(a.paused){\n"
    "      window.__scStreamPulling = true;\n"
    "      Promise.resolve(a.play()).then(function(){ scStreamSay(''); })\n"
    "        .catch(function(){ scStreamRestart(); })\n"
    "        .then(function(){ window.__scStreamPulling = false; });\n"
    "    } else {\n"
    "      // 80.7.1 - the heartbeat revives a stream the phone silenced, never one\n"
    "      // you paused yourself.\n"
    "      scStreamState.userPaused = true;\n"
    "      a.pause();\n"
    "    }\n",
    "    if(a.paused){\n"
    "      try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eStTogPlay){}\n"
    "      window.__scStreamPulling = true;\n"
    "      Promise.resolve(a.play()).then(function(){ scStreamSay(''); })\n"
    "        .catch(function(){ scStreamRestart(); })\n"
    "        .then(function(){ window.__scStreamPulling = false; });\n"
    "    } else {\n"
    "      // 80.7.1 - the heartbeat revives a stream the phone silenced, never one\n"
    "      // you paused yourself.\n"
    "      try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eStTogPause){}\n"
    "      scStreamState.userPaused = true;\n"
    "      a.pause();\n"
    "    }\n",
    "scStreamToggle headset clear")

out = once(out,
    "  function scStreamQuiet(){\n"
    "    try{\n"
    "      var a = scStreamState.audio;\n"
    "      scStreamState.userPaused = true;\n",
    "  function scStreamQuiet(){\n"
    "    try{\n"
    "      var a = scStreamState.audio;\n"
    "      try{ if(typeof scHeadsetClearMark === 'function') scHeadsetClearMark(); }catch(_eStQuietHead){}\n"
    "      scStreamState.userPaused = true;\n",
    "scStreamQuiet headset clear")

# boot: run the headset check once the library and deck restore are done
out = once(out,
    "      scBootT('boot: DONE (everything startup does)', allTracks.length + ' tracks');\n"
    "      scBootPersist();\n",
    "      scBootT('boot: DONE (everything startup does)', allTracks.length + ' tracks');\n"
    "      // 95.6 - if the headphones paused this song and are back on now, put it back.\n"
    "      try{ scHeadsetBootDone(); }catch(_eHeadsetBoot){}\n"
    "      scBootPersist();\n",
    "boot headset check")

# deferred service-worker reload: also hold while a song waits on the player
out = once(out,
    "          var _a = null;\n"
    "          try { _a = activeAudio(); } catch(_ae) {}\n"
    "          if(_a && !_a.paused){\n"
    "            window.__pendingSWReload = true;\n"
    "            return;\n"
    "          }\n",
    "          var _a = null;\n"
    "          try { _a = activeAudio(); } catch(_ae) {}\n"
    "          if(_a && !_a.paused){\n"
    "            window.__pendingSWReload = true;\n"
    "            return;\n"
    "          }\n"
    "          try{\n"
    "            if(typeof window.__scResumeHoldForUpdate === 'function' && window.__scResumeHoldForUpdate()){\n"
    "              window.__pendingSWReload = true;\n"
    "              return;\n"
    "            }\n"
    "          }catch(_eHoldReload){}\n",
    "SW reload headset hold")

# ---------------------------------------------------------------------------
# dev/native-updates.js - no automatic reload while a song waits on the player
# ---------------------------------------------------------------------------
OTA_HELPER = r"""  // 95.6 - A SONG WAITING ON THE PLAYER IS NOT A REASON TO REFRESH THE APP.
  // The boot check installs the update by itself; when the page comes up with a
  // paused song on the deck (or the headphones paused it), a reload wipes that
  // song and the resume with it, and the owner sees "it refreshes every time I
  // open it". Leave the bundle staged for the next real app close instead.
  function resumeHoldForUpdate(){
    try { if(typeof window.__scResumeHoldForUpdate === 'function' && window.__scResumeHoldForUpdate()) return true; } catch(e){}
    try {
      var raw = localStorage.getItem('sidecut_headset_pause');
      if(raw){ var m = JSON.parse(raw); if(m && m.at && (Date.now() - Number(m.at)) < 24 * 60 * 60 * 1000) return true; }
    } catch(e){}
    return false;
  }

"""
ota = once(ota,
    "  // Applies a staged bundle in place. set() reloads the WebView into the new\n",
    OTA_HELPER + "  // Applies a staged bundle in place. set() reloads the WebView into the new\n",
    "native-updates resumeHoldForUpdate")

ota = once(ota,
    "    log('applying staged bundle ' + nb.version + ' now (user asked)');\n",
    "    if(!force && resumeHoldForUpdate()){\n"
    "      // 95.6 - the player has a paused song (or the headphones paused it): an\n"
    "      // automatic reload now is the \"it refreshes when I open it\" and takes the\n"
    "      // song with it. Stage for the next app close and stay quiet about it.\n"
    "      try{ localStorage.setItem(INSTALL_PROMPT_SEEN + nb.version, '1'); }catch(e){}\n"
    "      applyInBackground(Updater, nb);\n"
    "      log('a song is waiting on the player - v' + nb.version + ' installs on the next app close');\n"
    "      return true;\n"
    "    }\n"
    "    log('applying staged bundle ' + nb.version + ' now (user asked)');\n",
    "native-updates applyStagedNow hold")

ota = once(ota,
    "      if(wantDeferredInstall(st.version)) return; // installs on close — wired at launch\n",
    "      if(wantDeferredInstall(st.version) || resumeHoldForUpdate()) return; // installs on close — wired at launch\n",
    "native-updates restoreSheetState hold")

# ---------------------------------------------------------------------------
# .github/workflows/patch-audiofocus.py - native headset route watch
# ---------------------------------------------------------------------------
focus = once(focus,
    "import android.content.Context;\n"
    "import android.media.AudioAttributes;\n"
    "import android.media.AudioFocusRequest;\n"
    "import android.media.AudioManager;\n"
    "import android.os.Build;\n",
    "import android.content.BroadcastReceiver;\n"
    "import android.content.Context;\n"
    "import android.content.Intent;\n"
    "import android.content.IntentFilter;\n"
    "import android.media.AudioAttributes;\n"
    "import android.media.AudioDeviceCallback;\n"
    "import android.media.AudioDeviceInfo;\n"
    "import android.media.AudioFocusRequest;\n"
    "import android.media.AudioManager;\n"
    "import android.os.Build;\n"
    "import android.os.Handler;\n"
    "import android.os.Looper;\n",
    "audiofocus imports")

focus = once(focus,
    "    private boolean ducking = false;\n"
    "    private String lastFocus = \"none\";\n",
    "    private boolean ducking = false;\n"
    "    private String lastFocus = \"none\";\n"
    "    // 95.6 - THE HEADPHONES COME OFF AND GO BACK ON. The page cannot hear a\n"
    "    // headphone unplug or a Bluetooth reconnect on its own, so the plugin watches\n"
    "    // the audio route (ACTION_AUDIO_BECOMING_NOISY, ACTION_HEADSET_PLUG and the\n"
    "    // output device list) and reports headsetChange / headsetState to the page.\n"
    "    // No permission is needed to read any of it.\n"
    "    private BroadcastReceiver headsetReceiver = null;\n"
    "    private AudioDeviceCallback deviceCallback = null;\n"
    "    private boolean headsetWatchStarted = false;\n"
    "    private boolean headsetConnected = false;\n"
    "    private long headsetChangedAt = 0;\n",
    "audiofocus fields")

HEADSET_METHODS = r"""    // 95.6 - IS A HEADSET OR A PAIR OF HEADPHONES ON THE PHONE? Wired, Bluetooth
    // A2DP, USB, LE Audio and hearing aids all count; the built-in speaker does not.
    // The output device list needs no permission and works on Android 6+.
    private boolean isHeadsetType(int type) {
        if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES) return true;
        if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP) return true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && type == AudioDeviceInfo.TYPE_USB_HEADSET) return true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && type == AudioDeviceInfo.TYPE_HEARING_AID) return true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && type == AudioDeviceInfo.TYPE_BLE_HEADSET) return true;
        return false;
    }

    private boolean detectHeadset() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                AudioManager am = manager();
                if (am == null) return false;
                AudioDeviceInfo[] devs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
                if (devs != null) {
                    for (AudioDeviceInfo d : devs) {
                        if (d != null && isHeadsetType(d.getType())) return true;
                    }
                }
                return false;
            }
            Intent plug = getContext().registerReceiver(null, new IntentFilter(Intent.ACTION_HEADSET_PLUG));
            return plug != null && plug.getIntExtra("state", 0) == 1;
        } catch (Exception e) {
            return false;
        }
    }

    private void notifyHeadset(String event, String reason, boolean connected) {
        headsetConnected = connected;
        headsetChangedAt = System.currentTimeMillis();
        try {
            JSObject data = new JSObject();
            data.put("event", event);
            data.put("reason", reason);
            data.put("connected", connected);
            data.put("at", headsetChangedAt);
            try {
                data.put("inCall", inCall());
                data.put("musicActive", musicActive());
            } catch (Exception ignored) {}
            notifyListeners("headsetChange", data, false);
        } catch (Exception ignored) {}
    }

    private void refreshHeadset(String why) {
        try {
            boolean now = detectHeadset();
            if (now == headsetConnected) return;
            notifyHeadset(now ? "plug" : "unplug", why, now);
        } catch (Exception ignored) {}
    }

    private void startHeadsetWatch() {
        if (headsetWatchStarted) return;
        headsetWatchStarted = true;
        try { headsetConnected = detectHeadset(); } catch (Exception ignored) { headsetConnected = false; }
        headsetChangedAt = System.currentTimeMillis();
        try {
            final Context app = getContext().getApplicationContext();
            headsetReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    try {
                        String action = intent == null ? "" : String.valueOf(intent.getAction());
                        if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(action)) {
                            // The output is about to change under us (a wired plug pulled,
                            // Bluetooth gone): pause BEFORE the sound reaches the speaker.
                            headsetConnected = false;
                            notifyHeadset("unplug", "becoming-noisy", false);
                        } else if (Intent.ACTION_HEADSET_PLUG.equals(action)) {
                            int state = intent.getIntExtra("state", 0);
                            boolean now = state == 1;
                            if (now != headsetConnected) notifyHeadset(now ? "plug" : "unplug", "headset-plug", now);
                        }
                    } catch (Exception ignored) {}
                }
            };
            IntentFilter filter = new IntentFilter();
            filter.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
            filter.addAction(Intent.ACTION_HEADSET_PLUG);
            filter.setPriority(1000);
            app.registerReceiver(headsetReceiver, filter);
        } catch (Exception ignored) {}
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                AudioManager am = manager();
                if (am != null) {
                    deviceCallback = new AudioDeviceCallback() {
                        @Override public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
                            refreshHeadset("device-added");
                        }
                        @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
                            refreshHeadset("device-removed");
                        }
                    };
                    am.registerAudioDeviceCallback(deviceCallback, new Handler(Looper.getMainLooper()));
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void load() {
        super.load();
        try { startHeadsetWatch(); } catch (Exception ignored) {}
    }

    /**
     * 95.6 - the page asks whether headphones are connected right now (at boot,
     * after a reload, and when it comes back to the foreground). A missing method
     * on an older APK means "unknown", and the page then waits for an event.
     */
    @PluginMethod
    public void headsetState(PluginCall call) {
        JSObject out = new JSObject();
        try {
            boolean now = detectHeadset();
            headsetConnected = now;
            out.put("connected", now);
            out.put("at", headsetChangedAt);
            out.put("inCall", inCall());
            out.put("musicActive", musicActive());
        } catch (Exception e) {
            out.put("connected", false);
        }
        call.resolve(out);
    }

"""
focus = once(focus,
    "    private int mode() {\n",
    HEADSET_METHODS + "    private int mode() {\n",
    "audiofocus headset methods")

focus = once(focus,
    "            out.put(\"musicActive\", musicActive());\n"
    "            out.put(\"holding\", holdingFocus);\n"
    "        } catch (Exception e) {\n"
    "            out.put(\"inCall\", false);\n",
    "            out.put(\"musicActive\", musicActive());\n"
    "            out.put(\"holding\", holdingFocus);\n"
    "            out.put(\"headset\", headsetConnected);\n"
    "        } catch (Exception e) {\n"
    "            out.put(\"inCall\", false);\n",
    "audiofocus facts headset")

focus = once(focus,
    "                            data.put(\"comm\", commMode());\n"
    "                            data.put(\"musicActive\", musicActive());\n",
    "                            data.put(\"comm\", commMode());\n"
    "                            data.put(\"musicActive\", musicActive());\n"
    "                            data.put(\"headset\", headsetConnected);\n",
    "audiofocus event headset")

# ---------------------------------------------------------------------------
# Write or check
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.6.0';" not in out:
        missing.append("version 95.6.0")
    if "var SC_HEADSET_PAUSE_KEY = 'sidecut_headset_pause';" not in out:
        missing.append("headset block")
    if "function scHeadsetBootDone(){" not in out:
        missing.append("boot headset check")
    if "window.__scResumeHoldForUpdate = function(){" not in out:
        missing.append("resume hold")
    if "if(!force && resumeHoldForUpdate()){" not in ota:
        missing.append("native-updates hold")
    if "public void headsetState(PluginCall call)" not in focus:
        missing.append("native headsetState")
    if "ACTION_AUDIO_BECOMING_NOISY" not in focus:
        missing.append("native becoming noisy")
    if "sidecut-shell-v95.6.0" not in sw:
        missing.append("shell cache")
    if "version: '95.6.0'" not in out:
        missing.append("changelog")
    if "## 95.6.0" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-9560 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9560 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
OTA.write_text(ota, encoding="utf-8")
FOCUS.write_text(focus, encoding="utf-8")
print("patch-9560 applied: " + VERSION)
