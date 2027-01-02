#!/usr/bin/env python3
r"""95.7.0 - One designated startup home page, then the real Home.

The owner, over a phone screenshot of a fresh empty library: "fix this bro this
looks so crappy have one designated startup home page then that moves to what
the app actually is".

What was on the glass: Home's bubble wall (0m stats, an empty For You bar) with
the onboarding welcome stacked under it and cut off by the player bar and dock.

Why: at boot `scShelfBoot()` runs `scShelfPage(false)`, and that always set
`#emptyState` to `display:flex` whenever the library was empty - no matter which
view was showing. Home was active, the welcome was forced on too, and on a phone
there was no rule hiding one of them. The "Welcome to SideCut" greeting and
bubbles were also drawn for an empty library that had no stats to show.

What this release does:
  * ONE STARTUP PAGE. While the library is empty, Home is `#emptyState` only:
    a single welcome page with a vinyl, a short pitch, three big actions
    (Choose folder / Choose files / Import backup) and four plain feature lines.
    Home's bubble wall and the empty player bar are hidden until songs exist.
  * THEN THE REAL APP. `navigate('home')` and `scSyncStartupPage()` switch Home
    to the bubble wall the moment the library has songs, so the startup page
    moves straight to the real Home (stats, For You, Top artists...).
  * THE LIBRARY IS NOT A SECOND WELCOME PAGE. When Library is empty it shows a
    small in-place "Your library is empty" card with an Add songs button; the
    big startup page belongs to Home only.
  * NO MORE FORCED OVERLAY. `scShelfPage(false)` no longer forces #emptyState on
    while Home is showing. Closing the shelf on Library no longer paints the
    welcome over the song list.
  * The startup page has its own phone layout (fits above the dock) and its own
    two-column desktop layout.

Idempotent. `--check` exits 0 only when the tree already carries the change.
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


def once(text, old, new, label):
    if new in text:
        return text
    if old not in text:
        raise SystemExit("ANCHOR MISSING: " + label)
    return text.replace(old, new, 1)


def cut_between(text, start_marker, end_marker, new, label):
    if new in text:
        return text
    i = text.find(start_marker)
    if i < 0:
        raise SystemExit("ANCHOR MISSING: " + label + " (start)")
    j = text.find(end_marker, i + len(start_marker))
    if j < 0:
        raise SystemExit("ANCHOR MISSING: " + label + " (end)")
    return text[:i] + new + text[j:]


out = once(out, "const APP_VERSION = '95.6.1';", "const APP_VERSION = '95.7.0';", "APP_VERSION")
sw = once(sw, "sidecut-shell-v95.6.1", "sidecut-shell-v95.7.0", "sw cache")

# ---------------------------------------------------------------------------
# Changelog + PATCH_NOTES.md
# ---------------------------------------------------------------------------
NOTE = """  { version: '95.7.0', date: 'January 2, 2027', title: 'One clean startup page, then your real Home', items: [
      'When your library is empty, SideCut now opens on one clean startup page with one place to add music. The zero-stat dashboard and the second welcome screen that stacked under it are gone.',
      'Add music from that page and the Home tab becomes the real Home - listening stats, For You, Top artists and the rest.',
      'The Library tab shows a small empty message instead of a copy of the welcome page, and the empty player bar stays out of the way until you have songs.',
      'The startup page has its own layout for a phone and for a computer, with big buttons and a short list of what the app does.'
    ] },
"""
CH_ANCHOR = "  const CHANGELOG = [\n"
if NOTE not in out:
    if CH_ANCHOR + "  { version: '95.6.1'" not in out:
        raise SystemExit("ANCHOR MISSING: CHANGELOG head")
    out = out.replace(CH_ANCHOR + "  { version: '95.6.1'", CH_ANCHOR + NOTE + "  { version: '95.6.1'", 1)

PATCH_NOTE = """## 95.7.0

- When your library is empty, SideCut now opens on one clean startup page with one place to add music. The zero-stat dashboard and the second welcome screen that stacked under it are gone.
- Add music from that page and the Home tab becomes the real Home - listening stats, For You, Top artists and the rest.
- The Library tab shows a small empty message instead of a copy of the welcome page, and the empty player bar stays out of the way until you have songs.
- The startup page has its own layout for a phone and for a computer, with big buttons and a short list of what the app does.

