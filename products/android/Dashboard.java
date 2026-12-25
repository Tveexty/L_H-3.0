package os.luma.products;

import android.webkit.*;
import java.io.IOException;
import java.util.Arrays;
import org.json.*;

// This WebView never navigates to user pages. Only the packaged dashboard can call BrowserHost.
final class Dashboard extends WebView {
  private static final String ORIGIN = "https://shell.luma.invalid/";
  private final Browser owner;
  private boolean ready;
  private String pending;

  Dashboard(Browser owner) {
    super(owner);
    this.owner = owner;
    setBackgroundColor(Browser.DARK);
    getSettings().setJavaScriptEnabled(true);
    getSettings().setAllowFileAccess(false);
    getSettings().setAllowContentAccess(false);
    getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
    getSettings().setSaveFormData(false);
    setImportantForAutofill(IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    addJavascriptInterface(new Bridge(), "BrowserHost");
    setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            String url = req.getUrl().toString();
            if (!url.startsWith(ORIGIN)) return Client.deny();
            String path = url.substring(ORIGIN.length());
            String mime;
            if (path.isEmpty()) {
              mime = "text/html";
              path = "ui/index.html";
            } else if (path.equals("ui.js")) mime = "application/javascript";
            else if (path.equals("browser.js") || path.equals("brands.js")) {
              mime = "application/javascript";
              path = "ui/" + path;
            } else if (path.equals("browser.css")) {
              mime = "text/css";
              path = "ui/" + path;
            } else if (path.equals("Manrope.ttf")) mime = "font/ttf";
            else if (Arrays.asList(
                    "glacier.jpg",
                    "nebula.jpg",
                    "ember.jpg",
                    "jade.jpg",
                    "velvet.jpg",
                    "solaris.jpg",
                    "cyber.jpg",
                    "abyss.jpg")
                .contains(path)) mime = "image/jpeg";
            else return Client.deny();
            try {
              return new WebResourceResponse(mime, "UTF-8", getResources().getAssets().open(path));
            } catch (IOException e) {
              return Client.deny();
            }
          }

          @Override
          public void onPageFinished(WebView view, String url) {
            if (!ORIGIN.equals(url)) return;
            ready = true;
            if (pending != null) evaluateJavascript(pending, null);
            pending = null;
          }
        });
    loadUrl(ORIGIN);
  }

  final class Bridge {
    @JavascriptInterface
    public void post(String raw) {
      owner.runOnUiThread(
          () -> {
            if (!isShown() || owner.isFinishing() || !ORIGIN.equals(getUrl())) return;
            try {
              owner.command(new JSONObject(raw));
            } catch (JSONException | IllegalArgumentException e) {
              owner.message("Не удалось выполнить действие");
            }
          });
    }
  }

  void show(JSONObject snapshot, String page, String text) {
    String js =
        "window.showPanel("
            + snapshot
            + ","
            + JSONObject.quote(page)
            + ","
            + JSONObject.quote(text)
            + ")";
    if (ready) evaluateJavascript(js, null);
    else pending = js;
  }
}
