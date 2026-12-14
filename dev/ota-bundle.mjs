// Regenerates the published OTA bundle in ota/ from the current index.html.
//
// This matters more than it looks: GitHub Pages on this repo is in LEGACY
// mode (source: branch main, path /), so it serves the files committed to the
// repo — the artifact the deploy workflow uploads is ignored. Anything that
// needs to reach an installed app over the air therefore has to be committed
// to ota/, which is exactly the step that was being missed: the committed
// bundle sat at v57.5 while the app moved on to 58.x, so every installed app
// saw a manifest that was older than itself and nothing ever installed.
//
//   node dev/ota-bundle.mjs          # regenerate ota/update.zip + manifests
//   node dev/ota-bundle.mjs --check   # verify ota/ matches index.html (CI)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

// Bundled into the zip: the app page, its service worker, the web manifest, the
// icons the manifest points at and the OTA client itself. If the client is left
// out, an installed bundle can never check for the next update.
export const OTA_FILES = ['index.html', 'sw.js', 'manifest.json', 'icon-192.png', 'icon-512.png', 'dev/native-updates.js'];

function readVersion(src) {
  const m = src.match(/const APP_VERSION = '([^']+)'/);
  return m ? m[1] : null;
}
function readNotes(src, version) {
  const block = src.match(/const CHANGELOG = \[([\s\S]*?)\n  \];/);
  if (!block) return { notes: [], date: '' };
  let entries = [];
  try {
    entries = eval('[' + block[1] + ']');
  } catch (err) {
    return { notes: [], date: '' };
  }
  const e = entries.find((x) => String(x.version) === String(version)) || entries[0];
  if (!e) return { notes: [], date: '' };
  // 92.1.0 - a silent release publishes no notes: nothing personal has a
  // way into the bundle.
  if (e.silent) return { notes: [], date: e.date ? String(e.date) : '', silent: true };
  // [FULL]-marked items are this channel's own notes: strip the marker.
  //
  // STREAMING IS NOT ONE OF THEM. The shelf is its own thing inside the app, and
  // this channel is the one every sideloaded install reads - the build the owner
  // calls regular, which never asked to be told about it. So a streaming note is
  // dropped here whether or not it carries the marker (80.6.11's first three did
  // not, which is exactly how they reached the update card), and a release whose
  // notes were all about it publishes one honest line instead. This is the update
  // card only: the app's own what's-new log is untouched.
  const shown = (e.items || [])
    .map((it) => (typeof it === 'string' && it.startsWith('[FULL] ')) ? it.slice(7) : it)
    .filter((it) => typeof it !== 'string' || !/(streaming|streams?\b|from the source|pinned artist)/i.test(it));
  const notes = (shown.length ? shown : ['Fixes and improvements under the hood.']).slice(0, 6);
  return { notes, date: e.date ? String(e.date) : '' };
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const version = readVersion(html);
if (!version) {
  console.error('ota-bundle: could not read APP_VERSION from index.html');
  process.exit(1);
}
const { notes, date, silent } = readNotes(html, version);

function readManifest() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'ota/updates.json'), 'utf8'));
  } catch (e) {
    return null;
  }
}

