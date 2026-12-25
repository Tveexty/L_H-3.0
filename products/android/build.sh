#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
sdk=${ANDROID_HOME:?}
tools=$sdk/build-tools/35.0.0
platform=$sdk/platforms/android-34/android.jar
out=${LUMA_OUT_DIR:-$PWD/builds/browser-3.2.0}
products=${LUMA_PRODUCTS:-"browser store"}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{res/drawable,classes,dex,assets} "$out"
cp products/web/{index.html,app.js,style.css,ui.js,store-hero.jpg} "$tmp/assets/"
cp -r "$tmp/assets" "$tmp/store"
rm -f "$tmp/assets/store-hero.jpg"
cp -r products/android/ui "$tmp/assets/"
cp browser/ui/{Manrope.ttf,OFL.txt,glacier.jpg,nebula.jpg,ember.jpg,jade.jpg,velvet.jpg,solaris.jpg,cyber.jpg,abyss.jpg} browser/filters/NOTICE.md "$tmp/assets/"
python3 products/android/prepare.py "$tmp"
javac --release 8 -classpath "$platform" -d "$tmp/classes" products/android/*.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$tmp/dex" "$tmp"/classes/os/luma/products/*.class
for product in $products; do
  name="Luma ${product^}"
  version=3.2.0; code=30200; color='#4557d8'
  if [[ $product == store ]]; then version=1.1.0; code=10100; color='#08786c'; fi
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
    extra=${extra/os.luma.private/$package.private}
    assets=$tmp/assets
    view='<intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><category android:name="android.intent.category.BROWSABLE"/><data android:scheme="https"/><data android:scheme="http"/></intent-filter>'
    permission='<uses-feature android:name="android.hardware.camera" android:required="false"/><uses-feature android:name="android.hardware.camera.autofocus" android:required="false"/><uses-feature android:name="android.hardware.microphone" android:required="false"/><uses-permission android:name="android.permission.CAMERA"/><uses-permission android:name="android.permission.RECORD_AUDIO"/>'
    if [[ $product == store ]];then
      target=os.luma.products.Client
      assets=$tmp/store
      view=''
      extra="<provider android:name=\"os.luma.products.PackageFile\" android:authorities=\"$package.package\" android:exported=\"false\" android:grantUriPermissions=\"true\"/>"
      permission='<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES"/><queries><package android:name="'"${package/store/browser}"'"/></queries>'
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
 <activity android:name="$target" android:launchMode="singleTop" android:configChanges="screenSize|orientation|keyboardHidden" android:exported="true" android:windowSoftInputMode="adjustResize">
 <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/>$filter</intent-filter>$view
 </activity></application></manifest>
XML
    "$tools/aapt2" link -I "$platform" --manifest "$tmp/AndroidManifest.xml" -A "$assets" -o "$tmp/base.apk" "$tmp/res.zip"
    zip -q -j "$tmp/base.apk" "$tmp/dex/classes.dex"
    "$tools/zipalign" -f 4 "$tmp/base.apk" "$tmp/aligned.apk"
    apk="$out/Luma${product^}_$device.apk"
    "$tools/apksigner" sign --ks "${LUMA_KEYSTORE_PATH:?}" --ks-key-alias "${LUMA_KEY_ALIAS:?}" --ks-pass "file:${LUMA_KEY_PASSWORD_FILE:?}" --v4-signing-enabled false --out "$apk" "$tmp/aligned.apk"
    "$tools/apksigner" verify --verbose "$apk"
  done
done
