#!/usr/bin/env python3
r"""95.3 - the music video plays the whole film instead of stopping at about a minute.

The owner's report: "WHY IS IT ONLY DOIJING 55 SECONDS OF THE VIDEO IT SHOULD BE ALL OF IT",
on the Music video (MV) tab. The same number as 85.7 and 85.5: the source caps an audio-only
copy of a music upload at its first megabyte (about 55-57 seconds), and a sharp picture can
also be cut and simply stop. This release answers every road that left the film at that cut:

  * a sound copy that ran out before the picture (the aux `ended` listener) now moves the
    picture to the same upload's whole single-file copy from that second, or tries the next
    result of the search for the upload that has the whole film, before the song takes over;
  * `scVideoVoiceCut` (a sound copy that says it is short) takes the same next-result road;
  * `scVideoAuxFallBack` puts the whole single-file copy on the picture rather than the
    ordinary song whenever this upload has one;
  * the app's own reader (`scVideoStream`) no longer closes the buffer as though the film
    ended when the source refuses a range mid-film: the size is given up, and the failure
    road lands on a copy that plays the whole video;
  * a picture that stops advancing for SC_VQ_STALL_MS with no data in hand is the size
    failing too (`scVideoStallCheck`), and it follows the same road.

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
sw = SW.read_text(encoding="utf-8")
notes = NOTES.read_text(encoding="utf-8")

VERSION = "95.3.0"
OLD_VERSION = "95.2.0"

NOTE = """  { version: '95.3.0', date: 'December 28, 2026', title: 'The music video plays the whole film instead of stopping at about a minute', items: [
      'A music video no longer stops about a minute in. When a copy of the video is cut short, or its sound copy runs out early, the tab moves to the same video\\u2019s whole copy instead, or to the next upload of the song that has the whole film, and keeps playing from the same second.',
      'If the picture stops moving forward because the site stopped serving that copy, the tab treats that size as failed and lands on the sharpest size that plays the whole video, instead of sitting still.',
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
out = once(out, "const APP_VERSION = '%s';" % OLD_VERSION,
           "const APP_VERSION = '%s';" % VERSION, "APP_VERSION")
sw = once(sw, "sidecut-shell-v%s" % OLD_VERSION, "sidecut-shell-v%s" % VERSION, "shell cache")
out = once(out, "  const CHANGELOG = [\n", "  const CHANGELOG = [\n" + NOTE, "CHANGELOG head")

# ---- 1. State: the picture's own progress, for the stall check -----------
out = once(
    out,
    "    rateSteps: 0, rateNow: 0, rateBest: 0\n  };\n",
    "    rateSteps: 0, rateNow: 0, rateBest: 0,\n"
    "    // 95.3 - the last second the picture was really on, and when it was seen there.\n"
    "    stallT: null, stallAt: 0\n  };\n",
    "scVideoState stall fields",
)

# ---- 2. The stall window --------------------------------------------------
out = once(
    out,
    "  var SC_VQ_RATE_STEPS = 4;                // how many sizes the rate may give up for one film\n",
    "  var SC_VQ_RATE_STEPS = 4;                // how many sizes the rate may give up for one film\n"
    "  var SC_VQ_STALL_MS = 12000;              // a picture that has not moved for this long has stopped, not played\n",
    "SC_VQ_STALL_MS",
)

# ---- 3. A new source starts its own progress ------------------------------
out = once(
    out,
    "    scVideoState.voiceCutSeen = 0;           // and the sound's own length (85.7)\n",
    "    scVideoState.voiceCutSeen = 0;           // and the sound's own length (85.7)\n"
    "    scVideoState.stallT = null;              // and its own progress, for the stall check (95.3)\n"
    "    scVideoState.stallAt = 0;\n",
    "scVideoAttach stall reset",
)

# ---- 4. A cut sound copy puts the whole single-file copy on the picture ---
out = once(
    out,
    "    if(rung && rung.muxed){\n"
    "      scVideoState.audioMode = 'video';\n"
    "      try{ if(v) v.muted = false; }catch(_eAfV){}\n"
    "      scVideoAuxPause();\n"
    "      scVideoMuteOthers();\n"
    "      scVideoOwnSound(true);\n"
    "      scVideoFoot('The paired track of this size would not play (' + why + ') - the size carries its own sound.');\n"
    "      scVideoTickStart();\n"
    "      return;\n"
    "    }\n"
    "    scVideoState.audioMode = 'song';\n",
    "    if(rung && rung.muxed){\n"
    "      scVideoState.audioMode = 'video';\n"
    "      try{ if(v) v.muted = false; }catch(_eAfV){}\n"
    "      scVideoAuxPause();\n"
    "      scVideoMuteOthers();\n"
    "      scVideoOwnSound(true);\n"
    "      scVideoFoot('The paired track of this size would not play (' + why + ') - the size carries its own sound.');\n"
    "      scVideoTickStart();\n"
    "      return;\n"
    "    }\n"
    "    // 95.3 - A CUT SOUND COPY IS NOT THE END OF THE FILM. When this upload has a\n"
    "    // single-file copy of the whole film, that copy takes the picture at the second the\n"
    "    // film had reached - one file, its own sound - instead of the song taking the sound\n"
    "    // over a muted picture and leaving a minute of video behind.\n"
    "    var whole = null;\n"
    "    try{ whole = (typeof scVideoWholeRung === 'function') ? scVideoWholeRung() : null; }catch(_eAfWhole){ whole = null; }\n"
    "    if(whole && whole !== rung){\n"
    "      scVideoFoot('The sound of ' + (rung ? rung.label : 'this size') + ' ran out (' + why +\n"
    "        ') - the whole film plays in its own single-file copy instead, from this second.');\n"
    "      scVideoApplyRung(whole, true);\n"
    "      return;\n"
    "    }\n"
    "    scVideoState.audioMode = 'song';\n",
    "scVideoAuxFallBack whole copy",
)

# ---- 5. The aux sound's own end asks the next upload before the song ------
out = once(
    out,
    "        if(film > 0 && at >= film - 0.6) return;               // the picture is at its end too\n"
    "        scVideoAuxFallBack('the sound ran out first');\n",
    "        if(film > 0 && at >= film - 0.6) return;               // the picture is at its end too\n"
    "        if(scVideoVoiceNextUpload(at)) return;                 // 95.3 - a cut sound is not the end of the film\n"
    "        scVideoAuxFallBack('the sound ran out first');\n",
    "aux ended listener",
)

# ---- 6. scVideoVoiceCut takes the next upload when there is no whole copy --
out = once(
    out,
    "    var note = 'The sound of this size is only ' + scVideoMMSS(voice) + ' long';\n"
    "    var mux = scVideoWholeRung();\n"
    "    if(mux){\n"
    "      scVideoFoot(note + ' - this video\\u2019s single-file copy plays the whole film instead, from this second.');\n"
    "      scVideoApplyRung(mux, true);\n"
    "      return true;\n"
    "    }\n"
    "    scVideoFoot(note + ' - the song runs under the picture.');\n",
    "    var note = 'The sound of this size is only ' + scVideoMMSS(voice) + ' long';\n"
    "    var mux = scVideoWholeRung();\n"
    "    if(mux){\n"
    "      scVideoFoot(note + ' - this video\\u2019s single-file copy plays the whole film instead, from this second.');\n"
    "      scVideoApplyRung(mux, true);\n"
    "      return true;\n"
    "    }\n"
    "    // 95.3 - AND AN UPLOAD WITH NO WHOLE COPY OF ITS OWN IS NOT THE LAST WORD. Another\n"
    "    // upload of the song may carry the whole film; the next result is tried before the\n"
    "    // song takes the sound (the same cap of four per song scVideoCutNext keeps).\n"
    "    if(typeof scVideoNext === 'function'){\n"
    "      var keyC = String(scVideoState.songKey || '');\n"
    "      if(scVideoState.shortFor !== keyC){ scVideoState.shortFor = keyC; scVideoState.shortSteps = 0; }\n"
    "      var more = scVideoState.cands || [];\n"
    "      if(more.length > 1 && Number(scVideoState.shortSteps) < 4){\n"
    "        scVideoState.shortSteps = Number(scVideoState.shortSteps) + 1;\n"
    "        scVideoFoot(note + ' - trying the next upload of this song.');\n"
    "        scVideoNext();\n"
    "        return true;\n"
    "      }\n"
    "    }\n"
    "    scVideoFoot(note + ' - the song runs under the picture.');\n",
    "scVideoVoiceCut next upload",
)

# ---- 7. The new road: a sound that ran out before the picture --------------
VOICE_NEXT = (
    "\n"
    "  // 95.3 - A SOUND THAT RAN OUT BEFORE THE FILM IS NOT THE END OF THE VIDEO.\n"
    "  //\n"
    "  // The site caps an audio-only copy of a music upload at its first megabyte - about\n"
    "  // fifty-five to fifty-seven seconds - while the same upload's single-file copy (and the\n"
    "  // next upload of the song) runs the whole film. Until now the sound simply ending handed\n"
    "  // the picture to the ordinary song and muted it at that second. This is the road past it:\n"
    "  // the whole single-file copy becomes the picture from the same second when this upload\n"
    "  // has one, and otherwise the next result of the search is tried (the same cap of four per\n"
    "  // song scVideoCutNext keeps). Only when neither exists does the song take the sound under\n"
    "  // the picture, as before.\n"
    "  function scVideoVoiceNextUpload(at){\n"
    "    var rung = scVideoState.rung;\n"
    "    if(!rung || rung.muxed) return false;\n"
    "    var whole = null;\n"
    "    try{ whole = (typeof scVideoWholeRung === 'function') ? scVideoWholeRung() : null; }catch(_eVNWhole){ whole = null; }\n"
    "    if(whole && whole !== rung){\n"
    "      scVideoFoot('The sound of this upload ran out at ' + scVideoMMSS(at) +\n"
    "        ' - the whole film plays in its single-file copy of this upload instead, from this second.');\n"
    "      scVideoApplyRung(whole, true);\n"
    "      return true;\n"
    "    }\n"
    "    var key = String(scVideoState.songKey || '');\n"
    "    if(scVideoState.shortFor !== key){ scVideoState.shortFor = key; scVideoState.shortSteps = 0; }\n"
    "    var cands = scVideoState.cands || [];\n"
    "    if(cands.length > 1 && Number(scVideoState.shortSteps) < 4){\n"
    "      scVideoState.shortSteps = Number(scVideoState.shortSteps) + 1;\n"
    "      scVideoFoot('The sound of this upload ran out at ' + scVideoMMSS(at) +\n"
    "        ' - trying the next upload of this song for the whole film.');\n"
    "      scVideoNext();\n"
    "      return true;\n"
    "    }\n"
    "    return false;\n"
    "  }\n"
)
if "function scVideoVoiceNextUpload(at){" not in out:
    marker = "  // 85.7 - A FILM THAT RAN OUT IS A CUT, AND THE NEXT RESULT IS TRIED BEFORE THE SONG TAKES\n"
    if marker not in out:
        sys.exit("FATAL: scVideoCutNext anchor not found")
    out = out.replace(marker, VOICE_NEXT + "\n" + marker, 1)

# ---- 8. The app's own reader: a refused range mid-film is the size ending --
out = once(
    out,
    "        if(!bytes || !bytes.length){\n"
    "          if(!off){ scVideoStreamDown(rung, 'the reader came back with nothing'); return; }\n"
    "          done = true; scVideoState.streamBusy = false;\n"
    "          try{ if(ms.readyState === 'open') ms.endOfStream(); }catch(_eEos2){}\n"
    "          return;\n"
    "        }\n",
    "        if(!bytes || !bytes.length){\n"
    "          if(!off){ scVideoStreamDown(rung, 'the reader came back with nothing'); return; }\n"
    "          done = true; scVideoState.streamBusy = false;\n"
    "          // 95.3 - A READ REFUSED MID-FILM IS THE SIZE ENDING, NOT THE FILM ENDING. The site\n"
    "          // caps a row at its first megabyte, and closing the buffer here told the element\n"
    "          // the film was over - the picture simply stopped at the cut. The size is given up\n"
    "          // instead, so the failure road can land on a copy that plays the whole video. A row\n"
    "          // with no length known still ends its buffer at its own end, as before.\n"
    "          if(size > 0 && off < size){\n"
    "            scVideoStreamDown(rung, 'the reader stopped at ' + Math.max(1, Math.round(off / 1048576)) +\n"
    "              ' MB of ' + Math.max(1, Math.round(size / 1048576)) + ' MB');\n"
    "            return;\n"
    "          }\n"
    "          try{ if(ms.readyState === 'open') ms.endOfStream(); }catch(_eEos2){}\n"
    "          return;\n"
    "        }\n",
    "scVideoStream mid-film refusal",
)

# ---- 9. A picture that stopped is not a picture that ended ----------------
STALL = (
    "\n"
    "  // 95.3 - A PICTURE THAT STOPPED IS NOT A PICTURE THAT ENDED.\n"
    "  //\n"
    "  // A sharp size's address is capped by the site at its first megabyte. A media element\n"
    "  // that is refused the next range sometimes goes quiet instead of raising an error: the\n"
    "  // picture sits on its last frame while the clock reads as playing. This watches the second\n"
    "  // the picture is really on. When it has not moved for SC_VQ_STALL_MS, the element has no\n"
    "  // data in hand to keep going (readyState under 3) and nothing paused it (hold, a scrub, a\n"
    "  // backgrounded app), the SIZE has failed, not the film: the app's own reader gets one try,\n"
    "  // and then the size lands on a smaller copy that plays the whole video - the single-file\n"
    "  // row when that is what answers. A one-stream row is never judged here: it is the row that\n"
    "  // already plays whole, and a slow connection under it is not a cut.\n"
    "  function scVideoStallCheck(v){\n"
    "    var st = scVideoState;\n"
    "    if(!st || !st.open || st.bg || st.hold || st.scrubbing || st.coverOn){\n"
    "      if(st){ st.stallT = null; st.stallAt = 0; }\n"
    "      return false;\n"
    "    }\n"
    "    var from = st.rung;\n"
    "    if(!from || from.muxed){ st.stallT = null; st.stallAt = 0; return false; }\n"
    "    if(!v || !v.src || v.paused || v.ended){ st.stallT = null; st.stallAt = 0; return false; }\n"
    "    var t = Number(v.currentTime) || 0;\n"
    "    if(st.stallT == null || Math.abs(t - Number(st.stallT)) > 0.25){\n"
    "      st.stallT = t; st.stallAt = 0; return false;\n"
    "    }\n"
    "    var now = 0;\n"
    "    try{ now = Date.now ? Date.now() : new Date().getTime(); }catch(_eStallNow){ now = 0; }\n"
    "    if(!now) return false;\n"
    "    if(!st.stallAt){ st.stallAt = now; return false; }\n"
    "    if((now - Number(st.stallAt)) < SC_VQ_STALL_MS) return false;\n"
    "    // DATA IN HAND IS NOT A STALL. A picture that can still play on is not acted on.\n"
    "    if(Number(v.readyState) >= 3){ st.stallAt = 0; return false; }\n"
    "    st.stallT = null; st.stallAt = 0;\n"
    "    var why = (from.label || 'This picture') + ' stopped at ' + scVideoMMSS(t) + ' and did not go on.';\n"
    "    scVideoFoot(why + ' Moving to a copy that plays the whole film.');\n"
    "    if(st.resumeAt == null && t > 0.5) st.resumeAt = t;\n"
    "    if(st.streamFor !== from && typeof scVideoStream === 'function' && scVideoStream(from)) return true;\n"
    "    if(typeof scVideoLand === 'function' && scVideoLand(why + ' Moving to a size that plays the whole film.',\n"
    "        'Nothing smaller answered here either - pick a size from the list, or NEXT.')) return true;\n"
    "    if(typeof scVideoFailed === 'function'){ scVideoFailed(true); return true; }\n"
    "    return false;\n"
    "  }\n"
)
if "function scVideoStallCheck(v){" not in out:
    anchor = "  function scVideoAttach(src, via, switching){\n"
    if anchor not in out:
        sys.exit("FATAL: scVideoAttach anchor not found")
    out = out.replace(anchor, STALL + "\n" + anchor, 1)

out = once(
    out,
    "    scVideoPerfSample();\n"
    "    // THE SECOND IS WRITTEN DOWN WHILE IT PLAYS, so a tab the phone kills is a tab that\n",
    "    scVideoPerfSample();\n"
    "    // 95.3 - AND A PICTURE THAT HAS STOPPED IS ASKED ABOUT ON THE SAME TICK.\n"
    "    if(typeof scVideoStallCheck === 'function' && scVideoStallCheck(v)){ scVideoClock(); return; }\n"
    "    // THE SECOND IS WRITTEN DOWN WHILE IT PLAYS, so a tab the phone kills is a tab that\n",
    "scVideoSync stall hook",
)

# ---- 10. PATCH_NOTES.md ---------------------------------------------------
if "## 95.3.0" not in notes:
    section = """## 95.3.0

- A music video no longer stops about a minute in. When a copy of the video is cut short, or its sound copy runs out early, the tab moves to the same video's whole copy instead, or to the next upload of the song that has the whole film, and keeps playing from the same second.
- If the picture stops moving forward because the site stopped serving that copy, the tab treats that size as failed and lands on the sharpest size that plays the whole video, instead of sitting still.
- This is the page, so it arrives over the air - no new APK is needed.

"""
    notes = notes.replace("## 95.2.0\n", section + "## 95.2.0\n", 1)

if CHECK:
    missing = []
    if "const APP_VERSION = '%s';" % VERSION not in out:
        missing.append("version 95.3.0")
    if "function scVideoVoiceNextUpload(at){" not in out:
        missing.append("voice-next road")
    if "function scVideoStallCheck(v){" not in out:
        missing.append("stall check")
    if "if(scVideoVoiceNextUpload(at)) return;" not in out:
        missing.append("aux ended wiring")
    if "if(typeof scVideoStallCheck === 'function' && scVideoStallCheck(v))" not in out:
        missing.append("tick wiring")
    if "if(size > 0 && off < size){" not in out:
        missing.append("mid-film refusal road")
    if "var SC_VQ_STALL_MS = 12000;" not in out:
        missing.append("SC_VQ_STALL_MS")
    if "sidecut-shell-v%s" % VERSION not in sw:
        missing.append("shell cache")
    if "version: '95.3.0', date: 'December 28, 2026'" not in out:
        missing.append("patch notes")
    if "## 95.3.0" not in notes:
        missing.append("PATCH_NOTES.md")
    if missing:
        print("patch-953 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-953 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-953 applied: " + VERSION)
