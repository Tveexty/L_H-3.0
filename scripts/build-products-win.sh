#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=${LUMA_OUT_DIR:-$PWD/builds/browser-3.2.0}
projects=${LUMA_PROJECTS:-"products/store/LumaStore.csproj browser/LumaBrowser.csproj"}
for project in $projects;do
  dotnet publish "$project" -c Release -r win-x64 -o "$out" -p:NuGetAudit=false "$@"
done
if [[ -f "$out/LumaBrowser.exe" ]]; then
  sha256sum "$out/LumaBrowser.exe" | cut -d' ' -f1 >internal/core/browser_release.sha256
fi
