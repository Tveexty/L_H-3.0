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
KEYSTORE="$SCRIPT_DIR/luma_connect_release.jks"
OUT_APK="$SCRIPT_DIR/LumaConnect_2.0.apk"

rm -rf "$BUILD"
mkdir -p "$BUILD/res_flat" "$BUILD/gen" "$BUILD/obj" "$BUILD/dex"

echo "[1/6] Compiling Android resources with aapt2..."
"$BT/aapt2" compile --dir "$RES_DIR" -o "$BUILD/res_flat/res.zip"

echo "[2/6] Linking resources & generating R.java..."
"$BT/aapt2" link \
  -I "$PLATFORM" \
  --manifest "$MANIFEST" \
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

if [ ! -f "$KEYSTORE" ]; then
  echo "[6/6] Generating persistent Luma Connect release keystore (for seamless GitHub OTA upgrades)..."
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass lumaos2026 \
    -keypass lumaos2026 \
    -alias lumaconnect \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Luma OS Ecosystem, OU=Luma Connect, O=Luma OS, L=Moscow, C=RU"
fi

echo "[6/6] Signing APK with apksigner (v1 + v2 + v3)..."
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:lumaos2026 \
  --key-pass pass:lumaos2026 \
  --ks-key-alias lumaconnect \
  --out "$OUT_APK" \
  "$BUILD/aligned.apk"

"$BT/apksigner" verify --verbose "$OUT_APK"
rm -rf "$BUILD"
cp -f "$OUT_APK" "$SCRIPT_DIR/../LumaConnect_2.0.apk"
ls -lh "$OUT_APK" "$SCRIPT_DIR/../LumaConnect_2.0.apk"
