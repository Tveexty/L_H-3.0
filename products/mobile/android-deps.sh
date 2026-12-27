#!/usr/bin/env bash
set -euo pipefail
cache=${LUMA_MOBILE_CACHE:-"$HOME/.cache/luma-android"}
mkdir -p "$cache"
cd "$cache"
aar() {
  local path=$1 hash=$2 file=${1##*/}
  if [[ ! -f "$file.aar" ]]; then
    curl -fLsS --retry 2 "https://dl.google.com/dl/android/maven2/androidx/$path.aar" -o "$file.aar.part"
    mv "$file.aar.part" "$file.aar"
  fi
  echo "$hash  $file.aar" | sha256sum -c -
  unzip -p "$file.aar" classes.jar >"$file.jar"
}
aar webkit/webkit/1.10.0/webkit-1.10.0 fdc05992036d0665090b77d7050f9babce74dce95b5364c79026d1df4dc46aba
aar documentfile/documentfile/1.0.1/documentfile-1.0.1 9c53d24ce55e7836b44e5a85b3f6fa006fdf8742d4a1a80d8d432deea66108d1
aar core/core/1.6.0/core-1.6.0 875dbec888c91b05521575fd180cc08824d2c4d12b10b0261b4f9d6825214ef1
