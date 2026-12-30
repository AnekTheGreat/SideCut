#!/usr/bin/env node
// 95.5.0 gate - SideCut Sync: two-way, no account, quiet finish.
//
//   node dev/check-9550.cjs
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
  let start = page.indexOf(key);
  if (start < 0) throw new Error('missing function ' + name);
  if (page.slice(start - 6, start) === 'async ') start -= 6;
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}
function grabVar(name) {
  const m = page.match(new RegExp('var ' + name + ' = ([\\s\\S]*?);\\n'));
  if (!m) throw new Error('missing variable ' + name);
  return 'var ' + name + ' = ' + m[1] + ';';
}
const tick = () => new Promise(r => setTimeout(r, 0));

(async function main() {
  console.log('1. Release facts and parse');
  {
    const { atLeast } = require('./version.cjs');
    const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    ok('the page runs 95.5.0', ver === '95.5.0', ver);
    ok('the version is at least 95.0.0', atLeast(ver, '95.0.0'), ver);
    ok('the shell cache moved to 95.5.0', sw.includes('sidecut-shell-v95.5.0'));
    ok('the changelog head is 95.5.0', page.indexOf("{ version: '95.5.0', date: 'December 30, 2026'") !== -1 &&
      page.indexOf("{ version: '95.5.0'") < page.indexOf("{ version: '95.4.1'"));
    ok('PATCH_NOTES.md carries 95.5.0', notesMd.includes('## 95.5.0'));
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  }

  console.log('\n2. Sync entry point, offer flag, and quiet import');
  {
    ok('the Link send card has a Sync both ways button', page.includes('id="linkSyncBtn"') &&
      page.includes('>Sync both ways</button>') && page.includes("on('linkSyncBtn', 'click'"));
    ok('the button starts scLinkCreate in sync mode', page.includes("scLinkCreate(true)"));
    ok('the sync state fields exist and reset',
      /sync: false, syncStage: '', relayRecvActive: false/.test(page) &&
      /scLink\.sync = false; scLink\.syncStage = ''; scLink\.relayRecvActive = false;/.test(page));
    ok('host offers carry the sync flag and enable the sink',
      page.includes("sync: !!scLink.sync") &&
      /scLink\.useSink = scLink\.sync \? \(\(typeof scLinkOpfsRoot === 'function'\) && !!scLinkOpfsRoot\(\)\) : false;/.test(page));
    ok('joining device adopts sync from the offer before answering',
      /if\(msg\.sync\)\{\s*scLink\.sync = true;\s*scLink\.syncStage = 'join-recv';/.test(page));
    ok('the direct host opens the receive message path in sync mode',
      /if\(scLink\.sync\) scLinkRecvMessage\(e\.data\);/.test(page));
    ok('host direct sync sends first, then waits to receive',
      page.includes('scLinkSyncHostDirect(dc, gen)') &&
      /scLink\.syncStage = 'host-recv';[\s\S]{0,160}Waiting for the other device to sync back/.test(grab('scLinkSyncHostDirect')));
    ok('the join device sends its merged library back after importing',
      /syncSendBack = true;/.test(grab('scLinkFinishReceive')) &&
      /setTimeout\(function\(\)\{ scLinkSyncSendBack\(gen\); \}, 0\);/.test(grab('scLinkFinishReceive')));
    ok('both sync legs use quiet import', page.includes('if(scLink.sync) await importLibrary(file, null, { quiet: true });'));
    ok('quiet import skips the start toast', /var quiet = !!\(opts && opts\.quiet\);[\s\S]{0,220}if\(!quiet\) toast\(targetPlaylist/.test(grab('importLibrary')));
    ok('quiet import skips the Library jump and success toast',
      /if\(!quiet\) navigate\('library'\);/.test(grab('importLibrary')) &&
      /if\(quiet\)\{[\s\S]{0,180}renderHome\(\)/.test(grab('importLibrary')) &&
      /if\(quiet\) throw e;/.test(grab('importLibrary')));
    ok('sync finish functions contain no toast and no ended card',
      !/\btoast\(/.test(grab('scLinkSyncHostDirect')) &&
      !/\btoast\(/.test(grab('scLinkSyncSendBack')) &&
      !/\btoast\(/.test(grab('scLinkFinishSyncQuiet')) &&
      !/\bscLinkEnded\(/.test(grab('scLinkFinishSyncQuiet')));
    ok('sync failures skip the Home result card',
      /var wasSync = !!scLink\.sync;[\s\S]{0,220}if\(!wasSync && typeof scLinkEnded === 'function'\) scLinkEnded\(false, role, msg\);/.test(grab('scLinkFail')));
    ok('sync transfer titles say syncing both devices',
      page.includes("scLink.sync ? 'Syncing both devices' :") &&
      page.includes("scLink.sync ? 'SideCut Link — syncing both devices' :") &&
      page.includes("(active && scLink.sync) ? 'Sync ready' : 'Sync both ways'"));
  }

  console.log('\n3. Quiet sync finish clears state without noise');
  {
    const calls = { toast: [], ended: [], active: [], status: [], bars: [], dropped: [] };
    const ctx = {
      console, Date, Math, Number, String, Promise,
      setTimeout: () => 0, clearTimeout: () => {},
      toast: (...a) => calls.toast.push(a),
      scLinkEnded: (...a) => calls.ended.push(a),
      scLinkSetActive: (...a) => calls.active.push(a),
      scLinkSetStatus: (...a) => calls.status.push(a),
      scLinkSetBar: (...a) => calls.bars.push(a),
      scLinkClearTimer: () => {}, scLinkStopRepublish: () => {}, scLinkClearDirect: () => {},
      scLinkBrokersClose: () => {}, scLinkRefreshUI: () => {},
      scLinkOpfsDrop: (e) => calls.dropped.push(e),
    };
    ctx.scLink = {
      gen: 7, finished: false, sync: true, syncStage: 'join-send', role: 'join',
      sendEntry: 'own-backup', stopPoll: null, dc: null, pc: null,
    };
    vm.createContext(ctx);
    vm.runInContext(grab('scLinkFinishSyncQuiet') + '\nscLinkFinishSyncQuiet("send", 7);', ctx);
    ok('quiet finish sends no toast and no result card', calls.toast.length === 0 && calls.ended.length === 0);
    ok('quiet finish stops both active roles and reports matched devices',
      calls.active.some(a => a[0] === 'send' && a[1] === false) &&
      calls.active.some(a => a[0] === 'recv' && a[1] === false) &&
      calls.status.some(s => s[1] === 'Synced — both devices now match.'),
      JSON.stringify(calls.status));
    ok('quiet finish marks the link finished and clears sync mode',
      ctx.scLink.finished === true && ctx.scLink.sync === false && ctx.scLink.role === null &&
      ctx.scLink.sendEntry === null && ctx.scLink.syncStage === '');
  }

  console.log('\n4. Direct send stream carries both sync legs and moves the bar');
  {
    const bars = [];
    const ctx = {
      console, Math, Number, String, Date, Promise, Blob, Uint8Array,
      setTimeout: (fn) => setTimeout(fn, 1), clearTimeout,
      scLink: { gen: 1, finished: false, sync: true, total: 0, sent: 0, _tick: 0, _barTick: 0, _paintTick: 0 },
      scLinkIs: () => true,
      scLinkCanPaint: () => false,
      scLinkSetStatus: () => {},
      scLinkSetBar: (w, v) => bars.push(v),
      scLinkSendBarFrac: (f) => 0.2 + 0.8 * f,
      scLinkFmt: (n) => n + 'B',
      SC_LINK_PACK_SPAN: 0.2,
      scLinkSendPiece: async (dc, u8) => { dc.chunks.push(u8.length); await new Promise(r => setTimeout(r, 1)); },
    };
    vm.createContext(ctx);
    const dc = { readyState: 'open', chunks: [], sent: [], send(v) { this.sent.push(v); } };
    ctx.dc = dc;
    ctx.blob = new Blob([new Uint8Array(40000)]);
    vm.runInContext(grab('scLinkStreamBlobOverDc'), ctx);
    await vm.runInContext('scLinkStreamBlobOverDc(dc, blob, 1, { label: "Syncing your library…" })', ctx);
    const msgs = dc.sent.map(v => JSON.parse(v));
    ok('direct stream sends begin then done', msgs[0].t === 'begin' && msgs[0].size === 40000 && msgs[msgs.length - 1].t === 'done',
      JSON.stringify(msgs.map(m => m.t)));
    ok('direct stream splits the backup into chunks', dc.chunks.length >= 3 && dc.chunks.reduce((a, b) => a + b, 0) === 40000,
      JSON.stringify(dc.chunks));
    const sorted = bars.every((v, i) => i === 0 || v >= bars[i - 1]);
    ok('direct stream progress is monotonic and above the packing share', sorted && bars[0] >= 0.2 && bars[bars.length - 1] > 0.2,
      JSON.stringify(bars));
  }

  console.log('\n5. Sync join sends the merged library back direct, or falls back reverse relay');
  {
    let sentBack = 0, quiet = [], relay = [];
    const ctx = {
      console, Error,
      scLink: { gen: 3, finished: false, sync: true, syncStage: '', role: 'join', mode: 'direct', dc: { readyState: 'open' }, pc: null, connected: true, sendEntry: 'e' },
      scLinkIs: () => true,
      scLinkSetStatus: () => {}, scLinkSetBar: () => {}, scLinkFail: () => {},
      scBuildLinkBackupBlob: async () => new Blob([new Uint8Array(8)]),
      scLinkStreamBlobOverDc: async () => { sentBack++; },
      scLinkFinishSyncQuiet: (which, gen) => quiet.push([which, gen]),
      scLinkRelaySendBlob: async (gen, blob, opts) => { relay.push(opts && opts.reverse); },
    };
    vm.createContext(ctx);
    vm.runInContext(grab('scLinkSyncSendBack'), ctx);
    await vm.runInContext('scLinkSyncSendBack(3)', ctx);
    ok('join direct sync sends the return backup and finishes quietly',
      sentBack === 1 && quiet.length === 1 && quiet[0][0] === 'send' && quiet[0][1] === 3 && ctx.scLink.syncStage === 'join-send',
      JSON.stringify([sentBack, quiet]));

    quiet = []; relay = []; sentBack = 0;
    ctx.scLink.dc = { readyState: 'closed' };
    ctx.scLink.mode = 'direct';
    await vm.runInContext('scLinkSyncSendBack(3)', ctx);
    ok('closed direct link falls back to the reverse relay leg',
      sentBack === 0 && relay.length === 1 && relay[0] === true && quiet.length === 1 && ctx.scLink.mode === 'relay',
      JSON.stringify([sentBack, relay, quiet, ctx.scLink.mode]));
  }

  console.log('\n6. Relay reverse direction uses data-r / ack-r and rbegin2');
  {
    const published = [], subs = {};
    const broker = {
      ready: true,
      client: {
        isOpen: () => true,
        subscribe: (topic, fn) => { subs[topic] = fn; },
        publish: (topic, payload) => {
          published.push({ topic, payload });
          if (topic === 'sidecut-link/ABC123/data-r' && payload && payload[0] === 1) {
            const idx = String(payload[4]);
            if (subs['sidecut-link/ABC123/ack-r']) subs['sidecut-link/ABC123/ack-r'](idx);
          }
          return true;
        },
      },
    };
    const ctx = {
      console, Math, Number, String, Date, Promise, Uint8Array,
      setTimeout, clearTimeout,
      scLink: { gen: 5, finished: false, sync: true, code: 'ABC123', total: 0, sent: 0, brokers: [broker], _tick: 0, _barTick: 0, _paintTick: 0 },
      SC_LINK_CHUNK: 65536, SC_LINK_ACK_WAIT_MS: 20, SC_LINK_ACK_TRIES: 2, SC_LINK_PACK_SPAN: 0.2,
      scLinkTopic: (code, dir) => 'sidecut-link/' + code + '/' + dir,
      scLinkDecode: (p) => typeof p === 'string' ? p : String.fromCharCode.apply(null, p),
      scLinkIs: () => true,
      scLinkSleep: (ms) => new Promise(r => setTimeout(r, ms)),
      scLinkSetStatus: () => {}, scLinkSetBar: () => {},
      scLinkSendBarFrac: (f) => 0.2 + 0.8 * f,
      scLinkFmt: (n) => n + 'B',
      scLinkYieldFrame: async () => {},
    };
    vm.createContext(ctx);
    vm.runInContext(grab('scLinkRelaySendBlob'), ctx);
    ctx.blob = new Blob([new Uint8Array(10)]);
    const total = await vm.runInContext('scLinkRelaySendBlob(5, blob, { reverse: true })', ctx);
    const begin = published.find(p => typeof p.payload === 'string' && p.topic.endsWith('/data-r'));
    const chunk = published.find(p => p.payload instanceof Uint8Array);
    const beginMsg = JSON.parse(begin.payload);
    ok('reverse relay publishes rbegin2 on data-r', begin && begin.topic === 'sidecut-link/ABC123/data-r' &&
      beginMsg.t === 'rbegin2' && beginMsg.size === 10, JSON.stringify(beginMsg));
    ok('reverse relay sends chunks on data-r and waits on ack-r',
      !!chunk && chunk.topic === 'sidecut-link/ABC123/data-r' && !!subs['sidecut-link/ABC123/ack-r'] && total === 10);
  }

  console.log('\n7. Reverse relay receiver accepts rbegin2 and publishes ack-r');
  {
    let handler = null;
    const published = [], finish = [];
    const broker = {
      client: {
        subscribe: (topic, fn) => { if (topic === 'sidecut-link/XYZ789/data-r') handler = fn; },
        publish: (topic, payload) => { published.push([topic, payload]); return true; },
      },
    };
    const ctx = {
      console, Math, Number, String, Date, Promise, Uint8Array,
      setTimeout, clearTimeout,
      scLink: {
        gen: 11, finished: false, importing: false, sync: true, code: 'XYZ789', role: 'host',
        syncStage: 'host-recv', brokers: [broker], relayRecvActive: false, mode: 'direct',
        useSink: false, relayChunks: null, relayGot: 0, relaySeen: {}, relayBytes: 0, relayTotal: 0,
        expect: 0, name: '', sent: 0, total: 0, _rTick: 0,
      },
      SC_LINK_CHUNK: 65536,
      scLinkTopic: (code, dir) => 'sidecut-link/' + code + '/' + dir,
      scLinkDecode: (p) => Buffer.from(p).toString('utf8'),
      scLinkIs: () => true,
      scLinkSetStatus: () => {}, scLinkSetBar: () => {},
      scLinkFmt: (n) => n + 'B',
      scLinkClearTimer: () => {}, scLinkStopRepublish: () => {},
      scLinkFail: () => {}, scLinkErr: String,
      scLinkFinishReceive: () => finish.push(1),
    };
    vm.createContext(ctx);
    vm.runInContext(grab('scLinkRelayReceiveStart'), ctx);
    vm.runInContext('scLinkRelayReceiveStart(11, { reverse: true })', ctx);
    ok('reverse receiver subscribes to data-r', typeof handler === 'function');
    const begin = new TextEncoder().encode(JSON.stringify({ t: 'rbegin2', size: 5, name: 'b.zip' }));
    handler(begin);
    const chunk = new Uint8Array(10);
    chunk[0] = 1; chunk[4] = 0; chunk.set([1, 2, 3, 4, 5], 5);
    handler(chunk);
    ok('reverse receiver takes the return leg and acks on ack-r',
      ctx.scLink.relayRecvActive === true && ctx.scLink.gotSize === 5 &&
      published.some(p => p[0] === 'sidecut-link/XYZ789/ack-r' && p[1] === '0') &&
      finish.length === 1,
      JSON.stringify({ active: ctx.scLink.relayRecvActive, bytes: ctx.scLink.gotSize, published, finish }));
  }

  console.log('\n8. Host relay sync sends first, then listens on the reverse topics');
  {
    let reverseStart = [];
    const ctx = {
      console, Error,
      scLink: { gen: 21, finished: false, sync: true, role: 'host', mode: 'relay', code: 'HOST01', syncStage: '', relayRecvActive: true, sendEntry: 'e', total: 5 },
      scLinkIs: () => true,
      scLinkSetStatus: () => {}, scLinkSetBar: () => {},
      scLinkFail: () => {},
      scLinkClearTimer: () => {}, scLinkStopRepublish: () => {}, scLinkClearDirect: () => {},
      scLinkBrokersClose: () => {}, scLinkOpfsDrop: () => {},
      toast: () => { throw new Error('sync must not toast'); },
      scLinkEnded: () => { throw new Error('sync must not show ended card'); },
      scBuildLinkBackupBlob: async () => new Blob([new Uint8Array(5)]),
      scLinkRelaySendBlob: async () => 5,
      scLinkRelayReceiveStart: (gen, opts) => reverseStart.push([gen, opts && opts.reverse]),
    };
    vm.createContext(ctx);
    vm.runInContext(grab('scLinkRelaySend'), ctx);
    await vm.runInContext('scLinkRelaySend(21)', ctx);
    ok('host relay sync sends its leg quietly then waits on reverse receive',
      reverseStart.length === 1 && reverseStart[0][0] === 21 && reverseStart[0][1] === true &&
      ctx.scLink.syncStage === 'host-recv' && ctx.scLink.relayRecvActive === false,
      JSON.stringify({ reverseStart, stage: ctx.scLink.syncStage, active: ctx.scLink.relayRecvActive }));
  }

  console.log('\n9. Sync receive path imports quietly, then sends back or finishes quietly');
  {
    const calls = { imports: [], sendBack: [], quietFinish: [], toasts: [] };
    function makeCtx(role, stage) {
      const ctx = {
        console, Error, Promise, Blob, Uint8Array, Math, Number, String, Date,
        setTimeout: (fn) => { if (typeof fn === 'function') fn(); return 0; }, clearTimeout: () => {},
        scLink: {
          gen: 31, finished: false, importing: false, gotSize: 5, expect: 5, name: 'b.zip',
          got: [1], sync: true, role, syncStage: stage, useSink: false, stopPoll: null,
          dc: null, pc: null, relayChunks: null,
        },
        scLinkIs: () => true,
        scLinkFmt: (n) => n + 'B',
        scLinkClearTimer: () => {}, scLinkStopRepublish: () => {}, scLinkClearDirect: () => {},
        scLinkSetBar: () => {}, scLinkSetStatus: () => {},
        scLinkRecvSinkFinish: async () => null,
        scLinkFail: () => {},
        scLinkBrokersClose: () => {},
        scLinkOpfsDrop: () => {},
        scLinkRefreshUI: () => {},
        toast: (...a) => calls.toasts.push(a),
        importLibrary: async (file, target, opts) => { calls.imports.push([target, opts]); },
        scLinkSyncSendBack: (gen) => calls.sendBack.push(gen),
        scLinkFinishSyncQuiet: (which, gen) => calls.quietFinish.push([which, gen]),
      };
      vm.createContext(ctx);
      vm.runInContext(grab('scLinkFinishReceive'), ctx);
      return ctx;
    }
    const joinCtx = makeCtx('join', 'join-recv');
    await vm.runInContext('scLinkFinishReceive()', joinCtx);
    await tick();
    ok('join first leg imports quietly and schedules the return send',
      calls.imports.length === 1 && calls.imports[0][0] === null && calls.imports[0][1] && calls.imports[0][1].quiet === true &&
      calls.sendBack.length === 1 && calls.sendBack[0] === 31 && calls.toasts.length === 0 &&
      joinCtx.scLink.importing === false && joinCtx.scLink.syncStage === 'join-recv-done',
      JSON.stringify({ calls, stage: joinCtx.scLink.syncStage, importing: joinCtx.scLink.importing }));

    calls.imports = []; calls.sendBack = []; calls.quietFinish = []; calls.toasts = [];
    const hostCtx = makeCtx('host', 'host-recv');
    await vm.runInContext('scLinkFinishReceive()', hostCtx);
    await tick();
    ok('host return leg imports quietly and finishes quietly',
      calls.imports.length === 1 && calls.imports[0][1] && calls.imports[0][1].quiet === true &&
      calls.sendBack.length === 0 && calls.quietFinish.length === 1 &&
      calls.quietFinish[0][0] === 'recv' && calls.quietFinish[0][1] === 31 && calls.toasts.length === 0,
      JSON.stringify(calls));
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
