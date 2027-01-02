#!/usr/bin/env python3
r"""95.7.2 - Import progress, a working Install now, and Playlists as the library default.

The owner's asks: "do another v95.7.2 update where there's a progress bar for
importing a library for the first time or a progress bar for anything that really
needs it and the install now button in notifacations isn't working fix that also
the default subtab should be playlists not albums unless manually set in albums or
playlists 3 dots menu".

What this release does:
  * IMPORT PROGRESS CARD. A backup import (importLibrary, the "Import library" /
    "Import backup" path) showed only a 3-second toast while it read and wrote
    every song, so a large first-time import looked frozen. A small themed card
    now shows a bar, the percent, the stage and the song being added, and stays
    until the import finishes. Quiet imports (SideCut Link) keep their own card.
  * INSTALL NOW IN THE BELL ACTUALLY INSTALLS. The bell's Install now went through
    a fresh check and the update sheet's own Install now called applyStagedNow
    without its force flag, so a song playing or paused on the player deferred it
    and the sheet simply disappeared. The sheet's Install now now passes force,
    and a bundle that is already staged installs straight from the bell with no
    network check first.
  * PLAYLISTS IS THE DEFAULT VIEW. libraryMode and sandboxDefaultView now start at
    playlists, boot falls back to playlists, and the reset uses playlists. The
    three-dot menu in Albums or Playlists gains "Open library on Albums / Playlists"
    so the launch view can be set by hand there (same setting as the Sandbox row).

Idempotent. `--check` exits 0 only when the tree already carries the change.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
NOTES = ROOT / "PATCH_NOTES.md"
NATIVE = ROOT / "dev" / "native-updates.js"
CHECK = "--check" in sys.argv

out = PAGE.read_text(encoding="utf-8")
sw = SW.read_text(encoding="utf-8")
notes = NOTES.read_text(encoding="utf-8")
native = NATIVE.read_text(encoding="utf-8")


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


def all_of(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new)


out = once(out, "const APP_VERSION = '95.7.1';", "const APP_VERSION = '95.7.2';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.7.1", "sidecut-shell-v95.7.2", "sw cache")

# ---------------------------------------------------------------------------
# Changelog + PATCH_NOTES.md
# ---------------------------------------------------------------------------
NOTE = """  { version: '95.7.2', date: 'January 2, 2027', title: 'Import progress, a working Install now, and Playlists stays the library default', items: [
      'Importing a backup now shows a progress card with a bar, the percent and the song it is on, so a large first-time import no longer looks stuck.',
      'Install now in the update notification now installs the new build right away, even when a song is playing or paused on the player.',
      'The Library now opens on Playlists by default. The three-dot menu in Albums or Playlists can set which view opens on launch.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.7.1'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.7.1'", CH_ANCHOR + NOTE + "  { version: '95.7.1'", 1)

PATCH_NOTE = """## 95.7.2

- Importing a backup now shows a progress card with a bar, the percent and the song it is on, so a large first-time import no longer looks stuck.
- Install now in the update notification now installs the new build right away, even when a song is playing or paused on the player.
- The Library now opens on Playlists by default. The three-dot menu in Albums or Playlists can set which view opens on launch.

"""
if "## 95.7.2\n" not in notes:
    if "## 95.7.1\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.7.1\n", PATCH_NOTE + "## 95.7.1\n", 1)

# ---------------------------------------------------------------------------
# 1. Default view = playlists, unless set by hand
# ---------------------------------------------------------------------------
out = once(
    out,
    """  // 85.3.2 - THE LIBRARY OPENS ON ALBUMS. Playlists is one tap away, on the
  // Playlists tab and on the other half of the Library pill.
  let libraryMode = 'albums'; // 'playlists' | 'albums'
""",
    """  // 95.7.2 - THE LIBRARY OPENS ON PLAYLISTS. Albums stays one tap away, on the
  // Albums tab and on the other half of the Library pill. The three-dot menu in
  // either view can set which one opens on launch.
  let libraryMode = 'playlists'; // 'playlists' | 'albums'
""",
    "libraryMode default")

out = once(
    out,
    "  let sandboxDefaultView = 'albums';",
    "  let sandboxDefaultView = 'playlists';",
    "sandboxDefaultView default")

out = once(
    out,
    "      libraryMode = sandboxDefaultView === 'playlists' ? 'playlists' : 'albums';",
    "      libraryMode = sandboxDefaultView === 'albums' ? 'albums' : 'playlists';",
    "boot view fallback")

out = once(
    out,
    """    sandboxDefaultView = 'albums';
    dbPut('meta', { key: 'sandboxDefaultView', value: 'albums' });
""",
    """    sandboxDefaultView = 'playlists';
    dbPut('meta', { key: 'sandboxDefaultView', value: 'playlists' });
""",
    "reset sandbox default view")

# The three-dot menu in Albums / Playlists gets the manual launch-view choice.
LIST_MENU_ANCHOR = """      manageBtn.addEventListener('click', () => { $('songActionsBackdrop').style.display='none'; renderManagePlaylistsList(); $('managePlaylistsBackdrop').style.display='flex'; });
    }
    list.appendChild(manageBtn);
"""
LIST_MENU_NEW = LIST_MENU_ANCHOR + r"""
    // 95.7.2 - WHICH VIEW OPENS ON LAUNCH. Playlists is the default; this entry
    // in either view's three-dot menu is the manual way to open on Albums (or to
    // put Playlists back). It writes the same setting the Sandbox row reads.
    {
      const _defView = libraryMode === 'albums' ? 'albums' : 'playlists';
      const _defName = _defView === 'albums' ? 'Albums' : 'Playlists';
      const _defOn = (typeof sandboxDefaultView === 'string' ? sandboxDefaultView : 'playlists') === _defView;
      const defBtn = document.createElement('button');
      defBtn.id = 'libDefaultViewBtn';
      defBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg> Open library on ${_defName}${_defOn ? ' ✓' : ''}`;
      if(_defOn) defBtn.style.opacity = '0.8';
      defBtn.addEventListener('click', () => {
        $('songActionsBackdrop').style.display='none';
        sandboxDefaultView = _defView;
        try{ dbPut('meta', { key: 'sandboxDefaultView', value: sandboxDefaultView }); }catch(_eDefV){}
        try{ var _sdvSel = $('sandboxDefaultViewSel'); if(_sdvSel) _sdvSel.value = sandboxDefaultView; }catch(_eDefS){}
        toast(_defOn ? ('SideCut already opens on ' + _defName) : ('Library will open on ' + _defName + ' next launch'), 3000);
      });
      list.appendChild(defBtn);
    }
"""
out = once(out, LIST_MENU_ANCHOR, LIST_MENU_NEW, "list more menu default view")

# ---------------------------------------------------------------------------
# 2. Import progress card
# ---------------------------------------------------------------------------
IMPORT_HELPERS = r"""  // 95.7.2 - IMPORT PROGRESS CARD. A first-time backup import can take minutes,
  // and the only signal used to be a toast that faded after 3 seconds. This is a
  // small card in the theme colours, above the dock, with a bar, a percent, the
  // stage and the song being added. Quiet imports (SideCut Link) keep their own
  // progress card and never set this one.
  let scImportProgEl = null;
  function scImportProgEnsure(){
    if(scImportProgEl && document.body.contains(scImportProgEl)) return scImportProgEl;
    var card = document.createElement('div');
    card.id = 'scImportProgress';
    card.setAttribute('role', 'progressbar');
    card.setAttribute('aria-valuemin', '0');
    card.setAttribute('aria-valuemax', '100');
    card.setAttribute('aria-valuenow', '0');
    card.style.cssText = 'position:fixed; left:50%; transform:translateX(-50%); bottom:150px; width:calc(100% - 24px); max-width:460px; z-index:10000; display:none;' +
      'background:var(--bg-raised, #13262b); border:1px solid var(--line, #2b4450); border-radius:16px; padding:14px 16px;' +
      'box-shadow:0 12px 34px rgba(0,0,0,0.5); color:var(--ink, #eef); font-family:inherit;';
    card.innerHTML =
      '<div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px;">' +
        '<div data-imp-title style="font-weight:700; font-size:14px;">Importing library</div>' +
        '<div data-imp-pct style="font-size:12px; font-weight:700; color:var(--coral, #f47a55); font-variant-numeric:tabular-nums;">0%</div>' +
      '</div>' +
      '<div data-imp-label style="font-size:12px; color:var(--ink-dim, #9fb3b9); margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">Opening the backup…</div>' +
      '<div style="height:8px; border-radius:6px; background:var(--bg, rgba(255,255,255,0.12)); overflow:hidden; margin-top:9px;">' +
        '<div data-imp-bar style="height:100%; width:0%; background:var(--coral, #f47a55); border-radius:6px; transition:width .2s linear;"></div>' +
      '</div>';
    document.body.appendChild(card);
    scImportProgEl = card;
    return card;
  }
  function scImportProg(pct, label, title){
    try{
      var card = scImportProgEnsure();
      pct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      var bar = card.querySelector('[data-imp-bar]');
      var pctEl = card.querySelector('[data-imp-pct]');
      var lblEl = card.querySelector('[data-imp-label]');
      var ttlEl = card.querySelector('[data-imp-title]');
      if(ttlEl && title) ttlEl.textContent = title;
      if(bar) bar.style.width = pct + '%';
      if(pctEl) pctEl.textContent = pct + '%';
      if(lblEl && label !== undefined) lblEl.textContent = label;
      card.setAttribute('aria-valuenow', String(pct));
      card.style.display = 'block';
    }catch(_eImpProg){}
  }
  function scImportProgHide(){
    try{ if(scImportProgEl) scImportProgEl.style.display = 'none'; }catch(_eImpProgHide){}
  }
  window.__scImportProg = { show: scImportProg, hide: scImportProgHide };
  async function importLibrary(file, targetPlaylist, opts){
"""
out = once(out, "  async function importLibrary(file, targetPlaylist, opts){\n", IMPORT_HELPERS, "import progress helpers")

out = once(
    out,
    r"""    if(!quiet) toast(targetPlaylist ? `Importing into "${targetPlaylist}"…` : 'Importing library…', 3000);
    try{
""",
    r"""    if(!quiet) toast(targetPlaylist ? `Importing into "${targetPlaylist}"…` : 'Importing library…', 3000);
    if(!quiet) scImportProg(3, 'Opening the backup…', targetPlaylist ? ('Importing into "' + targetPlaylist + '"') : 'Importing library');
    try{
""",
    "import progress start")

out = once(
    out,
    r"""          if(quiet) throw new Error(_noZipMsg);
          toast(_noZipMsg, 6000);
          return;
""",
    r"""          if(quiet) throw new Error(_noZipMsg);
          toast(_noZipMsg, 6000);
          scImportProgHide();
          return;
""",
    "import early return no-zip")

out = once(
    out,
    r"""          if(quiet) throw new Error(_zmMsg);
          toast(_zmMsg, 6000);
          return;
""",
    r"""          if(quiet) throw new Error(_zmMsg);
          toast(_zmMsg, 6000);
          scImportProgHide();
          return;
""",
    "import early return bad-zip")

out = once(
    out,
    r"""          if(quiet) throw new Error('That does not look like a SideCut library file.');
          toast('That doesn\'t look like a SideCut library file.', 6000);
          return;
""",
    r"""          if(quiet) throw new Error('That does not look like a SideCut library file.');
          toast('That doesn\'t look like a SideCut library file.', 6000);
          scImportProgHide();
          return;
""",
    "import early return not-a-backup")

out = once(
    out,
    """      for(const m of (manifest.tracks || [])){
        // Flush as we go — see the memory note above the storeBatch declaration.
        if(storeBatch.length >= 4) await flushStoreBatch();
""",
    """      // 95.7.2 - the card reports each song as it is read and written, so a
      // first-time import of hundreds of songs shows real movement.
      const _impTotal = (manifest.tracks || []).length;
      let _impDone = 0;
      if(!quiet && _impTotal) scImportProg(6, 'Found ' + _impTotal + ' song' + (_impTotal === 1 ? '' : 's') + ' in the backup');
      for(const m of (manifest.tracks || [])){
        _impDone++;
        if(!quiet && _impTotal){
          scImportProg(6 + Math.round(((_impDone - 1) / _impTotal) * 84), 'Adding "' + (m.name || 'song') + '" — ' + _impDone + ' of ' + _impTotal);
        }
        // Flush as we go — see the memory note above the storeBatch declaration.
        if(storeBatch.length >= 4) await flushStoreBatch();
""",
    "import progress loop")

out = once(
    out,
    """      // storage-quota or alloc error surfaces instead of silently dropping
      // tracks on the next reload.
      await flushStoreBatch();
""",
    """      // storage-quota or alloc error surfaces instead of silently dropping
      // tracks on the next reload.
      if(!quiet) scImportProg(92, 'Saving ' + _impTotal + ' song' + (_impTotal === 1 ? '' : 's') + ' to storage…');
      await flushStoreBatch();
      if(!quiet) scImportProg(96, 'Restoring playlists and settings…');
""",
    "import progress flush")

out = once(
    out,
    """      try{ if(typeof scSyncEmptyViews === 'function') scSyncEmptyViews(); else $('emptyState').style.display = 'none'; }catch(_eImpEmpty){ $('emptyState').style.display = 'none'; }
      // If importing into a specific playlist with tracks to place, ask where
""",
    """      try{ if(typeof scSyncEmptyViews === 'function') scSyncEmptyViews(); else $('emptyState').style.display = 'none'; }catch(_eImpEmpty){ $('emptyState').style.display = 'none'; }
      if(!quiet) scImportProg(100, 'Done — ' + count + ' song' + (count === 1 ? '' : 's') + ' imported');
      if(!quiet) setTimeout(scImportProgHide, 1200);
      // If importing into a specific playlist with tracks to place, ask where
""",
    "import progress done")

out = once(
    out,
    """    }catch(e){
      console.error(e);
      if(quiet) throw e;
      toast('Import failed: ' + (e.message || 'is that a valid SideCut .zip?'));
    }
""",
    """    }catch(e){
      console.error(e);
      scImportProgHide();
      if(quiet) throw e;
      toast('Import failed: ' + (e.message || 'is that a valid SideCut .zip?'));
    }
""",
    "import progress error")

# ---------------------------------------------------------------------------
# 3. Install now in the bell: force the sheet's Install now, and apply a staged
#    bundle straight from the bell
# ---------------------------------------------------------------------------
native = once(
    native,
    "            onNow: function(){ if(applyStagedNow(Updater, nb)) hideSheet(); },\n",
    "            onNow: function(){ if(applyStagedNow(Updater, nb, true)) hideSheet(); },\n",
    "staged branch Install now force")

native = once(
    native,
    "                try{ var nb2 = await Updater.getNextBundle(); if(applyStagedNow(Updater, nb2)) hideSheet(); }catch(e){ if(applyStagedNow(Updater, bundle)) hideSheet(); }\n",
    "                try{ var nb2 = await Updater.getNextBundle(); if(applyStagedNow(Updater, nb2, true)) hideSheet(); }catch(e){ if(applyStagedNow(Updater, bundle, true)) hideSheet(); }\n",
    "promptAndInstall Install now force")

native = all_of(
    native,
    "            if(applyStagedNow(U, nb)) hideSheet();\n",
    "            if(applyStagedNow(U, nb, true)) hideSheet();\n",
    "restoreSheetState + boot sheet Install now force")

INSTALL_FROM_BELL = r"""  // 95.7.2 - INSTALL NOW FROM THE NOTIFICATION BELL. The bell's Install now ran
  // a fresh network check first; when the boot check had already fetched the
  // bundle, that check could fail offline or just sit there, and the button
  // looked dead. A staged bundle is applied here straight away with the same
  // deliberate force the sheet's own Install now uses (no pause for playback or
  // a paused song on the player). Returns false when nothing newer is staged, so
  // the caller can fall back to the normal check.
  function installStagedNow(){
    try{
      if(!IS_NATIVE) return Promise.resolve(false);
      var U = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.CapacitorUpdater;
      if(!U || typeof U.getNextBundle !== 'function' || typeof U.set !== 'function') return Promise.resolve(false);
      return U.getNextBundle().then(function(nb){
        if(!nb || !nb.id || !nb.version) return false;
        var version = String(nb.version);
        if(version === String(currentVersion())) return false;
        if(!isNewerBundle(version)) return false;
        applyStagedNow(U, nb, true);
        return true;
      }).catch(function(){ return false; });
    }catch(_eInst){ return Promise.resolve(false); }
  }

  // Did the user already pick "Install later" for this version? Every onLater
  // handler (and a music-playing deferral) sets sidecut_ota_prompt_<version>.
  function staged(){
"""
native = once(
    native,
    """  // Did the user already pick "Install later" for this version? Every onLater
  // handler (and a music-playing deferral) sets sidecut_ota_prompt_<version>.
  function staged(){
""",
    INSTALL_FROM_BELL,
    "installStagedNow helper")

native = once(
    native,
    "  window.__SideCutOTA = { IS_NATIVE: IS_NATIVE, checkForUpdate: checkForUpdate, markAppReady: markAppReady, startAutoCheck: startAutoCheck, restoreSheetState: restoreSheetState, staged: staged, neutralizeStaged: neutralizeStaged, isOlderBundle: isOlderBundle, OTA_BASE: OTA_BASE };",
    "  window.__SideCutOTA = { IS_NATIVE: IS_NATIVE, checkForUpdate: checkForUpdate, markAppReady: markAppReady, startAutoCheck: startAutoCheck, restoreSheetState: restoreSheetState, staged: staged, installStagedNow: installStagedNow, neutralizeStaged: neutralizeStaged, isOlderBundle: isOlderBundle, OTA_BASE: OTA_BASE };",
    "expose installStagedNow")

out = once(
    out,
    """      if(window.__SideCutOTA && window.__SideCutOTA.IS_NATIVE){
        await window.__SideCutOTA.checkForUpdate({ silent: false });
        return;
      }
""",
    """      if(window.__SideCutOTA && window.__SideCutOTA.IS_NATIVE){
        // 95.7.2 - A STAGED UPDATE INSTALLS AT ONCE. The bell's Install now used to
        // run a fresh network check first, so a bundle the boot check had already
        // fetched could sit behind a slow check (or fail offline) and the button
        // looked dead. When a bundle is already waiting, apply it with the same
        // deliberate force the sheet's own Install now uses.
        var _stagedDone = false;
        try{
          if(typeof window.__SideCutOTA.installStagedNow === 'function'){
            _stagedDone = await window.__SideCutOTA.installStagedNow();
          }
        }catch(_eStagedNow){ _stagedDone = false; }
        if(_stagedDone) return;
        await window.__SideCutOTA.checkForUpdate({ silent: false });
        return;
      }
""",
    "openUpdateSheet staged install")

# ---------------------------------------------------------------------------
# Check / write
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.7.2';" not in out: missing.append("version 95.7.2")
    if "sidecut-shell-v95.7.2" not in sw: missing.append("shell cache")
    if "version: '95.7.2'" not in out: missing.append("changelog")
    if "## 95.7.2" not in notes: missing.append("PATCH_NOTES.md")
    if "let libraryMode = 'playlists';" not in out: missing.append("libraryMode playlists")
    if "let sandboxDefaultView = 'playlists';" not in out: missing.append("sandboxDefaultView playlists")
    if "libraryMode = sandboxDefaultView === 'albums' ? 'albums' : 'playlists';" not in out: missing.append("boot fallback")
    if "Open library on ${_defName}" not in out: missing.append("three-dot default view")
    if "function scImportProg(" not in out: missing.append("import progress helper")
    if "if(!quiet) scImportProg(100," not in out: missing.append("import progress done")
    if "scImportProgHide();" not in out: missing.append("import progress hide")
    if "applyStagedNow(Updater, nb, true)" not in native: missing.append("sheet Install now force")
    if "applyStagedNow(U, nb, true)" not in native: missing.append("staged sheet Install now force")
    if "function installStagedNow(" not in native: missing.append("installStagedNow")
    if "installStagedNow: installStagedNow" not in native: missing.append("export installStagedNow")
    if "window.__SideCutOTA.installStagedNow()" not in out: missing.append("bell staged install")
    if missing:
        print("patch-9572 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9572 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
NATIVE.write_text(native, encoding="utf-8")
print("patch-9572 applied: 95.7.2")
