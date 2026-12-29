#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
version=${LUMA_MOBILE_VERSION:-1.6.0}
version_code=${LUMA_MOBILE_VERSION_CODE:-10600}
out=${LUMA_OUT_DIR:-$PWD/build/mobile-${version}-test}
src=products/mobile
tools=$ANDROID_HOME/build-tools/35.0.0
platform=$ANDROID_HOME/platforms/android-34/android.jar
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{classes,dex,assets,res/drawable,res/xml} "$out"
cache=${LUMA_MOBILE_CACHE:-"$HOME/.cache/luma-android"}
bash "$src/android-deps.sh"
libs=("$cache"/{core-1.6.0,webkit-1.10.0,documentfile-1.0.1}.jar)
cpj=$(IFS=:; echo "${libs[*]}")
echo '<paths><cache-path name="shared" path="share/"/></paths>' > "$tmp/res/xml/share_paths.xml"
javac -Xlint:-options --release 8 -classpath "$platform:$cpj" -d "$tmp/classes" "$src"/*.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$tmp/dex" "$tmp"/classes/os/luma/editors/*.class "${libs[@]}"
cp "$src"/{style.css,index.html} "$tmp/assets/"
# A test build must never replace an artifact in the published tree.
dest=$(realpath "$out")
is_published=0
if [[ "$dest" == */mobile-1.3.0 || "$dest" == */mobile-1.4.0 || "$dest" == */mobile-1.5.0 || "$dest" == "$PWD"/builds/* || "$dest" == "$PWD"/builds ]]; then
 is_published=1
 echo "Select a separate test APK directory" >&2; exit 2
fi
if [[ "${LUMA_TEST_SIGNER:-0}" == "1" && "$is_published" == "1" ]]; then
 echo "LUMA_TEST_SIGNER is forbidden for published builds" >&2; exit 2
fi
targets=(office cut)
if [[ ${1:-} == code ]]; then
 # Keep the standalone 1.3 toolchain separate from the test APKs.
 version=1.3.0
 version_code=10300
 targets=(code)
 ndk=${ANDROID_NDK_HOME:?Android NDK r27c required}
 for spec in arm64-v8a:aarch64 armeabi-v7a:armv7a x86_64:x86_64 x86:i686;do
  abi=${spec%:*}
  triple=${spec#*:}-linux-android
  if [[ $abi == armeabi-v7a ]];then triple+=eabi;fi
  mkdir -p "$tmp/code/lib/$abi"
  "$ndk/toolchains/llvm/prebuilt/linux-x86_64/bin/${triple}28-clang" -fPIC -Os -shared -Wl,-z,max-page-size=16384 "$src/pty.c" -o "$tmp/code/lib/$abi/libterminal.so"
 done
elif [[ ${1:-} == office ]]; then
 targets=(office)
else
 if [[ ${1:-} == cut ]]; then targets=(cut); fi
 need_ffmpeg=0
 if [[ ! -s "$cache/FFmpeg-n8.0.1/COPYING.LGPLv2.1" ]]; then need_ffmpeg=1; fi
 for abi in arm64-v8a armeabi-v7a x86 x86_64; do
  if [[ ! -s "$cache/media/$abi/libffmpeg.so" || ! -s "$cache/media/$abi/libffprobe.so" ]]; then
   need_ffmpeg=1
  fi
 done
 if [[ "$need_ffmpeg" == "1" ]]; then
  bash "$src/ffmpeg-android.sh"
 fi
 mkdir -p "$tmp/cut/lib"
 for abi in arm64-v8a armeabi-v7a x86 x86_64; do
  test -s "$cache/media/$abi/libffprobe.so"
  cp -R "$cache/media/$abi" "$tmp/cut/lib/"
 done
fi
LUMA_TARGETS="${targets[*]}" bash "$src/bundle.sh" "$tmp"
artifacts=()
for app in "${targets[@]}"; do
 case "$app" in
 office) label="Office Suite";color=475de9;glyph='M30,19H55L68,32V76H30ZM54,20V34H67M39,46H59M39,57H55';;
 cut) label="Cut Studio";color=8653ef;glyph='M19,26H77V70H19ZM19,36H77M19,60H77M42,42L55,48L42,54Z';;
 code) label="Code Studio";color=037c97;glyph='M33,32L17,48L33,64M63,32L79,48L63,64M55,24L41,72';;
 esac
 rm -f "$tmp/assets/OpenSans-LICENSE.txt" "$tmp/assets/Liberation-LICENSE.txt" "$tmp/assets/pdf-runtime.js" "$tmp/assets/pdf-worker.js" "$tmp/assets/FFmpeg-LGPL.txt" "$tmp/assets/ffmpeg-build.txt" "$tmp/assets/MicroPython-LICENSE.txt" "$tmp/assets/dusk.webm" "$tmp/assets/cover.jpg" "$tmp/res/xml/network_security_config.xml" "$tmp/res.zip"
 if [[ $app == office ]]; then
   cp "$src"/fonts/OpenSans-LICENSE.txt "$tmp/assets/"
   cp "$src"/fonts/copyright "$tmp/assets/Liberation-LICENSE.txt"
   cp "$src/node_modules/pdfjs-dist/legacy/build/pdf.min.mjs" "$tmp/assets/pdf-runtime.js"
   cp "$src/node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs" "$tmp/assets/pdf-worker.js"
 elif [[ $app == code ]]; then
   cp "$src"/MicroPython-LICENSE.txt "$tmp/assets/"
   cp "$src/node_modules/pdfjs-dist/legacy/build/pdf.min.mjs" "$tmp/assets/pdf-runtime.js"
   cp "$src/node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs" "$tmp/assets/pdf-worker.js"
 else
   cp "$cache/FFmpeg-n8.0.1/COPYING.LGPLv2.1" "$tmp/assets/FFmpeg-LGPL.txt"
   cp "$src/ffmpeg-android.sh" "$tmp/assets/ffmpeg-build.txt"
   if [[ -f "$src/assets/dusk.webm" ]]; then cp "$src/assets/dusk.webm" "$tmp/assets/dusk.webm"; fi
   if [[ -f "$src/assets/cover.jpg" ]]; then cp "$src/assets/cover.jpg" "$tmp/assets/cover.jpg"; fi
   cat > "$tmp/res/xml/network_security_config.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false" />
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
    <domain includeSubdomains="false">10.0.2.2</domain>
  </domain-config>
</network-security-config>
XML
 fi
 cp "$tmp/$app.js" "$tmp/assets/editor.js"
 cat > "$tmp/res/drawable/icon.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="96dp" android:height="96dp" android:viewportWidth="96" android:viewportHeight="96">
<path android:fillColor="#$color" android:pathData="M0,0h96v96h-96z"/>
<path android:fillColor="#20ffffff" android:pathData="M0,0h96L0,72Z"/>
<path android:strokeColor="#ffffff" android:strokeWidth="5" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="$glyph"/>
</vector>
XML
 cat > "$tmp/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="os.luma.$app" android:versionCode="$version_code" android:versionName="$version">
 <uses-sdk android:minSdkVersion="28" android:targetSdkVersion="34"/>
 <application android:extractNativeLibs="true" android:label="Luma $label" android:icon="@drawable/icon" android:allowBackup="false" android:theme="@android:style/Theme.Material.NoActionBar" android:usesCleartextTraffic="false">
 <activity android:name="os.luma.editors.Editor" android:launchMode="singleTop" android:exported="true" android:configChanges="screenSize|smallestScreenSize|screenLayout|orientation|keyboardHidden|keyboard|density|uiMode|fontScale|navigation" android:windowSoftInputMode="adjustResize">
 <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity>
 </application></manifest>
XML
 python3 "$src/manifest.py" "$app" "$tmp/AndroidManifest.xml"
 "$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
 "$tools/aapt2" link -I "$platform" --manifest "$tmp/AndroidManifest.xml" -A "$tmp/assets" -o "$tmp/base.apk" "$tmp/res.zip"
 zip -q -j "$tmp/base.apk" "$tmp/dex/classes.dex"
 if [[ -d "$tmp/$app/lib" ]]; then (cd "$tmp/$app" && zip -qr "$tmp/base.apk" lib);fi
 "$tools/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
 apk="$out/Luma${label// /}_Android.apk"
 "$tools/apksigner" sign --ks "$LUMA_KEYSTORE_PATH" --ks-key-alias "$LUMA_KEY_ALIAS" --ks-pass "file:$LUMA_KEY_PASSWORD_FILE" --v4-signing-enabled false --out "$apk" "$tmp/aligned.apk"
 "$tools/apksigner" verify --verbose "$apk"
 case $app in office) id=office_suite;; cut|code) id=${app}_studio;; esac
 artifacts+=("${apk##*/}")
 if [[ "${LUMA_TEST_SIGNER:-0}" == "1" ]]; then
   echo "WARNING: Test-signed APK ($apk) — NOT for production publication" >&2
 else
   python3 products/android/apkmeta.py "$apk" "$id" android
 fi
done
(cd "$out" && sha256sum "${artifacts[@]}" > SHA256SUMS)
