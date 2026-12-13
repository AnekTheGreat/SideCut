#!/usr/bin/env python3
"""91.7 - Album History downloads a whole album, and Singles downloads a song.

The full page gets a Download album button in an expanded album and a download
button on every single row. Both use the same on-device converter as a Spotify
link, so the finished song lands in the library. Every entry point is gated on
SC_IS_PLAY and the Play build hides both controls.

Idempotent. `--check` exits 0 when the page is already patched, 1 when the patch
is still pending, which is the contract release.yml reads.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src

def ensure(text, old, new, label, count=-1):
    """Apply the change once. A second run over the patched page is a no-op."""
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, count)

# 1. The version and the service-worker shell cache.
out = ensure(out, "const APP_VERSION = '91.6.2';", "const APP_VERSION = '91.7';", "APP_VERSION", 1)

# 2. The Play build hides both controls. The full build is the only build that
# ever draws them; the CSS is belt-and-braces for a cached body.
out = ensure(
    out,
    ".sc-play-build .discover-dl-btn,\n.sc-play-build .ah-dl-album-btn,\n.sc-play-build .ah-dl-track{ display:none !important; }",
    ".sc-play-build .discover-dl-btn,\n.sc-play-build .ah-dl-album-btn,\n.sc-play-build .ah-dl-album-full,\n.sc-play-build .ah-dl-track,\n.sc-play-build .dp-si-dl{ display:none !important; }",
    "Play-build hide list",
    1,
)

# 3. The album toolbar: wrap on a narrow screen, and add the full-album button
# beside the preview button. Both album renderers carry this exact toolbar.
out = ensure(
    out,
    'style="display:flex;gap:6px;justify-content:center;padding:4px 0 6px;border-bottom:1px solid var(--line);margin-bottom:4px;"',
    'style="display:flex;flex-wrap:wrap;gap:6px;row-gap:6px;justify-content:center;padding:4px 0 6px;border-bottom:1px solid var(--line);margin-bottom:4px;"',
    "album toolbar",
)
out = ensure(
    out,
    '>⬇ Download preview</button><button class="ah-find-spotify-btn"',
    '>⬇ Download preview</button><button class="ah-dl-album-full" type="button" style="padding:5px 12px;border-radius:8px;border:1px solid var(--coral);background:var(--coral);color:#161616;font-size:11px;font-weight:600;cursor:pointer;">⬇ Download album</button><button class="ah-find-spotify-btn"',
    "album full button",
)

# 4. Every Single row gets a download button before the remove button. Both
# active Singles renderers and the cached legacy one carry this prefix.
out = ensure(
    out,
    '<span class="dp-ah-x" data-si="' + "' + ki + '-' + sri + '" + '" data-tid="',
    '<span class="dp-si-dl" title="Download this song" style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(255,255,255,0.05);color:var(--coral);font-size:13px;cursor:pointer;flex-shrink:0;">⬇</span><span class="dp-ah-x" data-si="' + "' + ki + '-' + sri + '" + '" data-tid="',
    "singles download button",
)

# 5. The enhancer and the two actions. They sit before openDiscoverPopup so the
# popup can call the enhancer, and they are global functions so the delegated
# handler can call the actions.
code = r'''
  // 91.7 - THE DOWNLOAD BUTTONS, FOR THE FULL BUILD ONLY.
  //
  // Album History and Singles are catalogue lists: a row is a search term, not a
  // library song, so the old preview button was the only thing that saved audio.
  // Both lists now offer the song itself through the same on-device converter a
  // Spotify link uses. The enhancer runs on every popup open, so a body from the
  // 24-hour cache gets the controls too, not only a freshly fetched list.
  window.__scWirePopupDownloads = function(bEl){
    if(!bEl) return;
    if(typeof SC_IS_PLAY !== 'undefined' && SC_IS_PLAY) return;
    Array.prototype.forEach.call(bEl.querySelectorAll('.dp-track[data-si]'), function(row){
      if(row.querySelector('.dp-si-dl')) return;
      var d = document.createElement('span');
      d.className = 'dp-si-dl';
      d.title = 'Download this song';
      d.textContent = '\u2b07';
      d.style.cssText = 'width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(255,255,255,0.05);color:var(--coral);font-size:13px;cursor:pointer;flex-shrink:0;';
      var x = row.querySelector('.dp-ah-x');
      row.insertBefore(d, x || null);
    });
    Array.prototype.forEach.call(bEl.querySelectorAll('.dp-ah-albums'), function(list){
      // Only the album's OWN track list. The artist group is also a
      // .dp-ah-albums and it contains every album's rows; a button there would
      // download the whole artist instead of one album.
      var al = list.closest('.dp-ah-album');
      if(!al || al.querySelector('.dp-ah-albums') !== list) return;
      if(!list.querySelector('.dp-ah-track') || list.querySelector('.ah-dl-album-full')) return;
      var toolbar = list.firstElementChild;
      if(!toolbar || !toolbar.querySelector('.ah-dl-album-btn')) return;
      toolbar.style.flexWrap = 'wrap';
      toolbar.style.rowGap = '6px';
      var b = document.createElement('button');
      b.className = 'ah-dl-album-full';
      b.type = 'button';
      b.textContent = '\u2b07 Download album';
      b.style.cssText = 'padding:5px 12px;border-radius:8px;border:1px solid var(--coral);background:var(--coral);color:#161616;font-size:11px;font-weight:600;cursor:pointer;';
      toolbar.appendChild(b);
    });
  };

  // One single row: the row already carries the name, artist and art.
  async function scDlSingleFromPopup(btn){
    if(typeof SC_IS_PLAY !== 'undefined' && SC_IS_PLAY) return;
    var row = btn && btn.closest ? btn.closest('.dp-track[data-si]') : null;
    if(!row) return;
    var name = row.getAttribute('data-trackname') || '';
    if(!name){ toast('This row has no song name.', 3000); return; }
    var artist = row.getAttribute('data-artist') || '';
    if(!artist){
      var g = row.closest('.dp-ah-artist');
      var h = g && g.querySelector('.dp-ah-artist-hdr');
      var t = h && h.querySelector('span[style*="flex:1"]');
      artist = t ? (t.textContent || '').trim() : '';
    }
    var r = {
      trackName: name,
      artistName: artist,
      collectionName: row.getAttribute('data-albumname') || '',
      artworkUrl100: row.getAttribute('data-art') || '',
      releaseDate: '', primaryGenreName: '', trackTimeMillis: 0
    };
    var old = btn.textContent;
    btn.textContent = '\u2026'; btn.style.opacity = '0.5';
    try{ await window.__scSaveDiscoverTrack(r, null); }
    catch(e){ toast('Download failed \u2014 ' + ((e && e.message) || 'try again.'), 3500); }
    finally{ btn.textContent = old; btn.style.opacity = ''; }
  }

  // One whole album: every loaded track, one after another, with a count on the
  // button. The tracks are only in the DOM after the album is expanded.
  async function scDlAlbumFromPopup(btn){
    if(typeof SC_IS_PLAY !== 'undefined' && SC_IS_PLAY) return;
    if(!btn || btn.dataset.busy) return;
    var list = btn.closest('.dp-ah-albums');
    var al = btn.closest('.dp-ah-album');
    var rows = list ? list.querySelectorAll('.dp-ah-track') : [];
    if(!al || !rows.length){ toast('Open the album first \u2014 its songs are not loaded yet.', 3000); return; }
    var hdr = al.querySelector('.dp-ah-album-hdr');
    var albumName = hdr ? (hdr.getAttribute('data-album') || '') : '';
    var artistName = hdr ? (hdr.getAttribute('data-artist') || '') : '';
    var art = '';
    var artDiv = hdr ? hdr.querySelector('div[style*="background-image"]') : null;
    if(artDiv){
      var m = String(artDiv.style.backgroundImage || '').match(/url\(["']?(.*?)["']?\)/);
      if(m) art = m[1];
    }
    var items = [];
    Array.prototype.forEach.call(rows, function(row){
      var name = row.getAttribute('data-trackname') || '';
      if(!name) return;
      items.push({
        trackName: name,
        artistName: row.getAttribute('data-artist') || artistName,
        collectionName: row.getAttribute('data-albumname') || albumName,
        artworkUrl100: row.getAttribute('data-art') || art,
        releaseDate: '', primaryGenreName: '', trackTimeMillis: 0
      });
    });
    if(!items.length){ toast('No songs to download in this album.', 3000); return; }
    btn.dataset.busy = '1'; btn.disabled = true;
    var ok = 0, fail = 0;
    for(var i = 0; i < items.length; i++){
      btn.textContent = 'Downloading ' + (i + 1) + '/' + items.length + '\u2026';
      var good = false;
      try{ good = await window.__scSaveDiscoverTrack(items[i], null); }catch(_e){ good = false; }
      if(good) ok++; else fail++;
    }
    delete btn.dataset.busy; btn.disabled = false;
    btn.textContent = '\u2b07 Download album';
    toast('Album download finished \u2014 ' + ok + ' song' + (ok === 1 ? '' : 's') + ' added' + (fail ? ', ' + fail + ' failed' : ''), 4000);
  }

'''
anchor = "function openDiscoverPopup(title, bodyHTML, subtitle){"
out = ensure(out, anchor, code + anchor, "openDiscoverPopup anchor", 1)

# 6. Run the enhancer on every popup body, fresh or cached.
out = ensure(
    out,
    "      }catch(_eSinglesWire){}\n",
    "      }catch(_eSinglesWire){}\n      // 91.7 - cached bodies get the download controls too.\n      try{ if(typeof window.__scWirePopupDownloads === 'function') window.__scWirePopupDownloads(bEl); }catch(_eDlWire){}\n",
    "singles wire anchor",
    1,
)

# 7. The delegated click. Capture phase, so a download press never also opens
# the row's search. The functions are global declarations above.
handler = r'''
  // 91.7 - one delegated press for both download controls. Capture phase: the
  // single row's own search handler is a bubble listener, so a download press
  // must stop here and never also open Discover.
  if(!document._scPopupDlDelegated){
    document._scPopupDlDelegated = true;
    document.addEventListener('click', function(e){
      var b = e.target && e.target.closest ? e.target.closest('#discPopupBody .ah-dl-album-full, #discPopupBody .dp-si-dl') : null;
      if(!b) return;
      e.preventDefault(); e.stopPropagation();
      if(typeof SC_IS_PLAY !== 'undefined' && SC_IS_PLAY) return;
      if(b.classList.contains('ah-dl-album-full')) scDlAlbumFromPopup(b);
      else scDlSingleFromPopup(b);
    }, true);
  }

'''
anchor2 = "// Re-count Singles groups + popup subtitle straight from the DOM"
out = ensure(out, anchor2, handler + anchor2, "recount anchor", 1)

# 8. A download press is not a row press in either row handler.
out = ensure(
    out,
    "if(e.target.closest && (e.target.closest('.dp-ah-x') || e.target.closest('.dp-track-play') || e.target.closest('button,a[href]'))) return;",
    "if(e.target.closest && (e.target.closest('.dp-ah-x') || e.target.closest('.dp-si-dl') || e.target.closest('.dp-track-play') || e.target.closest('button,a[href]'))) return;",
    "single row skip list",
    1,
)
out = ensure(
    out,
    "if(e.target.closest && (e.target.closest('.ah-dl-track') || e.target.closest('.ah-remove-album-btn') || e.target.closest('.ah-dl-album-btn') || e.target.closest('button,a[href],input,select'))) return;",
    "if(e.target.closest && (e.target.closest('.ah-dl-track') || e.target.closest('.ah-dl-album-full') || e.target.closest('.ah-remove-album-btn') || e.target.closest('.ah-dl-album-btn') || e.target.closest('button,a[href],input,select'))) return;",
    "album row skip list",
    1,
)

# 9. The release note.
entry = """    { version: '91.7', date: 'December 13, 2026', title: 'Album History downloads a whole album, and Singles downloads a song', items: [
      '[FULL] Every expanded album in Album History has a Download album button. It saves each song through the same converter as a Spotify link, one after another, and the button shows how many are done.',
      '[FULL] Every song in Singles has its own download button. It saves that song through the converter and adds it to your library.',
      'The Download preview button is still there for the 30-second previews. The Play build has no download buttons and does not change.'
    ] },
"""
needle = "    { version: '91.6.2', date: 'December 12, 2026', title: 'Your last song is on the player when the app opens', items: ["
out = ensure(out, needle, entry + needle, "91.6.2 changelog entry", 1)

sw = SW.read_text(encoding="utf-8")
sw_out = sw.replace("const CACHE_NAME = 'sidecut-shell-v91.6.2';", "const CACHE_NAME = 'sidecut-shell-v91.7';", 1)

if CHECK:
    sys.exit(0 if (out == src and sw_out == sw) else 1)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
print("patch-917: applied")
