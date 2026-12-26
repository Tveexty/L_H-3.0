#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# The shell and the Store share the signed Windows feed. CI consumes the published
# feed without signing material and must never replace release binaries.
if [[ -n "${LUMA_OUT_DIR:-}" ]]; then
  out="$LUMA_OUT_DIR"
elif [[ -n "${LUMA_CATALOG_KEY:-}" ]]; then
  node scripts/build-addons.mjs
  python3 scripts/sign-catalog.py --apps
  out=$PWD/builds/2.3.0
else
  out=$PWD/build/windows
fi
mkdir -p "$out"
projects=${LUMA_PROJECTS:-"products/store/LumaStore.csproj browser/LumaBrowser.csproj"}
for project in $projects; do
  dotnet publish "$project" -c Release -r win-x64 -o "$out" -p:NuGetAudit=false "$@"
done
# Do not overwrite the pinned SHA-256 of the still-published browser.
if [[ -f "$out/LumaBrowser.exe" ]]; then
  sha256sum "$out/LumaBrowser.exe" | cut -d' ' -f1 > "$out/LumaBrowser.sha256"
fi
