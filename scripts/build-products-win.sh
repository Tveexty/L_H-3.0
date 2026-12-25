#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# The shell and the Store share the signed Windows feed. CI consumes the published
# feed without signing material and must never replace release binaries.
if [[ -n "${LUMA_CATALOG_KEY:-}" ]]; then
  node scripts/build-addons.mjs
  python3 scripts/sign-catalog.py --apps
  out=$PWD/builds/2.2.2
else
  out=$PWD/build/windows
  dotnet publish browser/LumaBrowser.csproj -c Release -r win-x64 -o "$out" -p:NuGetAudit=false "$@"
fi
dotnet publish products/store/LumaStore.csproj -c Release -r win-x64 -o "$out" -p:NuGetAudit=false "$@"
