// 95.7.1 gate - the bottom dock highlight is flush in the tab, in every theme.
//
// The owner's report, over a phone screenshot of Studio with the dock at the bottom:
// "patch this UI at the bottom make it not a circle but flush in the tabs some themes
// have this weird glitch while others don't fix it".
//
// Before 95.7.1 the sliding highlight (#scDockPillThumb) was a 999px capsule inset
// 4px inside the tab, and over the split Studio/Tools tab it was a small rounded box
// clipped by the diagonal, with duplicate polygon corners. That read as a circle/oval
// in the tab and as a notched blob on the brighter themes.
//
// After 95.7.1:
//   * the highlight box is the whole tab (no inset), with the tab's own corner radius;
//   * on a split tab the box is the whole pill and the clip runs corner to corner;
//   * the polygon builder never emits duplicate points;
//   * the base CSS radius is 13px, not 999px.
//
// Looked at, not only asserted: rendered in a browser at 390x844 over Coral, Liquid
// Glass, Aurora, Monochrome and Home/Library, and the highlight's rect was measured
// equal to the tab's rect (see AGENTS.md).
//
//   node dev/check-9571.cjs
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const notes = fs.readFileSync(path.join(ROOT, 'PATCH_NOTES.md'), 'utf8');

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
  for (let k = page.indexOf('{', start + key.length); k < page.length; k++) {
    const c = page[k];
    if (c === '{') { depth++; started = true; }
    else if (c === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated function ' + name);
}

(async function main() {

  // =======================================================================
  console.log('1. The release itself');
  {
    const vPage = (page.match(/const APP_VERSION = '([^']+)'/) || [])[1];
    ok('the page is on 95.7.1', vPage === '95.7.1', vPage);
    ok('the shell cache is on 95.7.1', sw.includes('sidecut-shell-v95.7.1'), 'sw cache');
    ok('the changelog opens with 95.7.1 dated January 2, 2027',
      page.includes("{ version: '95.7.1', date: 'January 2, 2027'"), 'changelog');
    ok('the 95.7.1 entry sits above 95.7.0',
      page.indexOf("version: '95.7.1'") > 0 &&
      page.indexOf("version: '95.7.1'") < page.indexOf("version: '95.7.0'"), 'order');
    ok('PATCH_NOTES.md has the 95.7.1 entry above 95.7.0',
      notes.indexOf('## 95.7.1') > 0 && notes.indexOf('## 95.7.1') < notes.indexOf('## 95.7.0'), 'notes order');
    const entry = page.slice(page.indexOf("version: '95.7.1'"), page.indexOf("version: '95.7.0'"));
    ok('the entry avoids the words the Play channel filters',
      !/(downloader|downloading|converter|converts|converting|conversion|convert\b|spotify to mp3|youtube to mp3|to mp3|get song\b|spotisaver|spotmate|spotidown|spoticatch|ytmp3|vocal remover|no source found|hand-?off|streaming|streams?\b|from the source|\bdownload)/i.test(entry),
      entry.slice(0, 240));
    const items = entry.split('\n').filter(function (l) { return /^      '/.test(l); }).length;
    ok('the entry carries the things it describes', items >= 3, items);
    ok('the entry names the tab, the highlight and themes',
      /tab/i.test(entry) && /highlight/i.test(entry) && /theme/i.test(entry));

    const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
    let m, scripts = 0, bad = 0;
    while ((m = re.exec(page))) {
      scripts++;
      try { new Function(m[1]); } catch (e) { bad++; console.log('    ' + e.message); }
    }
    ok('every inline script parses (' + scripts + ' scripts)', bad === 0, bad + ' failures');
  }

  // =======================================================================
  console.log('\n2. The highlight is the tab, not a capsule in the middle of it');
  {
    const thumbCss = page.slice(page.indexOf('#scDockPillThumb{\n  width: 0; height: 0;'));
    const thumbBlock = thumbCss.slice(0, thumbCss.indexOf('}'));
    ok('the base CSS radius is a rounded rect (13px), not a 999px circle',
      /border-radius:\s*13px;/.test(thumbBlock) && !/999px/.test(thumbBlock), thumbBlock.replace(/\s+/g, ' ').slice(0, 200));

    const box = grab('scDockPillBox');
    ok('the highlight box is the whole pill/tab for a split half too',
      /var pillEl = \(sp && target\.parentNode\) \? target\.parentNode : target;/.test(box) &&
      /var r = pillEl\.getBoundingClientRect\(\);/.test(box), 'scDockPillBox');
    ok('...and no half-width slice or 4px inset is left behind',
      !/pr\.width \* sp\.edge/.test(box) && !/\+ 4/.test(box));
    ok('the corner radius is read from the tab itself',
      /getComputedStyle\(pillEl\)\.borderRadius/.test(box) && /radius: radius/.test(box));
    ok('the strip border is subtracted so the highlight does not ride 1px low',
      /strip\.clientLeft/.test(box) && /strip\.clientTop/.test(box));

    const sync = grab('scDockPillSync');
    ok('the highlight is placed at the tab\'s full width',
      /e\.thumb\.style\.width = Math\.max\(0, b\.width\) \+ 'px';/.test(sync));
    ok('...full height', /e\.thumb\.style\.height = Math\.max\(0, b\.height\) \+ 'px';/.test(sync));
    ok('...at the tab\'s own top', /e\.thumb\.style\.top = Math\.max\(0, b\.top\) \+ 'px';/.test(sync));
    ok('...and at the tab\'s own left', /e\.thumb\.style\.transform = 'translateX\(' \+ b\.left \+ 'px\)';/.test(sync));
    ok('...and it takes the tab\'s radius on every tab (split or not)',
      /e\.thumb\.style\.borderRadius = b\.radius \|\| ''/.test(sync));
    ok('...keeping the diagonal clip only for a split half',
      /e\.thumb\.style\.clipPath = b\.half \? scDockDividerPoly\(b\) : '';/.test(sync));

    const poly = grab('scDockDividerPoly');
    ok('the split polygon has no inset: it clips the full tab box',
      /var box = \{ left: b\.vleft, top: b\.vtop, right: b\.vright, bottom: b\.vbottom \};/.test(poly) &&
      !/vleft \+ 4/.test(poly));
    ok('...and never pushes a corner twice',
      /if\(\(fp > 0 && fq < 0\) \|\| \(fp < 0 && fq > 0\)\)\{/.test(poly));
  }

  // =======================================================================
  console.log('\n3. Driven: the box, the polygon and the writer');
  {
    // scDockPillBox over a split half: full pill box + tab radius.
    const boxSrc = grab('scDockPillBox');
    const sandbox = {
      scDockSplitHalf: function (t) { return (t && (t.id === 'studioHalf' || t.id === 'toolsHalf')) ? { ids: ['studioHalf', 'toolsHalf'], edge: 0.5, line: function (xn, yn) { return xn - yn; } } : null; },
      getComputedStyle: function () { return { borderRadius: '14px' }; },
      console: console
    };
    vm.createContext(sandbox);
    vm.runInContext(boxSrc + '\nthis.__box = scDockPillBox;', sandbox);
    const strip = { getBoundingClientRect: function () { return { left: 0, top: 789 }; }, clientLeft: 0, clientTop: 1 };
    const half = { id: 'studioHalf', parentNode: { getBoundingClientRect: function () { return { left: 238, top: 796, width: 92, height: 42 }; } } };
    let b = sandbox.__box(half, strip);
    ok('driven: the split half\'s highlight box is the whole 92x42 tab',
      b.left === 238 && b.top === 6 && b.width === 92 && b.height === 42, JSON.stringify(b));
    ok('driven: ...and it carries the tab\'s 14px radius', b.radius === '14px', b.radius);
    ok('driven: ...with the half and divider intact', b.half === -1 && !!b.line && !!b.pill);
    const plain = { id: 'homeBtn', getBoundingClientRect: function () { return { left: 10, top: 796, width: 70, height: 42 }; } };
    b = sandbox.__box(plain, strip);
    ok('driven: a plain tab\'s highlight box is the whole 70x42 tab, radius 14px from the tab',
      b.left === 10 && b.top === 6 && b.width === 70 && b.height === 42 && b.half === null && b.radius === '14px', JSON.stringify(b));

    // scDockDividerPoly: flush lower-left triangle for Studio's half, no duplicate points.
    const polySrc = grab('scDockDividerPoly');
    const psb = { console: console };
    vm.createContext(psb);
    vm.runInContext(polySrc + '\nthis.__poly = scDockDividerPoly;', psb);
    const line = function (xn, yn) { return xn - yn; };
    const fb = { half: -1, line: line, vleft: 238, vtop: 796, vright: 330, vbottom: 838,
      pill: { left: 238, top: 796, width: 92, height: 42 } };
    const p = psb.__poly(fb);
    ok('driven: the split highlight polygon runs corner to corner (no inset)',
      p === 'polygon(0.0% 0.0%, 100.0% 100.0%, 0.0% 100.0%)', p);
    ok('driven: ...with exactly three points (no duplicated corners)',
      p.split(',').length === 3, p);
    const fb2 = { half: 1, line: line, vleft: 238, vtop: 796, vright: 330, vbottom: 838,
      pill: { left: 238, top: 796, width: 92, height: 42 } };
    const p2 = psb.__poly(fb2);
    ok('driven: the other half is the upper-right triangle, also flush',
      p2 === 'polygon(0.0% 0.0%, 100.0% 0.0%, 100.0% 100.0%)', p2);

    // scDockPillSync: writed style matches the full tab box.
    const sync = grab('scDockPillSync');
    const thumb = { style: {}, getBoundingClientRect: function () { return {}; } };
    const track = { style: {} };
    const mk = function (id) { return { id: id, classList: { toggle: function () {} }, getBoundingClientRect: function () { return {}; } }; };
    const sb = {
      scDockPillOn: true,
      scDockPillEls: function () { return { strip: { getBoundingClientRect: function () { return { left: 0, top: 0 }; }, clientLeft: 0, clientTop: 0 }, track: track, thumb: thumb }; },
      scDockPillMeasure: function () { return [{ left: 10, top: 0, width: 60, height: 40, right: 70 }]; },
      scDockPillHotEl: mk('studioHalf'),
      scDockPillRest: function () { return null; },
      scDockPillBox: function () { return { left: 238, top: 7, width: 92, height: 42, right: 330, bottom: 49, half: -1, radius: '14px' }; },
      scDockDividerPoly: function () { return 'polygon(flush)'; },
      console: console
    };
    vm.createContext(sb);
    vm.runInContext(sync + '\nthis.__sync = scDockPillSync;', sb);
    sb.__sync();
    const st = thumb.style;
    ok('driven: the writer fills the tab: width 92, height 42, top 7, left 238',
      st.width === '92px' && st.height === '42px' && st.top === '7px' && st.transform === 'translateX(238px)', JSON.stringify(st));
    ok('driven: ...wears the tab\'s radius and the split diagonal',
      st.borderRadius === '14px' && st.clipPath === 'polygon(flush)', JSON.stringify(st));

    // And a plain tab gets no clip at all.
    sb.scDockPillHotEl = mk('homeBtn');
    sb.scDockPillBox = function () { return { left: 10, top: 7, width: 70, height: 42, right: 80, bottom: 49, half: null, radius: '13px' }; };
    sb.__sync();
    ok('driven: a plain tab gets the flush box, 13px radius and no clip',
      thumb.style.width === '70px' && thumb.style.height === '42px' &&
      thumb.style.transform === 'translateX(10px)' && thumb.style.borderRadius === '13px' &&
      thumb.style.clipPath === '', JSON.stringify(thumb.style));
  }
})().catch(function (e) { console.error(e); process.exitCode = 1; }).then(function () {
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  if (fail) process.exitCode = 1;
});
