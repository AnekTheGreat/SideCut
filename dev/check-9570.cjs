#!/usr/bin/env node
// 95.7.0 gate - one designated startup home page, then the real Home.
//
//   node dev/check-9570.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notesMd = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name) {
  const key = 'function ' + name + '(';
  const start = page.indexOf(key);
  if (start < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + name);
}

console.log('1. Release facts and parse');
{
  const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  ok('the page runs 95.7.0', ver === '95.7.0', ver);
  ok('the shell cache moved to 95.7.0', sw.includes('sidecut-shell-v95.7.0'));
  const a = page.indexOf("version: '95.7.0'"), b = page.indexOf("version: '95.6.1'");
  ok('the changelog head is 95.7.0 above 95.6.1', a > 0 && b > a);
  ok('PATCH_NOTES.md carries 95.7.0', notesMd.includes('## 95.7.0'));
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
  let m, scripts = 0, bad = 0;
  while ((m = re.exec(page))) {
    scripts++;
    try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
  }
  ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  ok('the OTA publishers carry 95.7.0',
    JSON.parse(fs.readFileSync(path.join(ROOT, 'ota/updates.json'), 'utf8')).version === '95.7.0' &&
    JSON.parse(fs.readFileSync(path.join(ROOT, 'ota-play/updates.json'), 'utf8')).version === '95.7.0');
  ok('the OTA notes name the startup page', /startup page/i.test(JSON.parse(fs.readFileSync(path.join(ROOT, 'ota/updates.json'), 'utf8')).notes.join(' ')));
}

