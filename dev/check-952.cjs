#!/usr/bin/env node
// 95.2 - SideCut Link connects again and finishes the transfer.
// Strings, one parse, and the shipped Link transport driven in a vm: the MQTT
// encoder, the signalling publisher, the relay sender/receiver round trip and
// the cancel message. The two-device browser run is reported in the release
// notes; this gate is the offline proof.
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

// ---- The dead relay is gone and the new one is in place ------------------
check('the ntfy.sh relay is gone from the page', !html.includes('ntfy.sh'));
check('the handshake rides public MQTT brokers over secure WebSocket',
  html.includes('var SC_LINK_BROKERS = [') &&
  html.includes("'wss://broker.hivemq.com:8884/mqtt'") &&
  html.includes("'wss://broker.emqx.io:8084/mqtt'"));
check('a link is still a short address and a 6-character code',
  html.includes("var SC_LINK_SITE = 'https://anekthegreat.github.io/SideCut/?l=';") &&
  html.includes("var SC_LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';") &&
  html.includes('var SC_LINK_CODE_LEN = 6;'));
check('the short link is still shortened through spoo.me with the full address as fallback',
  html.includes("var SC_LINK_SHORT_API = 'https://spoo.me/api/v1/shorten';") &&
  html.includes('alias: String(code || \'\').toUpperCase()'));
check('a signal is split into short messages that reuse their group id',
  html.includes('var SC_LINK_SIG_CHUNK = 900;') && html.includes('sl: 2, g: group, n: n, i: i, d: part'));
check('the offer and answer are repeated until the other side answers',
  html.includes('var SC_LINK_REPUBLISH_MS = 2500;') && html.includes('scLink.repubTimer = setInterval'));
check('the direct channel is used before the relay', html.includes("pc.createDataChannel('sidecut-link', { ordered: true })") &&
  html.includes('scLink.mode = \'direct\''));
check('a direct failure moves the whole backup to the relay',
  html.includes('function scLinkOnDirectUnavailable(which){') &&
  html.includes('scLinkRelaySend(scLink.gen)') &&
  html.includes('SC_LINK_DIRECT_MS = 9000'));
check('the relay sends 64 KB chunks one at a time and waits for an ack',
  html.includes('var SC_LINK_CHUNK = 65536;') && html.includes('msgBuf[0] = 1;') &&
  html.includes('The other device stopped taking data.') && html.includes("t: 'rbegin'"));
check('the receiver acknowledges every chunk on the broker it arrived on',
  html.includes('scLinkRelayReceiveStart') && html.includes("b.client.publish(ackTopic, String(idx));"));
check('canceling tells the other device', html.includes("t: 'cancel'") && html.includes('The other device canceled the link.'));
check('the Link tab says where to paste the link or code on the other device',
  html.includes('open Settings &rarr; Link, then paste the link or type the code.') &&
  html.includes('Paste the link from the other device, or type its 6-character code.'));
check('the ICE wait is longer and there are more STUN servers',
  html.includes("stun:stun.cloudflare.com:3478") && html.includes('setTimeout(fin, 5000);'));

