package os.luma.products;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.security.*;
import java.util.Iterator;
import java.util.Locale;
import org.json.*;

public class Client extends Activity {
  static final String SITE = "https://client.luma.invalid/";
  static final int REQ_CAMERA = 31;
  static final int REQ_FILE = 32;

  WebView page;
  boolean store;
  boolean idApp;
  String kind;
  Bridge bridge;
  PermissionRequest pendingCamera;
  ValueCallback<Uri[]> pendingFiles;

  static WebResourceResponse deny() {
    return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
  }

  @Override
  public void onCreate(Bundle s) {
    super.onCreate(s);
    store = getPackageName().contains(".store");
    idApp = getPackageName().equals("os.luma.id");
    kind = store ? "store" : idApp ? "id" : "browser";
    boolean tv = getPackageName().endsWith(".tv");
    page = new WebView(this);
    setContentView(page);
    page.setBackgroundColor(0xff090d18);
    WebSettings prefs = page.getSettings();
    prefs.setJavaScriptEnabled(true);
    prefs.setDomStorageEnabled(true);
    prefs.setAllowFileAccess(false);
    prefs.setAllowContentAccess(false);
    prefs.setMediaPlaybackRequiresUserGesture(false);
    prefs.setCacheMode(WebSettings.LOAD_NO_CACHE);
    bridge = new Bridge();
    page.addJavascriptInterface(bridge, "Luma");
    page.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public void onPermissionRequest(PermissionRequest request) {
            runOnUiThread(
                () -> {
                  String origin = request.getOrigin() == null ? "" : request.getOrigin().toString();
                  if (!origin.startsWith("https://client.luma.invalid")) {
                    request.deny();
                    return;
                  }
                  boolean wantsVideo = false;
                  for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) wantsVideo = true;
                  }
                  if (!wantsVideo) {
                    request.deny();
                    return;
                  }
                  if (checkSelfPermission(Manifest.permission.CAMERA)
                      == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                  } else {
                    if (pendingCamera != null) pendingCamera.deny();
                    pendingCamera = request;
                    requestPermissions(new String[] {Manifest.permission.CAMERA}, REQ_CAMERA);
                  }
                });
          }

          @Override
          public boolean onShowFileChooser(
              WebView webView,
              ValueCallback<Uri[]> filePathCallback,
              FileChooserParams fileChooserParams) {
            if (pendingFiles != null) pendingFiles.onReceiveValue(null);
            pendingFiles = filePathCallback;
            try {
              Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
              intent.addCategory(Intent.CATEGORY_OPENABLE);
              intent.setType("image/*");
              startActivityForResult(Intent.createChooser(intent, "Выбрать изображение"), REQ_FILE);
              return true;
            } catch (ActivityNotFoundException e) {
              pendingFiles = null;
              error("На устройстве нет выбора файлов");
              return false;
            }
          }
        });
    page.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String url = r.getUrl().toString();
            if (!url.startsWith(SITE))
              return !r.isForMainFrame() && "https".equals(r.getUrl().getScheme()) ? null : deny();
            String file = url.substring(SITE.length());
            if (file.isEmpty()) file = "index.html";
            String mime =
                file.equals("index.html")
                    ? "text/html"
                    : file.equals("style.css")
                        ? "text/css"
                        : file.equals("store-hero.jpg")
                            ? "image/jpeg"
                            : file.equals("ui.js") || file.equals("qr.js") || file.equals("app.js")
                                ? "application/javascript"
                                : null;
            if (mime == null) return deny();
            try {
              return new WebResourceResponse(mime, "UTF-8", getAssets().open(file));
            } catch (IOException e) {
              return deny();
            }
          }

          @Override
          public void onPageFinished(WebView v, String url) {
            if (!url.equals(SITE)) return;
            try {
              JSONObject host =
                  new JSONObject()
                      .put("kind", kind)
                      .put("platform", tv ? "tv" : "android");
              JSONObject sso = SsoStore.readBest(Client.this);
              if (sso != null) host.put("sso", sso);
              String pairCode = extractPairCode(getIntent());
              if (pairCode != null) host.put("pairCode", pairCode);
              if (store) host.put("installed", versions());
              else if (!idApp)
                host.put("url", getIntent().getStringExtra("url"))
                    .put(
                        "bookmarks",
                        new JSONArray(getSharedPreferences("prefs", 0).getString("marks", "[]")));
              page.evaluateJavascript("window.boot(" + host + ")", null);
            } catch (JSONException e) {
              error("Ошибка профиля");
            }
          }
        });
    page.loadUrl(SITE);
  }

  String extractPairCode(Intent intent) {
    if (intent == null || intent.getData() == null) return null;
    Uri data = intent.getData();
    if ("luma".equals(data.getScheme()) && "pair".equals(data.getHost())) {
      String code = data.getQueryParameter("code");
      if (code != null && code.matches("[0-9a-fA-F]{10}")) return code.toLowerCase(Locale.ROOT);
    }
    return null;
  }

  @Override
  public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
    if (req == REQ_CAMERA && pendingCamera != null) {
      PermissionRequest r = pendingCamera;
      pendingCamera = null;
      if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
        r.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
      } else {
        r.deny();
        error("Доступ к камере отклонён");
      }
    }
  }

  @Override
  protected void onActivityResult(int req, int resultCode, Intent data) {
    super.onActivityResult(req, resultCode, data);
    if (req == REQ_FILE && pendingFiles != null) {
      ValueCallback<Uri[]> cb = pendingFiles;
      pendingFiles = null;
      Uri[] out = null;
      if (resultCode == RESULT_OK && data != null && data.getData() != null) {
        out = new Uri[] {data.getData()};
      }
      cb.onReceiveValue(out);
    }
  }

  JSONObject versions() {
    JSONObject result = new JSONObject();
    String suffix = getPackageName().endsWith(".tv") ? ".tv" : "";
    String[][] defaults = {
      {"browser", "os.luma.browser" + suffix},
      {"store", "os.luma.store" + suffix},
      {"luma_id", "os.luma.id"},
      {"connect", "com.lumaos.connect"}
    };
    for (String[] pair : defaults) {
      try {
        result.put(pair[0], getPackageManager().getPackageInfo(pair[1], 0).versionName);
      } catch (PackageManager.NameNotFoundException | JSONException ignored) {
      }
    }
    return result;
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (page != null && SITE.equals(page.getUrl())) {
      JSONObject sso = SsoStore.readBest(this);
      if (sso != null) page.evaluateJavascript("window.ssoChanged?.(" + sso + ")", null);
      if (store) page.evaluateJavascript("window.installedChanged?.(" + versions() + ")", null);
    }
  }

  @Override
  public void onBackPressed() {
    page.evaluateJavascript(
        "!!window.goBack?.()",
        value -> {
          if (!"true".equals(value)) finish();
        });
  }

  void error(String text) {
    runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show());
  }

  final class Bridge {
    @JavascriptInterface
    public void saveSso(String raw) {
      SsoStore.saveAndBroadcast(Client.this, raw);
    }

    @JavascriptInterface
    public String checkInstalled(String pkgMapJson) {
      JSONObject result = versions();
      if (!store) return result.toString();
      try {
        JSONObject map = new JSONObject(pkgMapJson);
        Iterator<String> keys = map.keys();
        while (keys.hasNext()) {
          String id = keys.next();
          String pkgName = map.optString(id, "");
          if (pkgName.isEmpty() || !pkgName.matches("[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+"))
            continue;
          try {
            result.put(id, getPackageManager().getPackageInfo(pkgName, 0).versionName);
          } catch (PackageManager.NameNotFoundException ignored) {
          }
        }
      } catch (JSONException ignored) {
      }
      return result.toString();
    }

    @JavascriptInterface
    public void launchPkg(String id, String pkgName) {
      if (!store) return;
      runOnUiThread(
          () -> {
            if ("store".equals(id)) {
              error("Luma Store уже открыт");
              return;
            }
            String suffix = getPackageName().endsWith(".tv") ? ".tv" : "";
            String pkg =
                pkgName != null && pkgName.matches("[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z0-9_]+)+")
                    ? pkgName
                    : "browser".equals(id)
                        ? "os.luma.browser" + suffix
                        : "luma_id".equals(id)
                            ? "os.luma.id"
                            : "connect".equals(id)
                                ? "com.lumaos.connect"
                                : null;
            if (pkg == null) {
              error("Приложение не установлено");
              return;
            }
            Intent next = getPackageManager().getLaunchIntentForPackage(pkg);
            if (next == null) next = getPackageManager().getLeanbackLaunchIntentForPackage(pkg);
            if (next != null) startActivity(next);
            else error("Приложение не установлено");
          });
    }

    @JavascriptInterface
    public void launchApp(String id) {
      launchPkg(id, "");
    }

    @JavascriptInterface
    public void launchBrowser() {
      launchPkg("browser", "");
    }

    @JavascriptInterface
    public void rescan() {
      if (!store) return;
      runOnUiThread(
          () -> {
            if (SITE.equals(page.getUrl()))
              page.evaluateJavascript("window.installedChanged?.(" + versions() + ")", null);
          });
    }

    FileOutputStream out;
    String expected;
    String expectedPkg;
    MessageDigest digest;
    final File file = new File(getCacheDir(), "package.apk");

    @JavascriptInterface
    public void post(String raw) {
      if (store || idApp) return;
      try {
        JSONObject msg = new JSONObject(raw);
        if (msg.has("bookmarks"))
          getSharedPreferences("prefs", 0)
              .edit()
              .putString("marks", msg.getJSONArray("bookmarks").toString())
              .apply();
        if (msg.optBoolean("remote") && getPackageName().endsWith(".tv")) {
          Intent result =
              new Intent()
                  .putExtra("server", msg.getString("server"))
                  .putExtra("token", msg.getString("token"));
          runOnUiThread(
              () -> {
                setResult(RESULT_OK, result);
                finish();
              });
        }
        if (msg.has("open")) {
          String url = msg.getString("open");
          if (url.matches("https?://.+"))
            runOnUiThread(
                () -> {
                  setResult(RESULT_OK, new Intent().putExtra("url", url));
                  finish();
                });
        }
      } catch (Exception e) {
        error("Ошибка синхронизации");
      }
    }

    @JavascriptInterface
    public void beginPkg(String name, String hash, String pkg) throws Exception {
      if (!store || !name.endsWith(".apk")) throw new SecurityException();
      if (out != null) out.close();
      expected = hash;
      expectedPkg = pkg == null ? "" : pkg;
      digest = MessageDigest.getInstance("SHA-256");
      out = new FileOutputStream(file);
    }

    @JavascriptInterface
    public void begin(String name, String hash) throws Exception {
      beginPkg(name, hash, "");
    }

    @JavascriptInterface
    public void write(String data) throws Exception {
      byte[] b = Base64.decode(data, Base64.DEFAULT);
      digest.update(b);
      out.write(b);
    }

    @JavascriptInterface
    public void install() throws Exception {
      out.close();
      out = null;
      StringBuilder hex = new StringBuilder();
      for (byte b : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
      if (!hex.toString().equals(expected)) {
        file.delete();
        error("Повреждённый пакет");
        return;
      }
      android.content.pm.PackageInfo info =
          getPackageManager().getPackageArchiveInfo(file.getPath(), 0);
      boolean allowed = false;
      if (info != null && info.packageName != null) {
        if (!expectedPkg.isEmpty()) {
          allowed = info.packageName.equals(expectedPkg);
        } else {
          allowed =
              info.packageName.startsWith("os.luma.")
                  || info.packageName.equals("com.lumaos.connect");
        }
      }
      if (!allowed) {
        file.delete();
        error("Несовместимый пакет");
        return;
      }
      runOnUiThread(
          () -> {
            try {
              Uri uri = Uri.parse("content://" + getPackageName() + ".package/update.apk");
              startActivity(
                  new Intent(Intent.ACTION_VIEW)
                      .setDataAndType(uri, "application/vnd.android.package-archive")
                      .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            } catch (ActivityNotFoundException e) {
              error("На устройстве нет установщика APK");
            }
          });
    }
  }

  @Override
  public void onDestroy() {
    if (pendingCamera != null) {
      pendingCamera.deny();
      pendingCamera = null;
    }
    if (pendingFiles != null) {
      pendingFiles.onReceiveValue(null);
      pendingFiles = null;
    }
    if (bridge != null && bridge.out != null) {
      try {
        bridge.out.close();
      } catch (IOException ignored) {
      }
      bridge.out = null;
    }
    page.destroy();
    super.onDestroy();
  }
}
