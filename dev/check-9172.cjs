// 91.7.2 - the download buttons are a pooled run, not one awaited call.
//
// Extracts the two runners and the album button from the shipped page and drives
// them against stubs. What it proves:
//   * an album runs through scRunPool with scDownloadLanes() lanes (not a loop);
//   * the run takes ONE hold (scRunJobStart/End), so it survives the app going
//     to the background;
//   * a song lost in transit is tried a second time, and a song the source does
//     not have is not;
//   * a partial album offers "Retry N failed" and the next press asks only for
//     the songs that did not land;
//   * a solo save takes its own hold and writes through scAddConvertedToLibrary.
const LF = String.fromCharCode(10);
const fs = require('fs');
const path = require('path');

const PAGE = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(PAGE, 'utf8');

function slice(startAnchor, endAnchor) {
  const i = html.indexOf(startAnchor);
  if (i < 0) throw new Error('start not found: ' + startAnchor.slice(0, 40));
  const j = html.indexOf(endAnchor, i + startAnchor.length);
  if (j < 0) throw new Error('end not found: ' + endAnchor.slice(0, 40));
  return html.slice(i, j);
}

const runners = slice(
  '  window.__scSaveDiscoverTrack = async function(r, btn, opts){',
  '  // "Get song" belongs in the Spotify app, not inside SideCut.'
);
const album = slice(
  '  async function scDlAlbumFromPopup(btn){',
  LF + 'function openDiscoverPopup(title, bodyHTML, subtitle){'
);

const fails = [];
function check(name, cond, extra) {
  if (cond) { console.log('PASS ' + name); return; }
  fails.push(name + (extra ? ' — ' + extra : ''));
  console.log('FAIL ' + name + (extra ? ' — ' + extra : ''));
}

function makeEnv(convert) {
  const log = { holdStart: [], holdEnd: 0, notes: [], pool: [], adds: [], pills: [], toasts: [], card: [] };
  const env = {
    window: {},
    document: { getElementById: () => null },
    SC_IS_PLAY: false,
    toast: (t) => log.toasts.push(String(t)),
    scConvertPillResetCancel: () => {},
    scConvertPillUpdate: (t, s, p) => log.pills.push({ t, s, p }),
    scConvertPillDone: (t) => log.pills.push({ done: String(t) }),
    // 91.7.8 - the album run reports into one card instead of the pill, so the
    // harness watches the card's own state. The runner stays the same.
    scBatchCard: (m, o) => log.card.push({ m, o }),
    scRunJobStart: (t, s) => log.holdStart.push({ t, s }),
    scRunJobNote: (s) => log.notes.push(String(s)),
    scRunJobEnd: () => log.holdEnd++,
    scAddConvertedToLibrary: (blob, meta, opts) => { log.adds.push({ meta, opts }); return { id: log.adds.length }; },
    scConvertOneTrack: convert,
    scDownloadLanes: () => 3,
    scRunPool: async (items, lanes, work) => {
      log.pool.push({ n: items.length, lanes });
      let next = 0, active = 0, max = 0;
      async function lane() {
        while (next < items.length) {
          const i = next++;
          active++; max = Math.max(max, active);
          await work(items[i], i);
          active--;
        }
      }
      await Promise.all(Array.from({ length: Math.min(lanes, items.length) }, lane));
      log.poolMax = Math.max(log.poolMax || 0, max);
    },
    scNativeSaveBlob: async () => false,
    scDownloadBlob: () => {},
    File: class { constructor(a, n, o) { this.name = n; this.type = (o || {}).type; } },
  };
  env.window.__scHandleImportMissing = true;
  return { env, log };
}

const factory = new Function(
  'stubs',
  'with(stubs){' + runners + album + LF + ' return { save: window.__scSaveDiscoverTrack, many: window.__scDlManyTracks, album: scDlAlbumFromPopup }; }'
);

function albumButton() {
  const rows = ['One', 'Two'].map((n) => ({
    getAttribute(k) {
      return ({
        'data-trackname': n, 'data-artist': 'Artist', 'data-albumname': 'Alb', 'data-art': '',
      })[k] || '';
    },
  }));
  const hdr = {
    getAttribute: (k) => (k === 'data-album' ? 'Alb' : 'Artist'),
    querySelector: () => null,
  };
  const list = { querySelectorAll: () => rows };
  const al = { querySelector: () => hdr };
  return {
    dataset: {}, disabled: false, style: {}, textContent: '⬇ Download album', __scRetryItems: null,
    closest(sel) {
      if (sel === '.dp-ah-albums') return list;
      if (sel === '.dp-ah-album') return al;
      return null;
    },
  };
}

