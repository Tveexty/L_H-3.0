#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out=${LUMA_OUT_DIR:-$PWD/builds/mobile-1.2.0}
src=products/mobile
tools=$ANDROID_HOME/build-tools/35.0.0
platform=$ANDROID_HOME/platforms/android-34/android.jar
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{classes,dex,assets,res/drawable} "$out"
javac --release 8 -classpath "$platform" -d "$tmp/classes" "$src/Editor.java"
"$tools/d8" --min-api 28 --lib "$platform" --output "$tmp/dex" "$tmp"/classes/os/luma/editors/*.class
cp "$src"/{style.css,index.html} "$tmp/assets/"
node_modules/.bin/esbuild "$src/python-worker.js" --bundle --minify --target=chrome100 --format=esm --define:import.meta.url=self.location.href --external:node:* --external:crypto --external:fs --external:path --external:url --outfile="$tmp/python.txt"
for app in office cut code; do
 case "$app" in
 office) label="Office Suite";color=475de9;glyph='M30,19H55L68,32V76H30ZM54,20V34H67M39,46H59M39,57H55';;
 cut) label="Cut Studio";color=8653ef;glyph='M19,26H77V70H19ZM19,36H77M19,60H77M42,42L55,48L42,54Z';;
 code) label="Code Studio";color=037c97;glyph='M33,32L17,48L33,64M63,32L79,48L63,64M55,24L41,72';;
 esac
 if [[ $app == code ]]; then cp "$src"/MicroPython-LICENSE.txt "$tmp/assets/"; fi
 node_modules/.bin/esbuild "$src/$app.js" --alias:luma-python-runner="$tmp/python.txt" --bundle --minify --legal-comments=inline --target=chrome100 --outfile="$tmp/assets/editor.js"
 cat > "$tmp/res/drawable/icon.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="96dp" android:height="96dp" android:viewportWidth="96" android:viewportHeight="96">
<path android:fillColor="#$color" android:pathData="M0,0h96v96h-96z"/>
<path android:fillColor="#20ffffff" android:pathData="M0,0h96L0,72Z"/>
<path android:strokeColor="#ffffff" android:strokeWidth="5" android:strokeLineCap="round" android:strokeLineJoin="round" android:pathData="$glyph"/>
</vector>
XML
 cat > "$tmp/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="os.luma.$app" android:versionCode="10200" android:versionName="1.2.0">
 <uses-sdk android:minSdkVersion="28" android:targetSdkVersion="34"/>
 <application android:label="Luma $label" android:icon="@drawable/icon" android:allowBackup="false" android:theme="@android:style/Theme.Material.NoActionBar" android:usesCleartextTraffic="false">
 <activity android:name="os.luma.editors.Editor" android:exported="true" android:configChanges="screenSize|smallestScreenSize|screenLayout|orientation|keyboardHidden" android:windowSoftInputMode="adjustResize">
 <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity>
 </application></manifest>
XML
 "$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
 "$tools/aapt2" link -I "$platform" --manifest "$tmp/AndroidManifest.xml" -A "$tmp/assets" -o "$tmp/base.apk" "$tmp/res.zip"
 zip -q -j "$tmp/base.apk" "$tmp/dex/classes.dex"
 "$tools/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
 apk="$out/Luma${label// /}_Android.apk"
 "$tools/apksigner" sign --ks "$LUMA_KEYSTORE_PATH" --ks-key-alias "$LUMA_KEY_ALIAS" --ks-pass "file:$LUMA_KEY_PASSWORD_FILE" --v4-signing-enabled false --out "$apk" "$tmp/aligned.apk"
 "$tools/apksigner" verify --verbose "$apk"
 case $app in office) id=office_suite;; cut|code) id=${app}_studio;; esac
 if [[ "$out" == "$PWD"/builds/* || "$out" == builds/* ]]; then
   python3 products/android/apkmeta.py "$apk" "$id" android
 fi
done
(cd "$out" && sha256sum Luma*Android.apk > SHA256SUMS)