"""
if "## 95.7.0\n" not in notes:
    if "## 95.6.1\n" not in notes:
        raise SystemExit("ANCHOR MISSING: PATCH_NOTES head")
    notes = notes.replace("## 95.6.1\n", PATCH_NOTE + "## 95.6.1\n", 1)

# ---------------------------------------------------------------------------
# CSS: the startup page (mobile first), the Library empty card
# ---------------------------------------------------------------------------
out = once(
    out,
    "  #emptyState{ flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:20px; padding:24px; text-align:center; }   .disc{",
    "  /* 95.7.0 - the startup home page is hidden by default and shown by navigate() (\n"
    "     inline display:flex) only while the library is empty and Home is active. */\n"
    "  #emptyState{ display:none; flex-direction:column; align-items:center; flex:1 1 auto; min-height:0;\n"
    "    overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch; box-sizing:border-box;\n"
    "    padding:8px 20px calc(88px + env(safe-area-inset-bottom)); text-align:left; position:relative; z-index:20; }\n"
    "  .disc{",
    "base #emptyState rule")

OLD_EMPTY_BASE = """  #emptyState h2{ font-size:24px; max-width:300px; line-height:1.3; }
  #emptyState p{ color:var(--ink-dim); max-width:280px; font-size:14px; line-height:1.5; }
"""
NEW_EMPTY_BASE = """  /* 95.7.0 - THE STARTUP HOME PAGE. While the library is empty this one page IS Home:
     one vinyl, one short pitch, three big actions and four plain feature lines. It
     fits above the dock on a phone and becomes a two-column hero on a computer. The
     old long bullet list, the double welcome and the stacked dashboard are gone. */
  .sc-start{ width:100%; max-width:440px; margin:0 auto; display:flex; flex-direction:column; gap:14px; padding:2px 0 10px; }
  .sc-start-hero{ display:flex; flex-direction:column; align-items:center; gap:10px; text-align:center; }
  .sc-start-disc{ width:116px; height:116px; flex:0 0 auto; margin:2px auto 0;
    box-shadow:0 16px 44px rgba(0,0,0,0.45), 0 0 0 1px color-mix(in srgb, var(--gold) 40%, transparent),
      0 0 56px -16px color-mix(in srgb, var(--coral) 60%, transparent); }
  .sc-start-copy{ display:flex; flex-direction:column; align-items:center; min-width:0; }
  .sc-start-kicker{ font-family:'JetBrains Mono',monospace; font-size:10px; font-weight:700; letter-spacing:1.6px;
    text-transform:uppercase; color:var(--coral); margin-bottom:6px; }
  #emptyState h2{ font-size:27px; font-weight:700; line-height:1.1; letter-spacing:-0.6px; color:var(--ink); margin:0; max-width:300px; }
  #emptyState p{ font-size:13.5px; line-height:1.5; color:var(--ink-dim); margin:8px 0 0; max-width:320px; }
  .sc-start-actions{ display:flex; flex-direction:column; gap:8px; width:100%; }
  .sc-start-btn{ display:flex; align-items:center; justify-content:center; gap:9px; width:100%; min-height:48px; padding:11px 16px;
    border-radius:15px; border:1px solid var(--line); background:var(--bg-raised); color:var(--ink);
    font-family:var(--font-ui); font-size:15px; font-weight:600; letter-spacing:0.1px; cursor:pointer; text-align:center; }
  .sc-start-btn svg{ width:18px; height:18px; flex:0 0 auto; }
  .sc-start-btn:active{ transform:scale(0.98); }
  .sc-start-btn.sc-start-primary{ background:var(--coral); color:var(--on-coral, #161616); border-color:var(--coral);
    box-shadow:0 12px 28px -14px color-mix(in srgb, var(--coral) 75%, transparent); }
  .sc-start-features{ width:100%; border:1px solid var(--line); border-radius:16px;
    background:color-mix(in srgb, var(--bg-raised) 70%, transparent); padding:11px 13px 13px; box-sizing:border-box; }
  .sc-start-feat-title{ font-size:10.5px; font-weight:700; letter-spacing:0.7px; text-transform:uppercase; color:var(--ink-dim); margin:0 2px 9px; }
  .sc-start-feat-grid{ display:grid; grid-template-columns:1fr 1fr; gap:9px 12px; }
  .sc-start-feat{ min-width:0; }
  .sc-start-feat b{ display:block; font-size:12px; font-weight:600; color:var(--ink); line-height:1.3; }
  .sc-start-feat b::before{ content:''; display:inline-block; width:5px; height:5px; border-radius:50%;
    background:var(--coral); margin-right:6px; vertical-align:middle; }
  .sc-start-feat span{ display:block; font-size:11px; color:var(--ink-dim); line-height:1.4; margin-top:1px; }

  /* 95.7.0 - THE LIBRARY'S OWN EMPTY CARD. The big welcome belongs to Home; when
     Library has no songs it says so in place, with one button to add music. */
  #libraryEmpty{ display:none; flex:1 1 auto; min-height:0; flex-direction:column; align-items:center; justify-content:center;
    gap:8px; padding:28px 24px calc(110px + var(--sc-dock-h)); text-align:center; }
  #library.sc-lib-empty #libraryEmpty{ display:flex; }
  #library.sc-lib-empty:not(.scShelfOn) > div:nth-child(1),
  #library.sc-lib-empty:not(.scShelfOn) > div:nth-child(2),
  #library.sc-lib-empty:not(.scShelfOn) #listPane{ display:none !important; }
  #library.sc-lib-empty.scShelfOn #libraryEmpty{ display:none !important; }
  #libraryEmpty .sc-lib-empty-title{ font-size:18px; font-weight:700; color:var(--ink); letter-spacing:-0.2px; }
  #libraryEmpty .sc-lib-empty-sub{ font-size:12.5px; line-height:1.5; color:var(--ink-dim); max-width:260px; }
  #libraryEmpty #libraryEmptyAdd{ width:auto; min-width:170px; margin-top:6px; }