if (CHECK) {
  const man = readManifest();
  const problems = [];
  if (!man) problems.push('ota/updates.json is missing');
  else {
    if (String(man.version) !== String(version)) {
      problems.push(`ota/updates.json is v${man.version} but index.html is v${version}`);
    }
    if (!Array.isArray(man.notes) || (!man.notes.length && !silent)) problems.push('ota/updates.json has no patch notes');
  }
  // The zip must actually contain what a bundle needs.
  try {
    const list = execFileSync('unzip', ['-Z1', path.join(ROOT, 'ota/update.zip')], { encoding: 'utf8' }).split('\n').filter(Boolean);
    const missing = OTA_FILES.filter((f) => list.indexOf(f) === -1);
    if (missing.length) problems.push('ota/update.zip is missing: ' + missing.join(', '));
    const zipped = execFileSync('unzip', ['-p', path.join(ROOT, 'ota/update.zip'), 'index.html'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const zipVersion = readVersion(zipped);
    if (String(zipVersion) !== String(version)) {
      problems.push(`the index.html inside ota/update.zip is v${zipVersion} but index.html is v${version}`);
    }
    const embeddedManifest = JSON.parse(execFileSync('unzip', ['-p', path.join(ROOT, 'ota/update.zip'), 'manifest.json'], { encoding: 'utf8' }));
    const zipSize = fs.statSync(path.join(ROOT, 'ota/update.zip')).size;
    if (embeddedManifest.size !== zipSize) {
      problems.push(`manifest.json inside ota/update.zip says ${embeddedManifest.size} bytes but the zip is ${zipSize} bytes`);
    }
    if (String(embeddedManifest.version) !== String(version)) {
      problems.push(`manifest.json inside ota/update.zip is v${embeddedManifest.version} but index.html is v${version}`);
    }

  } catch (e) {
    problems.push('could not read ota/update.zip: ' + (e && e.message));
  }
  if (problems.length) {
    console.error('ota-bundle --check FAILED — the published bundle is stale:');
    problems.forEach((p) => console.error('  • ' + p));
    console.error('Fix: run `node dev/ota-bundle.mjs` and commit ota/.');
    process.exit(1);
  }
  console.log(`ota-bundle --check OK — ota/ is v${version} and complete (${notes.length} notes).`);
  process.exit(0);
}

// Build the zip in a temp dir so entries sit at the zip root (the plugin unpacked
// them relative to the bundle root before).
//
// Every staged file gets the SAME fixed timestamp before zipping: a zip records
// each entry's mtime in its header, so otherwise the bundle's bytes changed on
// every run even when nothing about the app did — which made the CI publish step
// re-commit the bundle (and start another Android build) after every single push.
const FIXED_MTIME = new Date('2020-01-01T00:00:00Z');
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'sidecut-ota-'));
for (const f of OTA_FILES) {
  const src = path.join(ROOT, f);
  if (!fs.existsSync(src)) throw new Error('missing OTA file: ' + f);
  const dst = path.join(stage, f);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  fs.utimesSync(dst, FIXED_MTIME, FIXED_MTIME);
}
fs.mkdirSync(path.join(ROOT, 'ota'), { recursive: true });
const zipPath = path.join(ROOT, 'ota/update.zip');
fs.rmSync(zipPath, { force: true });
const manifestIndex = OTA_FILES.indexOf('manifest.json');
const beforeManifest = OTA_FILES.slice(0, manifestIndex);
const afterManifest = OTA_FILES.slice(manifestIndex + 1);
if (beforeManifest.length) {
  execFileSync('zip', ['-q', '-r', '-X', zipPath, ...beforeManifest], { cwd: stage, stdio: 'inherit' });
}
// Store the self-describing manifest without compression: its numeric size field
// then cannot change the ZIP size and create a one-byte fixed-point oscillation.
execFileSync('zip', ['-q', '-X', '-0', zipPath, 'manifest.json'], { cwd: stage, stdio: 'inherit' });
if (afterManifest.length) {
  execFileSync('zip', ['-q', '-r', '-X', zipPath, ...afterManifest], { cwd: stage, stdio: 'inherit' });
}
fs.rmSync(stage, { recursive: true, force: true });

const size = fs.statSync(zipPath).size;
const manifest = { version, url: 'update.zip', size, notes, date };
fs.writeFileSync(path.join(ROOT, 'ota/updates.json'), JSON.stringify(manifest));
// Legacy path kept in step (older clients looked for SideCut-web.zip).
fs.copyFileSync(zipPath, path.join(ROOT, 'ota/SideCut-web.zip'));
fs.writeFileSync(path.join(ROOT, 'ota/manifest.json'), JSON.stringify({ version, url: 'SideCut-web.zip', size, notes, date }));
// The copy at the repo root was the very first manifest location; keep it current
// so no client left pointing at it is ever told about an older version.
// The root copy must point at the real bundle: an older client resolves
// update.zip relative to the repository root, where no zip is published.
fs.writeFileSync(path.join(ROOT, 'updates.json'), JSON.stringify({ ...manifest, url: 'ota/update.zip' }));
// The root manifest.json is the same legacy descriptor under its older name - the
// one an install that has never updated looks for, and the copy the bundle carries
// inside itself. Writing it here is what keeps `--check` from comparing the bundle
// against the manifest of a release two versions back.
fs.writeFileSync(path.join(ROOT, 'manifest.json'), JSON.stringify({ ...manifest, url: 'ota/update.zip' }));

console.log(`ota-bundle: v${version} · ${size} bytes · ${notes.length} notes`);
console.log('  ota/update.zip  (index.html, sw.js, manifest.json, icons, dev/native-updates.js)');
console.log('  ota/updates.json + ota/manifest.json + updates.json');
