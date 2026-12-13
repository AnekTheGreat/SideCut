#!/usr/bin/env python3
"""91.7.1 - the page must not crash when an update runs in the same window.

91.7 defined window.__scDuckMaster with Object.defineProperty and no
`configurable`, so the property the 91.6.2 page had already defined could not be
defined again. The over-the-air page threw "Cannot redefine property:
__scDuckMaster", the app rolled 91.7 back, and rolling forward hit the same
throw. The property is now defined only when it is absent, and the new definition
is configurable.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "index.html"
SW = ROOT / "sw.js"
CHECK = "--check" in sys.argv

src = PAGE.read_text(encoding="utf-8")
out = src

def ensure(text, old, new, label, count=1):
    if new and new in text:
        return text
    if old not in text:
        sys.exit("FATAL: " + label + " not found")
    return text.replace(old, new, count)

old_def = "  Object.defineProperty(window, '__scDuckMaster', { get: function(){ return scDuckMaster; } });"
new_def = """  // 91.7.1 - THE UPDATE MUST NOT CRASH ON ITS OWN SECOND LOAD.
  // The old page defined this as non-configurable. An OTA page that runs in the
  // same window then threw "Cannot redefine property: __scDuckMaster", and the
  // app rolled the update back. Define it only when it is absent, and make the
  // new definition configurable so a later update can replace it.
  try{
    if(!Object.prototype.hasOwnProperty.call(window, '__scDuckMaster')){
      Object.defineProperty(window, '__scDuckMaster', { get: function(){ return scDuckMaster; }, configurable: true });
    }
  }catch(_eDuckMaster){}"""
out = ensure(out, old_def, new_def, "__scDuckMaster definition")

out = ensure(out, "const APP_VERSION = '91.7';", "const APP_VERSION = '91.7.1';", "APP_VERSION")
entry = """    { version: '91.7.1', date: 'December 13, 2026', title: 'The update no longer crashes the app when it loads', items: [
      '[FULL] The page no longer tries to define a property the page already has, so an over-the-air update cannot stop the app with "Cannot redefine property".',
      '[FULL] The Download album and song buttons from 91.7 are still here.',
      'This is the page, so it arrives over the air - no new APK is needed.'
    ] },
"""
needle = "    { version: '91.7', date: 'December 13, 2026', title: 'Album History downloads a whole album, and Singles downloads a song', items: ["
out = ensure(out, needle, entry + needle, "91.7 changelog entry")

sw = SW.read_text(encoding="utf-8")
sw_out = ensure(sw, "const CACHE_NAME = 'sidecut-shell-v91.7';", "const CACHE_NAME = 'sidecut-shell-v91.7.1';", "sw cache")

if CHECK:
    sys.exit(0 if (out == src and sw_out == sw) else 1)
PAGE.write_text(out, encoding="utf-8")
SW.write_text(sw_out, encoding="utf-8")
print("patch-9171: applied")