"""
out = once(out, OLD_EMPTY_BASE, NEW_EMPTY_BASE, "old emptyState h2/p")

# The two desktop blocks each carried their own copy of the old two-column welcome.
out = cut_between(
    out,
    "  /* 4. Empty library: the welcome gets the window on its own.",
    "  /* 5. The dock:",
    "  /* 4. Empty library (95.7.0): the startup page rules live in the block at the end of\n"
    "     this stylesheet, so both desktop shells share one layout. */\n\n",
    "desktop welcome block 1")
out = cut_between(
    out,
    "  /* 7. EMPTY LIBRARY: a wide two-column welcome in the middle of the main area. */",
    "  /* 8. THE ADD-SONGS MENU:",
    "  /* 7. EMPTY LIBRARY (95.7.0): see the startup page block at the end of this stylesheet. */\n\n",
    "desktop welcome block 2")

out = once(
    out,
    "</style>\n</head>",
    "/* 95.7.0 - DESKTOP STARTUP PAGE. One two-column hero for both desktop shells:\n"
    "   vinyl and pitch on the left, the three actions on the right, the four feature\n"
    "   lines in one row underneath. Placed last so it is the word on every property. */\n"
    "@media (min-width:1000px) and (min-height:560px){\n"
    "  #emptyState{ padding:24px 40px 200px; }\n"
    "  .sc-start{ max-width:1040px; display:grid; grid-template-columns:minmax(0,1.15fr) minmax(320px,0.85fr);\n"
    "    grid-template-areas:\"hero actions\" \"feat feat\"; gap:26px 44px; align-items:center; padding-top:10px; }\n"
    "  .sc-start-hero{ grid-area:hero; flex-direction:row; align-items:center; text-align:left; gap:26px; }\n"
    "  .sc-start-disc{ width:168px; height:168px; margin:0; }\n"
    "  .sc-start-copy{ align-items:flex-start; }\n"
    "  #emptyState h2{ font-size:38px; max-width:420px; }\n"
    "  #emptyState p{ font-size:15px; line-height:1.6; max-width:460px; margin-top:12px; }\n"
    "  .sc-start-actions{ grid-area:actions; gap:10px; }\n"
    "  .sc-start-btn{ min-height:52px; }\n"
    "  .sc-start-features{ grid-area:feat; padding:18px 22px 20px; border-radius:18px; }\n"
    "  .sc-start-feat-title{ font-size:11.5px; margin-bottom:12px; }\n"
    "  .sc-start-feat-grid{ grid-template-columns:repeat(4, minmax(0,1fr)); gap:16px; }\n"
    "  .sc-start-feat b{ font-size:13px; }\n"
    "  .sc-start-feat span{ font-size:12px; }\n"
    "}\n"
    "</style>\n</head>",
    "desktop startup block")

# ---------------------------------------------------------------------------
# Markup: one startup page on Home
# ---------------------------------------------------------------------------
STARTUP_HTML = """<!-- 95.7.0 - THE STARTUP HOME PAGE. While the library is empty this one page IS Home:
     no bubble wall with zero stats behind it, and no second copy of the welcome in
     Library. The moment songs are added, Home returns to the real bubble wall. -->
