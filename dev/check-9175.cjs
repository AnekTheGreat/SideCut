// 91.7.5 - the second source asks for the song, not the album.
//
// The catalogue search requires every word to appear in an item's title or
// creator. "Divide" is not in "Shape Of You" by Ed Sheeran, so the 91.7.4 query
// returned no documents and the fallback never found the upload that was there.
//
// What it proves:
//   * the query is title + artist, never the album;
//   * a title-only retry exists for an uncredited uploader;
//   * every inline script still PARSES (a stray apostrophe in a changelog
//     string shipped once; this check is why it cannot ship again);
//   * the version moved on.
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

const fails = [];
function check(name, cond, extra) {
  if (cond) { console.log('PASS ' + name); return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
  console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
}

check(
  'the catalogue query is title + artist',
  html.includes("var query = [title, artist].filter(function(p){ return !!String(p || '').trim(); }).join(' ');"),
  'the query still carries the album'
);
check(
  'the catalogue walk does not hand the album to the search',
  !/var query = \[title, artist, album\][^\n]*\n\s*var cands = await scArchiveCandidates/.test(html),
  'the album is still in the catalogue query'
);
check(
  'a title-only retry exists',
  html.includes('if((!cands || !cands.length) && title && artist) cands = await scArchiveCandidates(title, artist);')
);
check(
  'the search fallback also asks title + artist',
  html.includes("var _archC = await scArchiveCandidates([title, artist].filter(function(p){ return !!String(p || '').trim(); }).join(' '), artist);")
);
check('the page is 91.7.5', html.includes("const APP_VERSION = '91.7.5';"));
check('the changelog carries 91.7.5', html.includes("{ version: '91.7.5'"));
check('the shell cache moved to 91.7.5', sw.includes('sidecut-shell-v91.7.5'));

// Every inline script must parse. This is the check that was missing when a
// changelog string carried an apostrophe inside single quotes.
const re = /<script[^>]*>([\s\S]*?)<\/script>/g;
let m, n = 0, bad = 0, firstErr = '';
while ((m = re.exec(html))) {
  const code = m[1];
  if (!code.trim()) continue;
  n++;
  try { new Function(code); } catch (e) { bad++; firstErr = firstErr || ('block ' + n + ': ' + e.message); }
}
check('all inline scripts parse', bad === 0 && n === 7, bad ? firstErr : ('blocks ' + n));

if (fails.length) {
  console.log('\n' + fails.length + ' check(s) failed');
  process.exit(1);
}
console.log('\nall 9175 checks passed');
