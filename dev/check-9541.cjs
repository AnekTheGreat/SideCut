#!/usr/bin/env node
// 95.4.1 gate - the SideCut Link progress bar moves during packing and sending.
//
//   node dev/check-9541.cjs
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

(async function main() {
  console.log('1. Release facts and parse');
  {
    const { atLeast } = require('./version.cjs');
    const ver = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    ok('the page runs 95.4.1', ver === '95.4.1', ver);
    ok('the version is at least 95.0.0', atLeast(ver, '95.0.0'), ver);
    ok('the shell cache moved to 95.4.1', sw.includes('sidecut-shell-v95.4.1'));
    ok('the changelog head is 95.4.1', page.indexOf("{ version: '95.4.1', date: 'December 30, 2026'") !== -1 &&
      page.indexOf("{ version: '95.4.1'") < page.indexOf("{ version: '95.4.0', date: 'December 29, 2026'"));
    ok('PATCH_NOTES.md carries 95.4.1', notesMd.includes('## 95.4.1'));
    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  }

  console.log('\n2. Both packing paths report progress, and the bar has one scale');
  {
    ok('paint helpers exist', page.includes('function scLinkCanPaint(){') &&
      page.includes('function scLinkYieldFrame(){') &&
      page.includes('var SC_LINK_PACK_SPAN = 0.2;'));
    ok('send progress continues from the packing share',
      /function scLinkSendBarFrac\(frac\)\{[\s\S]{0,180}SC_LINK_PACK_SPAN \+ \(1 - SC_LINK_PACK_SPAN\) \* f/.test(page));
    ok('packing uses the first fifth of the bar and reports no second percent',
      /function scLinkPackingTick\(pct\)\{[\s\S]{0,260}scLinkSetStatus\('send', 'Packing your library…'\);[\s\S]{0,120}scLinkSetBar\('send', \(p \/ 100\) \* SC_LINK_PACK_SPAN\);/.test(page));
    ok('the OPFS pack tick is gated on linkPack', page.includes("if(opts.linkPack && _nowOp - (exportState._lastLinkPackTick || 0) > 150){") &&
      page.includes("try{ if(typeof scLinkPackingTick === 'function') scLinkPackingTick(exportState.compressPct); }catch(_ePt){}"));
    ok('the memory pack tick reports Link progress', page.includes("if(opts.linkPack && _nowPk - (exportState._lastLinkPackTick || 0) > 150){") &&
      page.includes("try{ if(typeof scLinkPackingTick === 'function') scLinkPackingTick(exportState.compressPct); }catch(_eLpt){}"));
    ok('the memory pack stream pauses so the bar can paint', page.includes("lastPackPaint") &&
      page.includes("try{ stream.pause(); }catch(_eSp){}") &&
      page.includes("setTimeout(function(){ try{ stream.resume(); }catch(_eSr){} }, 0);"));
    ok('the direct send loop sets the pack base and paces both branches',
      page.includes("scLinkSetBar('send', SC_LINK_PACK_SPAN);\n      scLink._tick = 0; scLink._barTick = 0; scLink._paintTick = 0;") &&
      (page.match(/await paceSend\(\);/g) || []).length >= 2 &&
      page.includes("async function paceSend(){"));
    ok('direct send throttles the bar and uses the shared scale',
      page.includes("if(!force && nowP - (scLink._barTick || 0) < 80) return;") &&
      page.includes("scLinkSetBar('send', scLinkSendBarFrac(scLink.total ? scLink.sent / scLink.total : 0));"));
    ok('relay send uses the shared scale and yields for painting',
      /scLinkSetBar\('send', scLinkSendBarFrac\(scLink\.total \? scLink\.sent \/ scLink\.total : 0\)\);/.test(page) &&
      page.includes("if(typeof scLinkYieldFrame === 'function') await scLinkYieldFrame();"));
    ok('reset clears the paint throttles', page.includes("scLink._tick = 0; scLink._barTick = 0; scLink._paintTick = 0;"));
  }

  console.log('\n3. The progress model moves forward across packing and sending');
  {
    const els = {};
    function mk(id) { els[id] = { id, style: {}, textContent: '' }; return els[id]; }
    ['linkProgressCard', 'linkProgressTitle', 'linkProgressPct', 'linkProgressText', 'linkProgressBar',
      'linkSendBar', 'linkRecvBar', 'linkSendStatus', 'linkRecvStatus'].forEach(mk);
    const ctx = {
      console, Math, Number, String, Date, Promise, setTimeout, clearTimeout,
      document: { visibilityState: 'visible' },
      $: (id) => els[id] || null,
      renderHomeExportPopup: () => {},
    };
    vm.createContext(ctx);
    const src = [grabVar('scLink'), grabVar('SC_LINK_PACK_SPAN'), grab('scLinkCanPaint'), grab('scLinkYieldFrame'), grab('scLinkSendBarFrac'),
      grab('scLinkActiveRole'), grab('scLinkSetStatus'), grab('scLinkSetBar'), grab('scLinkRefreshUI'),
      grab('scLinkPackingTick')].join('\n');
    vm.runInContext(src, ctx);

    vm.runInContext("scLink.role = 'host'; scLink.finished = false; scLink.packing = true;", ctx);
    const widths = [];
    for (const p of [0, 25, 50, 63, 100]) {
      vm.runInContext('scLinkPackingTick(' + p + ');', ctx);
      widths.push(parseInt(els.linkProgressBar.style.width, 10));
    }
    ok('packing fills 0% to 20% of the bar', JSON.stringify(widths) === '[0,5,10,13,20]', JSON.stringify(widths));
    ok('packing says it is packing without a second percent',
      /^Packing your library…$/.test(els.linkProgressText.textContent) && els.linkProgressPct.textContent === '20%',
      JSON.stringify([els.linkProgressPct.textContent, els.linkProgressText.textContent]));

    const sendWidths = [];
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      vm.runInContext('scLink.packing = false; scLinkSetBar("send", scLinkSendBarFrac(' + f + '));', ctx);
      sendWidths.push(parseInt(els.linkProgressBar.style.width, 10));
    }
    ok('sending continues 20% to 100% without going backwards',
      JSON.stringify(sendWidths) === '[20,40,60,80,100]', JSON.stringify(sendWidths));
    let mono = true;
    const all = widths.concat(sendWidths);
    for (let i = 1; i < all.length; i++) if (all[i] < all[i - 1]) mono = false;
    ok('the whole bar is monotonic', mono, JSON.stringify(all));

    // Hidden pages keep the transfer fast; visible pages yield to the screen.
    ctx.document.visibilityState = 'hidden';
    ok('a hidden page is not asked to paint', vm.runInContext('scLinkCanPaint()', ctx) === false);
    ctx.document.visibilityState = 'visible';
    ok('a visible page is asked to paint', vm.runInContext('scLinkCanPaint()', ctx) === true);
    const yielded = await vm.runInContext('scLinkYieldFrame().then(function(){ return true; })', ctx);
    ok('the yield resolves through a timer, not synchronously', yielded === true);
    const sameHome = await vm.runInContext('(function(){ scLink.statusText="Sending… 1.0 MB of 2.0 MB"; scLink.pct=0.6; scLink.finished=false; scLink.role="host"; return scLinkActiveRole(); })()', ctx);
    ok('the reduced state still names the sender', sameHome === 'send', sameHome);
  }

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
})().catch(function (e) { console.error(e); process.exitCode = 1; });
