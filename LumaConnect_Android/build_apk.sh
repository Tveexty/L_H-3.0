#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK="${ANDROID_HOME:-/opt/android-sdk}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"

BUILD="$SCRIPT_DIR/build_native"
RES_DIR="$SCRIPT_DIR/app/src/main/res"
MANIFEST="$SCRIPT_DIR/app/src/main/AndroidManifest.xml"
JAVA_DIR="$SCRIPT_DIR/app/src/main/java/com/lumaos/connect"
OUT_APK="$SCRIPT_DIR/LumaConnect_H26.12.11.apk"

# Signing credentials MUST be supplied via environment variables (NEVER committed to git!):
#   export LUMA_KEYSTORE_PATH="/secure/path/luma_connect_release.jks"
#   export LUMA_KEYSTORE_PASS="..."
#   export LUMA_KEY_ALIAS="lumaconnect"
#   export LUMA_KEY_PASS="..."
KEYSTORE="${LUMA_KEYSTORE_PATH:-}"
KEYSTORE_PASS="${LUMA_KEYSTORE_PASS:-}"
KEY_ALIAS="${LUMA_KEY_ALIAS:-lumaconnect}"
KEY_PASS="${LUMA_KEY_PASS:-$KEYSTORE_PASS}"

if [ -z "$KEYSTORE" ] || [ -z "$KEYSTORE_PASS" ]; then
  echo "ERROR: Set LUMA_KEYSTORE_PATH and LUMA_KEYSTORE_PASS environment variables before signing a release APK." >&2
  echo "Generate a fresh private keystore outside git with:" >&2
  echo "  keytool -genkeypair -v -keystore ~/.luma_secrets/luma_connect_release.jks -alias lumaconnect -keyalg RSA -keysize 2048 -validity 10000" >&2
  exit 1
fi

rm -rf "$BUILD"
mkdir -p "$BUILD/res_flat" "$BUILD/gen" "$BUILD/obj" "$BUILD/dex"

echo "[1/6] Compiling Android resources with aapt2..."
"$BT/aapt2" compile --dir "$RES_DIR" -o "$BUILD/res_flat/res.zip"

echo "[2/6] Linking resources & generating R.java..."
"$BT/aapt2" link \
  -I "$PLATFORM" \
  --manifest "$MANIFEST" \
  --rename-manifest-package com.lumaos.connect.beta \
  --java "$BUILD/gen" \
  -o "$BUILD/unaligned.apk" \
  "$BUILD/res_flat/res.zip"

echo "[3/6] Compiling Java sources (target Android API 24-34)..."
javac -source 8 -target 8 \
  -classpath "$PLATFORM" \
  -d "$BUILD/obj" \
  "$BUILD/gen/com/lumaos/connect/R.java" \
  "$JAVA_DIR"/*.java

echo "[4/6] Dexing bytecode with d8..."
"$BT/d8" --min-api 24 --lib "$PLATFORM" --output "$BUILD/dex" $(find "$BUILD/obj" -name "*.class")

echo "[5/6] Packaging classes.dex & aligning APK..."
(cd "$BUILD/dex" && zip -q -u "$BUILD/unaligned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$BUILD/unaligned.apk" "$BUILD/aligned.apk"

echo "[6/6] Signing APK with apksigner (v1 + v2 + v3)..."
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass "env:LUMA_KEYSTORE_PASS" \
  --key-pass "env:LUMA_KEY_PASS" \
  --ks-key-alias "$KEY_ALIAS" \
  --out "$OUT_APK" \
  "$BUILD/aligned.apk"

"$BT/apksigner" verify --verbose "$OUT_APK"
rm -rf "$BUILD"
sha256sum "$OUT_APK"
ls -lh "$OUT_APK"
