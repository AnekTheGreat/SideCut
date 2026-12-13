#!/usr/bin/env python3
"""91.7 - Album History downloads a whole album, and Singles downloads a song.

The real patch is dev/patch-917.b64. It travels compressed so the file that has
to go through the GitHub API carries no quotes or backslashes that could be
mangled on the way. This wrapper unpacks it beside itself and runs it with the
same arguments (--check included).
"""
import base64
import gzip
import pathlib
import runpy

here = pathlib.Path(__file__).resolve().parent
real = here / "patch-917-real.py"
real.write_bytes(gzip.decompress(base64.b64decode((here / "patch-917.b64").read_text())))
runpy.run_path(str(real), run_name="__main__")
