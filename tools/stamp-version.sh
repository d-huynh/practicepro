#!/bin/sh
# Run as the last step before each push: sets the version shown at the bottom of the library and used by the service
# worker cache, plus a hash of every app file. The service worker only accepts files that match, so a file changed
# after stamping keeps phones on the previous version until the next stamp.
cd "$(dirname "$0")/.." || exit 1
./tools/join-app.sh || exit 1
now=$(date -u +%s)
v=$(date -u -d "@$now" +%Y.%m.%d-%H%M 2>/dev/null || date -u -r "$now" +%Y.%m.%d-%H%M)
built=$(date -u -d "@$now" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -r "$now" +%Y-%m-%dT%H:%M:%SZ)
files='index.html admin.html app.css themes.css theme.js i18n.js format.js app.js cloud.js config.js admin.js vendor/fflate.js vendor/pdfjs/pdf.min.js vendor/pdfjs/pdf.worker.min.js manifest.webmanifest icons/icon.svg icons/icon-192.png icons/icon-512.png icons/maskable-512.png icons/apple-touch-icon.png'
sha() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -c1-16; }
{
  printf "// Set by tools/stamp-version.sh before each push. Shown at the bottom of the library; also names the offline cache.\nself.PP_VERSION = '%s';\nself.PP_BUILT = '%s';\n" "$v" "$built"
  printf "// The app's files and their hashes, checked by sw.js before a new version is used.\nself.PP_FILES = {\n"
  for f in $files; do [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }; printf "  '%s': '%s',\n" "$f" "$(sha "$f")"; done
  printf "};\n"
} > version.js.tmp && mv version.js.tmp version.js || exit 1
echo "version $v"
