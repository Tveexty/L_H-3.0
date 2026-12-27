#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
sdk=${ANDROID_HOME:?}
tools=$sdk/build-tools/35.0.0
platform=$sdk/platforms/android-34/android.jar
out=${LUMA_OUT_DIR:-$PWD/builds/browser-3.5.0}
products=${LUMA_PRODUCTS:-"browser store id"}
prefix=os.luma
if [[ "${LUMA_ANDROID_VARIANT:-}" == preview ]]; then
  prefix=os.luma.preview
  products=${LUMA_PRODUCTS:-"browser id store"}
  out=${LUMA_OUT_DIR:-$PWD/build/android-preview}
  unset LUMA_SPLIT_OUT
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{res/drawable,classes,dex,assets} "$out"
cp products/web/{index.html,cloud.js,app.js,style.css,ui.js,qr.js,store-hero.jpg} "$tmp/assets/"
cp -r "$tmp/assets" "$tmp/store"
cp products/store_catalog.json "$tmp/store/"
rm -f "$tmp/assets/store-hero.jpg"
cp -r products/android/ui "$tmp/assets/"
cp browser/ui/{Manrope.ttf,OFL.txt,glacier.jpg,nebula.jpg,ember.jpg,jade.jpg,velvet.jpg,solaris.jpg,cyber.jpg,abyss.jpg} browser/filters/NOTICE.md "$tmp/assets/"
python3 products/android/prepare.py "$tmp"
javac --release 8 -classpath "$platform" -d "$tmp/classes" products/android/*.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$tmp/dex" "$tmp"/classes/os/luma/products/*.class
for product in $products; do
  name="Luma ${product^}"
  version=3.5.0; code=30500; color='#4557d8'
  devices="Android TV"
  if [[ $product == store ]]; then version=1.5.0; code=10500; color='#0f9c92'; fi
  if [[ $prefix == os.luma.preview && $product == store && $products == store ]]; then devices=Android; fi
  if [[ $prefix == os.luma.preview && $product == store ]]; then version=1.5.3; code=10503; fi
  if [[ $product == id ]]; then name="Luma ID"; version=1.5.0; code=10500; color='#5b4ef0'; devices="Android"; fi
  if [[ $prefix == os.luma.preview ]]; then
    name+=" Preview"
    if [[ $product == browser ]]; then version=3.5.1; code=30501; fi
    if [[ $product == id ]]; then version=1.5.1; code=10501; fi
  fi
  if [[ $product == browser ]]; then
    sed -i "s/__BROWSER_VERSION__/$version/" "$tmp/assets/ui/browser.js"
  fi
  if [[ $product == id ]]; then
    cat > "$tmp/res/drawable/icon.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="96dp" android:height="96dp" android:viewportWidth="96" android:viewportHeight="96">
<path android:fillColor="$color" android:pathData="M0,0h96v96h-96z"/>
<path android:fillColor="#ffffff" android:pathData="M48,16L74,26V46C74,63 62,75 48,81C34,75 22,63 22,46V26Z"/>
<path android:fillColor="$color" android:pathData="M48,30C51,42 54,45 66,48C54,51 51,54 48,66C45,54 42,51 30,48C42,45 45,42 48,30Z"/>
</vector>
XML
  elif [[ $product == store ]]; then
    cat > "$tmp/res/drawable/icon.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="96dp" android:height="96dp" android:viewportWidth="96" android:viewportHeight="96">
<path android:fillColor="#0e959c" android:pathData="M0,0h96v96h-96z"/>
<path android:fillColor="#18d8ac" android:pathData="M0,0h96L0,80z"/>
<path android:fillColor="#2660e8" android:pathData="M96,96H22L96,34z"/>
<path android:strokeColor="#f4fffd" android:strokeWidth="6" android:pathData="M34,39V32A14,14 0 0,1 62,32V39"/>
<path android:fillColor="#fafffd" android:pathData="M24,38Q24,33 29,33H67Q72,33 72,38L77,72Q77.5,79 70,79H26Q18.5,79 19,72Z"/>
<path android:fillColor="#0f8fb8" android:pathData="M47,44Q49,54 59,56Q49,58 47,68Q45,58 35,56Q45,54 47,44Z"/>
<path android:fillColor="#18b4a0" android:pathData="M61,40Q62,44 66,45Q62,46 61,50Q60,46 56,45Q60,44 61,40Z"/>
</vector>
XML
  else
    cat > "$tmp/res/drawable/icon.xml" <<XML
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="96dp" android:height="96dp" android:viewportWidth="96" android:viewportHeight="96">
<path android:fillColor="$color" android:pathData="M0,0h96v96h-96z"/>
<path android:fillColor="#ffffff" android:pathData="M22,26h15v33h37l-8,12h-44zM62,17l5,13 13,5 -13,5 -5,13 -5,-13 -13,-5 13,-5z"/>
</vector>
XML
  fi
  "$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
  for device in $devices; do
    package="$prefix.$product"; tv=false
    if [[ $device == TV ]];then package+=.tv; tv=true; fi
    target=os.luma.products.Browser
    sso_provider="<provider android:name=\"os.luma.products.SsoProvider\" android:authorities=\"$package.sso\" android:exported=\"true\" android:readPermission=\"os.luma.permission.SSO\" android:writePermission=\"os.luma.permission.SSO\"/>"
    sso_perm='<permission android:name="os.luma.permission.SSO" android:protectionLevel="signature"/><uses-permission android:name="os.luma.permission.SSO"/>'
    queries='<queries><package android:name="os.luma.id"/><package android:name="os.luma.store"/><package android:name="os.luma.browser"/><package android:name="os.luma.store.tv"/><package android:name="os.luma.browser.tv"/><package android:name="com.lumaos.connect.beta"/><intent><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent><intent><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LEANBACK_LAUNCHER"/></intent></queries>'
    sso_provider=${sso_provider//os.luma.permission/$prefix.permission}
    sso_perm=${sso_perm//os.luma.permission/$prefix.permission}
    queries=${queries//os.luma./$prefix.}
    extra="$sso_provider<activity android:name=\"os.luma.products.PrivateBrowser\" android:process=\":private\" android:taskAffinity=\"$package.private\" android:launchMode=\"singleTask\" android:excludeFromRecents=\"true\" android:exported=\"false\" android:configChanges=\"screenSize|orientation|keyboardHidden\"/><activity android:name=\"os.luma.products.Client\" android:exported=\"false\" android:configChanges=\"screenSize|orientation|keyboardHidden\"/>"
    assets=$tmp/assets
    view='<intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><category android:name="android.intent.category.BROWSABLE"/><data android:scheme="https"/><data android:scheme="http"/></intent-filter>'
    permission="$sso_perm$queries<uses-feature android:name=\"android.hardware.camera\" android:required=\"false\"/><uses-feature android:name=\"android.hardware.camera.autofocus\" android:required=\"false\"/><uses-feature android:name=\"android.hardware.microphone\" android:required=\"false\"/><uses-permission android:name=\"android.permission.CAMERA\"/><uses-permission android:name=\"android.permission.RECORD_AUDIO\"/>"
    if [[ $product == store ]];then
      target=os.luma.products.Client
      assets=$tmp/store
      if [[ $prefix == os.luma.preview ]]; then
        assets="$tmp/preview-$device"
        cp -r "$tmp/store" "$assets"
        python3 products/android/preview_catalog.py "$out" "$assets" "$device"
      fi
      view=''
      extra="$sso_provider<provider android:name=\"os.luma.products.PackageFile\" android:authorities=\"$package.package\" android:exported=\"false\" android:grantUriPermissions=\"true\"/>"
      permission="$sso_perm$queries<uses-permission android:name=\"android.permission.REQUEST_INSTALL_PACKAGES\"/><uses-feature android:name=\"android.hardware.camera\" android:required=\"false\"/><uses-permission android:name=\"android.permission.CAMERA\"/>"
    elif [[ $product == id ]];then
      target=os.luma.products.Client
      assets=$tmp/store
      view='<intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><category android:name="android.intent.category.BROWSABLE"/><data android:scheme="luma" android:host="pair"/></intent-filter>'
      extra="$sso_provider"
      permission="$sso_perm$queries<uses-feature android:name=\"android.hardware.camera\" android:required=\"false\"/><uses-permission android:name=\"android.permission.CAMERA\"/>"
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
    label=$([[ $product == id ]] && echo ID || echo "${product^}")
    apk_out="$out"
    if [[ -n "${LUMA_SPLIT_OUT:-}" ]]; then
      if [[ $product == browser ]]; then apk_out="$PWD/builds/browser-3.5.0";
      elif [[ $product == store ]]; then apk_out="$PWD/builds/store-1.5.0";
      elif [[ $product == id ]]; then apk_out="$PWD/builds/id-1.5.0"; fi
      mkdir -p "$apk_out"
    fi
    apk="$apk_out/Luma${label}_$device.apk"
    "$tools/apksigner" sign --ks "${LUMA_KEYSTORE_PATH:?}" --ks-key-alias "${LUMA_KEY_ALIAS:?}" --ks-pass "file:${LUMA_KEY_PASSWORD_FILE:?}" --v4-signing-enabled false --out "$apk" "$tmp/aligned.apk"
    "$tools/apksigner" verify --verbose "$apk"
    if [[ $prefix == os.luma.preview ]]; then
      python3 products/android/apkmeta.py "$apk" "${product/#id/luma_id}" "${device,,}"
    fi
  done
done
