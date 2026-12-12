// Builds dev/_probe-9160.html from the SHIPPED page: the same stylesheet, the same
// scFillAt / scFillTimes, and rows painted the way scPaceWords paints them. Static
// moments, so a screenshot shows exactly what the wipe looks like at that second.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function sliceFn(name) {
  const key = 'function ' + name + '(';
  const start = page.indexOf(key);
  if (start < 0) throw new Error('missing ' + name);
  let depth = 0, started = false;
  for (let k = page.indexOf('{', start + key.length); k < page.length; k++) {
    if (page[k] === '{') { depth++; started = true; }
    else if (page[k] === '}') { depth--; if (started && depth === 0) return page.slice(start, k + 1); }
  }
  throw new Error('unterminated ' + name);
}
const styles = (page.match(/<style[\s\S]*?<\/style>/g) || []).join('\n');

const html = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${styles}
<style>
  body{ background:#0a0a0e; margin:0; padding:20px 18px 40px; font-family:system-ui,sans-serif; }
  #lyricsText{ font-size:27px; line-height:1.55; font-weight:600; color:var(--ink-dim); }
  .lyric-line{ margin:0 0 6px; }
  .cap{ color:#8a8577; font:10.5px 'JetBrains Mono',monospace; letter-spacing:1.6px; margin:18px 0 2px; text-transform:uppercase; }
</style></head><body>
<div class="cap">"sunroof", one second, at 0.15s</div>
<div id="l1" class="lyrics" style="--lyricsText:none"></div>
<div class="cap">...at 0.55s</div>
<div id="l2" class="lyrics"></div>
<div class="cap">...at 1.00s - the last letter is full when the word ends</div>
<div id="l3" class="lyrics"></div>
<div class="cap">a row: 4 words over 4 s, at 3.85s (last word still filling)</div>
<div id="l4" class="lyrics"></div>
<div class="cap">...at 4.00s - every word of the row reaches its end</div>
<div id="l5" class="lyrics"></div>
<script>
${sliceFn('scFillAt')}
${sliceFn('scFillTimes')}
function build(host, words) {
  host.innerHTML = '<div id="lyricsText" class="ll-on"><div class="lyric-line">' + words.map(function (w, wi) {
    return '<span class="lyric-word">' + w.split('').map(function (c) {
      return '<span class="lyric-letter">' + c + '</span>';
    }).join('') + '</span>' + (wi < words.length - 1 ? ' ' : '');
  }).join('') + '</div></div>';
  return Array.from(host.querySelectorAll('.lyric-word'));
}
function paint(words, wordIdx, litFrom, litTo, now) {
  var pairs = scFillTimes(null, litFrom, litTo, words[wordIdx].textContent.split('').map(function () { return 1; }));
  words.forEach(function (w, wi) {
    var ls = w.querySelectorAll('.lyric-letter');
    if (wi !== wordIdx) {
      var v = wi < wordIdx ? '1' : '0';
      ls.forEach(function (l) { l.style.setProperty('--lf', v); });
      return;
    }
    if (wi < wordIdx) return;
    ls.forEach(function (l, li) {
      var pr = pairs[li] || { t0: litFrom, t1: litTo };
      l.style.setProperty('--lf', String(scFillAt(now, pr.t0, pr.t1)));
    });
  });
}
var one = ['sunroof'];
var w1 = build(document.getElementById('l1'), one); paint(w1, 0, 0, 1, 0.15);
var two = build(document.getElementById('l2'), one); paint(two, 0, 0, 1, 0.55);
var three = build(document.getElementById('l3'), one); paint(three, 0, 0, 1, 1.00);
var row = ['I', 'got', 'my', 'sunroof'];
var four = build(document.getElementById('l4'), row); paint(four, 3, 3, 4, 3.85);
var five = build(document.getElementById('l5'), row); paint(five, 3, 3, 4, 4.00);
window.__lastFill = five[3].querySelectorAll('.lyric-letter');
window.__lastFillValue = window.__lastFill[window.__lastFill.length - 1].style.getPropertyValue('--lf');
</script></body></html>`;

fs.writeFileSync(path.join(ROOT, 'dev/_probe-9160.html'), html);
console.log('wrote dev/_probe-9160.html');
