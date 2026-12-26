#!/usr/bin/env bash
# Run npm ci first. Vite embeds the separately signed companion APK and local face models.
set -euo pipefail
cd "$(dirname "$0")/.."
version=2.3.1
companion=H26.12.11
cc=${MINGW_CC:-x86_64-w64-mingw32-gcc-posix}
windres=${MINGW_WINDRES:-x86_64-w64-mingw32-windres}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
npm run build
cmp "LumaConnect_Android/LumaConnect_$companion.apk" "dist/LumaConnect_$companion.apk"
go test ./...
core=github.com/Tveexty/L_H-3.0/internal/core
out=${LUMA_OUT_DIR:-builds/$version}
companion_hash=""
if [[ -f "$out/LumaBrowser.exe" ]]; then
  companion_hash=$(sha256sum "$out/LumaBrowser.exe" | cut -d' ' -f1)
fi
for edition in base pro; do
  level=asInvoker
  if [[ $edition == pro ]]; then level=requireAdministrator; fi
  cat > "$tmp/host.manifest" <<XML
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity type="win32" name="LumaOS" version="${version}.0" processorArchitecture="amd64"/>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security><requestedPrivileges><requestedExecutionLevel level="$level" uiAccess="false"/></requestedPrivileges></security>
  </trustInfo>
</assembly>
XML
  printf '1 24 "%s/host.manifest"\n1 ICON "%s/public/favicon.ico"\n' "$tmp" "$PWD" > "$tmp/host.rc"
  "$windres" --preprocessor="$cc" --preprocessor-arg=-E --preprocessor-arg=-xc \
    -i "$tmp/host.rc" -O coff -o "$tmp/host.o"
  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -buildvcs=false -trimpath \
    -ldflags="-s -w -H=windowsgui -X main.KernelEdition=$edition -X $core.KernelChannel=stable -X $core.browserCompanionHash=$companion_hash" \
    -o "$tmp/subsystem.exe" .
  LUMA_CHANNEL=stable LUMA_BETA_VERSION="" LUMA_EDITION="$edition" LUMA_OS_VERSION="$version" \
    LUMA_EMBEDDED_SUBSYSTEM="$tmp/subsystem.exe" rustc --edition=2021 --target=x86_64-pc-windows-gnu \
    -C linker="$cc" -C opt-level=s -C panic=abort -C strip=symbols -C link-arg="$tmp/host.o" \
    rust_kernel/src/main.rs -o "$tmp/LumaOS_${version}_${edition^}.exe"
done
mkdir -p "$out"
mv "$tmp"/LumaOS_*.exe "$out/"
