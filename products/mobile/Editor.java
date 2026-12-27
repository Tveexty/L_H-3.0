package os.luma.editors;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.print.PrintManager;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.*;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class Editor extends Activity {
  static final String ORIGIN = "https://editor.luma.invalid/";
  WebView page;
  WebMessagePort port;
  ValueCallback<Uri[]> picker;
  final ExecutorService io = Executors.newSingleThreadExecutor();
  OutputStream destination;
  volatile Uri target;
  long remaining;
  boolean selecting;

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().setStatusBarColor(0xff111421);
    getWindow().setNavigationBarColor(0xff111421);
    page = new WebView(this);
    setContentView(page);
    WebSettings s = page.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setSupportMultipleWindows(false);
    page.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            String url = r.getUrl().toString();
            String name =
                url.equals(ORIGIN)
                    ? "index.html"
                    : url.equals(ORIGIN + "editor.js")
                        ? "editor.js"
                        : url.equals(ORIGIN + "style.css") ? "style.css" : "";
            if (!name.isEmpty())
              try {
                return new WebResourceResponse(
                    name.endsWith("html")
                        ? "text/html"
                        : name.endsWith("js") ? "application/javascript" : "text/css",
                    "UTF-8",
                    getAssets().open(name));
              } catch (IOException ignored) {
              }
            return new WebResourceResponse(
                "text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
          }

          @Override
          public void onPageFinished(WebView v, String url) {
            if (!ORIGIN.equals(url) || !url.equals(v.getUrl())) return;
            if (port != null) port.close();
            WebMessagePort[] ports = v.createWebMessageChannel();
            port = ports[0];
            port.setWebMessageCallback(
                new WebMessagePort.WebMessageCallback() {
                  @Override
                  public void onMessage(WebMessagePort p, WebMessage msg) {
                    if (p == port) handle(msg.getData());
                  }
                });
            // Only the first-party top frame receives the capability. Never inject a
            // JavascriptInterface into the HTML preview of a user document.
            v.postWebMessage(
                new WebMessage("editor", new WebMessagePort[] {ports[1]}), Uri.parse(ORIGIN));
          }
        });
    page.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public boolean onShowFileChooser(
              WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (picker != null || selecting) return false;
            picker = cb;
            Intent i =
                new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
            String[] types = params.getAcceptTypes();
            i.setType(types.length == 1 && !types[0].isEmpty() ? types[0] : "*/*");
            i.putExtra(
                Intent.EXTRA_ALLOW_MULTIPLE,
                params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
              startActivityForResult(i, 1);
            } catch (ActivityNotFoundException e) {
              picker = null;
              cb.onReceiveValue(null);
            }
            return true;
          }
        });
    page.loadUrl(ORIGIN);
  }

  void reply(String result) {
    runOnUiThread(
        () -> {
          if (port != null) port.postMessage(new WebMessage(result));
        });
  }

  void handle(String msg) {
    if (msg == null) return;
    if (msg.equals("print")) {
      PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
      pm.print("Luma Office", page.createPrintDocumentAdapter("Luma Office"), null);
      return;
    }
    if (msg.equals("awake") || msg.equals("sleep")) {
      if (msg.equals("awake")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      return;
    }
    if (msg.startsWith("{")) {
      if (selecting || picker != null || target != null) {
        reply("error");
        return;
      }
      try {
        JSONObject info = new JSONObject(msg);
        String name = info.getString("name").replaceAll("[/\\\\\\p{Cntrl}]", "_");
        remaining = info.getLong("size");
        if (remaining < 0 || remaining > 2147483647L) throw new IOException();
        Intent create =
            new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(info.getString("type"))
                .putExtra(Intent.EXTRA_TITLE, name);
        selecting = true;
        startActivityForResult(create, 2);
      } catch (Exception e) {
        selecting = false;
        reply("error");
      }
      return;
    }
    io.execute(
        () -> {
          try {
            if (destination == null) throw new IOException();
            if (msg.equals("end") && remaining == 0) {
              destination.close();
              destination = null;
              target = null;
              reply("saved");
              return;
            }
            if (!msg.startsWith("data:") || msg.length() > 200000) throw new IOException();
            byte[] bytes = Base64.decode(msg.substring(5), Base64.NO_WRAP);
            if (bytes.length > remaining) throw new IOException();
            destination.write(bytes);
            remaining -= bytes.length;
            reply("ready");
          } catch (Exception e) {
            stopWrite();
            reply("error");
          }
        });
  }

  void stopWrite() {
    if (destination != null)
      try {
        destination.close();
      } catch (IOException ignored) {
      }
    destination = null;
    target = null;
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (request == 1 && picker != null) {
      java.util.List<Uri> files = new java.util.ArrayList<>();
      if (uri != null) files.add(uri);
      else if (result == RESULT_OK && data != null && data.getClipData() != null)
        for (int n = 0; n < data.getClipData().getItemCount(); n++)
          files.add(data.getClipData().getItemAt(n).getUri());
      files.removeIf(u -> u == null || !"content".equals(u.getScheme()));
      picker.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
      picker = null;
    } else if (request == 2) {
      selecting = false;
      if (uri == null || !"content".equals(uri.getScheme())) {
        reply("cancel");
        return;
      }
      target = uri;
      io.execute(
          () -> {
            try {
              OutputStream stream = getContentResolver().openOutputStream(uri, "wt");
              if (stream == null) throw new IOException();
              destination = new BufferedOutputStream(stream);
              reply("ready");
            } catch (Exception e) {
              stopWrite();
              reply("error");
            }
          });
    }
  }

  @Override
  public void onBackPressed() {
    // The editor handles its internal screens before leaving the activity.
    page.evaluateJavascript(
        "window.goBack?.() !== true",
        v -> {
          if ("true".equals(v)) moveTaskToBack(true);
        });
  }

  @Override
  protected void onDestroy() {
    if (port != null) {
      port.close();
      port = null;
    }
    if (picker != null) picker.onReceiveValue(null);
    io.execute(this::stopWrite);
    io.shutdown();
    page.destroy();
    super.onDestroy();
  }
}