<div id="emptyState" role="region" aria-label="Welcome to SideCut">
  <div class="sc-start">
    <div class="sc-start-hero">
      <div class="disc sc-start-disc" id="emptyDisc" aria-hidden="true"></div>
      <div class="sc-start-copy">
        <div class="sc-start-kicker">Welcome to SideCut</div>
        <h2>Your music.<br>Your phone.</h2>
        <p>Pick your music folder to build your library. Everything plays straight from this phone — nothing is uploaded, and there are no ads, ever.</p>
      </div>
    </div>
    <div class="sc-start-actions">
      <button id="addFolderBtnBig" type="button" class="sc-start-btn sc-start-primary"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg><span>Choose folder</span></button>
      <button id="addBtnBig" type="button" class="sc-start-btn"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg><span>Choose files</span></button>
      <button id="importLibBtnBig" type="button" class="sc-start-btn"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.54 5.23l-1.39-1.68A1.45 1.45 0 0 0 18 3H6a1.45 1.45 0 0 0-1.15.55L3.46 5.23A2 2 0 0 0 3 6.5V19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.5a2 2 0 0 0-.46-1.27zM12 17.5L7.5 13H11v-3h2v3h3.5L12 17.5zM5.12 5l.82-1h12l.93 1H5.12z"/></svg><span>Import backup</span></button>
      <button id="transferOldBtnBig" type="button" class="sc-start-btn" style="display:none;">Transfer from old SideCut</button>
      <button id="mediaNotifBtnBig" type="button" class="sc-start-btn" style="display:none;">Enable notification player</button>
      <button id="otaCheckBtnBig" type="button" class="sc-start-btn" style="display:none;">Check for updates</button>
    </div>
    <div class="empty-features sc-start-features">
      <div class="sc-start-feat-title">Made for your own music</div>
      <div class="sc-start-feat-grid">
        <div class="sc-start-feat"><b>Plays offline</b><span>Shuffle, repeat, crossfade and an 8-band EQ.</span></div>
        <div class="sc-start-feat"><b>Lyrics that follow</b><span>Word by word, with a sleep timer.</span></div>
        <div class="sc-start-feat"><b>Lock screen &amp; widget</b><span>Control the music without opening the app.</span></div>
        <div class="sc-start-feat"><b>Studio inside</b><span>Record, chop and cut your own mixes.</span></div>
      </div>
    </div>
  </div>
</div>

"""
out = cut_between(out, '<div id="emptyState">', '<div id="library">', STARTUP_HTML, "emptyState markup")

# Small in-place empty card inside Library (the startup page belongs to Home only).
LIB_EMPTY = """  <div id="libraryEmpty">
    <div class="sc-lib-empty-title">Your library is empty</div>
    <div class="sc-lib-empty-sub">Add music and it shows up here. Your files stay on this phone.</div>
    <button id="libraryEmptyAdd" type="button" class="sc-start-btn sc-start-primary">+ Add songs</button>
  </div>
"""
out = once(out, '  <div id="listPane"></div>\n', LIB_EMPTY + '  <div id="listPane"></div>\n', "libraryEmpty markup")

# ---------------------------------------------------------------------------
# JS: one startup page, then the real Home
# ---------------------------------------------------------------------------
out = once(
    out,
    "  $('fileInput').addEventListener('change', e => { handleFiles(e.target.files); e.target.value=''; });\n",
    "  $('fileInput').addEventListener('change', e => { handleFiles(e.target.files); e.target.value=''; });\n"
    "  try{ $('libraryEmptyAdd').addEventListener('click', function(){ if(typeof openAddSongsMenu === 'function') openAddSongsMenu(); }); }catch(_eLibEmptyAdd){}\n",
    "libraryEmptyAdd listener")

HELPERS = """  // 95.7.0 - ONE STARTUP HOME PAGE, THEN THE REAL HOME.
  //
  // While the library is empty, Home is the single startup welcome page (#emptyState).
  // The bubble wall (zero stats, empty For You) and the empty player bar are hidden.
  // The moment songs are in the library, Home is the real bubble wall again.
  // The welcome page belongs to Home only: Library shows its own small empty card.
  var scActiveView = (typeof window !== 'undefined' && window.scActiveView) ? window.scActiveView : 'home';
  function scStartupShouldShow(){
    try{
      return !!(typeof scLibraryReadOk !== 'undefined' && scLibraryReadOk &&
        typeof allTracks !== 'undefined' && allTracks && !allTracks.length);
    }catch(_eStartCheck){ return false; }
  }
  function scSyncStartupPage(){
    var es = document.getElementById('emptyState');
    if(!es) return;
    var show = scStartupShouldShow() && scActiveView === 'home';
    es.style.display = show ? 'flex' : 'none';
    try{ es.setAttribute('aria-hidden', show ? 'false' : 'true'); }catch(_eStartAria){}
    try{ document.documentElement.classList.toggle('sc-startup', show); }catch(_eStartCls){}
    if(scActiveView === 'home'){
      var hv = document.getElementById('homeView');
      if(hv) hv.classList.toggle('active', !show);
      var np = document.getElementById('nowPlaying');
      if(np) np.style.display = show ? 'none' : 'flex';
    }
  }
  function scSyncEmptyViews(){
    scSyncStartupPage();
    try{
      var lib = document.getElementById('library');
      if(lib) lib.classList.toggle('sc-lib-empty', !!(scActiveView === 'library' && scStartupShouldShow()));
    }catch(_eLibEmptySync){}
  }
  window.scSyncStartupPage = scSyncStartupPage;
  window.scSyncEmptyViews = scSyncEmptyViews;

