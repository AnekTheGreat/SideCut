#!/usr/bin/env node
// 95.4 gate - SideCut Link no longer crashes, shows progress in Link and Home,
// keeps running when Settings closes, and Settings tabs scroll with a mouse.
//
//   node dev/check-954.cjs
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
function settle(n) { return new Promise((r) => setTimeout(r, n || 0)); }

(async function main() {

  console.log('1. Release facts and parse');
  {
    const { atLeast } = require('./version.cjs');
    const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    ok('the page runs 95.4.0', ver === '95.4.0', ver);
    ok('the version is at least 95.0.0', atLeast(ver, '95.0.0'), ver);
    ok('the shell cache moved to 95.4.0', sw.includes('sidecut-shell-v95.4.0'));
    const noteMark = "{ version: '95.4.0', date: 'December 29, 2026'";
    ok('the changelog head is 95.4.0', page.indexOf(noteMark) !== -1 &&
      page.indexOf(noteMark) < page.indexOf("const CHANGELOG = [") + 400 &&
      page.indexOf(noteMark) < page.indexOf("{ version: '95.3.0', date: 'December 28, 2026'"));
    ok('PATCH_NOTES.md carries 95.4.0', notesMd.includes('## 95.4.0'));
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  }

  console.log('\n2. Markup, CSS and wiring');
  {
    const pane = page.slice(page.indexOf('id="settingsPaneLink"'), page.indexOf('id="settingsPaneImportant"'));
    ok('the Link pane has a progress panel at its top', pane.indexOf('id="linkProgressCard"') !== -1 &&
      pane.indexOf('id="linkProgressCard"') < pane.indexOf('id="linkCreateBtn"'));
    ok('the panel has title, percent, status and bar', ['linkProgressTitle', 'linkProgressPct', 'linkProgressText', 'linkProgressBar']
      .every((id) => pane.includes('id="' + id + '"')));
    ok('the panel says closing Settings is safe', pane.includes('You can close Settings — this transfer keeps running. Follow it on Home.'));
    ok('the Link bars are 10px tall', page.includes('.sc-link-progress-track{ height:10px; border-radius:999px;') &&
      page.includes('.sc-link-track{ height:10px; border-radius:999px;'));
    ok('the strip has a real thin scrollbar', page.includes('scrollbar-width: thin;') &&
      page.includes('#settingsTabStrip::-webkit-scrollbar {\n  height: 10px;\n}') &&
      !/#settingsTabStrip \{[\s\S]{0,200}scrollbar-width: none;/.test(page));
    ok('the strip has drag CSS and a wire call', page.includes('#settingsTabStrip.sc-dragging{ cursor: grabbing;') &&
      page.includes('if(_scStripEl) scSettingsStripWire(_scStripEl);'));
    ok('the Link pane refreshes its panel when opened', /function renderLinkPane\(\)\{[\s\S]{0,500}scLinkRefreshUI\(\)/.test(page));
    ok('the transfer takes a job hold and lets it go', page.includes("scRunJobStart('SideCut Link', 'Moving your library')") &&
      page.includes('function scLinkHoldStart(){') && page.includes('function scLinkHoldEnd(){'));
    ok('the Home card is added and dismissed', /buildHomeLinkCard\(\)/.test(page) &&
      page.includes("else if(which === 'link' && typeof scLink !== 'undefined' && scLink){ scLink.doneSeen = true; scLink.endedAt = 0; }"));
    ok('the Home card counts as an active task', /const anyActive = exportState\.active[\s\S]{0,120}scLinkActiveRole\(\)/.test(page));
    ok('navigate(home) repaints the Home cards', /isHome\)\{ try\{ renderHomeExportPopup\(\); \}/.test(page));
    ok('packing skips the export card and notification', /if\(window\.__scLinkPacking\)\{[\s\S]{0,180}return;/.test(page) &&
      /if\(!window\.__scLinkPacking && \(exportState\.active/.test(page));

    // Closing the Settings sheet must not touch the transfer.
    const cancelAt = page.indexOf("themeCancel");
    ok('the settings close button only hides the backdrop', /themeCancel[\s\S]{0,900}?themeBackdrop[\s\S]{0,120}?display = 'none'/.test(page) &&
      !/themeCancel[\s\S]{0,600}?scLink(Reset|Cancel)/.test(page));
    ok('opening or closing the Link tab does not reset the transfer', !/function showSettingsTab[\s\S]{0,1800}?scLink(Reset|Cancel)\(/.test(page));
    ok('the direct receiver picks the disk sink and holds the run', /scLink\.useSink = \(typeof scLinkOpfsRoot === 'function'\) && !!scLinkOpfsRoot\(\);/.test(page));

    ok('the sender packs to a disk target', page.includes('opfsTarget: entry ? entry.handle : null') &&
      page.includes('await scZipStreamToOpfs(zip, opts.opfsTarget') &&
      page.includes('if(opts.linkPack && !opts.returnBlob){'));
    ok('the receiver writes chunks to the disk sink', /function scLinkRecvMessage\(data\)\{[\s\S]{0,160}scLinkQueueMessage\(data\); return;/.test(page) &&
      page.includes('scLinkRecvSinkFinish()') && page.includes('scLinkRelaySinkChunk(b, _pl, gen, ackTopic)'));
  }

  console.log('\n3. Progress model drives the Link panel and the Home card');
  {
    const els = {};
    function mk(id) { els[id] = { id, style: {}, textContent: '', width: '' }; return els[id]; }
    ['linkProgressCard', 'linkProgressTitle', 'linkProgressPct', 'linkProgressText', 'linkProgressBar'].forEach(mk);
    let homePainted = 0;
    const ctx = {
      console, Math, Number, String, Date,
      $: (id) => els[id] || null,
      escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
      renderHomeExportPopup: () => { homePainted++; },
      window: {}, navigator: undefined,
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const src = [grabVar('scLink'), grab('scLinkActiveRole'), grab('scLinkSetStatus'), grab('scLinkSetBar'),
      grab('scLinkRefreshUI'), grab('scLinkPackingTick'), grab('scLinkEnded'), grab('buildHomeLinkCard')].join('\n');
    vm.runInContext(src, ctx);

    vm.runInContext("scLink.role = 'host'; scLink.finished = false; scLinkSetBar('send', 0.42); scLinkSetStatus('send', 'Sending… 4.2 MB of 10.0 MB (42%)');", ctx);
    ok('the Link panel shows while a transfer runs', els.linkProgressCard.style.display === '' &&
      els.linkProgressTitle.textContent === 'Sending your library' &&
      els.linkProgressPct.textContent === '42%' &&
      els.linkProgressBar.style.width === '42%' &&
      els.linkProgressText.textContent.indexOf('42%') !== -1,
      JSON.stringify([els.linkProgressPct.textContent, els.linkProgressBar.style.width]));
    ok('the Home card shows the same percent and the safe-to-close note',
      /SideCut Link — sending your library/.test(ctx.buildHomeLinkCard()) &&
      /42%/.test(ctx.buildHomeLinkCard()) &&
      /You can close Settings — the transfer keeps running\./.test(ctx.buildHomeLinkCard()));
    ok('the Home card paints through refresh', homePainted > 0);

    vm.runInContext("scLink.role = 'join'; scLink.finished = false; scLinkSetBar('recv', 0.07); scLinkSetStatus('recv', 'Receiving… 0.7 MB of 10.0 MB (7%)');", ctx);
    ok('the Link panel switches to receiving', els.linkProgressTitle.textContent === 'Receiving your library' &&
      els.linkProgressPct.textContent === '7%' && /7%/.test(els.linkProgressText.textContent));

    vm.runInContext("scLinkPackingTick(63);", ctx);
    ok('packing reports its own percent', els.linkProgressPct.textContent === '63%' &&
      /Packing your library… 63%/.test(els.linkProgressText.textContent));

    vm.runInContext("scLink.finished = true; scLinkEnded(true, 'join', 'Done — 10.0 MB received and imported.');", ctx);
    ok('the running panel hides when the transfer ends', els.linkProgressCard.style.display === 'none');
    const doneCard = ctx.buildHomeLinkCard();
    ok('the Home card shows the finished result', /SideCut Link complete/.test(doneCard) &&
      /received and imported/.test(doneCard) && /data-dismiss="link"/.test(doneCard));
    vm.runInContext("scLink.doneSeen = true; scLink.endedAt = 0;", ctx);
    ok('a dismissed Home card is gone', ctx.buildHomeLinkCard() === '');
    vm.runInContext("scLink.role = null; scLink.finished = false; scLink.endedAt = 123; scLink.endedOk = false; scLink.endedText = 'Could not send: The link closed.'; scLink.doneSeen = false;", ctx);
    ok('a stopped transfer shows a failure card', /SideCut Link stopped/.test(ctx.buildHomeLinkCard()) && /The link closed/.test(ctx.buildHomeLinkCard()));
  }

  console.log('\n4. The sender streams the zip to a disk file without holding it in memory');
  {
    const log = [];
    const ctx = { console, Math, Number, Promise, Date, Uint8Array, Error };
    vm.createContext(ctx);
    vm.runInContext(grab('scZipStreamToOpfs'), ctx);
    // A fake zip stream emits three chunks only when resumed, and checks that the
    // stream is paused while a write is still pending.
    let chunkIdx = 0, ended = false;
    const chunks = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5]), new Uint8Array([6, 7, 8, 9])];
    const handlers = {};
    const stream = {
      on(ev, fn) { handlers[ev] = fn; },
      pause() { log.push('pause'); },
      resume() {
        log.push('resume');
        if (chunkIdx < chunks.length) {
          const c = chunks[chunkIdx++];
          handlers.data(c);
        }
        if (chunkIdx >= chunks.length && !ended) { ended = true; handlers.end(); }
      }
    };
    const written = [];
    let closed = false, pendingResolves = [];
    const writable = {
      write(bytes) {
        written.push(Array.from(bytes));
        return new Promise((res) => { pendingResolves.push(res); log.push('write'); });
      },
      close() { closed = true; log.push('close'); return Promise.resolve(); },
      abort() { log.push('abort'); return Promise.resolve(); }
    };
    const handle = {
      createWritable() { return Promise.resolve(writable); },
      getFile() { return Promise.resolve({ size: 9, __scOpfs: true }); }
    };
    const zip = { generateInternalStream(o) { log.push('stream:' + o.type + ':' + o.compression); return stream; } };
    let lastWritten = 0;
    const p = ctx.scZipStreamToOpfs(zip, handle, (n) => { lastWritten = n; });
    await settle(5);
    ok('the first chunk is written and the stream is paused while it is pending',
      written.length === 1 && log.filter((x) => x === 'pause').length === 1 && log.filter((x) => x === 'resume').length === 1,
      JSON.stringify(log));
    pendingResolves.shift()();
    await settle(5);
    ok('only one chunk is in flight at a time', written.length === 2 && log.filter((x) => x === 'resume').length === 2, JSON.stringify(log));
    pendingResolves.shift()();
    await settle(5);
    pendingResolves.shift()();
    const total = await p;
    ok('every chunk reaches the file in order and the file is closed', closed === true &&
      JSON.stringify(written) === '[[1,2,3],[4,5],[6,7,8,9]]' && total === 9, JSON.stringify(written));
    ok('the stream is opened as an uncompressed uint8array stream', log.includes('stream:uint8array:STORE'));
    ok('progress is reported from real bytes', lastWritten > 0 && lastWritten <= 9, lastWritten);
  }

  console.log('\n5. OPFS send and receive file open/drop + receive sink round trip');
  {
    const removed = [];
    let handle = null;
    const writes = [];
    let writableClosed = false;
    const fakeFile = { size: 0, __isFile: true };
    const fakeDir = {
      removeEntry(name) { removed.push(name); return Promise.resolve(); },
      getFileHandle(name, opts) {
        const bytes = [];
        handle = {
          name,
          createWritable() {
            return Promise.resolve({
              write(data) {
                if (data && data.type === 'write') writes.push({ position: data.position, bytes: Array.from(data.data) });
                else writes.push({ position: -1, bytes: Array.from(data) });
                return Promise.resolve();
              },
              close() {
                writableClosed = true;
                fakeFile.size = writes.reduce((n, w) => n + w.bytes.length, 0);
                return Promise.resolve();
              },
              abort() { return Promise.resolve(); }
            });
          },
          getFile() { return Promise.resolve(fakeFile); }
        };
        return Promise.resolve(handle);
      }
    };
    const ctx = {
      console, Math, Number, String, Date, Promise, Uint8Array, Error, ArrayBuffer, JSON,
      navigator: { storage: { getDirectory() { return Promise.resolve(fakeDir); } } },
      window: {}, document: {}, els: {},
      $: (id) => null,
      scLink: null,
      scLinkFmt: (n) => n + ' B',
      scLinkSetStatus: () => {},
      scLinkSetBar: () => {},
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    const src = [grabVar('scLink'), 'var SC_LINK_CHUNK = 65536;', grab('scLinkIs'), grab('scLinkErr'), grab('scLinkFmt'), grab('scLinkSetStatus'),
      grab('scLinkSetBar'), grab('scLinkOpfsRoot'), grab('scLinkOpfsOpen'), grab('scLinkOpfsDrop'),
      grab('scLinkRecvSinkOpen'), grab('scLinkRecvSinkFinish'), grab('scLinkRecvMessageSink'), grab('scLinkRelaySinkChunk')].join('\n');
    vm.runInContext("var scLinkFinishReceive = function(){ ctxFinished(); scLink.importing = true; };", Object.assign(ctx, { ctxFinished: () => { ctx.finishedCalled = (ctx.finishedCalled || 0) + 1; } }));
    vm.runInContext(src, ctx);
    // scLink is a top-level var in the context; attach it to ctx for the stubs.
    ok('OPFS is detected when navigator.storage has getDirectory', vm.runInContext("!!scLinkOpfsRoot()", ctx) === true);
    vm.runInContext("scLink.role = 'join'; scLink.canceled = false; scLink.gen = 3; scLink.finished = false; scLink.importing = false; scLink.useSink = true;", ctx);
    ctx.scLink = vm.runInContext('scLink', ctx);
    ctx.ArrayBuffer = vm.runInContext('ArrayBuffer', ctx);
    ctx.Uint8Array = vm.runInContext('Uint8Array', ctx);
    const SRC = ctx.scLink;
    await vm.runInContext("scLinkRecvMessageSink(JSON.stringify({ t: 'begin', size: 7, name: 'sidecut-library.zip' }), 3)", ctx);
    const ab1 = vm.runInContext("new Uint8Array([10, 20, 30, 40]).buffer", ctx);
    const ab2 = vm.runInContext("new Uint8Array([50, 60, 70]).buffer", ctx);
    await vm.runInContext("scLinkRecvMessageSink(__ab1, 3)", Object.assign(ctx, { __ab1: ab1 }));
    await vm.runInContext("scLinkRecvMessageSink(__ab2, 3)", Object.assign(ctx, { __ab2: ab2 }));
    ok('the receive sink opens a recv file and removes any old one first',
      removed.includes('sidecut-link-recv.zip') && writes.length === 2 &&
      JSON.stringify(writes.map((w) => w.bytes)) === '[[10,20,30,40],[50,60,70]]', JSON.stringify(writes));
    ok('the received size is counted for the progress bar', SRC.gotSize === 7 && SRC.expect === 7);
    const file = await vm.runInContext("scLinkRecvSinkFinish()", ctx);
    ok('finish closes the file and reads it back as the import File', writableClosed === true &&
      file === fakeFile && fakeFile.size === 7, [writableClosed, fakeFile.size]);
    ok('the recv file is removed after it is read', removed.filter((n) => n === 'sidecut-link-recv.zip').length >= 2, JSON.stringify(removed));
    await vm.runInContext("scLink.sink = null; scLinkRecvMessageSink(JSON.stringify({ t: 'done' }), 3)", ctx);
    ok('done calls the importer once', ctx.finishedCalled === 1, ctx.finishedCalled);

    // Relay chunks to the sink: dedupe, positional writes, ack each copy, finish once.
    writes.length = 0; removed.length = 0; writableClosed = false; fakeFile.size = 0;
    ctx.finishedCalled = 0;
    const acks = [];
    const fakeBroker = { client: { publish(t, p) { acks.push([t, p]); } } };
    vm.runInContext("scLink.gen = 4; scLink.canceled = false; scLink.finished = false; scLink.importing = false; scLink.useSink = true; scLink.relaySeen = {}; scLink.relayBytes = 0; scLink.relayGot = 0; scLink.expect = 10; scLink.name = 'sidecut-library.zip'; scLink.relayTotal = 2; scLink.sink = null;", ctx);
    await vm.runInContext("scLinkRecvSinkOpen(10, 'sidecut-library.zip')", ctx);
    const chunk = new Uint8Array(5 + 5); chunk[0] = 1; chunk[4] = 0; chunk.set([1, 2, 3, 4, 5], 5);
    const chunk1 = new Uint8Array(5 + 5); chunk1[0] = 1; chunk1[4] = 1; chunk1.set([6, 7, 8, 9, 10], 5);
    await vm.runInContext("scLinkRelaySinkChunk(__b, __pl, 4, 'ack-topic')", Object.assign(ctx, { __b: fakeBroker, __pl: chunk }));
    await vm.runInContext("scLinkRelaySinkChunk(__b, __pl2, 4, 'ack-topic')", Object.assign(ctx, { __b: fakeBroker, __pl2: chunk }));
    ok('a relay chunk is written once at its offset and every copy is acknowledged',
      writes.length === 1 && writes[0].position === 0 && JSON.stringify(writes[0].bytes) === '[1,2,3,4,5]' &&
      acks.length === 2 && acks[0][0] === 'ack-topic' && acks[0][1] === '0' && acks[1][1] === '0' &&
      ctx.finishedCalled === 0, JSON.stringify([writes, acks]));
    await vm.runInContext("scLinkRelaySinkChunk(__b, __pl3, 4, 'ack-topic')", Object.assign(ctx, { __b: fakeBroker, __pl3: chunk1 }));
    ok('the second chunk lands at its own offset and finishes the backup',
      writes.length === 2 && writes[1].position === 65536 && JSON.stringify(writes[1].bytes) === '[6,7,8,9,10]' &&
      acks.length === 3 && acks[2][1] === '1' && ctx.finishedCalled === 1, JSON.stringify([writes, acks]));
  }

  console.log('\n6. Settings strip scrolls with a mouse on a computer');
  {
    function stripStage() {
      const st = {
        scrollLeft: 0, scrollWidth: 900, clientWidth: 300, listeners: {}, attrs: {}, classes: [],
        classList: { add(c) { st.classes.push(c); }, remove(c) { st.classes = st.classes.filter((x) => x !== c); } },
        setAttribute(k, v) { st.attrs[k] = v; },
        setPointerCapture() {}, releasePointerCapture() {},
        addEventListener(ev, fn) { (st.listeners[ev] = st.listeners[ev] || []).push(fn); },
        fire(ev, e) {
          e = Object.assign({ preventDefault() { e.__prevented = true; }, stopPropagation() { e.__stopped = true; }, cancelable: true, target: {} }, e);
          (st.listeners[ev] || []).forEach((fn) => fn(e));
          return e;
        }
      };
      const ctx = { console, Math, Number, String, Date };
      vm.createContext(ctx);
      vm.runInContext(grab('scSettingsStripWire'), ctx);
      ctx.scSettingsStripWire(st);
      return { st, fire: st.fire };
    }
    let s = stripStage();
    ok('the strip becomes focusable', s.st.attrs.tabindex === '0');
    let e = s.fire('wheel', { deltaY: 120, deltaX: 0 });
    ok('the wheel scrolls the strip sideways', s.st.scrollLeft === 120 && e.__prevented === true, s.st.scrollLeft);
    e = s.fire('wheel', { deltaY: 0, deltaX: -50 });
    ok('a sideways wheel also works', s.st.scrollLeft === 70 && e.__prevented === true, s.st.scrollLeft);
    e = s.fire('wheel', { deltaY: 0, deltaX: 0 });
    ok('an empty wheel event is left alone', s.st.scrollLeft === 70 && !e.__prevented);
    s.fire('pointerdown', { pointerType: 'mouse', button: 0, clientX: 200, pointerId: 1 });
    s.fire('pointermove', { clientX: 196, pointerId: 1 });
    ok('a tiny move does not start a drag', s.st.classes.length === 0 && s.st.scrollLeft === 70);
    s.fire('pointermove', { clientX: 100, pointerId: 1 });
    ok('click-drag pans the strip and shows the grabbing cursor',
      s.st.scrollLeft === 170 && s.st.classes.includes('sc-dragging'), s.st.scrollLeft);
    s.fire('pointerup', { pointerId: 1, type: 'pointerup' });
    e = s.fire('click', {});
    ok('the click at the end of a drag does not open a tab', e.__prevented === true && e.__stopped === true);
    s.fire('pointerdown', { pointerType: 'mouse', button: 0, clientX: 200, pointerId: 1 });
    s.fire('pointerup', { pointerId: 1, type: 'pointerup' });
    e = s.fire('click', {});
    ok('a plain click on a tab still opens it', !e.__prevented && !e.__stopped);
    s.st.scrollLeft = 0;
    e = s.fire('keydown', { key: 'ArrowRight' });
    ok('ArrowRight moves the strip when focused', s.st.scrollLeft === 135 && e.__prevented === true, s.st.scrollLeft);
    e = s.fire('keydown', { key: 'ArrowLeft' });
    ok('ArrowLeft moves it back', s.st.scrollLeft === 0 && e.__prevented === true, s.st.scrollLeft);
    s.fire('pointerdown', { pointerType: 'touch', button: 0, clientX: 200, pointerId: 2 });
    s.fire('pointermove', { clientX: 50, pointerId: 2 });
    ok('touch keeps its own native scroll', s.st.scrollLeft === 0 && s.st.classes.length === 0);
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
})().catch(function (e) { console.error(e); process.exitCode = 1; });
