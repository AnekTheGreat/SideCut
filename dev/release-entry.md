## 91.7.4 ({{STAMP}}): the second source stays out of the Play build

**A LICENSING BUG THE 91.7.3 FALLBACK INTRODUCED.** The open-catalogue search added in 91.7.3 is not
license-filtered - it asks `mediatype:(audio)` and ranks by downloads - and both of its call sites live in
`scSpToBuffer`, which the Play build shares. A Play page built from that page would have searched, and could
have saved, an upload that is not openly licensed, while the Play page promises openly-licensed catalogs only.

**BOTH CALL SITES ARE NOW GATED.** The search fallback and the second-source walk run only when `SC_IS_PLAY` is
false. The full build is unchanged: the same second source, under the same title, artist and length gates. The
Play build never asks the unrestricted search, so it can never save a non-licensed upload - now, or in a later
Play release built from this page.

**FULL BUILD ONLY.** This release carries `dev/full-only-release`, so `deploy.yml` rebuilt `ota/` and left
`ota-play/` at 91.6.2. Regular SideCut gets no update.

### What was checked, and what was not

Checked: `python3 dev/patch-9174.py` applies to the 91.7.3 page and its `--check` passes (idempotent); it
rebuilds the tested page byte-for-byte from a clean 91.7.3 tree; all seven inline scripts parse;
`node dev/check-9172.cjs`, `node dev/check-9173.cjs` and `node dev/check-9174.cjs` all pass on the 91.7.4
page, and the first two also pass on the 91.7.3 page (the 9173 harness now reads "91.7.3 or later" for the
version and the shell cache, because 91.7.4 moves both on).

Not checked: the phone. No download was run on the device after this release, and the Play build was not
built or run - the guard is proven by the page text, not by a Play APK.

Bundles on this release: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes** (unchanged at 91.6.2).