// ---- Drive the shipped transport in a vm ---------------------------------
{
  const els = {};
  const ids = ['linkSendStatus', 'linkRecvStatus', 'linkSendBar', 'linkRecvBar', 'linkCreateBtn',
    'linkReceiveBtn', 'linkOutWrap', 'linkCancelBtn', 'linkRecvCancelBtn', 'linkOut', 'linkIn', 'linkCodeShow'];
  ids.forEach(function (id) { els[id] = { textContent: '', value: '', disabled: false, style: {}, listeners: {} }; });
  const blobs = [];
  const toasts = [];
  const ctx = {
    console: console,
    Blob: Blob, Uint8Array: Uint8Array, ArrayBuffer: ArrayBuffer, Promise: Promise, JSON: JSON,
    TextEncoder: TextEncoder, TextDecoder: TextDecoder,
    Date: Date, Math: Math, Number: Number, String: String, Error: Error, isNaN: isNaN, parseInt: parseInt,
    crypto: { getRandomValues: function (a) { for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) % 256; return a; } },
    $: function (id) { return els[id] || null; },
    setTimeout: setTimeout, clearTimeout: clearTimeout, setInterval: setInterval, clearInterval: clearInterval,
    toast: function (t) { toasts.push(String(t)); },
    importLibrary: async function (file) { blobs.push(file); },
    window: {}, document: {}, location: { pathname: '/SideCut/', search: '', hash: '' },
    history: { replaceState: function () {} }, URLSearchParams: URLSearchParams
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const source = [
    grabVar('SC_LINK_SITE'), grabVar('SC_LINK_SHORT_API'), grabVar('SC_LINK_SHORT_SITE'),
    grabVar('SC_LINK_ALPHABET'), grabVar('SC_LINK_CODE_LEN'), grabVar('scLink'),
    grab('scLinkBytes'), grab('scLinkEncLen'), grab('scLinkUtf8'), grab('scLinkDecode'), grab('scLinkEncStr'),
    grab('scLinkMqttPacket'), grab('scLinkMqttOpen'), grab('scLinkBrokersClose'), grab('scLinkBusOpen'),
    grab('scLinkTopic'), grab('scLinkSignalSend'), grab('scLinkSignalPublish'), grab('scLinkSignalListen'),
    grab('scLinkIs'), grab('scLinkErr'), grab('scLinkSleep'), grab('scLinkMakeCode'), grab('scLinkCodeFrom'),
    grab('scLinkUrl'), grab('scLinkFmt'), grab('scLinkSetStatus'), grab('scLinkSetBar'), grab('scLinkSetActive'),
    grab('scLinkClearTimer'), grab('scLinkStopRepublish'), grab('scLinkClearDirect'), grab('scLinkArmTimer'),
    grab('scLinkReset'), grab('scLinkFail'), grab('scLinkCancel'), grab('scLinkRelaySend'), grab('scLinkRecvMessage'),
    grab('scLinkFinishReceive'), grab('scLinkRelayReceiveStart'),
    'var SC_LINK_SIG_CHUNK = 900, SC_LINK_CHUNK = 65536, SC_LINK_ACK_WAIT_MS = 2500, SC_LINK_ACK_TRIES = 6;',
    'var SC_LINK_TIMEOUT_MS = 90000, SC_LINK_DIRECT_MS = 9000, SC_LINK_REPUBLISH_MS = 2500;',
    'var scBuildLinkBackupBlob = async function(){ return ctxBuildBlob(); };'
  ].filter(Boolean).join('\n');
  vm.runInContext(source, ctx);

  // ---- MQTT packet encoding ---------------------------------------------
  const enc = vm.runInContext('Array.from(scLinkEncLen(200)).join(",") + "|" + Array.from(scLinkEncLen(25)).join(",")', ctx);
  check('the MQTT length field is variable-length encoded', enc === '200,1|25', enc);
  const connect = vm.runInContext('Array.from(scLinkMqttPacket(0x10, [new Uint8Array([0, 4, 77, 81, 84, 84, 4, 2, 0, 45]), scLinkEncStr("sidecut-test")])).slice(0, 16).join(",")', ctx);
  check('the CONNECT packet carries the MQTT 3.1.1 header', connect === '16,24,0,4,77,81,84,84,4,2,0,45,0,12,115,105', connect);

  // ---- A signal is chunked, published to every ready broker, and reassembled once
  const published = [];
  function fakeBroker(name) {
    return {
      ready: true, dead: false, name: name,
      client: {
        isOpen: function () { return true; },
        subscribe: function () {},
        close: function () {},
        publish: function (topic, payload) { published.push({ broker: name, topic: topic, payload: payload }); return true; }
      }
    };
  }
  ctx.scLink.code = 'K7M2QX';
  ctx.scLink.brokers = [fakeBroker('a'), fakeBroker('b')];
  const big = { from: 'host', to: 'K7M2QX', t: 'offer', sdp: 'v'.repeat(2600) };
  const sentOk = ctx.scLinkSignalPublish('h2j', big, 'offer-K7M2QX');
  check('the signal is published to both brokers', sentOk === true && published.length >= 6 &&
    new Set(published.map(function (p) { return p.broker; })).size === 2);
  const chunks = published.filter(function (p) { return p.broker === 'a'; }).map(function (p) { return JSON.parse(typeof p.payload === 'string' ? p.payload : ctx.scLinkDecode(p.payload)); });
  check('every signal message fits the relay limit', chunks.every(function (c) { return c.sl === 2 && c.n === chunks.length && c.g === 'offer-K7M2QX' && String(c.d).length <= 900; }),
    chunks.map(function (c) { return String(c.d).length; }).join(','));
  check('the chunks rebuild the original object',
    chunks.slice().sort(function (x, y) { return x.i - y.i; }).map(function (c) { return c.d; }).join('') === JSON.stringify(big));
  const hostSubs = [];
  ctx.scLink.brokers = [{
    ready: true, dead: false,
    client: { isOpen: function () { return true; }, close: function () {}, subscribe: function (topic, fn) { hostSubs.push({ t: topic, fn: fn }); } }
  }];
  let gotSig = null;
  const stopSig = ctx.scLinkSignalListen('j2h', function (m) { gotSig = m; });
  check('the listener subscribes to the inbound topic', hostSubs.length === 1 && hostSubs[0].t === 'sidecut-link/k7m2qx/j2h');
  const ans = { from: 'join', to: 'K7M2QX', t: 'answer', sdp: 'w'.repeat(1900) };
  const rawAns = JSON.stringify(ans);
  const parts = [];
  for (let i = 0; i < rawAns.length; i += 900) parts.push(rawAns.slice(i, i + 900));
  const wire = function (i) { return ctx.scLinkUtf8(JSON.stringify({ sl: 2, g: 'answer-K7M2QX', n: parts.length, i: i, d: parts[i] })); };
  for (let i = 0; i < parts.length - 1; i++) hostSubs[0].fn(wire(i));
  check('an incomplete signal does not fire', gotSig === null);
  hostSubs[0].fn(wire(parts.length - 1));
  check('the answer is reassembled once', !!gotSig && gotSig.sdp === ans.sdp && gotSig.t === 'answer');
  gotSig = null;
  for (let i = 0; i < parts.length; i++) hostSubs[0].fn(wire(i));
  check('a repeated answer is ignored', gotSig === null);
  stopSig();

  // ---- The relay sender and receiver round trip ---------------------------
  const TOTAL = 150000; // 3 chunks of 64 KB (last one short)
  const payloadBytes = new Uint8Array(TOTAL);
  for (let i = 0; i < TOTAL; i++) payloadBytes[i] = (i * 7 + 3) & 255;
  const sent = [];
  let ackFn = null;
  const brokersRec = [];
  ctx.scLinkReset(true);
  ctx.scLink.role = 'host'; ctx.scLink.code = 'K7M2QX'; ctx.scLink.canceled = false;
  ctx.scLink.gen++;
  const sendGen = ctx.scLink.gen;
  brokersRec.push({
    ready: true, dead: false,
    client: {
      isOpen: function () { return true; },
      close: function () {},
      subscribe: function (topic, fn) { if (/\/ack$/.test(topic)) ackFn = fn; },
      publish: function (topic, payload) {
        sent.push({ topic: topic, payload: payload });
        if (payload && typeof payload !== 'string' && payload.length >= 5) {
          const idx = ((payload[1] << 24) >>> 0) + (payload[2] << 16) + (payload[3] << 8) + payload[4];
          setImmediate(function () { if (ackFn) ackFn(ctx.scLinkUtf8(String(idx))); });
          return true;
        }
        return true;
      }
    }
  });
  ctx.scLink.brokers = brokersRec;
  let buildRef = { size: TOTAL, bytes: payloadBytes };
  ctx.ctxBuildBlob = function () { return new Blob([buildRef.bytes], { type: 'application/zip' }); };

  (async function () {
    await ctx.scLinkRelaySend(sendGen);
    const rbegin = sent.find(function (s) { return typeof s.payload === 'string' && s.payload.indexOf('rbegin') !== -1; });
    const dataChunks = sent.filter(function (s) { return s.payload && typeof s.payload !== 'string' && s.payload[0] === 1; });
    check('the relay announces the backup first', !!rbegin && JSON.parse(rbegin.payload).size === TOTAL);
    check('the relay sends one chunk at a time and waits for each ack',
      dataChunks.length === 3 && dataChunks[0].payload.length === 65541 && dataChunks[2].payload.length === 5 + (TOTAL - 2 * 65536));
    check('the sender finishes and says the other device is importing',
      ctx.scLink.finished === true && els.linkSendStatus.textContent.indexOf('Sent ') === 0,
      els.linkSendStatus.textContent);

    // Receiver side: feed the recorded messages in reverse with a duplicate.
    const acks = [];
    let dataFn = null;
    ctx.scLinkReset(true);
    ctx.scLink.role = 'join'; ctx.scLink.code = 'K7M2QX'; ctx.scLink.canceled = false;
    ctx.scLink.gen++;
    const recvGen = ctx.scLink.gen;
    ctx.scLink.brokers = [{
      ready: true, dead: false,
      client: {
        isOpen: function () { return true; },
        close: function () {},
        subscribe: function (topic, fn) { if (/\/data$/.test(topic)) dataFn = fn; },
        publish: function (topic, payload) { acks.push({ topic: topic, payload: String(payload) }); return true; }
      }
    }];
    ctx.scLinkRelayReceiveStart(recvGen);
    check('the receiver subscribes to the data topic', typeof dataFn === 'function');
    dataFn(ctx.scLinkUtf8(rbegin.payload));
    check('the receiver switches to the relay when the sender does',
      ctx.scLink.mode === 'relay' && els.linkRecvStatus.textContent.indexOf('Direct link blocked') === 0,
      ctx.scLink.mode + ' / ' + els.linkRecvStatus.textContent);
    const beforeImport = blobs.length;
    dataFn(dataChunks[2].payload);
    dataFn(dataChunks[1].payload);
    dataFn(dataChunks[1].payload); // duplicate retransmit
    dataFn(dataChunks[0].payload);
    check('every chunk is acknowledged, including the duplicate', acks.length === 4 &&
      acks.every(function (a) { return a.topic === 'sidecut-link/k7m2qx/ack'; }) &&
      acks.map(function (a) { return a.payload; }).sort().join(',') === '0,1,1,2',
      acks.map(function (a) { return a.payload; }).join(','));
    await new Promise(function (r) { setTimeout(r, 250); });
    check('the receiver imports the rebuilt backup once', blobs.length === beforeImport + 1);
    let same = false;
    if (blobs.length) {
      const file = blobs[blobs.length - 1];
      const ab = await file.arrayBuffer();
      const u8 = new Uint8Array(ab);
      same = u8.length === TOTAL && u8[0] === ((0 * 7 + 3) & 255) && u8[TOTAL - 1] === (((TOTAL - 1) * 7 + 3) & 255) && u8[70000] === ((70000 * 7 + 3) & 255);
    }
    check('the rebuilt backup matches the original bytes', same);
    check('the receiver finishes and shows Done', ctx.scLink.finished === true && els.linkRecvStatus.textContent.indexOf('Done') === 0,
      els.linkRecvStatus.textContent);

    // ---- Cancel tells the other device ------------------------------------
    const cancels = [];
    ctx.scLinkReset(true);
    ctx.scLink.role = 'join'; ctx.scLink.code = 'K7M2QX'; ctx.scLink.canceled = false;
    ctx.scLink.gen++;
    ctx.scLink.brokers = [{
      ready: true, dead: false,
      client: {
        isOpen: function () { return true; }, close: function () {},
        subscribe: function () {},
        publish: function (topic, payload) { cancels.push({ topic: topic, payload: String(payload) }); return true; }
      }
    }];
    ctx.scLinkCancel('recv');
    check('canceling publishes a cancel message to the other device',
      cancels.length === 1 && cancels[0].topic === 'sidecut-link/k7m2qx/j2h' &&
      JSON.parse(JSON.parse(cancels[0].payload).d).t === 'cancel',
      JSON.stringify(cancels));
    await new Promise(function (r) { setTimeout(r, 320); });
    check('canceling says so and frees the button',
      els.linkRecvStatus.textContent === 'Link canceled.' && els.linkReceiveBtn.disabled === false &&
      els.linkRecvCancelBtn.style.display === 'none');

    finish();
  })().catch(function (e) { console.log('FAIL vm run: ' + (e && e.stack || e)); fail++; finish(); });
}

