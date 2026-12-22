#!/bin/sh
# Joins src/app/*.js, in name order, into app.js (the file the app loads). Run by tools/stamp-version.sh.
# The files share one scope: they are pieces of one script, not modules.
# app.js itself is never edited by hand; src/app.sum tells when that happened, so the edit isn't lost unnoticed.
cd "$(dirname "$0")/.." || exit 1
sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -c1-64; }
{ printf "(() => {\n'use strict';\n"; cat src/app/*.js; printf '})();\n'; } > app.js.tmp || exit 1
if [ "$1" != --force ] && ! cmp -s app.js app.js.tmp && [ "$(sha app.js)" != "$(cat src/app.sum)" ]; then
  rm app.js.tmp
  echo "app.js was changed by hand (or by a merge). Make that change in src/app/ instead, then run tools/join-app.sh --force." >&2
  exit 1
fi
mv app.js.tmp app.js && sha app.js > src/app.sum