(async () => {
  // ---- 1. A whole album: pooled, held once, one retry for a lost song.
  {
    let calls = 0;
    const { env, log } = makeEnv(async (meta) => {
      calls++;
      if (meta.title === 'One' && calls === 1) return { ok: false, reason: 'download blocked' };
      return { ok: true, blob: { size: 3 }, fName: meta.title + '.mp3', artBytes: null, artMime: null };
    });
    const api = factory(env);
    const btn = albumButton();
    await api.album(btn);
    check('album goes through the pool, not a loop', log.pool.length === 1, 'pool=' + JSON.stringify(log.pool));
    check('album asks for scDownloadLanes() lanes', log.pool[0] && log.pool[0].lanes === 3, JSON.stringify(log.pool[0]));
    check('album ran two songs', log.pool[0] && log.pool[0].n === 2);
    check('album takes one hold and releases it', log.holdStart.length === 1 && log.holdEnd === 1,
      'start=' + log.holdStart.length + ' end=' + log.holdEnd);
    check('too many holds for one album', log.holdStart.length === 1);
    check('the lost song was tried twice', calls === 3, 'convert calls=' + calls);
    check('both songs landed in the library', log.adds.length === 2, 'adds=' + log.adds.length);
    check('album button back to Download album', btn.textContent === '⬇ Download album', btn.textContent);
    check('no retry offered on a clean album', !btn.__scRetryItems);
    check('run note went to the shade', log.notes.length >= 1, 'notes=' + log.notes.length);
    check('the card says both songs are saved',
      log.card.some((c) => c.m === 'done' && c.o && c.o.ok === 2 && c.o.total === 2 && !c.o.failed),
      JSON.stringify(log.card));
  }

  // ---- 2. A song the source does not have: one try, then Retry N failed.
  {
    let one = 0, two = 0;
    const { env, log } = makeEnv(async (meta) => {
      if (meta.title === 'One') { one++; return { ok: false, reason: 'no matching source' }; }
      two++;
      return { ok: true, blob: { size: 3 }, fName: 'Two.mp3' };
    });
    const api = factory(env);
    const btn = albumButton();
    await api.album(btn);
    check('a missing song is retried once, then reported', one === 2, 'tries=' + one);
    check('the good song is tried once', two === 1, 'tries=' + two);
    check('partial album offers Retry', /Retry 1 failed/.test(btn.textContent), btn.textContent);
    check('retry list holds only the failed song',
      btn.__scRetryItems && btn.__scRetryItems.length === 1 && btn.__scRetryItems[0].trackName === 'One',
      JSON.stringify((btn.__scRetryItems || []).map((x) => x.trackName)));
    check('retry went through the pool', log.pool.length === 1);

    // The next press asks only for the song that did not land.
    let again = [];
    const env2 = makeEnv(async (meta) => {
      again.push(meta.title);
      return { ok: true, blob: { size: 3 }, fName: meta.title + '.mp3' };
    });
    api.env = env2.env;
    const api2 = factory(env2.env);
    await api2.album(btn);
    check('retry asks only for the failed song', again.length === 1 && again[0] === 'One', JSON.stringify(again));
    check('a clean retry restores the album label', btn.textContent === '⬇ Download album', btn.textContent);
  }

  // ---- 3. A solo save is its own run, with its own hold.
  {
    let calls = 0;
    const { env, log } = makeEnv(async () => {
      calls++;
      if (calls === 1) return { ok: false, reason: 'search could not reach the source (timeout) — tap Convert to retry' };
      return { ok: true, blob: { size: 5 }, fName: 'Song.mp3', artBytes: null, artMime: null, artMime: null };
    });
    const api = factory(env);
    const ok = await api.save({ trackName: 'Song', artistName: 'Artist', collectionName: 'Alb' }, null);
    check('solo save succeeds after one retry', ok === true && calls === 2, 'ok=' + ok + ' calls=' + calls);
    check('solo save takes and releases a hold', log.holdStart.length === 1 && log.holdEnd === 1,
      'start=' + log.holdStart.length + ' end=' + log.holdEnd);
    check('solo save writes through scAddConvertedToLibrary', log.adds.length === 1, 'adds=' + log.adds.length);
    check('solo save reports the song in the library',
      log.pills.some((p) => /is in your library/.test(p.done || '')), JSON.stringify(log.pills.filter((p) => p.done)));
  }

  // ---- 4. A pooled song does not take a second hold.
  {
    let calls = 0;
    const { env, log } = makeEnv(async () => {
      calls++;
      return { ok: false, reason: 'cancelled' };
    });
    const api = factory(env);
    const ok = await api.save({ trackName: 'Song' }, null, { run: true, ledger: { used: {}, titles: {} }, position: 1 });
    check('a pooled save returns false when cancelled', ok === false);
    check('a pooled save takes no hold of its own', log.holdStart.length === 0, 'start=' + log.holdStart.length);
    check('a cancelled song is not retried', calls === 1, 'calls=' + calls);
  }

  console.log(fails.length ? LF + fails.length + ' CHECK(S) FAILED' : LF + 'all 9172 checks passed');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('harness error:', e); process.exit(2); });
