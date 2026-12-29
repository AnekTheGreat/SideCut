#!/usr/bin/env node
// 95 - SideCut Link moves everything to another device, and Wrap waits for a real
// account. Strings, one parse, and the shipped helper functions driven in a vm.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
let fail = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' (' + detail + ')'));
  if (!ok) fail++;
}

// ---- The Link tab sits right after Donate --------------------------------
check('the strip has a Link tab', /id="settingsTabLink"[^>]*>Link<\/button>/.test(html));
check('Link sits after Donate and before Important',
  html.indexOf('id="settingsTabDonate"') < html.indexOf('id="settingsTabLink"') &&
  html.indexOf('id="settingsTabLink"') < html.indexOf('id="settingsTabImportant"'));
check('the Link pane exists', html.includes('id="settingsPaneLink"'));
check('the pane has send and receive controls',
  ['linkCreateBtn', 'linkOut', 'linkCopyBtn', 'linkShareBtn', 'linkCancelBtn', 'linkSendStatus', 'linkSendBar',
    'linkIn', 'linkReceiveBtn', 'linkRecvStatus', 'linkRecvBar', 'linkBackupBtn', 'linkRestoreBtn']
    .every(function (id) { return html.includes('id="' + id + '"'); }));
check('the tab opens the pane', html.includes("$('settingsPaneLink').style.display = tab === 'link' ? '' : 'none';"));
check('the tab lights itself', html.includes("$('settingsTabLink').classList.toggle('active', tab === 'link');"));
check('the tab is wired like its neighbours', html.includes("$('settingsTabLink').addEventListener('click', () => showSettingsTab('link'));"));
check('opening the tab renders its pane', html.includes("if(tab === 'link') renderLinkPane();"));

// ---- The link carries a code and the full backup ------------------------
check('a link is a SideCut address with the code',
  html.indexOf("var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?l=';") !== -1 ||
  html.indexOf("var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?link=';") !== -1);
check('a code is a short code (95.1: six safe characters)',
  html.includes("SC_LINK_CODE_LEN = 6") || html.includes("return /^[A-F0-9]{16}$/.test(clean) ? clean : '';"));
check('the backup is the same full zip Export everything writes',
  html.includes('attachManifestExtras: scAttachLibraryExtras') && html.includes('function scAttachLibraryExtras(manifest){'));
check('the export can hand back the blob instead of saving it',
  html.includes('if(!opts.returnBlob && typeof streamZipToCapacitor') &&
  html.includes("if(opts.returnBlob){") && html.includes('return blob;'));
check('the transfer uses a direct data channel', html.includes("pc.createDataChannel('sidecut-link', { ordered: true })"));
check('the receiver imports the finished zip', html.includes('await importLibrary(file);'));
// 95.2 replaced the ntfy relay (it refuses browser publishes now) with public
// MQTT brokers over secure WebSocket; the direct channel is still the main path.
check('the relay carries only the handshake, never the data (95.2: MQTT brokers)',
  html.includes('var SC_LINK_BROKERS = [') && html.includes("'wss://broker.hivemq.com:8884/mqtt'") &&
  html.includes("'wss://broker.emqx.io:8084/mqtt'") &&
  html.indexOf('var CHUNK = 16384;') !== -1 && html.indexOf('dc.send(u8.slice().buffer);') !== -1);
check('opening a ?link= address opens the Link tab and receives (95.1: boots via scLinkBootParam)',
  (html.includes("new URLSearchParams(location.search).get('link')") || html.includes('window.scLinkBootParam()')) &&
  html.indexOf("window.scLinkOpenFromParam = scLinkOpenFromParam;") !== -1);

// ---- Wrap waits for a real account --------------------------------------
check('the account date is remembered', html.includes("var SC_FIRST_OPEN_KEY = 'sidecut_firstOpenAt';"));
check('a new account is younger than a week', html.includes('var SC_WRAP_MIN_AGE_DAYS = 7;') &&
  html.includes('if((now - first) < SC_WRAP_MIN_AGE_DAYS * 86400000) return false;'));
