#!/bin/sh
# Run before each push: sets the version shown at the bottom of the library and used by the service worker cache.
cd "$(dirname "$0")/.." || exit 1
v=$(date -u +%Y.%m.%d-%H%M)
printf "// Set by tools/stamp-version.sh before each push. Shown at the bottom of the library; also names the offline cache.\nself.PP_VERSION = '%s';\n" "$v" > version.js
echo "version $v"