console.log('\n2. One startup page, then the real Home');
{
  ok('the startup page is one markup block with the three actions',
    page.includes('<div id="emptyState" role="region" aria-label="Welcome to SideCut">') &&
    page.includes('id="addFolderBtnBig"') && page.includes('id="addBtnBig"') && page.includes('id="importLibBtnBig"'));
  ok('the old "Add some music to get started" heading is gone', !page.includes('<h2>Add some music to get started</h2>'));
  ok('the old long "What you can do here" list is gone', !page.includes('What you can do here'));
  ok('the startup page is hidden until navigate() shows it', /#emptyState\{\s*display:none;/.test(page));
  ok('the startup page carries its own phone and desktop layout',
    page.includes('.sc-start{ width:100%; max-width:440px') &&
    page.includes('/* 95.7.0 - DESKTOP STARTUP PAGE.'));
  ok('the old desktop welcome blocks are removed',
    !page.includes('/* 4. Empty library: the welcome gets the window on its own.') &&
    !page.includes('/* 7. EMPTY LIBRARY: a wide two-column welcome in the middle of the main area. */'));
  ok('Library has its own small empty card, not a copy of the welcome',
    page.includes('<div id="libraryEmpty">') && page.includes('#library.sc-lib-empty #libraryEmpty{ display:flex; }'));
  ok('the empty Library hides its search, tabs and list',
    page.includes('#library.sc-lib-empty:not(.scShelfOn) > div:nth-child(1)') &&
    page.includes('#library.sc-lib-empty:not(.scShelfOn) #listPane{ display:none !important; }'));
  const nav = page.slice(page.indexOf('  function navigate(view){'), page.indexOf("  $('homeBtn').addEventListener"));
  ok('navigate() turns Home into the startup page when the library is empty',
    nav.includes('var _startupNow = scStartupShouldShow();') &&
    nav.includes("$('homeView').classList.toggle('active', isHome && !_startupNow);"));
  ok('the empty player bar stays off the startup page',
    nav.includes("$('nowPlaying').style.display = (isHome && _startupNow) ? 'none' : 'flex';"));
  ok('navigate() no longer shows the welcome on Library',
    !nav.includes("$('emptyState').style.display = (allTracks.length || !scLibraryReadOk) ? 'none' : 'flex';"));
  ok('the shelf no longer forces the welcome over Home',
    grab('scShelfPage').includes('scSyncStartupPage()') &&
    !/es\.style\.display = on \? 'none'\s*\n?\s*: \(\(\(typeof allTracks/.test(grab('scShelfPage')));
  ok('renderHome() defers to the startup page while the library is empty',
    grab('renderHome').includes('scStartupShouldShow() && typeof scActiveView !== \'undefined\' && scActiveView === \'home\''));
}

console.log('\n3. Drive the shipped startup switch');
{
  function mk(id) {
    return {
      id, style: {}, attrs: {}, parent: null,
      classList: { set: new Set(), add(c){ this.set.add(c); }, remove(c){ this.set.delete(c); },
        toggle(c, on){ if (on === undefined) { if (this.set.has(c)) this.set.delete(c); else this.set.add(c); } else if (on) this.set.add(c); else this.set.delete(c); },
        contains(c){ return this.set.has(c); } },
      setAttribute(k, v){ this.attrs[k] = v; }
    };
  }
  function world() {
    const els = {};
    ['emptyState', 'homeView', 'nowPlaying', 'library'].forEach(id => { els[id] = mk(id); });
    els.homeView.classList.add('active');
    const ctx = {
      window: {}, document: {
        documentElement: { classList: mk('html').classList },
        getElementById: (id) => els[id] || null
      },
      allTracks: [], scLibraryReadOk: true, scActiveView: 'home'
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const src = [
      grab('scStartupShouldShow'), grab('scSyncStartupPage'), grab('scSyncEmptyViews')
    ].join('\n');
    vm.runInContext(src + '\n;this.__sync = scSyncEmptyViews; this.__start = scSyncStartupPage;', ctx);
    return { ctx, els };
  }

  // Empty library, Home: one startup page, no bubble wall, no empty player bar.
  {
    const w = world();
    w.ctx.__sync();
    ok('empty Home shows the startup page', w.els.emptyState.style.display === 'flex');
    ok('empty Home hides the bubble wall', !w.els.homeView.classList.contains('active'));
    ok('empty Home hides the empty player bar', w.els.nowPlaying.style.display === 'none');
    ok('the html carries the startup marker', w.ctx.document.documentElement.classList.contains('sc-startup'));
  }
  // Empty library, Library: startup page hidden, small empty card shown.
  {
    const w = world();
    w.els.homeView.classList.remove('active');
    w.ctx.scActiveView = 'library';
    w.ctx.__sync();
    ok('empty Library hides the startup page', w.els.emptyState.style.display === 'none');
    ok('empty Library shows its own empty card class', w.els.library.classList.contains('sc-lib-empty'));
    ok('empty Library leaves the bubble wall off', !w.els.homeView.classList.contains('active'));
  }
  // One song lands: Home becomes the real bubble wall, page hidden, bar back.
  {
    const w = world();
    w.ctx.allTracks.push({ id: 't1' });
    w.ctx.__sync();
    ok('a song moves Home to the real Home', w.els.emptyState.style.display === 'none' && w.els.homeView.classList.contains('active'));
    ok('a song brings the player bar back', w.els.nowPlaying.style.display === 'flex');
    ok('the startup marker is cleared', !w.ctx.document.documentElement.classList.contains('sc-startup'));
  }
  // Failed library read, empty: never show the welcome.
  {
    const w = world();
    w.ctx.scLibraryReadOk = false;
    w.ctx.__sync();
    ok('a failed library read never shows the startup page', w.els.emptyState.style.display === 'none' && w.els.homeView.classList.contains('active'));
  }
  // Leaving Home to Discover while empty: startup page hidden, Library card off.
  {
    const w = world();
    w.ctx.scActiveView = 'discover';
    w.ctx.__sync();
    ok('another view hides the startup page', w.els.emptyState.style.display === 'none');
    ok('another view leaves the Library empty card off', !w.els.library.classList.contains('sc-lib-empty'));
  }
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