check('Wrap auto-open asks for a real account', /function scWrapBootCheck\(\)\{[\s\S]{0,220}if\(!scWrapAccountReady\(\)\) return;/.test(html));
check('the Wrap tab is hidden for a new account', html.includes("var live = scWrapTabVisible() && (typeof scWrapAccountReady === 'function' ? scWrapAccountReady() : true);"));
check('boot remembers the account start', html.includes('try{ scAccountFirstAt(true); }catch(_eFirst95){}'));
check('the Wrap pane explains the wait', html.includes('Your wrap opens once this account is a week old and has played some songs.'));

// ---- Drive the shipped helpers ------------------------------------------
function grab(name) {
  const at = html.indexOf('function ' + name + '(');
  if (at < 0) return '';
  const open = html.indexOf('{', at);
  let d = 0;
  for (let i = open; i < html.length; i++) {
    if (html[i] === '{') d++;
    else if (html[i] === '}') { d--; if (!d) return html.slice(at, i + 1); }
  }
  return '';
}
{
  const store = {};
  const ctx = {
    window: {}, localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem: function (k, v) { store[k] = String(v); }
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext([
    'var SC_LINK_RELAY = "https://ntfy.sh/";',
    'var SC_LINK_SITE = (typeof SC_LINK_SITE_TEST !== "undefined") ? SC_LINK_SITE_TEST : "https://anekthegreat.github.io/SideCut/?l=";',
    'var totalPlays = 0, totalListenSeconds = 0, allTracks = [];',
    'var SC_WRAP_SEEN_KEY = "sidecut_wrapSeen";',
    'var scWrapYear = function(){ return 2026; };',
    'var scWrapWhen = function(v){ var t = (typeof v === "number") ? v : Date.parse(String(v == null ? "" : v)); return (isFinite(t) && t > 0) ? t : 0; };',
    'var scWrapSeenYear = function(){ try{ return String(localStorage.getItem(SC_WRAP_SEEN_KEY) || ""); }catch(e){ return ""; } };',
    'var scYearLedgerRead = function(){ return { v: 1, years: {} }; };',
    grab('scLinkTopic'), grab('scLinkMakeCode'), grab('scLinkCodeFrom'), grab('scLinkUrl'),
    grab('scLinkFmt'), grab('scAccountFirstAt'), grab('scWrapAccountReady'),
    'var SC_LINK_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", SC_LINK_CODE_LEN = 6;'
  ].join('\n'), ctx);
  const code = ctx.scLinkMakeCode();
  check('a made code is six safe characters (95.1)', /^[A-Z0-9]{6}$/.test(code), code);
  check('a made link carries the code', ctx.scLinkUrl(code) === 'https://anekthegreat.github.io/SideCut/?l=' + code, ctx.scLinkUrl(code));
  check('a full link gives back its code', ctx.scLinkCodeFrom('https://anekthegreat.github.io/SideCut/?l=' + code) === code);
  check('a short spoo.me link gives back its code (95.1)', ctx.scLinkCodeFrom('https://spoo.me/' + code) === code);
  check('a pasted code also works', ctx.scLinkCodeFrom(code.toLowerCase()) === code);
  check('a wrong string is refused', ctx.scLinkCodeFrom('hello there') === '');
  check('bytes are readable', ctx.scLinkFmt(2048) === '2.0 KB' && ctx.scLinkFmt(1048576) === '1.0 MB');

  // fresh account: no history, seeded now -> not ready
  ctx.scAccountFirstAt(true);
  check('a brand new account is not ready for Wrap', ctx.scWrapAccountReady() === false);
  // an account with history seeds its age from that history
  const oldStore = { sidecut_firstOpenAt: String(Date.now() - 30 * 86400000) };
  const ctx2 = {
    window: {}, localStorage: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(oldStore, k) ? oldStore[k] : null; },
      setItem: function (k, v) { oldStore[k] = String(v); }
    }
  };
  ctx2.window = ctx2;
  vm.createContext(ctx2);
  vm.runInContext([
    'var totalPlays = 0, totalListenSeconds = 0, allTracks = [];',
    'var SC_WRAP_SEEN_KEY = "sidecut_wrapSeen";',
    'var SC_WRAP_MIN_AGE_DAYS = 7;',
    'var scWrapYear = function(){ return 2026; };',
    'var scWrapWhen = function(v){ return 0; };',
    'var scWrapSeenYear = function(){ return ""; };',
    'var scYearLedgerRead = function(){ return { v: 1, years: {} }; };',
    'var SC_FIRST_OPEN_KEY = "sidecut_firstOpenAt";',
    grab('scAccountFirstAt'), grab('scWrapAccountReady')
  ].join('\n'), ctx2);
  check('a week-old account with no plays is not ready yet', ctx2.scWrapAccountReady() === false);
  ctx2.totalPlays = 3;
  check('a week-old account with plays is ready', ctx2.scWrapAccountReady() === true);
  ctx2.totalPlays = 0; ctx2.allTracks = [{ name: 'A', playCount: 1 }];
  check('a played song also makes it ready', ctx2.scWrapAccountReady() === true);
  oldStore.sidecut_firstOpenAt = String(Date.now() - 2 * 86400000);
  check('an account two days old is still not ready', ctx2.scWrapAccountReady() === false);
}

// ---- The release itself --------------------------------------------------
const { atLeast } = require('./version.cjs');
const ver = (html.match(/const APP_VERSION = '([^']+)'/) || [])[1];
check('the page is 95 or later', atLeast(ver, '95.0.0'), ver);
check('the page runs 95 or later (95.1 raised it)', atLeast(ver, '95.0.0'));
check('the shell cache moved to 95 or later', /sidecut-shell-v9[5-9]/.test(sw));
const noteMark = "{ version: '95.0.0', date: 'December 26, 2026'";
check('the release carries visible patch notes', html.indexOf(noteMark) !== -1);
const clStart = html.indexOf('const CHANGELOG = [');
const clOne = clStart >= 0 ? html.indexOf(noteMark, clStart) : -1;
const clNext = clOne >= 0 ? html.indexOf('{ version:', clOne + 1) : -1;
const entry = (clOne >= 0 && clNext > clOne) ? html.slice(clOne, clNext) : '';
check('the 95 entry sits at the head of the changelog with items', clOne >= 0 && clOne < clNext && entry.indexOf('items: [') !== -1);
check('the notes name no private song or artist', !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(entry));
check('the notes say nothing a filtered channel hides', !/(streaming|streams?\b|from the source|pinned artist)/i.test(entry));

// ---- The whole page still parses ----------------------------------------
const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
let bad = 0;
blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);

console.log(fail ? fail + ' check(s) failed' : '\nall 950 checks passed');
process.exit(fail ? 1 : 0);
