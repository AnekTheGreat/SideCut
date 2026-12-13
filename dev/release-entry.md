## 91.7.1 ({{STAMP}}): the update no longer crashes the app when it loads

**THE CRASH.** 91.7 published `window.__scDuckMaster` with `Object.defineProperty` and no `configurable` flag. The 91.6.2 page had already defined the same property in the same window, so the 91.7 page threw `TypeError: Cannot redefine property: __scDuckMaster` during startup. The app rolled the update back, and rolling forward hit the same throw.

**THE FIX.** The property is defined only when it is absent, and the new definition is `configurable`. A page that runs over a page that already has the property now skips the definition instead of throwing. No reader of the property is affected.

**WHAT YOU KEEP.** The 91.7 download buttons are still here: Download album in an expanded Album History album, and a download button on every Singles row.

### What was checked, and what was not

Checked: `dev/patch-9171.py` applies to the 91.7 page and `--check` passes after it; all seven inline scripts parse; the live full page loads at 91.7.1 and `__scDuckMaster` is configurable; a second `defineProperty` succeeds; a non-configurable definition from an older page does not throw. **Not checked on a phone:** the OTA install itself was not run on a device.

Bundles on this release, both channels as they stand: `ota/update.zip` **{{ROOT}} bytes**, `ota-play/update.zip` **{{PLAY}} bytes**.
