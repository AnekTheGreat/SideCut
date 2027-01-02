// 95.7.2 gate - import progress, a working Install now, and Playlists default.
//
// The owner's ask: "do another v95.7.2 update where there's a progress bar for
// importing a library for the first time or a progress bar for anything that really
// needs it and the install now button in notifacations isn't working fix that also
// the default subtab should be playlists not albums unless manually set in albums
// or playlists 3 dots menu".
//
// What this gate checks:
//   1. Release facts: page 95.7.2, shell cache 95.7.2, changelog head above 95.7.1,
//      PATCH_NOTES entry, Play-channel-safe wording, every inline script parses,
//      dev/native-updates.js parses.
//   2. Default view: libraryMode / sandboxDefaultView / boot fallback / reset are
//      all Playlists, and the three-dot list menu carries "Open library on Albums /
//      Playlists" which writes sandboxDefaultView (driven in a vm).
//   3. Import progress card: the helpers exist, importLibrary reports progress and
//      hides the card on every early exit and on error; the card is driven in a vm
//      (percent, bar width, label, aria value, clamping, hide).
//   4. Install now: the sheet's Install now passes its force flag in every staged
//      handler, the automatic paths do not, a staged bundle installs straight from
//      the bell even with a paused song and a resume hold (driven through the real
//      dev/native-updates.js), and openUpdateSheet tries that before any network
//      check (driven).
//
//   node dev/check-9572.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notes = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');
const native = fs.readFileSync(path.join(ROOT, 'dev', 'native-updates.js'), 'utf8');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra !== undefined ? '  -> ' + extra : '')); }
}
function grab(name, prefix) {
  const key = (prefix || 'function ') + name + '(';
  const start = page.indexOf(key);
  if (start < 0) throw new Error('missing function ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + key.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}
function between(a, b) {
  const i = page.indexOf(a);
  if (i < 0) throw new Error('missing start ' + a);
  const j = page.indexOf(b, i + a.length);
  if (j < 0) throw new Error('missing end ' + b);
  return page.slice(i, j);
}
function otaBetween(a, b) {
  const i = native.indexOf(a);
  if (i < 0) throw new Error('missing ota start ' + a);
  const j = native.indexOf(b, i + a.length);
  if (j < 0) throw new Error('missing ota end ' + b);
  return native.slice(i, j);
}

(async function main() {

  // =======================================================================
  console.log('1. The release itself');
  {
    const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    ok('the page is on 95.7.2', vPage === '95.7.2', vPage);
    ok('the shell cache is on 95.7.2', sw.includes('sidecut-shell-v95.7.2'), 'sw cache');
    ok('the changelog opens with 95.7.2 dated January 2, 2027',
      page.includes("{ version: '95.7.2', date: 'January 2, 2027'"), 'changelog');
    ok('the 95.7.2 entry sits above 95.7.1',
      page.indexOf("version: '95.7.2'") > 0 &&
      page.indexOf("version: '95.7.2'") < page.indexOf("version: '95.7.1'"), 'order');
    ok('PATCH_NOTES.md has the 95.7.2 entry above 95.7.1',
      notes.indexOf('## 95.7.2') > 0 && notes.indexOf('## 95.7.2') < notes.indexOf('## 95.7.1'), 'notes order');
    const entry = page.slice(page.indexOf("version: '95.7.2'"), page.indexOf("version: '95.7.1'"));
    ok('the entry avoids the words the Play channel filters',
      !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|to mp3|get song\b|spotisaver|spotmate|spotidown|spoticatch|ytmp3|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source|\bdownload)/i.test(entry),
      entry.slice(0, 240));
    const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
    ok('the entry carries the three things it describes', items >= 3, items);
    ok('the entry names import progress, Install now and Playlists',
      /progress/i.test(entry) && /import/i.test(entry) && /install now/i.test(entry) && /playlists/i.test(entry));

    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
    let otaBad = 0;
    try { new Function(native); } catch (e) { otaBad++; console.log('    ' + e.message); }
    ok('dev/native-updates.js parses', otaBad === 0);
  }

  // =======================================================================
  console.log('\n2. The default library view is Playlists, unless set by hand');
  {
    ok('libraryMode starts on playlists', page.includes("let libraryMode = 'playlists'; // 'playlists' | 'albums'"));
    ok('sandboxDefaultView starts on playlists', page.includes("let sandboxDefaultView = 'playlists';"));
    ok('boot falls back to playlists unless the setting says albums',
      page.includes("libraryMode = sandboxDefaultView === 'albums' ? 'albums' : 'playlists';"));
    ok('reset sandbox puts the default view back on playlists',
      page.includes("    sandboxDefaultView = 'playlists';\n    dbPut('meta', { key: 'sandboxDefaultView', value: 'playlists' });"));
    const menu = grab('openListMoreMenu');
    ok('the three-dot menu has the default-view entry',
      menu.includes("defBtn.id = 'libDefaultViewBtn'") &&
      menu.includes('Open library on ${_defName}'));
    ok('that entry writes the same setting the Sandbox row reads',
      menu.includes("sandboxDefaultView = _defView;") &&
      menu.includes("dbPut('meta', { key: 'sandboxDefaultView', value: sandboxDefaultView });"));

    // Drive the inserted block with a fake document and check both views.
    const blockStart = page.indexOf('// 95.7.2 - WHICH VIEW OPENS ON LAUNCH');
    const blockEnd = page.indexOf('\n    }\n', blockStart);
    const block = page.slice(page.indexOf('{', blockStart), blockEnd + 6);
    function runDefault(mode, stored) {
      const appended = [], metas = [], toasts = [];
      const btn = { innerHTML: '', style: {}, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; } };
      const ctx = {
        libraryMode: mode, sandboxDefaultView: stored,
        document: { createElement: () => btn },
        $: () => ({ style: {} }),
        dbPut: (store, row) => metas.push(row),
        toast: (msg) => toasts.push(msg),
        list: { appendChild: (el) => appended.push(el) }
      };
      vm.createContext(ctx);
      vm.runInContext(block, ctx);
      return { appended, metas, toasts, btn, ctx };
    }
    let r = runDefault('albums', 'playlists');
    ok('in Albums the menu offers "Open library on Albums", not ticked yet',
      r.appended.length === 1 && /Open library on Albums/.test(r.btn.innerHTML) && !/Open library on Albums ✓/.test(r.btn.innerHTML), r.btn.innerHTML);
    r.btn.listeners.click();
    ok('tapping it sets the launch view to Albums and stores it',
      r.ctx.sandboxDefaultView === 'albums' && r.metas.length === 1 && r.metas[0].key === 'sandboxDefaultView' && r.metas[0].value === 'albums');
    ok('and says so', /will open on Albums/.test(r.toasts[0] || ''), r.toasts[0]);
    r = runDefault('playlists', 'playlists');
    ok('in Playlists the menu offers "Open library on Playlists ✓" when that is the default',
      r.appended.length === 1 && /Open library on Playlists ✓/.test(r.btn.innerHTML), r.btn.innerHTML);
    r.btn.listeners.click();
    ok('tapping it when already the default keeps playlists and says it already opens there',
      r.ctx.sandboxDefaultView === 'playlists' && /already opens on Playlists/.test(r.toasts[0] || ''), r.toasts[0]);
    r = runDefault('playlists', 'albums');
    r.btn.listeners.click();
    ok('tapping it in Playlists puts the playlists default back',
      r.ctx.sandboxDefaultView === 'playlists' && r.metas[0].value === 'playlists');
  }

  // =======================================================================
  console.log('\n3. Importing a backup shows a progress card');
  {
    const helpers = between('  // 95.7.2 - IMPORT PROGRESS CARD.', '  async function importLibrary(');
    ok('the progress card helpers exist before importLibrary',
      helpers.includes('function scImportProgEnsure(') && helpers.includes('function scImportProg(') &&
      helpers.includes('function scImportProgHide(') && helpers.includes('window.__scImportProg'));
    const imp = grab('importLibrary', 'async function ');
    ok('the import opens the card before work starts',
      /if\(!quiet\) scImportProg\(3, 'Opening the backup…'/.test(imp));
    ok('the three early returns hide the card',
      (imp.match(/scImportProgHide\(\);\n\s*return;/g) || []).length === 3,
      (imp.match(/scImportProgHide\(\);\n\s*return;/g) || []).length);
    ok('the loop counts the songs and reports each one',
      imp.includes('const _impTotal = (manifest.tracks || []).length;') &&
      imp.includes("scImportProg(6 + Math.round(((_impDone - 1) / _impTotal) * 84)") &&
      imp.includes("'Adding \"' + (m.name || 'song') + '\" — ' + _impDone + ' of ' + _impTotal"));
    ok('storage, restore and the finish are reported',
      imp.includes("scImportProg(92, 'Saving '") && imp.includes("scImportProg(96, 'Restoring playlists and settings…')") &&
      imp.includes("scImportProg(100, 'Done — '"));
    ok('the card hides after the finish and on error',
      /setTimeout\(scImportProgHide, 1200\)/.test(imp) &&
      /\}catch\(e\)\{\n      console\.error\(e\);\n      scImportProgHide\(\);/.test(imp));
    {
      const impLines = imp.split('\n');
      let unguarded = 0, calls = 0;
      for (let i = 0; i < impLines.length; i++) {
        if (!/scImportProg\(/.test(impLines[i])) continue;
        calls++;
        let prev = '';
        for (let j = i - 1; j >= 0; j--) { if (impLines[j].trim()) { prev = impLines[j]; break; } }
        if (!/if\(!quiet/.test(impLines[i]) && !/if\(!quiet/.test(prev)) unguarded++;
      }
      ok('every progress call is skipped for quiet (Link) imports',
        calls >= 6 && unguarded === 0, calls + ' calls, ' + unguarded + ' unguarded');
    }

    // Drive the card helpers against a fake DOM card.
    const parts = {
      '[data-imp-bar]': { style: {} },
      '[data-imp-pct]': { textContent: '' },
      '[data-imp-label]': { textContent: '' },
      '[data-imp-title]': { textContent: 'Importing library' }
    };
    const card = {
      id: '', style: {}, innerHTML: '', attrs: {}, parts,
      setAttribute(k, v) { this.attrs[k] = v; },
      querySelector(sel) { return parts[sel] || null; },
      addEventListener() {}
    };
    const ctx = {
      window: {}, Number, Math, String,
      document: {
        body: { contains: () => true, appendChild: () => {} },
        createElement: () => card
      }
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(helpers, ctx);
    ctx.__scImportProg.show(42, 'Adding "Song" — 12 of 340', 'Importing library');
    ok('show sets the bar width, percent, label and aria value',
      card.style.display === 'block' && parts['[data-imp-bar]'].style.width === '42%' &&
      parts['[data-imp-pct]'].textContent === '42%' &&
      parts['[data-imp-label]'].textContent === 'Adding "Song" — 12 of 340' &&
      card.attrs['aria-valuenow'] === '42');
    ctx.__scImportProg.show(150, 'done');
    ok('the percent is clamped at 100', parts['[data-imp-bar]'].style.width === '100%' && parts['[data-imp-pct]'].textContent === '100%');
    ctx.__scImportProg.show(-5, 'start');
    ok('the percent is clamped at 0', parts['[data-imp-bar]'].style.width === '0%' && parts['[data-imp-pct]'].textContent === '0%');
    ctx.__scImportProg.show(10, 'x', 'Importing into "Mix"');
    ok('the title can change for import-into-a-playlist', parts['[data-imp-title]'].textContent === 'Importing into "Mix"');
    ctx.__scImportProg.hide();
    ok('hide takes the card off the screen', card.style.display === 'none');
  }

  // =======================================================================
  console.log('\n4. Install now in the notification works');
  {
    ok('the update sheet passes its force flag in the staged branch',
      native.includes('onNow: function(){ if(applyStagedNow(Updater, nb, true)) hideSheet(); }'));
    ok('and after a download, and in both staged sheets',
      native.includes('applyStagedNow(Updater, nb2, true)') &&
      native.includes('applyStagedNow(Updater, bundle, true)') &&
      (native.match(/if\(applyStagedNow\(U, nb, true\)\) hideSheet\(\);/g) || []).length === 2,
      (native.match(/if\(applyStagedNow\(U, nb, true\)\) hideSheet\(\);/g) || []).length);
    const autoFn = otaBetween('async function autoInstall(', '// 95.6 - A SONG WAITING');
    ok('the automatic boot install stays unforced',
      autoFn.includes('applyStagedNow(Updater, nb);') && !autoFn.includes('applyStagedNow(Updater, nb, true)'));
    const bootFn = otaBetween('function installStagedOnBoot(', '// Confirms the running bundle');
    ok('the automatic launch hand-over stays unforced',
      bootFn.includes('applyStagedNow(Updater, nb)') && !bootFn.includes('applyStagedNow(Updater, nb, true)'));
    ok('the bell installer is exported', native.includes('installStagedNow: installStagedNow'));

    // Drive the real dev/native-updates.js with a fake Capacitor updater, a
    // paused audio element and a resume hold: Install now must still hand over.
    let nextBundle = null;
    const setCalls = [];
    const U = {
      getNextBundle: () => Promise.resolve(nextBundle),
      set: (opt) => { setCalls.push(opt); return Promise.resolve(); },
      cancelDelay: () => Promise.resolve(),
      current: () => Promise.resolve({ id: 'cur', version: '95.7.2' }),
      notifyAppReady: () => Promise.resolve(),
      next: () => Promise.resolve(),
      addListener: () => ({ remove() {} })
    };
    const store = {};
    const ctx = {
      console, Promise, Date, JSON, Math, Number, String, Array, Object, setTimeout: (fn) => { fn(); return 0; },
      APP_VERSION: '95.7.2',
      localStorage: {
        getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: (k) => { delete store[k]; }
      },
      document: {
        querySelectorAll: (sel) => sel === 'audio' ? [{ paused: true, ended: false, src: 'blob:song' }] : [],
        getElementById: () => null,
        createElement: () => ({ style: {}, innerHTML: '', addEventListener() {} }),
        body: { contains: () => true, appendChild() {} },
        addEventListener() {},
        visibilityState: 'visible'
      },
      CustomEvent: function (n, o) { this.type = n; this.detail = o && o.detail; },
      dispatchEvent() {},
      addEventListener() {}
    };
    ctx.window = ctx;
    ctx.window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: { CapacitorUpdater: U }
    };
    ctx.window.toast = () => {};
    ctx.window.__scResumeHoldForUpdate = () => true;
    vm.createContext(ctx);
    vm.runInContext(native, ctx);
    ok('the updater module loads and exposes installStagedNow',
      !!(ctx.window.__SideCutOTA && typeof ctx.window.__SideCutOTA.installStagedNow === 'function'));

    nextBundle = { id: 'b1', version: '95.7.3' };
    let got = await ctx.window.__SideCutOTA.installStagedNow();
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
    ok('a staged update installs straight from the bell with a paused song and a hold',
      got === true && setCalls.length === 1 && setCalls[0].id === 'b1', JSON.stringify({ got, setCalls }));

    nextBundle = null;
    got = await ctx.window.__SideCutOTA.installStagedNow();
    ok('with nothing staged it answers false so the normal check can run', got === false);
    nextBundle = { id: 'b2', version: '95.7.2' };
    got = await ctx.window.__SideCutOTA.installStagedNow();
    ok('a staged bundle that is already running is not installed again', got === false && setCalls.length === 1);
    nextBundle = { id: 'b3', version: '95.7.1' };
    got = await ctx.window.__SideCutOTA.installStagedNow();
    ok('an older staged bundle is never installed', got === false && setCalls.length === 1);

    // Drive openUpdateSheet: staged bundle first, then the normal check.
    const openSrc = grab('openUpdateSheet', 'async function ');
    ok('the bell sheet tries the staged install before any network check',
      openSrc.indexOf('installStagedNow') > 0 &&
      openSrc.indexOf('installStagedNow') < openSrc.indexOf('checkForUpdate({ silent: false })'));
    async function runOpen(stagedResult) {
      const calls = { staged: 0, check: 0, toast: [], reload: 0 };
      const c2 = {
        window: {
          Capacitor: { isNativePlatform: () => true },
          __SideCutOTA: {
            IS_NATIVE: true,
            installStagedNow: async () => { calls.staged++; return stagedResult; },
            checkForUpdate: async () => { calls.check++; return null; }
          }
        },
        toast: (m) => calls.toast.push(m),
        checkBrowserUpdate: async () => 'up-to-date',
        setTimeout: (fn) => { calls.reload++; fn(); }
      };
      vm.createContext(c2);
      vm.runInContext(openSrc, c2);
      await c2.openUpdateSheet();
      return calls;
    }
    let c = await runOpen(true);
    ok('when a bundle is staged the bell installs it and skips the check',
      c.staged === 1 && c.check === 0, JSON.stringify(c));
    c = await runOpen(false);
    ok('when nothing is staged the bell runs the normal update check',
      c.staged === 1 && c.check === 1, JSON.stringify(c));
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(function (e) {
  console.error('check-9572 crashed:', e);
  process.exit(1);
});
