#!/bin/sh
# Run before each push: sets the version shown at the bottom of the library and used by the service worker cache.
cd "$(dirname "$0")/.." || exit 1
now=$(date -u +%s)
v=$(date -u -d "@$now" +%Y.%m.%d-%H%M 2>/dev/null || date -u -r "$now" +%Y.%m.%d-%H%M)
built=$(date -u -d "@$now" +%Y-%m-%dT%H:%M:%SZ 2>/dev/null || date -u -r "$now" +%Y-%m-%dT%H:%M:%SZ)
printf "// Set by tools/stamp-version.sh before each push. Shown at the bottom of the library; also names the offline cache.\nself.PP_VERSION = '%s';\nself.PP_BUILT = '%s';\n" "$v" "$built" > version.js
echo "version $v"