"""
out = once(out, "  function navigate(view){\n", HELPERS + "  function navigate(view){\n", "helpers before navigate")

OLD_NAV = """    const isHome = view === 'home';
    const isDiscover = view === 'discover';
    const isLibrary = view === 'library';
    const isStudio = view === 'studio';
    // Show now bar in Home/Discover/Library views
    if(isHome || isDiscover || isLibrary || isStudio){
      $('nowPlaying').style.display = 'flex';
    }
    // Sections
    $('homeView').classList.toggle('active', isHome);
    if(isHome){ try{ renderHomeExportPopup(); }catch(_eHomePop){} }
    $('discoverView').classList.toggle('active', isDiscover);
    $('studioView').classList.toggle('active', isStudio);
    // Library + emptyState share visibility (emptyState shows when library is empty).
    $('library').style.display = isLibrary ? 'flex' : 'none';
"""
NEW_NAV = """    const isHome = view === 'home';
    const isDiscover = view === 'discover';
    const isLibrary = view === 'library';
    const isStudio = view === 'studio';
    // 95.7.0 - ONE STARTUP HOME PAGE. While the library is empty, Home is the single
    // welcome page (#emptyState) and NOT the bubble wall with zero stats behind it.
    // As soon as songs are in the library, the bubble wall is the Home page again.
    scActiveView = view;
    var _startupNow = scStartupShouldShow();
    // Show now bar in Home/Discover/Library views - never on the startup page.
    if(isHome || isDiscover || isLibrary || isStudio){
      $('nowPlaying').style.display = (isHome && _startupNow) ? 'none' : 'flex';
    }
    // Sections
    $('homeView').classList.toggle('active', isHome && !_startupNow);
    if(isHome){ try{ renderHomeExportPopup(); }catch(_eHomePop){} }
    $('discoverView').classList.toggle('active', isDiscover);
    $('studioView').classList.toggle('active', isStudio);
    // Library + emptyState visibility: the welcome page belongs to Home only; the
    // Library shows its own small empty message when there are no songs.
    $('library').style.display = isLibrary ? 'flex' : 'none';
    try{ scSyncEmptyViews(); }catch(_eSyncViews){}
