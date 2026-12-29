#!/usr/bin/env node
// 95.1 - SideCut Link connects again, gets much shorter, and fits a phone.
// Strings, one parse, and the shipped Link functions driven in a vm.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const notesMd = fs.readFileSync(path.join(__dirname, '..', 'PATCH_NOTES.md'), 'utf8');
let fail = 0;
function check(name, ok, detail) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || detail === undefined ? '' : ' (' + detail + ')'));
  if (!ok) fail++;
}
function grab(name) {
  const at0 = html.indexOf('function ' + name + '(');
  if (at0 < 0) return '';
  const at = html.slice(at0 - 6, at0) === 'async ' ? at0 - 6 : at0;
  const open = html.indexOf('{', at);
  let d = 0;
  for (let i = open; i < html.length; i++) {
    if (html[i] === '{') d++;
    else if (html[i] === '}') { d--; if (!d) return html.slice(at, i + 1); }
  }
  return '';
}
function grabVar(name) {
  const m = html.match(new RegExp('var ' + name + ' = ([\\s\\S]*?);\\n'));
  return m ? 'var ' + name + ' = ' + m[1] + ';' : '';
}

// ---- The pane and its controls ------------------------------------------
check('the Link tab is still after Donate',
  html.indexOf('id="settingsTabDonate"') < html.indexOf('id="settingsTabLink"') &&
  html.indexOf('id="settingsTabLink"') < html.indexOf('id="settingsTabImportant"'));
check('the pane has both cancel buttons', html.includes('id="linkCancelBtn"') && html.includes('id="linkRecvCancelBtn"'));
check('the cancel buttons use the shared row/cancel classes',
  /class="sc-link-btn sc-link-cancel" id="linkCancelBtn"/.test(html) &&
  /class="sc-link-btn sc-link-cancel" id="linkRecvCancelBtn"/.test(html));
check('the receive cancel starts hidden', /id="linkRecvCancelBtn"[^>]*style="display:none;"/.test(html));
check('the send row no longer squeezes three buttons with width:100%',
  !/id="linkCopyBtn"[^>]*flex:1/.test(html) && html.includes('.sc-link-row > .sc-link-btn{ flex:1 1 0; min-width:0; width:auto; }'));
check('the buttons are touch sized', html.includes('min-height:44px'));
check('the phone rung keeps the Link controls inside the sheet', html.includes('@media (max-width:380px){\n  .sc-link-card{ padding:12px; }'));
check('the pane shows the code in the send card', html.includes('id="linkCodeShow"'));

// ---- A much shorter link and a 6-character code -------------------------
check('a link is the site with ?l= and a short code', html.includes("var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?l=';"));
check('a code is six characters from the safe alphabet',
  html.includes("var SC_LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';") &&
  html.includes('var SC_LINK_CODE_LEN = 6;'));
check('the link is shortened through spoo.me and falls back to the full address',
  html.includes("var SC_LINK_SHORT_API = 'https://spoo.me/api/v1/shorten';") &&
  html.includes("alias: String(code || '').toUpperCase()") &&
  html.includes("return /^https:\\/\\/spoo\\.me\\/[A-Za-z0-9]+$/.test(su) ? su : '';"));
check('the short link itself gives back the code without a request',
  html.includes('spoo\\.me\\/([A-Za-z0-9]{6})'));

