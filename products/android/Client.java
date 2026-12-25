package os.luma.products;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.security.*;
import java.util.Locale;
import org.json.*;

public class Client extends Activity {
  static final String SITE = "https://client.luma.invalid/";
  WebView page;
  boolean store;
  Bridge bridge;

  static WebResourceResponse deny() {
    return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
  }

  @Override
  public void onCreate(Bundle s) {
    super.onCreate(s);
    store = getPackageName().contains(".store");
    boolean tv = getPackageName().endsWith(".tv");
    page = new WebView(this);
    setContentView(page);
    page.setBackgroundColor(0xff090d18);
    WebSettings prefs = page.getSettings();
    prefs.setJavaScriptEnabled(true);
    prefs.setDomStorageEnabled(true);
    prefs.setAllowFileAccess(false);
    prefs.setAllowContentAccess(false);
    prefs.setCacheMode(WebSettings.LOAD_NO_CACHE);
    bridge = new Bridge();
    page.addJavascriptInterface(bridge, "Luma");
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
                            : file.equals("ui.js") || file.equals("app.js")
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
                      .put("kind", store ? "store" : "browser")
                      .put("platform", tv ? "tv" : "android");
              if (store) host.put("installed", versions());
              else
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

  JSONObject versions() {
    JSONObject result = new JSONObject();
    for (String app : new String[] {"browser", "store"}) {
      try {
        result.put(
            app,
            getPackageManager()
                .getPackageInfo(
                    "os.luma." + app + (getPackageName().endsWith(".tv") ? ".tv" : ""), 0)
                .versionName);
      } catch (android.content.pm.PackageManager.NameNotFoundException | JSONException ignored) {
      }
    }
    return result;
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (store && SITE.equals(page.getUrl()))
      page.evaluateJavascript("window.installedChanged?.(" + versions() + ")", null);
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
    public void launchApp(String id) {
      if (!store) return;
      runOnUiThread(
          () -> {
            if ("store".equals(id)) {
              error("Luma Store уже открыт");
              return;
            }
            String suffix = getPackageName().endsWith(".tv") ? ".tv" : "";
            String pkg = "browser".equals(id) ? "os.luma.browser" + suffix : null;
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
    public void launchBrowser() {
      launchApp("browser");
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
    MessageDigest digest;
    final File file = new File(getCacheDir(), "package.apk");

    @JavascriptInterface
    public void post(String raw) {
      if (store) return;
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
    public void begin(String name, String hash) throws Exception {
      if (!store || !name.endsWith(".apk")) throw new SecurityException();
      if (out != null) out.close();
      expected = hash;
      digest = MessageDigest.getInstance("SHA-256");
      out = new FileOutputStream(file);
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
      String suffix = getPackageName().endsWith(".tv") ? ".tv" : "";
      if (info == null
          || !(info.packageName.equals(getPackageName())
              || info.packageName.equals("os.luma.browser" + suffix))) {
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