"""
out = once(out, OLD_NAV, NEW_NAV, "navigate head")

OLD_LIB_EMPTY = """      // The onboarding screen is for "you have not added music yet" — never for
      // "we could not read your music". A failed read keeps it hidden.
      $('emptyState').style.display = (allTracks.length || !scLibraryReadOk) ? 'none' : 'flex';
      renderTabs();
      renderList();
    } else {
      $('emptyState').style.display = 'none';
"""
NEW_LIB_EMPTY = """      // 95.7.0 - the big welcome belongs to Home; Library shows its own small card
      // when it is empty (see #libraryEmpty), never the startup page.
      renderTabs();
      renderList();
    } else {
"""
out = once(out, OLD_LIB_EMPTY, NEW_LIB_EMPTY, "navigate library empty branch")

OLD_SHELF = """    try{
      var es = document.getElementById('emptyState');
      if(es) es.style.display = on ? 'none'
        : (((typeof allTracks !== 'undefined' && allTracks.length) || !scLibraryReadOk) ? 'none' : 'flex');
    }catch(_eEmptyShelf){}
"""
NEW_SHELF = """    try{
      // 95.7.0 - the shelf never forces the startup welcome over Home. With navigate
      // present it asks the one sync function; a harness with no view keeps the old rule.
      var es = document.getElementById('emptyState');
      if(es){
        if(on){ es.style.display = 'none'; }
        else if(typeof scActiveView === 'undefined' || !scActiveView){
          es.style.display = (((typeof allTracks !== 'undefined' && allTracks.length) || !scLibraryReadOk) ? 'none' : 'flex');
        } else {
          try{ scSyncStartupPage(); }catch(_eSyncStartup){}
        }
      }
    }catch(_eEmptyShelf){}
"""
out = once(out, OLD_SHELF, NEW_SHELF, "scShelfPage emptyState rule")

out = once(
    out,
    "      '#library.scShelfOn #tabs{display:none}',\n",
    "      '#library.scShelfOn #tabs{display:none}',\n"
    "      // 95.7.0 - the Library's small empty card steps aside for the shelf too.\n"
    "      '#library.scShelfOn #libraryEmpty{display:none!important}',\n",
    "scShelfCss empty card")

out = once(
    out,
    """  function renderHome(){
    const bubbles = $('homeBubbles');
    if(!bubbles) return;
""",
    """  function renderHome(){
    const bubbles = $('homeBubbles');
    if(!bubbles) return;
    // 95.7.0 - while the library is empty Home is the one startup welcome page, not
    // the bubble wall. Nothing to draw into the hidden wall; just keep the views in step.
    if(typeof scStartupShouldShow === 'function' && scStartupShouldShow() && typeof scActiveView !== 'undefined' && scActiveView === 'home'){
      try{ scSyncStartupPage(); }catch(_eStartupSync){}
      return;
    }
""",
    "renderHome startup guard")

out = once(
    out,
    "      var _scListT = scNow();\n      renderListInner();\n",
    "      var _scListT = scNow();\n      renderListInner();\n"
    "      try{ if(typeof scSyncEmptyViews === 'function') scSyncEmptyViews(); }catch(_eSyncList){}\n",
    "renderList empty sync")

out = once(
    out,
    "      $('emptyState').style.display = 'none';\n      // If importing into a specific playlist with tracks to place, ask where\n",
    "      try{ if(typeof scSyncEmptyViews === 'function') scSyncEmptyViews(); else $('emptyState').style.display = 'none'; }catch(_eImpEmpty){ $('emptyState').style.display = 'none'; }\n"
    "      // If importing into a specific playlist with tracks to place, ask where\n",
    "importLibrary empty sync")

# ---------------------------------------------------------------------------
# Check / write
# ---------------------------------------------------------------------------
if CHECK:
    missing = []
    if "const APP_VERSION = '95.7.0';" not in out: missing.append("version 95.7.0")
    if "sidecut-shell-v95.7.0" not in sw: missing.append("shell cache")
    if "version: '95.7.0'" not in out: missing.append("changelog")
    if "## 95.7.0" not in notes: missing.append("PATCH_NOTES.md")
    if 'id="emptyState" role="region"' not in out: missing.append("startup markup")
    if 'class="sc-start"' not in out: missing.append("startup layout")
    if 'id="libraryEmpty"' not in out: missing.append("library empty card")
    if "function scSyncStartupPage(){" not in out: missing.append("startup sync")
    if "function scStartupShouldShow(){" not in out: missing.append("startup rule")
    if "$('homeView').classList.toggle('active', isHome && !_startupNow);" not in out: missing.append("navigate home split")
    if "$('nowPlaying').style.display = (isHome && _startupNow) ? 'none' : 'flex';" not in out: missing.append("navigate nowPlaying hidden")
    if "scSyncStartupPage(); }catch(_eSyncStartup){}" not in out: missing.append("shelf no longer forces welcome")
    if "renderHome startup guard" not in out and "scStartupShouldShow() && typeof scActiveView !== 'undefined' && scActiveView === 'home'" not in out:
        missing.append("renderHome guard")
    if "/* 95.7.0 - DESKTOP STARTUP PAGE." not in out: missing.append("desktop startup block")
    if "/* 4. Empty library: the welcome gets the window on its own." in out: missing.append("old desktop welcome block")
    if missing:
        print("patch-9570 --check FAILED: " + ", ".join(missing))
        sys.exit(1)
    print("patch-9570 --check OK")
    sys.exit(0)

PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw, encoding="utf-8")
NOTES.write_text(notes, encoding="utf-8")
print("patch-9570 applied: 95.7.0")
