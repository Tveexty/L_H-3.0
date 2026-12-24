#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
sdk=${ANDROID_HOME:?}
tools=$sdk/build-tools/35.0.0
platform=$sdk/platforms/android-34/android.jar
out=$PWD/builds/2.2.0
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{res/drawable,classes,dex,assets} "$out"
cp products/web/{index.html,app.js,style.css} "$tmp/assets/"
javac --release 8 -classpath "$platform" -d "$tmp/classes" products/android/*.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$tmp/dex" "$tmp"/classes/os/luma/products/*.class
for product in browser store; do
  name="Luma ${product^}"
  version=3.0.0; code=30000; color='#4557d8'
  if [[ $product == store ]]; then version=1.0.0; code=10000; color='#08786c'; fi
  cat > "$tmp/res/drawable/icon.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="96dp" android:height="96dp" android:viewportWidth="96" android:viewportHeight="96">
<path android:fillColor="$color" android:pathData="M0,0h96v96h-96z"/>
<path android:fillColor="#ffffff" android:pathData="M22,26h15v33h37l-8,12h-44zM62,17l5,13 13,5 -13,5 -5,13 -5,-13 -13,-5 13,-5z"/>
</vector>
XML
  "$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
  for device in Android TV; do
    package="os.luma.$product"; tv=false
    if [[ $device == TV ]];then package+=.tv; tv=true; fi
    target=os.luma.products.Browser
    extra='<activity android:name="os.luma.products.PrivateBrowser" android:process=":private" android:taskAffinity="os.luma.private" android:launchMode="singleTask" android:excludeFromRecents="true" android:exported="false" android:configChanges="screenSize|orientation|keyboardHidden"/><activity android:name="os.luma.products.Client" android:exported="false" android:configChanges="screenSize|orientation|keyboardHidden"/>'
    permission=''
    if [[ $product == store ]];then
      target=os.luma.products.Client
      extra="<provider android:name=\"os.luma.products.PackageFile\" android:authorities=\"$package.package\" android:exported=\"false\" android:grantUriPermissions=\"true\"/>"
      permission='<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES"/>'
    fi
    filter=''
    if [[ $tv == true ]];then filter='<category android:name="android.intent.category.LEANBACK_LAUNCHER"/>';fi
    cat > "$tmp/AndroidManifest.xml" <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="$package" android:versionCode="$code" android:versionName="$version">
 <uses-sdk android:minSdkVersion="28" android:targetSdkVersion="34"/>
 <uses-feature android:name="android.software.leanback" android:required="$tv"/>
 <uses-feature android:name="android.hardware.touchscreen" android:required="false"/>
 <uses-permission android:name="android.permission.INTERNET"/>$permission
 <application android:label="$name" android:icon="@drawable/icon" android:banner="@drawable/icon" android:allowBackup="false" android:theme="@android:style/Theme.Material.NoActionBar" android:usesCleartextTraffic="$([[ $product == browser ]] && echo true || echo false)">
 $extra
 <activity android:name="$target" android:configChanges="screenSize|orientation|keyboardHidden" android:exported="true" android:windowSoftInputMode="adjustResize">
 <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/>$filter</intent-filter>
 </activity></application></manifest>
XML
    "$tools/aapt2" link -I "$platform" --manifest "$tmp/AndroidManifest.xml" -A "$tmp/assets" -o "$tmp/base.apk" "$tmp/res.zip"
    zip -q -j "$tmp/base.apk" "$tmp/dex/classes.dex"
    "$tools/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
    apk="$out/Luma${product^}_$device.apk"
    "$tools/apksigner" sign --ks "${LUMA_KEYSTORE_PATH:?}" --ks-key-alias "${LUMA_KEY_ALIAS:?}" --ks-pass "file:${LUMA_KEY_PASSWORD_FILE:?}" --v4-signing-enabled false --out "$apk" "$tmp/aligned.apk"
    "$tools/apksigner" verify --verbose "$apk"
  done
done