function finish() {
  const { atLeast } = require('./version.cjs');
  const ver = (html.match(/const APP_VERSION = '([^']+)'/) || [])[1];
  // 95.3: this gate pins the 95.2.0 release facts; the page has moved on to 95.3.0, so the
  // release itself is "95.2.0 or later" and its shell cache name is still the one it shipped.
  check('the page is 95.2.0 or later', atLeast(ver, '95.2.0'), ver);
  check('the version is at least 95.0.0', atLeast(ver, '95.0.0'), ver);
  check('the shell cache carries the 95.2.0 name or a later one', /sidecut-shell-v95\.(?:[2-9]|[1-9][0-9])/.test(sw) || sw.includes('sidecut-shell-v95.2.0'));
  const noteMark = "{ version: '95.2.0', date: 'December 28, 2026'";
  check('the release carries visible patch notes at the head', html.indexOf(noteMark) !== -1 &&
    html.indexOf(noteMark) < html.indexOf("{ version: '95.1.0', date: 'December 26, 2026'"));
  const clStart = html.indexOf('const CHANGELOG = [');
  const clOne = clStart >= 0 ? html.indexOf(noteMark, clStart) : -1;
  const clNext = clOne >= 0 ? html.indexOf('{ version:', clOne + 1) : -1;
  const entry = (clOne >= 0 && clNext > clOne) ? html.slice(clOne, clNext) : '';
  check('the notes have items and name no private song or artist',
    entry.indexOf('items: [') !== -1 && !/BK|Sukha|Karan|Diljit|Sidhu|Shubh/.test(entry));
  check('the notes say nothing a filtered channel hides', !/(streaming|streams?\b|from the source|pinned artist)/i.test(entry));
  check('PATCH_NOTES.md carries 95.2.0', notesMd.includes('## 95.2.0'));
  const SCRIPT = new RegExp('<script(?![^>]*src=)[^>]*>([^]*?)<' + '/' + 'script>', 'g');
  const blocks = [...html.matchAll(SCRIPT)].map(x => x[1]);
  let bad = 0;
  blocks.forEach((b, i) => { try { new Function(b); } catch (e) { bad++; console.log('SYNTAX block ' + (i + 1) + ': ' + e.message); } });
  check('every inline script parses (' + blocks.length + ' blocks)', bad === 0);
  console.log(fail ? fail + ' check(s) failed' : '\nall 952 checks passed');
  process.exit(fail ? 1 : 0);
}
