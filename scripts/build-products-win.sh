#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$PWD/builds/2.2.0
for project in products/store/LumaStore.csproj browser/LumaBrowser.csproj;do
  dotnet publish "$project" -c Release -r win-x64 -o "$out" -p:NuGetAudit=false "$@"
done
sha256sum "$out/LumaBrowser.exe" | cut -d' ' -f1 >internal/core/browser_release.sha256
