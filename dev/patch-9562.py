#!/usr/bin/env python3
r"""95.6.2 - the music video is one full-screen player, synced to the song.

Full app only. The update carries dev/full-only-release and publishes no patch
notes, so regular SideCut (Play) gets nothing and no note mentions this work.

What changed:
  * A new full-screen player skin. The picture fills the glass, the controls sit
    on two quiet gradients, and only what a viewer needs is on screen: back,
    title, quality, play/pause, a full-width seek bar, the clock, NEXT and the
    landscape button. HD+ and its per-frame canvas are off by default and the
    button is hidden.
  * Synced to the song. Opening the film starts it at the second the song is
    on, not at the top. A paused song opens a paused film. Closing the film
    seats the song on the second the picture stopped at. When the song is the
    sound under a muted picture the tick keeps the picture on the song's clock.
    The paired soundtrack is checked four times a second and pulled back on
    half a second of drift.
  * The whole length of the song. A film that ends before the song hands the
    sound back to the song at the second the film reached, so the song runs to
    its own end. A search for the right film prefers the upload whose length is
    closest to the song's.

Idempotent. `--check` exits 0 only when the page already carries the change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
CHECK = "--check" in sys.argv

out = PAGE.read_text(encoding="utf-8")
sw = SW.read_text(encoding="utf-8")


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


out = once(out, "const APP_VERSION = '95.6.1';", "const APP_VERSION = '95.6.2';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.6.1", "sidecut-shell-v95.6.2", "sw cache")

# ---------------------------------------------------------------------------
# Silent changelog entry (no notes on either channel)
# ---------------------------------------------------------------------------
SILENT = "    { version: '95.6.2', date: 'December 31, 2026', title: 'Quiet update', silent: true, items: [] },\n"
if "version: '95.6.2'" not in out:
    anchor = "  const CHANGELOG = [\n"
    if anchor not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(anchor, anchor + SILENT, 1)

# ---------------------------------------------------------------------------
# The full-screen player stylesheet
# ---------------------------------------------------------------------------
NEW_CSS = r'''  function scVideoCss(){
    // 95.6.2 - ONE FULL-SCREEN PLAYER. The film fills the glass; the title and
    // quality sit on a quiet top gradient, the transport on a quiet bottom one,
    // and nothing else is on screen unless it is needed.
    if(scVideoEl('scVideoCss')) return;
    var st = document.createElement('style');
    st.id = 'scVideoCss';
    st.textContent = [
      '#scVideoBackdrop{position:fixed;inset:0;z-index:240;display:none;box-sizing:border-box;overflow:hidden;background:#000;color:#fff}',
      '#scVideoBackdrop.on{display:block}',
      '#scVideoBackdrop *{box-sizing:border-box}',
      '#scVideoStage{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:#000;overflow:hidden;touch-action:manipulation}',
      '#scVideoEl{width:100%;height:100%;max-width:100%;max-height:100%;object-fit:contain;background:#000;display:block}',
      '#scVideoAuxEl{position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;border:0}',
      '#scVideoHead{position:absolute;left:0;right:0;top:0;z-index:7;display:flex;align-items:center;gap:8px;',
      'padding:calc(env(safe-area-inset-top) + 8px) 10px 34px;',
      'background:linear-gradient(180deg, rgba(0,0,0,.78), rgba(0,0,0,.30) 58%, transparent)}',
      '#scVideoHead .sv-t{flex:1;min-width:0}',
      '#scVideoHead .sv-t b{display:block;font-size:14px;font-weight:600;color:#fff;letter-spacing:.1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#scVideoHead .sv-t i{display:block;font-style:normal;font-size:11px;color:rgba(255,255,255,.66);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#scVideoHead button{width:40px;height:40px;border-radius:999px;border:0;background:rgba(255,255,255,.10);color:#fff;font-size:20px;line-height:1;cursor:pointer;flex:0 0 auto;display:grid;place-items:center;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}',
      '#scVideoHead button:active{transform:scale(.94)}',
      '#scVideoHead #scVideoBack{margin-right:auto;color:#fff}',
      '#scVideoHead #scVideoBack svg{display:block}',
      '#scVideoHead #scVideoClose{display:none}',
      '#scVideoHead .sv-chip{display:inline-flex;align-items:center;gap:5px;width:auto;height:32px;font-family:"JetBrains Mono",monospace;',
      'font-size:10px;font-weight:700;letter-spacing:.8px;color:#fff;cursor:pointer;border:0;',
      'background:rgba(255,255,255,.12);border-radius:999px;padding:0 11px;flex:0 0 auto;transition:transform .12s}',
      '#scVideoHead .sv-chip::after{content:"";width:5px;height:5px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-1px) rotate(45deg);opacity:.8}',
      '#scVideoHead .sv-chip.on::after{transform:translateY(1px) rotate(-135deg)}',
      '#scVideoHead .sv-chip:active{transform:scale(.94)}',
      '#scVideoBig{position:absolute;left:50%;top:50%;width:76px;height:76px;margin:-38px 0 0 -38px;border-radius:999px;display:none;place-items:center;',
      'border:1px solid rgba(255,255,255,.22);cursor:pointer;padding:0;color:#fff;z-index:3;',
      'background:rgba(18,18,18,.55);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);',
      'box-shadow:0 10px 30px rgba(0,0,0,.45);transition:transform .14s ease}',
      '#scVideoBig.on{display:grid}',
      '#scVideoBig svg{width:28px;height:28px;margin-left:4px;display:block}',
      '#scVideoBig:active{transform:scale(.94)}',
      '#scVideoSpin{position:absolute;left:50%;top:50%;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:999px;border:3px solid rgba(255,255,255,.2);',
      'border-top-color:#fff;animation:scVspin .85s linear infinite;display:none;z-index:3}',
      '#scVideoSpin.on{display:block}',
      '@keyframes scVspin{to{transform:rotate(360deg)}}',
      '#scVideoSay{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom) + 168px);transform:translateX(-50%);z-index:5;',
      'max-width:86%;padding:10px 14px;border-radius:14px;background:rgba(10,10,10,.72);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);',
      'font-size:12px;line-height:1.45;color:#fff;text-align:center;display:none;pointer-events:none}',
      '#scVideoSay.on{display:block}',
      '#scVideoCover{position:absolute;inset:0;display:none;place-items:center;overflow:hidden;z-index:1}',
      '#scVideoCover.on{display:grid}',
      '#scVideoCover .sv-cbg{position:absolute;inset:-30px;background-position:center;background-size:cover;filter:blur(34px) saturate(1.1) brightness(.42);transform:scale(1.15)}',
      '#scVideoCover .sv-cwrap{position:relative;display:grid;justify-items:center;gap:16px;padding:20px 20px 130px;text-align:center}',
      '#scVideoCover img{width:min(62%,248px);aspect-ratio:1/1;object-fit:cover;border-radius:18px;display:block;border:1px solid rgba(255,255,255,.12);box-shadow:0 20px 50px rgba(0,0,0,.55);background:rgba(255,255,255,.05)}',
      '#scVideoCover img.none{width:min(46%,176px);opacity:.45}',
      '#scVideoCover span{font-size:11.5px;line-height:1.5;color:rgba(255,255,255,.72);max-width:260px}',
      '#scVideoStage.sc-vcover #scVideoEl,#scVideoStage.sc-vcover #scVideoSpin,',
      '#scVideoStage.sc-vcover #scVideoBig,#scVideoStage.sc-vcover #scVideoBoost,',
      '#scVideoStage.sc-vcover #scVideoLand{display:none}',
      '#scVideoStage.sc-vcover #scVideoCover .sv-cwrap{padding-bottom:74px}',
      '#scVideoQ{position:absolute;right:12px;bottom:calc(env(safe-area-inset-bottom) + 92px);z-index:6;width:min(300px, calc(100% - 24px));display:none;',
      'box-sizing:border-box;padding:8px;border-radius:16px;border:1px solid rgba(255,255,255,.12);background:rgba(18,18,20,.96);',
      '-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:0 18px 44px rgba(0,0,0,.55);max-height:min(56%,340px);overflow:auto}',
      '#scVideoQ.on{display:block;animation:scVqIn .16s ease-out}',
      '@keyframes scVqIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      '#scVideoQ .sv-qh{font-size:9px;letter-spacing:1.4px;color:rgba(255,255,255,.55);padding:2px 8px 7px;font-weight:700;text-transform:uppercase}',
      '#scVideoQList{display:flex;flex-direction:column;gap:2px}',
      '.sv-qr{display:grid;grid-template-columns:1fr auto;grid-template-areas:"t c" "s c";text-align:left;gap:0 8px;border:0;background:transparent;border-radius:11px;padding:9px 10px;color:#fff;cursor:pointer;font-family:inherit;width:100%}',
      '.sv-qr b{grid-area:t;font-size:13px;font-weight:600;letter-spacing:.2px;line-height:1.2}',
      '.sv-qr i{grid-area:s;font-style:normal;font-size:10px;color:rgba(255,255,255,.55);margin-top:3px;line-height:1.35}',
      '.sv-qr .sv-qc{grid-area:c;align-self:center;color:#fff;display:none}',
      '.sv-qr.cur{background:rgba(255,255,255,.10)}',
      '.sv-qr.cur .sv-qc{display:block}',
      '.sv-qr.cur b{color:#fff}',
      '.sv-qr.off{opacity:.42}',
      '.sv-qr:active{transform:scale(.99)}',
      '#scVideoQ .sv-qn{padding:8px 8px 3px;font-size:10px;line-height:1.45;color:rgba(255,255,255,.55);border-top:1px solid rgba(255,255,255,.08);margin-top:6px;display:none}',
      '#scVideoCtl{position:absolute;left:0;right:0;bottom:0;z-index:4;display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;',
      'padding:54px 14px calc(env(safe-area-inset-bottom) + 12px);',
      'background:linear-gradient(0deg, rgba(0,0,0,.86), rgba(0,0,0,.40) 55%, transparent);',
      'transition:opacity .25s ease, transform .25s ease}',
      '#scVideoPlay{width:44px;height:44px;border-radius:999px;border:0;display:grid;place-items:center;background:#fff;color:#000;cursor:pointer;flex:0 0 auto;padding:0;',
      'box-shadow:0 6px 18px rgba(0,0,0,.35);transition:transform .12s}',
      '#scVideoPlay:active{transform:scale(.94)}',
      '#scVideoPlay svg{display:block}',
      '#scVideoProg{order:-1;position:relative;flex:1 0 100%;min-width:44px;height:4px;border-radius:999px;margin:0 4px 10px;',
      'background:rgba(255,255,255,.24);cursor:pointer;touch-action:none}',
      '#scVideoProg::before{content:"";position:absolute;left:-6px;right:-6px;top:-11px;bottom:-11px;border-radius:999px}',
      '#scVideoFill{position:absolute;top:0;bottom:0;left:0;width:0;border-radius:999px;background:#fff;transition:width .25s linear;pointer-events:none}',
      '#scVideoProg.sc-vseek #scVideoFill{transition:none}',
      '#scVideoThumb{position:absolute;top:50%;left:0;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:999px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.55);transition:opacity .2s,transform .14s;pointer-events:none}',
      '#scVideoProg.sc-vseek #scVideoThumb{transform:scale(1.35)}',
      '#scVideoClock{font-family:"JetBrains Mono",monospace;font-size:11px;letter-spacing:.3px;color:rgba(255,255,255,.82);white-space:nowrap;flex:0 0 auto;margin-right:auto}',
      '#scVideoCtl .sv-mini{height:34px;min-width:34px;border-radius:999px;border:0;padding:0 11px;background:rgba(255,255,255,.10);color:#fff;font-size:10px;font-weight:700;letter-spacing:.7px;cursor:pointer;flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center}',
      '#scVideoCtl .sv-mini:active{transform:scale(.95)}',
      '#scVideoCtl .sv-icon{width:36px;padding:0;display:grid;place-items:center}',
      '#scVideoCtl .sv-icon svg{display:block}',
      '#scVideoCtl #scVideoBoost{display:none}',
      '#scVideoFoot{position:absolute;left:18px;right:18px;bottom:calc(env(safe-area-inset-bottom) + 132px);z-index:5;font-size:10.5px;line-height:1.4;color:rgba(255,255,255,.72);',
      'text-align:center;text-shadow:0 1px 5px rgba(0,0,0,.85);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;transition:opacity .25s ease}',
      '#scVideoBackdrop.sc-vidle #scVideoHead{opacity:0;pointer-events:none;transform:translateY(-8px)}',
      '#scVideoBackdrop.sc-vidle #scVideoCtl{opacity:0;pointer-events:none;transform:translateY(10px)}',
      '#scVideoBackdrop.sc-vidle #scVideoFoot,#scVideoBackdrop.sc-vidle #scVideoSay{opacity:0}',
      '#scVideoBackdrop.sc-vidle #scVideoQ{display:none}',
      '#scVideoBackdrop.sc-vwide{padding:0;background:#000;background-image:none}',
      '#scVideoBackdrop.sc-vwide #scVideoStage{position:fixed;inset:0;border:0;border-radius:0;box-shadow:none}',
      '#scVideoBackdrop.sc-vwide #scVideoEl{width:100%;height:100%;max-width:none;max-height:none;object-fit:contain}',
      '#scVideoBackdrop.sc-vwide #scVideoHead{position:absolute;z-index:7;top:calc(env(safe-area-inset-top) + 8px);',
      'left:calc(env(safe-area-inset-left) + 10px);right:calc(env(safe-area-inset-right) + 10px);padding:0;background:none;justify-content:flex-end}',
      '#scVideoBackdrop.sc-vwide #scVideoHead .sv-t{display:none}',
      '#scVideoBackdrop.sc-vwide #scVideoCtl{left:calc(env(safe-area-inset-left) + 14px);',
      'right:calc(env(safe-area-inset-right) + 14px);bottom:calc(env(safe-area-inset-bottom) + 12px);padding:0;background:none}',
      '#scVideoBackdrop.sc-vwide #scVideoQ{right:calc(env(safe-area-inset-right) + 14px);',
      'bottom:calc(env(safe-area-inset-bottom) + 70px);max-height:72%}',
      '#scVideoBackdrop.sc-vwide #scVideoFoot{display:none}',
      '#scVideoBackdrop.sc-vwide #scVideoSay{padding-bottom:0;bottom:calc(env(safe-area-inset-bottom) + 96px)}',
      '#scVideoBackdrop.sc-vwide #scVideoStage::after{content:"";position:absolute;left:0;right:0;bottom:0;height:132px;',
      'pointer-events:none;z-index:2;transition:opacity .32s ease;',
      'background:linear-gradient(0deg, rgba(0,0,0,.62), rgba(0,0,0,.22) 46%, transparent)}',
      '#scVideoBackdrop.sc-vwide #scVideoHead,#scVideoBackdrop.sc-vwide #scVideoCtl{transition:opacity .32s ease,transform .32s ease}',
      '#scVideoBackdrop.sc-vwide.sc-vidle #scVideoHead{opacity:0;pointer-events:none;transform:translateY(-8px)}',
      '#scVideoBackdrop.sc-vwide.sc-vidle #scVideoCtl{opacity:0;pointer-events:none;transform:translateY(10px)}',
      '#scVideoBackdrop.sc-vwide.sc-vidle #scVideoStage::after{opacity:0}',
      '#scVideoBackdrop.sc-vwide.sc-vidle #scVideoQ{display:none}',
      '@media (orientation:landscape){#scVideoHead{padding-bottom:26px} #scVideoFoot{display:none} #scVideoBig{width:68px;height:68px;margin:-34px 0 0 -34px}}',
      '#scVideoFx{position:absolute;inset:0;width:100%;height:100%;display:none;background:#000;pointer-events:none;z-index:1}',
      '#scVideoStage.sc-vfx #scVideoFx{display:block}',
      '#scVideoStage.sc-vfx #scVideoEl{opacity:0}',
      '#scVideoStage.sc-vcover #scVideoFx{display:none}',
      'body.sc-video-open{overflow:hidden}'
    ].join('');
    document.head.appendChild(st);
  }
'''
NEW_BUILD = r'''    d.innerHTML =
      '<div id="scVideoHead">' +
        '<button type="button" id="scVideoBack" title="Back" aria-label="Back">' + SC_VICON_BACK + '</button>' +
        '<div class="sv-t"><b id="scVideoTitle">Music video</b><i id="scVideoSub"></i></div>' +
        '<button type="button" class="sv-chip" id="scVideoChip" style="display:none;" aria-label="Video quality">1080p</button>' +
        '<button type="button" id="scVideoClose" title="Close" aria-label="Close">&#215;</button>' +
      '</div>' +
      '<div id="scVideoStage">' +
        '<video id="scVideoEl" playsinline webkit-playsinline preload="auto"></video>' +
        '<audio id="scVideoAuxEl" preload="auto"></audio>' +
        '<canvas id="scVideoFx" aria-hidden="true"></canvas>' +
        '<div id="scVideoCover" aria-hidden="true">' +
          '<div class="sv-cbg" id="scVideoCoverBg"></div>' +
          '<div class="sv-cwrap">' +
            '<img id="scVideoCoverImg" alt="">' +
            '<span id="scVideoCoverTxt"></span>' +
          '</div>' +
        '</div>' +
        '<div id="scVideoSpin" aria-hidden="true"></div>' +
        '<button type="button" id="scVideoBig" aria-label="Play">' + SC_VICON_BIG + '</button>' +
        '<div id="scVideoSay"></div>' +
        '<div id="scVideoQ" role="dialog" aria-label="Video quality">' +
          '<div class="sv-qh" id="scVideoQHead">QUALITY</div>' +
          '<div id="scVideoQList"></div>' +
          '<div class="sv-qn" id="scVideoQNote"></div>' +
        '</div>' +
        '<div id="scVideoCtl">' +
          '<button type="button" id="scVideoPlay" class="paused" aria-label="Play">' + SC_VICON_PLAY + '</button>' +
          '<div id="scVideoProg" role="slider" tabindex="0" aria-label="Seek">' +
            '<div id="scVideoFill"></div><div id="scVideoThumb"></div></div>' +
          '<span id="scVideoClock">0:00 / 0:00</span>' +
          '<button type="button" id="scVideoOther" class="sv-mini" title="Another upload of this song" aria-label="Another upload of this song" style="display:none;">OTHER</button>' +
          '<button type="button" id="scVideoNext" class="sv-mini" title="Next song" aria-label="Next song">NEXT</button>' +
          '<button type="button" id="scVideoLand" class="sv-mini sv-icon" title="Landscape" aria-label="Landscape">' + SC_VICON_LAND + '</button>' +
          '<button type="button" id="scVideoBoost" class="sv-mini" title="Upscale and sharpen the picture" aria-label="Upscaler" aria-pressed="false">HD+</button>' +
        '</div>' +
      '</div>' +
      '<div id="scVideoFoot"></div>';
'''

# Replace scVideoCss body by function boundary.
if "'#scVideoBackdrop{position:fixed;inset:0;z-index:240;display:none;box-sizing:border-box;overflow:hidden;background:#000;color:#fff}'" not in out:
    a = out.find("  function scVideoCss(){")
    b = out.find("  function scVideoBuild(){", a)
    if a < 0 or b < 0:
        raise SystemExit("ANCHOR MISSING: scVideoCss boundary")
    out = out[:a] + NEW_CSS + "\n" + out[b:]

# Replace scVideoBuild innerHTML by boundary.
if "'<button type=\"button\" id=\"scVideoOther\" class=\"sv-mini\"" not in out:
    a = out.find("    d.innerHTML =\n", out.find("  function scVideoBuild(){"))
    b = out.find("\n    document.body.appendChild(d);", a)
    if a < 0 or b < 0:
        raise SystemExit("ANCHOR MISSING: scVideoBuild innerHTML")
    out = out[:a] + NEW_BUILD.rstrip("\n") + out[b:]

# ---------------------------------------------------------------------------
# Tap on the picture toggles the controls; it never pauses the film.
# ---------------------------------------------------------------------------
out = once(out,
    "    d.addEventListener('pointerdown', function(){ scVideoIdleWake(); }, true);\n",
    "    d.addEventListener('pointerdown', function(){ scVideoState.tapIdleWas = !!scVideoState.idleOn; scVideoIdleWake(); }, true);\n",
    "pointerdown wake")

out = once(out,
    "  function scVideoPictureTap(){\n"
    "    // ONLY THE BAR. A tap on the film used to reach the play/pause, so looking at the\n"
    "    // picture stopped it; it brings the mini bar back and does nothing else. Play and\n"
    "    // pause belong to the round button, and to the big drawn button over a still.\n"
    "    // 85.3.19 - THE BAR IS THE WHOLE ANSWER, IN PORTRAIT AS WELL AS ON THE GLASS. The bar is\n"
    "    // made visible here rather than only being marked awake, so a tap while it is already\n"
    "    // up is still a tap that does nothing to the film.\n"
    "    scVideoIdleWake();\n"
    "    var d = scVideoEl('scVideoBackdrop');\n"
    "    if(d && d.classList) d.classList.remove('sc-vidle');\n"
    "    scVideoBarState();\n"
    "  }\n",
    "  function scVideoPictureTap(){\n"
    "    // 95.6.2 - A TAP SHOWS OR HIDES THE CONTROLS AND NOTHING ELSE. A running film\n"
    "    // with its controls up hides them on a tap; a hidden bar comes back on one; a\n"
    "    // paused film keeps its controls up. The film is never paused by a tap.\n"
    "    var d = scVideoEl('scVideoBackdrop');\n"
    "    var v = scVideoEl('scVideoEl');\n"
    "    var wasIdle = !!scVideoState.tapIdleWas;\n"
    "    scVideoState.tapIdleWas = false;\n"
    "    if(!wasIdle && d && d.classList && !scVideoState.coverOn && v && v.src && !v.paused && !scVideoState.hold){\n"
    "      scVideoIdleStop();\n"
    "      scVideoIdleMark(true);\n"
    "      return;\n"
    "    }\n"
    "    scVideoIdleWake();\n"
    "    if(d && d.classList) d.classList.remove('sc-vidle');\n"
    "    scVideoBarState();\n"
    "  }\n",
    "scVideoPictureTap")

# ---------------------------------------------------------------------------
# Sync: open on the song's second, open paused on a paused song, close on the
# film's second, keep the muted picture on the song's clock.
# ---------------------------------------------------------------------------
out = once(out,
    "    scVideoTitle(t.title || 'Music video', t.artist || '');\n    scVideoStart(t);\n",
    "    // 95.6.2 - THE FILM OPENS ON THE SONG'S SECOND, AND ONLY PLAYS IF THE SONG WAS.\n"
    "    var _oa = scVideoAudioEl();\n"
    "    scVideoState.openPlaying = !!(_oa && !_oa.paused);\n"
    "    scVideoTitle(t.title || 'Music video', t.artist || '');\n"
    "    scVideoStart(t);\n",
    "scVideoOpen openPlaying")

out = once(out,
    "    var wasSounding = !!scVideoState.songWasPlaying;\n"
    "    scVideoOwnSound(false);\n"
    "    scVideoState.songWasPlaying = false;\n"
    "    if(wasSounding) scVideoSong(true);\n",
    "    var wasSounding = !!scVideoState.songWasPlaying;\n"
    "    scVideoOwnSound(false);\n"
    "    scVideoState.songWasPlaying = false;\n"
    "    scVideoState.openPlaying = wasSounding;\n"
    "    if(wasSounding) scVideoSong(true);\n",
    "scVideoFollow openPlaying")

out = once(out,
    "    scVideoState.wasPlaying = hadSrc ? !v.paused : true;\n",
    "    scVideoState.wasPlaying = hadSrc ? !v.paused : (scVideoState.openPlaying !== false);\n",
    "applyRung wasPlaying")

out = once(out,
    "    scVideoState.filmAt = scVideoPosRead();\n",
    "    scVideoState.filmAt = scVideoPosRead();\n"
    "    // 95.6.2 - START WHERE THE SONG IS. When the song is past its start the film\n"
    "    // opens on the second the song has reached, so the picture and the sound begin\n"
    "    // together; the remembered film second stays the fallback for a song at 0:00.\n"
    "    var _songAt = Number(scVideoState.openedAt) || 0;\n"
    "    if(!(_songAt > 0.5)) _songAt = scVideoSongTime();\n"
    "    if(_songAt > 0.5) scVideoState.filmAt = _songAt;\n"
    "    scVideoState.endedFilm = 0;\n",
    "scVideoLoad filmAt")

out = once(out,
    "    scVideoState.audioMode = rung.audioUrl ? 'aux' : (rung.muxed ? 'video' : 'song');\n",
    "    scVideoState.audioMode = rung.audioUrl ? 'aux' : (rung.muxed ? 'video' : 'song');\n"
    "    scVideoState.endedFilm = 0;\n",
    "applyRung endedFilm")

out = once(out,
    "    scVideoState.resumeAt = at;\n",
    "    scVideoState.resumeAt = at;\n"
    "    // 95.6.2 - THE LOOKUP TOOK TIME. When the film first attaches while the song is\n"
    "    // still playing, it opens on the song's second now, not the second the search\n"
    "    // began on - so the picture and the sound start together.\n"
    "    if(at == null && scVideoState.openPlaying !== false){\n"
    "      var _nowAt = 0;\n"
    "      try{ _nowAt = scVideoSongTime(); }catch(_eNowAt){ _nowAt = 0; }\n"
    "      if(_nowAt > 0.5){ scVideoState.resumeAt = _nowAt; scVideoState.filmAt = _nowAt; }\n"
    "    }\n",
    "applyRung song-now seat")

out = once(out,
    "      var songDur = Number(a.duration) || 0;\n"
    "      var songEnd = songDur > 0 && (Number(a.currentTime) || 0) >= (songDur - 0.6);\n"
    "      if(a.paused && !songEnd){ if(!v.paused){ try{ v.pause(); }catch(_ePause){} } }\n"
    "      else if(v.paused && !scVideoState.blocked){ scVideoPlayAttempt(); }\n",
    "      var songDur = Number(a.duration) || 0;\n"
    "      var songAt = Number(a.currentTime) || 0;\n"
    "      var songEnd = songDur > 0 && songAt >= (songDur - 0.6);\n"
    "      if(a.paused && !songEnd){ if(!v.paused){ try{ v.pause(); }catch(_ePause){} } }\n"
    "      else if(v.paused && !scVideoState.blocked && !v.ended){ scVideoPlayAttempt(); }\n"
    "      // 95.6.2 - THE PICTURE FOLLOWS THE SONG WHEN THE SONG IS THE SOUND.\n"
    "      else if(!a.paused && !v.paused && !v.ended && Math.abs((Number(v.currentTime) || 0) - songAt) > 0.5){\n"
    "        try{ v.currentTime = songAt; }catch(_eSongSeek){}\n"
    "      }\n",
    "sync song clock")

out = once(out,
    "          } else if(Math.abs(d) > 0.1){\n",
    "          } else if(Math.abs(d) > 0.06){\n",
    "aux detune threshold")

out = once(out,
    "    }, scVideoState.audioMode === 'aux' ? 500 : 900);\n",
    "    }, scVideoState.audioMode === 'aux' ? 250 : 500);\n",
    "tick interval")

out = once(out,
    "    scVideoParkSong(stopAt, true);\n",
    "    scVideoParkSong(stopAt, true);\n"
    "    // 95.6.2 - AND THE SONG RESTS WHERE THE FILM STOPPED, so a play from the deck\n"
    "    // continues the song from the second the picture was on.\n"
    "    var _restA = scVideoAudioEl();\n"
    "    if(_restA && stopAt > 0.5){\n"
    "      var _restDur = 0;\n"
    "      try{ _restDur = (isFinite(_restA.duration) && _restA.duration > 0) ? Number(_restA.duration) : 0; }catch(_eRestDur){ _restDur = 0; }\n"
    "      var _restTo = (_restDur > 1 && stopAt > _restDur - 0.5) ? Math.max(0, _restDur - 0.5) : stopAt;\n"
    "      try{ _restA.currentTime = _restTo; }catch(_eRestSeat){}\n"
    "    }\n",
    "close park seat")

# ---------------------------------------------------------------------------
# The whole length: a film that ends first hands the sound back to the song.
# ---------------------------------------------------------------------------
out = once(out,
    "      v.addEventListener('ended', function(){\n"
    "        scVideoAuxPause(); scVideoFxStop(); scVideoBig(true); scVideoBarState(); scVideoIdleWake();\n"
    "        // A FINISHED FILM IS NOT RESUMED. It also forgets its second, so the next visit\n"
    "        // plays the whole thing rather than opening on its last frame.\n"
    "        scVideoState.hold = true;\n"
    "        scVideoPosClear();\n"
    "      });\n",
    "      v.addEventListener('ended', function(){\n"
    "        scVideoAuxPause(); scVideoFxStop(); scVideoBig(true); scVideoBarState(); scVideoIdleWake();\n"
    "        // A FINISHED FILM IS NOT RESUMED. It also forgets its second, so the next visit\n"
    "        // plays the whole thing rather than opening on its last frame.\n"
    "        scVideoState.hold = true;\n"
    "        scVideoPosClear();\n"
    "        // 95.6.2 - THE SONG RUNS THE WHOLE LENGTH. A film that ends before the song\n"
    "        // hands the sound back to the song at the second the film reached, instead of\n"
    "        // leaving the rest of the song silent behind the last frame.\n"
    "        if(!scVideoState.bg && scVideoState.audioMode !== 'song'){\n"
    "          var _endAt = (isFinite(v.duration) && v.duration > 0) ? Number(v.duration) : 0;\n"
    "          var _songEnd = 0;\n"
    "          try{ _songEnd = scVideoSongLen(); }catch(_eEndLen){ _songEnd = 0; }\n"
    "          if(_endAt > 0 && _songEnd > _endAt + 1.0){\n"
    "            var _endA = scVideoAudioEl();\n"
    "            scVideoState.audioMode = 'song';\n"
    "            scVideoOwnSound(false);\n"
    "            scVideoState.hold = false;\n"
    "            scVideoState.endedFilm = 1;\n"
    "            scVideoBig(false);\n"
    "            try{\n"
    "              if(_endA){\n"
    "                _endA.currentTime = _endAt;\n"
    "                try{ _endA.muted = false; }catch(_eEndMute){}\n"
    "                var _ep = _endA.play(); if(_ep && _ep.catch) _ep.catch(function(){});\n"
    "              }\n"
    "            }catch(_eEndPlay){}\n"
    "            scVideoFoot('The video ended at ' + scVideoMMSS(_endAt) + ' - the song plays on.');\n"
    "            scVideoTickStart();\n"
    "          }\n"
    "        }\n"
    "      });\n",
    "ended hand-off")

out = once(out,
    "    if(scVideoState.coverOn){\n"
    "      var ca = scVideoAudioEl();\n",
    "    if(scVideoState.coverOn || (scVideoState.endedFilm && scVideoState.audioMode === 'song')){\n"
    "      var ca = scVideoAudioEl();\n",
    "tap ended film")

out = once(out,
    "    if(scVideoState.coverOn){\n"
    "      var ba = scVideoAudioEl();\n"
    "      live = !!(ba && !ba.paused);\n",
    "    if(scVideoState.coverOn || (scVideoState.endedFilm && scVideoState.audioMode === 'song')){\n"
    "      var ba = scVideoAudioEl();\n"
    "      live = !!(ba && !ba.paused);\n",
    "barstate ended film")

out = once(out,
    "    var song = !!(scVideoState.coverOn && a);\n",
    "    var song = !!((scVideoState.coverOn || (scVideoState.endedFilm && scVideoState.audioMode === 'song')) && a);\n",
    "span ended film")

# ---------------------------------------------------------------------------
# The upload that runs the whole song comes first from a search.
# ---------------------------------------------------------------------------
out = once(out,
    "            return { videoId: String(c.videoId || ''), title: String(c.title || ''), owner: String(c.owner || '') };\n",
    "            return { videoId: String(c.videoId || ''), title: String(c.title || ''), owner: String(c.owner || ''), duration: Number(c.duration) || 0 };\n",
    "search keep duration")

out = once(out,
    "        scVideoState.cands = list;\n"
    "        scVideoState.ci = 0;\n"
    "        scVideoState.wrongTried = false;      // what loads next is a search result\n"
    "        var ot = scVideoEl('scVideoOther'); if(ot) ot.style.display = list.length > 1 ? '' : 'none';\n"
    "        return scVideoLoad(list[0]);\n",
    "        // 95.6.2 - THE UPLOAD THAT RUNS THE WHOLE SONG COMES FIRST.\n"
    "        var _sl = 0;\n"
    "        try{ _sl = scVideoSongLen(); }catch(_eWholeLen){ _sl = 0; }\n"
    "        if(_sl > 0 && list.length > 1){\n"
    "          var _best = -1, _gap = 1e9;\n"
    "          for(var _bi = 0; _bi < list.length; _bi++){\n"
    "            var _bd = Number(list[_bi].duration) || 0;\n"
    "            if(!(_bd > 0)) continue;\n"
    "            var _bg = Math.abs(_bd - _sl);\n"
    "            if(_bg < _gap){ _gap = _bg; _best = _bi; }\n"
    "          }\n"
    "          if(_best > 0 && _gap <= Math.max(8, _sl * 0.06)){\n"
    "            var _first = list[_best];\n"
    "            list = [_first].concat(list.slice(0, _best), list.slice(_best + 1));\n"
    "          }\n"
    "        }\n"
    "        scVideoState.cands = list;\n"
    "        scVideoState.ci = 0;\n"
    "        scVideoState.wrongTried = false;      // what loads next is a search result\n"
    "        var ot = scVideoEl('scVideoOther'); if(ot) ot.style.display = list.length > 1 ? '' : 'none';\n"
    "        return scVideoLoad(list[0]);\n",
    "search whole first")

# ---------------------------------------------------------------------------
# The per-frame upscaler is off unless it was asked for by hand.
# ---------------------------------------------------------------------------
out = once(out,
    "  function scVideoFxOn(){\n"
    "    var raw = scVideoFxPref();\n"
    "    if(raw === null || raw === '') return true;\n"
    "    return String(raw) !== '0';\n"
    "  }\n",
    "  function scVideoFxOn(){\n"
    "    // 95.6.2 - OFF UNLESS ASKED FOR. Drawing every frame through a canvas is a\n"
    "    // second decode pass on the phone; the plain film element plays smoother and\n"
    "    // stays in step with its sound. A saved '1' still turns it on.\n"
    "    var raw = scVideoFxPref();\n"
    "    return String(raw || '') === '1';\n"
    "  }\n",
    "upscaler default off")

if CHECK:
    missing = []
    if "const APP_VERSION = '95.6.2';" not in out:
        missing.append("APP_VERSION")
    if "sidecut-shell-v95.6.2" not in sw:
        missing.append("sw cache")
    if "'95.6.2', date: 'December 31, 2026', title: 'Quiet update', silent: true" not in out:
        missing.append("silent changelog")
    if "z-index:240;display:none;box-sizing:border-box;overflow:hidden;background:#000;color:#fff}" not in out:
        missing.append("player css")
    if "scVideoState.openPlaying = !!(_oa && !_oa.paused);" not in out:
        missing.append("open on song second")
    if "The video ended at " not in out:
        missing.append("ended hand-off")
    if missing:
        raise SystemExit("CHECK FAILED: " + ", ".join(missing))
    print("patch-9562 --check OK")
else:
    PAGE.write_text(out, encoding="utf-8")
    SW.write_text(sw, encoding="utf-8")
    print("patch-9562 applied")
