#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
src=products/mobile
tmp=$1
targets=${LUMA_TARGETS:-"office cut code"}
if [[ " $targets " == *" code "* ]]; then
node_modules/.bin/esbuild "$src/python-worker.js" --bundle --minify --target=chrome100 --format=esm --define:import.meta.url=self.location.href --external:node:* --external:crypto --external:fs --external:path --external:url --outfile="$tmp/python.txt"
node_modules/.bin/esbuild "$src/language-worker.js" --bundle --minify --target=chrome100 --outfile="$tmp/ts.txt"
fi
for app in $targets; do
 node_modules/.bin/esbuild "$src/$app.js" --inject:"$src/compat.js" --loader:.ttf=base64 --alias:luma-typescript="$tmp/ts.txt" --alias:luma-python-runner="$tmp/python.txt" --bundle --minify --legal-comments=inline --target=chrome66 --outfile="$tmp/$app.js"
done