// ---- The hangs are gone -------------------------------------------------
check('the receiver finish is no longer blocked by its own busy flag',
  !/function scLinkFinishReceive\(\)\{[\s\S]{0,200}if\(scLink\.busy\) return;/.test(html) &&
  html.includes('if(scLink.finished || scLink.importing) return;'));
// 95.2 superseded the ntfy long-poll: the handshake is published over public
// MQTT brokers on SC_LINK_BROKERS and repeated until the other side answers.
check('the handshake rides a relay that accepts a browser publish (95.2)',
  html.includes('var SC_LINK_BROKERS = [') && html.includes('scLinkSignalPublish') &&
  html.includes('SC_LINK_REPUBLISH_MS'));
check('the repeat stops once the handshake is done',
  (html.match(/scLinkStopRepublish\(\)/g) || []).length >= 4);
check('both sides have a connection timeout', html.includes('var SC_LINK_TIMEOUT_MS = 90000;') &&
  /scLinkArmTimer\('send', gen/.test(html) && /scLinkArmTimer\('recv', gen/.test(html));
check('sending stops on a closed channel and on a stalled peer',
  html.includes("if(!scLinkIs(gen) || dc.readyState !== 'open') throw new Error('The link closed.');") &&
  html.includes("if(now - lastMove > 45000) throw new Error('The other device stopped taking data.');"));
check('a handshake message fits the relay limit', html.includes('var SC_LINK_SIG_CHUNK = 900;'));
check('the boot param is removed from the address before receiving',
  html.includes("q.delete('l'); q.delete('link');") && html.includes('history.replaceState(null,'));

// ---- Drive the shipped helpers ------------------------------------------
{
  const timers = [];
  const fetchCalls = [];
  let listenResponses = [];
  const els = {};
  const ids = ['linkSendStatus', 'linkRecvStatus', 'linkSendBar', 'linkRecvBar', 'linkCreateBtn',
    'linkReceiveBtn', 'linkOutWrap', 'linkCancelBtn', 'linkRecvCancelBtn', 'linkOut', 'linkIn', 'linkCodeShow'];
  ids.forEach(function (id) { els[id] = { textContent: '', value: '', disabled: false, style: {}, listeners: {} }; });
  let imported = [];
  const ctx = {
    console: console,
    Blob: Blob,
    JSON: JSON,
    crypto: { getRandomValues: function (a) { for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) % 256; return a; } },
    $: function (id) { return els[id] || null; },
    fetch: async function (url, opts) {
      fetchCalls.push({ url: String(url), opts: opts || null });
      if (String(url).indexOf('spoo.me') !== -1) {
        return { ok: true, status: 200, json: async function () { return { short_url: 'https://spoo.me/' + JSON.parse(opts.body).alias }; } };
      }
      const r = listenResponses.shift();
      return { ok: true, text: async function () { return r == null ? '' : r; } };
    },
    setTimeout: function (fn, ms) { timers.push({ fn: fn, ms: ms, cleared: false }); return timers.length; },
    clearTimeout: function (id) { if (timers[id - 1]) timers[id - 1].cleared = true; },
    toast: function () {},
    importLibrary: async function (file) { imported.push(file); },
    window: {}, document: {}, location: { pathname: '/SideCut/', search: '', hash: '' }, history: { replaceState: function () {} },
    URLSearchParams: URLSearchParams
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const source = [
    'var SC_LINK_RELAY = "https://ntfy.sh/";',
    grabVar('SC_LINK_SITE'), grabVar('SC_LINK_SHORT_API'), grabVar('SC_LINK_SHORT_SITE'),
    grabVar('SC_LINK_ALPHABET'), grabVar('SC_LINK_CODE_LEN'), grabVar('SC_LINK_TIMEOUT_MS'), grabVar('scLink'),
    grab('scLinkIs'), grab('scLinkErr'), grab('scLinkSleep'), grab('scLinkTopic'), grab('scLinkMakeCode'),
    grab('scLinkCodeFrom'), grab('scLinkUrl'), grab('scLinkFmt'), grab('scLinkSetStatus'), grab('scLinkSetBar'),
    grab('scLinkSetActive'), grab('scLinkShorten'), grab('scLinkClearTimer'),
    grab('scLinkStopRepublish'), grab('scLinkClearDirect'), grab('scLinkBrokersClose'),
    grab('scLinkReset'), grab('scLinkFail'), grab('scLinkCancel'), grab('scLinkSendPiece'), grab('scLinkRecvMessage'),
    grab('scLinkFinishReceive'), grab('scLinkTopic'), grab('scLinkSignalListen'), grab('scLinkBytes'), grab('scLinkEncStr'),
    grab('scLinkUtf8'), grab('scLinkDecode'),
    'var SC_LINK_SIG_CHUNK = 900;', 'var SC_LINK_CHUNK = 65536;', 'var SC_LINK_DIRECT_MS = 9000;', 'var SC_LINK_REPUBLISH_MS = 2500;'
  ].filter(Boolean).join('\n');
  vm.runInContext(source, ctx);

  const codes = [];
  for (let i = 0; i < 25; i++) codes.push(ctx.scLinkMakeCode());
  check('made codes are 6 characters from the safe alphabet',
    codes.every(function (c) { return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(c); }), codes.join(','));
  const code = 'K7M2QX';
  check('a full ?l= link gives back its code', ctx.scLinkCodeFrom('https://anekthegreat.github.io/SideCut/?l=' + code) === code);
  check('an old ?link= link also gives back its code', ctx.scLinkCodeFrom('https://anekthegreat.github.io/SideCut/?link=' + code) === code);
  check('a short spoo.me link gives back its code', ctx.scLinkCodeFrom('https://spoo.me/' + code) === code);
  check('a short link without the scheme also works', ctx.scLinkCodeFrom('spoo.me/' + code.toLowerCase()) === code);
  check('a typed code works in any case', ctx.scLinkCodeFrom(' k7m2qx ') === code);
  check('a wrong string is refused', ctx.scLinkCodeFrom('hello there') === '' && ctx.scLinkCodeFrom('https://example.com/nope') === '');
  check('the short link is much shorter than the full one',
    ('https://spoo.me/' + code).length <= 23 && ctx.scLinkUrl(code) === 'https://anekthegreat.github.io/SideCut/?l=' + code);

  (async function () {
    const short = await ctx.scLinkShorten(code);
    check('a made link is shortened to spoo.me/<code>', short === 'https://spoo.me/' + code, short);

    // ---- The signal is reassembled once, even when it arrives twice -------
    // 95.2 replaced the ntfy poll with MQTT topics; the reassembly contract is
    // the same, so it is driven against two fake brokers here.
    ctx.TextEncoder = TextEncoder; ctx.TextDecoder = TextDecoder;
    const subs = [];
    ctx.scLink.brokers = [
      { client: { subscribe: function (topic, fn) { subs.push({ topic: topic, fn: fn }); } } },
      { client: { subscribe: function (topic, fn) { subs.push({ topic: topic, fn: fn }); } } }
    ];
    ctx.scLink.code = code;
    const payload = JSON.stringify({ from: 'host', to: code, t: 'offer', sdp: 'a'.repeat(2400) });
    const c1 = payload.slice(0, 900), c2 = payload.slice(900, 1800), c3 = payload.slice(1800);
    const chunk = function (i, d) {
      return Buffer.from(JSON.stringify({ sl: 2, g: 'offer-' + code, n: 3, i: i, d: d }));
    };
    let got = null;
    const stopSig = ctx.scLinkSignalListen('h2j', function (msg) { got = msg; });
    check('the listener subscribes on both brokers', subs.length === 2 && subs[0].topic === 'sidecut-link/' + code.toLowerCase() + '/h2j');
    subs[0].fn(chunk(0, c1)); subs[0].fn(chunk(1, c2));
    check('a half signal does not fire', got === null);
    subs[0].fn(chunk(2, c3));
    check('a three-chunk signal is reassembled once', !!got && got.sdp.length === 2400 && got.t === 'offer');
    got = null;
    subs[1].fn(chunk(0, c1)); subs[1].fn(chunk(1, c2)); subs[1].fn(chunk(2, c3));
    check('the copy from the second broker is ignored', got === null);
    stopSig();
    check('stopping the listener ignores later messages', (function () { got = null; subs[0].fn(chunk(0, c1)); return got === null; })());

    // ---- The receiver finishes instead of deadlocking --------------------
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const vmBytes = vm.runInContext('new Uint8Array([1,2,3,4,5,6,7,8]).buffer', ctx);
    ctx.scLink.gotSize = 0; ctx.scLink.expect = 0;
    ctx.scLinkRecvMessage(JSON.stringify({ t: 'begin', size: 8, name: 'sidecut-library.zip' }));
    ctx.scLinkRecvMessage(vmBytes);
    ctx.scLinkRecvMessage(JSON.stringify({ t: 'done' }));
    await new Promise(function (r) { setImmediate(r); });
    await new Promise(function (r) { setImmediate(r); });
    check('the receiver imports the finished zip once', imported.length === 1);
    check('the receiver shows Done and keeps the import closed',
      ctx.scLink.finished === true && els.linkRecvStatus.textContent.indexOf('Done') === 0,
      els.linkRecvStatus.textContent);
    ctx.scLinkRecvMessage(vmBytes);
    await ctx.scLinkFinishReceive();
    check('a second done cannot import twice', imported.length === 1);

    // ---- Cancel clears the state and leaves the button usable -----------
    ctx.scLinkCancel('recv');
    check('canceling says so and frees the button',
      els.linkRecvStatus.textContent === 'Link canceled.' && els.linkReceiveBtn.disabled === false &&
      els.linkRecvCancelBtn.style.display === 'none');

    // ---- A closed channel cannot spin the send loop ----------------------
    let threw = '';
    try {
      await ctx.scLinkSendPiece({ bufferedAmount: 5 * 1024 * 1024, readyState: 'closed', send: function () {} }, bytes, ctx.scLink.gen + 1);
    } catch (e) { threw = e.message; }
    check('sending on a closed channel fails at once', threw === 'The link closed.', threw);
    let sent = null;
    const gen = ctx.scLink.gen;
    ctx.scLink.gen = gen; ctx.scLink.canceled = false;
    try {
      await ctx.scLinkSendPiece({ bufferedAmount: 0, readyState: 'open', send: function (b) { sent = b; } }, bytes, gen);
    } catch (e) { threw = e.message; }
    check('sending on an open channel sends one copied buffer',
      !!sent && sent.byteLength === 8 && Object.prototype.toString.call(sent) === '[object ArrayBuffer]', threw);

    // ---- Boot param removes itself from the address ----------------------
    const hist = [];
    ctx.location.search = '?l=' + code + '&x=1';
    ctx.history.replaceState = function (a, b, u) { hist.push(u); };
    ctx.scLinkOpenFromParam = function () { hist.push('opened'); };
    ctx.window.scLinkOpenFromParam = ctx.scLinkOpenFromParam;
    vm.runInContext(grab('scLinkBootParam'), ctx);
    const booted = ctx.scLinkBootParam();
    check('opening a ?l= address receives and cleans the address',
      booted === true && hist.indexOf('opened') !== -1 && hist.indexOf('/SideCut/?x=1') !== -1, JSON.stringify(hist));

    finish();
  })().catch(function (e) { console.log('FAIL vm run: ' + (e && e.stack || e)); fail++; finish(); });
}

function finish() {
  const { atLeast } = require('./version.cjs');
  const ver = (html.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  // 95.2 moves the version on; this gate keeps checking its own 95.1 notes.
  check('the page is 95.1.0 or later', atLeast(ver, '95.1.0'), ver);
  check('the version is at least 95.0.0', atLeast(ver, '95.0.0'), ver);
  check('the shell cache moved to 95.1.0 or later', /sidecut-shell-v9[5-9]/.test(sw), (sw.match(/sidecut-shell-v[0-9.]+/) || [])[0]);
  const noteMark = "{ version: '95.1.0', date: 'December 26, 2026'";
  check('the release carries visible patch notes', html.indexOf(noteMark) !== -1 &&
    html.indexOf(noteMark) < html.indexOf("{ version: '95.0.0', date: 'December 26, 2026'"));
  const clStart = html.indexOf('const CHANGELOG = [');
  const clOne = clStart >= 0 ? html.indexOf(noteMark, clStart) : -1;
  const clNext = clOne >= 0 ? html.indexOf('{ version:', clOne + 1) : -1;
  const entry = (clOne >= 0 && clNext > clOne) ? html.slice(clOne, clNext) : '';
  check('the notes have items and name no private song or artist',
    entry.indexOf('items: [') !== -1 && !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(entry));
  check('the notes say nothing a filtered channel hides', !/(streaming|streams?\b|from the source|pinned artist)/i.test(entry));
  check('PATCH_NOTES.md carries 95.1.0', notesMd.includes('## 95.1.0'));
  const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
  const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
  let bad = 0;
  blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
  check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);
  console.log(fail ? fail + ' check(s) failed' : '\nall 951 checks passed');
  process.exit(fail ? 1 : 0);
}
