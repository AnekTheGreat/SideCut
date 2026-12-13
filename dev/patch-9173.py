#!/usr/bin/env python3
"""91.7.3 - name the refusal, and ask a second catalogue when YouTube says no.

Measured 13 Dec 2026, from a flagged address: the video host answers EVERY
player client (ANDROID, IOS, ANDROID_VR, WEB, MWEB, TVHTML5, the music and
creator clients) with

    LOGIN_REQUIRED  "Sign in to confirm you're not a bot"

and no streamingData at all. The search endpoint still answers, so every song
of a run found candidates, every player call came back empty, and the run
reported "no matching source" - which reads like the song is missing instead
of the network being refused. That is the "all of the downloads are failing"
the owner saw.

This patch:

  * records the refusal (window.__scYtBotBlocked) and stops walking more
    candidates for that song - a blocked address refuses all of them;
  * says what happened in the pill/toast, and what to do about it;
  * asks the open catalogue (archive.org) as a second source, under the SAME
    title, artist and length gates, and never accepts a take that says
    cover/instrumental/karaoke/live/remix in its own title.

Idempotent. `--check` exits 0 only when the page already carries every change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
MARKER = ROOT / "dev" / "full-only-release"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src


def replace(text, old, new, label):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, 1)


# ---- 1. The refusal is recorded, and it ends the candidate walk -------------
OLD_PLAYER_HEAD = """  async function scYtPlayer(videoId){
    if(SC_IS_PLAY) return scLegalPlayer(videoId);
"""
NEW_PLAYER_HEAD = """  async function scYtPlayer(videoId){
    // 91.7.3 - an open-catalogue id is read by the catalogue's own resolver, in
    // the full build too: it is the second source when the video host refuses
    // this network.
    if(videoId && String(videoId).indexOf('ia:') === 0) return scLegalPlayer(String(videoId));
    if(SC_IS_PLAY) return scLegalPlayer(videoId);
"""

OLD_ANSWERS = """    for(var c = 0; c < clients.length; c++){
      var d = answers[c];
      if(!d || !d.streamingData) continue;
"""
NEW_ANSWERS = """    for(var c = 0; c < clients.length; c++){
      var d = answers[c];
      // 91.7.3 - NAME THE REFUSAL. A flagged address - a carrier's shared IP, a
      // VPN, a public hotspot - is answered with "Sign in to confirm you're not
      // a bot" by every client, and the run used to call that "no matching
      // source": the owner could not tell a missing song from a network the
      // host will not serve.
      if(d && d.playabilityStatus){
        var _ps = String(d.playabilityStatus.status || '');
        var _pr = String(d.playabilityStatus.reason || '');
        if(_ps === 'LOGIN_REQUIRED' || /sign in to confirm/i.test(_pr)) window.__scYtBotBlocked = true;
      }
      if(!d || !d.streamingData) continue;
"""

OLD_RESET = """    window.__scHttpWhy = '';
    var cands = await scYtSearch(query, artist, album);
"""
NEW_RESET = """    window.__scHttpWhy = '';
    window.__scYtBotBlocked = false;
    var cands = await scYtSearch(query, artist, album);
"""

OLD_PA = """      var pa = await scYtPlayer(cands[ci].videoId);
      if(!pa) continue;
"""
NEW_PA = """      var pa = await scYtPlayer(cands[ci].videoId);
      if(!pa){
        // The host refused the address itself, so the next candidate of the
        // same song is refused too. Walking ten of them cost twenty requests
        // per song on a run that could never succeed.
        if(window.__scYtBotBlocked) break;
        continue;
      }
"""

out = replace(out, OLD_PLAYER_HEAD, NEW_PLAYER_HEAD, "scYtPlayer head")
out = replace(out, OLD_ANSWERS, NEW_ANSWERS, "player answers loop")
out = replace(out, OLD_RESET, NEW_RESET, "bot flag reset")
out = replace(out, OLD_PA, NEW_PA, "candidate walk")

# ---- 2. The open catalogue as a second source --------------------------------
HELPERS = r'''  // 91.7.3 - A SECOND SOURCE FOR A NETWORK THE VIDEO HOST WILL NOT SERVE.
  //
  // A flagged address answers every player call with "Sign in to confirm you're
  // not a bot", and a run of songs then failed with "no matching source" no
  // matter what the owner did. The open catalogue still answers from the same
  // address, so it is asked next. Nothing is trusted because it came from
  // there: the same title, artist and length gates decide, and a take that
  // announces itself as a cover, an instrumental, a karaoke track or a live cut
  // is never even a candidate.
  async function scArchiveCandidates(query, artistHint){
    try{
      var terms = String(query || '').trim();
      if(!terms) return null;
      var words = terms.toLowerCase().split(/\s+/)
        .map(function(w){ return w.replace(/[^\w'-]/g, ''); })
        .filter(function(w){ return w.length > 1; }).slice(0, 6);
      if(!words.length) return null;
      var clause = words.map(function(w){ return '(title:(' + w + ') OR creator:(' + w + '))'; }).join(' AND ');
      var search = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent('mediatype:(audio) AND ' + clause)
        + '&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=length&fl[]=downloads&sort%5B%5D=downloads%20desc&rows=12&page=1&output=json';
      var found = await scHttpJson(search, null);
      var docs = (found && found.response && found.response.docs) || [];
      if(!docs.length) return null;
      function secsAny(v){
        if(v == null) return -1;
        var s = Array.isArray(v) ? v[0] : v;
        if(typeof s === 'number') return Math.round(s);
        s = String(s);
        if(s.indexOf(':') === -1){ var f = parseFloat(s); return isFinite(f) ? Math.round(f) : -1; }
        var p = s.split(':').map(function(x){ return parseInt(x, 10) || 0; });
        if(p.length === 2) return p[0] * 60 + p[1];
        if(p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
        return -1;
      }
      var artistNorm = String(artistHint || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
      var artistWords = artistNorm.split(' ').filter(function(w){ return w.length > 2 && w !== 'the' && w !== 'and'; });
      var cands = [];
      for(var i = 0; i < docs.length; i++){
        var r = docs[i] || {};
        var ident = String(r.identifier || '').trim();
        if(!ident) continue;
        var t = String(Array.isArray(r.title) ? r.title[0] : (r.title || '')).trim();
        if(!t) continue;
        var tl = t.toLowerCase();
        // A different recording that merely carries the words is not this song.
        if(/\bcover\b|instrumental|karaoke|tribute|reaction|remix|mashup|medley|\blive\b|concert|acoustic|unplugged|sped up|slowed|nightcore|8d audio/.test(tl)) continue;
        var dur = secsAny(r.length);
        if(dur > 0 && (dur < 25 || dur > 30 * 60)) continue;
        var creator = Array.isArray(r.creator) ? r.creator.join(', ') : String(r.creator || '');
        var cl = creator.toLowerCase();
        var score = 0;
        for(var w = 0; w < words.length; w++){ if(tl.indexOf(words[w]) !== -1) score += 3; }
        if(tl.indexOf(terms.toLowerCase()) !== -1) score += 10;
        if(artistNorm && (cl.indexOf(artistNorm) !== -1 || tl.indexOf(artistNorm) !== -1)) score += 20;
        else if(artistWords.length && artistWords.some(function(x){ return cl.indexOf(x) !== -1; })) score += 8;
        score += Math.min(6, Math.log10((Number(r.downloads) || 0) + 1) * 2);
        cands.push({ videoId: 'ia:' + ident, title: t, owner: creator || 'Internet Archive', duration: dur, score: score });
      }
      if(!cands.length) return null;
      cands.sort(function(a, b){ return b.score - a.score; });
      return cands;
    }catch(_aC){ return null; }
  }
  // Walks the catalogue's candidates through the same gates a video-host
  // candidate goes through, and hands back the first decoded track that passes.
  async function scArchiveTry(meta, expectedSec, onStatus, claimed){
    var title = (meta && meta.title) || '', artist = (meta && meta.artist) || '', album = (meta && meta.album) || '';
    var query = [title, artist, album].filter(function(p){ return !!String(p || '').trim(); }).join(' ');
    var cands = await scArchiveCandidates(query, artist);
    if(!cands || !cands.length) return null;
    if(onStatus) onStatus('YouTube will not serve this network \u2014 asking the open catalogue\u2026');
    for(var i = 0; i < cands.length && i < 6; i++){
      if(window.__scCancelDl) return null;
      var c = cands[i];
      if(claimed && c.videoId && claimed[c.videoId]) continue;
      var sec = Number(c.duration) || 0;
      if(expectedSec > 0 && sec > 0 && Math.abs(expectedSec - sec) > 60) continue;
      if(!scTitleMatch(title, c.title, c.title)) continue;
      if(artist && !scArtistMatch(artist, c.owner, c.title, c.owner, c.title)) continue;
      var pa = await scYtPlayer(c.videoId);
      if(!pa) continue;
      var dec = await scFetchDecode(pa, onStatus);
      if(!dec || !dec.buffer || !dec.buffer.duration) continue;
      var delta = expectedSec > 0 ? Math.abs(expectedSec - dec.buffer.duration) : -1;
      if(delta === -1 || delta <= 60) return { buffer: dec.buffer, url: dec.url, videoTitle: pa.videoTitle || c.title, cand: c };
    }
    return null;
  }
'''

out = replace(out, "  async function scFetchDecode(stream, onStatus, onProgress){",
              HELPERS + "  async function scFetchDecode(stream, onStatus, onProgress){",
              "scFetchDecode anchor")

# ---- 3. Ask the catalogue when the video search answered nothing ------------
OLD_NO_CANDS = """    if(!cands || !cands.length){
      // Two different failures used to share one line. A search that never got
"""
NEW_NO_CANDS = """    if(!cands || !cands.length){
      // 91.7.3 - ask the catalogue before the song is called a miss.
      var _archC = await scArchiveCandidates(query, artist);
      if(_archC && _archC.length) cands = _archC;
    }
    if(!cands || !cands.length){
      // Two different failures used to share one line. A search that never got
"""
out = replace(out, OLD_NO_CANDS, NEW_NO_CANDS, "search fallback")

# ---- 4. Second source, then a reason the owner can act on -------------------
OLD_FAIL = """    if(!audio || !dec){
      if(durationRejected) scFail(runCtx, 'the sources found are a different length than this track \u2014 not saving the wrong audio');
"""
NEW_FAIL = """    if((!audio || !dec) && !(cands.length && String(cands[0].videoId || '').indexOf('ia:') === 0)){
      // 91.7.3 - the second source is tried LAST, and every gate above still
      // runs on it: this title, this artist, this length.
      var _archHit = await scArchiveTry(meta, expectedSec, onStatus, runUsed);
      if(_archHit){
        dec = { buffer: _archHit.buffer, url: _archHit.url };
        audio = { videoTitle: _archHit.videoTitle };
        chosenCand = _archHit.cand;
      }
    }
    if(!audio || !dec){
      if(window.__scYtBotBlocked) scFail(runCtx, 'YouTube is blocking downloads from this network (its bot check) and the open catalogue has no match \u2014 turn off any VPN, switch Wi-Fi or mobile data, and try again');
      else if(durationRejected) scFail(runCtx, 'the sources found are a different length than this track \u2014 not saving the wrong audio');
"""
out = replace(out, OLD_FAIL, NEW_FAIL, "failure reason")

out = replace(out, "const APP_VERSION = '91.7.2';", "const APP_VERSION = '91.7.3';", "APP_VERSION")

ENTRY = """    { version: '91.7.3', date: 'December 13, 2026', title: 'A blocked network says so, and the downloads have a second source', items: [
      '[FULL] When YouTube refuses downloads from a network (its "confirm you are not a bot" check), the app now says that instead of "no matching source".',
      '[FULL] A song YouTube will not serve is looked up in the open catalogue (archive.org), and saved only when its title, artist and length match.',
      '[FULL] On a blocked network a run fails fast: the first refusal stops the search for more sources for that song.',
      '[FULL] Nothing about the normal path changed: when YouTube answers, it is still the first and only source.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
out = replace(
    out,
    "    { version: '91.7.2', date: 'December 13, 2026', title: 'Downloads run in the background, in parallel, and try again', items: [",
    ENTRY + "    { version: '91.7.2', date: 'December 13, 2026', title: 'Downloads run in the background, in parallel, and try again', items: [",
    "91.7.2 changelog entry",
)

sw = SW.read_text(encoding="utf-8")
sw_out = replace(sw, "const CACHE_NAME = 'sidecut-shell-v91.7.2';", "const CACHE_NAME = 'sidecut-shell-v91.7.3';", "sw cache")

if CHECK:
    need = [
        "if(videoId && String(videoId).indexOf('ia:') === 0) return scLegalPlayer(String(videoId));",
        "window.__scYtBotBlocked = true;",
        "window.__scYtBotBlocked = false;",
        "async function scArchiveCandidates(query, artistHint){",
        "async function scArchiveTry(meta, expectedSec, onStatus, claimed){",
        "var _archHit = await scArchiveTry(meta, expectedSec, onStatus, runUsed);",
        "YouTube is blocking downloads from this network (its bot check)",
        "const APP_VERSION = '91.7.3';",
        "{ version: '91.7.3'",
    ]
    ok = all(n in src for n in need) and ("sidecut-shell-v91.7.3" in sw)
    sys.exit(0 if ok else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
MARKER.write_text("91.7.3\n", encoding="utf-8")
print("patch-9173: applied")
