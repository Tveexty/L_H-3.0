package os.luma.editors;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.print.PrintManager;
import android.view.WindowManager;
import android.webkit.*;
import androidx.webkit.*;
import java.io.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class Editor extends Activity {
  static final String ORIGIN = "https://editor.luma.invalid/";
  WebView page;
  PermissionRequest microphone;

  @Override
  public void onRequestPermissionsResult(int request, String[] names, int[] results) {
    super.onRequestPermissionsResult(request,names,results);
    if(request!=43 || microphone==null)return;
    PermissionRequest pending=microphone;
    microphone=null;
    if(results.length==1 && results[0]==android.content.pm.PackageManager.PERMISSION_GRANTED
        && ORIGIN.equals(page.getUrl()) && !isFinishing() && !isDestroyed())
      pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
    else pending.deny();
  }
  WebMessagePortCompat port;
  Documents docs;
  final java.util.Map<Integer, Shell> shells = new java.util.HashMap<>();
  File stage;
  volatile JSONObject job;
  String writeKey;
  boolean first;
  boolean binary;
  ValueCallback<Uri[]> picker;
  final ExecutorService io = Executors.newSingleThreadExecutor();
  FileOutputStream destination;

  long remaining;
  boolean selecting;

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    getWindow().setStatusBarColor(0xff111421);
    getWindow().setNavigationBarColor(0xff111421);
    docs = new Documents(this);
    binary = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER);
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
            if (url.startsWith(ORIGIN + "read/") || url.startsWith(ORIGIN + "backup/")) {
              String key = r.getUrl().getLastPathSegment();
              try {
                InputStream in =
                    url.startsWith(ORIGIN + "backup/") ? docs.previous(key) : docs.open(key);
                return new WebResourceResponse(
                    "application/octet-stream",
                    null,
                    200,
                    "OK",
                    java.util.Collections.singletonMap("Cache-Control", "no-store"),
                    in);
              } catch (Exception ex) {
                return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    404,
                    "Missing",
                    null,
                    new ByteArrayInputStream(new byte[0]));
              }
            }
            String name =
                url.equals(ORIGIN + "pdf-runtime.js")
                    ? "pdf-runtime.js"
                    : url.equals(ORIGIN + "pdf-worker.js")
                        ? "pdf-worker.js"
                        : url.equals(ORIGIN)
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
            WebMessagePortCompat[] ports = WebViewCompat.createWebMessageChannel(v);
            port = ports[0];
            port.setWebMessageCallback(
                new WebMessagePortCompat.WebMessageCallbackCompat() {
                  @Override
                  public void onMessage(WebMessagePortCompat p, WebMessageCompat msg) {
                    if (port != ports[0]) return;
                    if (msg.getType() == WebMessageCompat.TYPE_ARRAY_BUFFER) {
                      byte[] data = msg.getArrayBuffer();
                      io.execute(() -> append(data));
                    } else handle(msg.getData());
                  }
                });
            // Only the first-party top frame receives the capability. Never inject a
            // JavascriptInterface into the HTML preview of a user document.
            WebViewCompat.postWebMessage(
                v,
                new WebMessageCompat("editor", new WebMessagePortCompat[] {ports[1]}),
                Uri.parse(ORIGIN));
            if (!binary) reply("unsupported");
            if (binary && getPackageName().equals("os.luma.cut")) {
              RenderService.editor = new java.lang.ref.WeakReference<>(Editor.this);
              reply("renderer");
              String status = RenderService.latest;
              if (status != null) reply(status);
            }
            openIncoming(getIntent());
          }
        });
    page.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public void onPermissionRequest(PermissionRequest r) {
            String[] resources=r.getResources();
            if(!getPackageName().equals("os.luma.cut") || !ORIGIN.equals(page.getUrl())
               || !Uri.parse(ORIGIN).getAuthority().equals(r.getOrigin().getAuthority())
               || !"https".equals(r.getOrigin().getScheme()) || resources.length!=1
               || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]) || microphone!=null) {
              r.deny(); return;
            }
            if(checkSelfPermission("android.permission.RECORD_AUDIO")==android.content.pm.PackageManager.PERMISSION_GRANTED)
              r.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else {
              microphone=r;
              requestPermissions(new String[]{"android.permission.RECORD_AUDIO"},43);
            }
          }
          @Override
          public void onPermissionRequestCanceled(PermissionRequest r) {
            if(microphone==r)microphone=null;
          }
          @Override
          public boolean onShowFileChooser(
              WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (picker != null || selecting || job != null) return false;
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
          if (port != null) port.postMessage(new WebMessageCompat(result));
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
    if ("end".equals(msg)) {
      io.execute(this::finishWrite);
      return;
    }

    try {
      JSONObject info = new JSONObject(msg);
      String op = info.optString("op");
      if ("cancelRender".equals(op)) {
        RenderService svc = RenderService.active;
        if (svc != null) svc.cancel();
        return;
      }
      if ("notify".equals(op)) {
        if (Build.VERSION.SDK_INT >= 33
            && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != 0)
          requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 42);
        return;
      }
      if ("clean".equals(op)) {
        if (RenderService.latest == null)
          RenderService.clean(RenderService.directory(this, info.getString("run")));
        return;
      }
      if ("input".equals(op) || "closeShell".equals(op)) {
        int id = info.getInt("id");
        io.execute(
            () -> {
              Shell shell = shells.get(id);
              if (shell == null) return;
              if ("closeShell".equals(op)) {
                shell.close();
                shells.remove(id);
              } else
                try {
                  shell.write(info.optString("text"));
                } catch (IOException ignored) {
                }
            });
        return;
      }
      if (selecting || picker != null || job != null) {
        reply("error");
        return;
      }
      if ("tree".equals(op)) {
        if (info.optBoolean("recent")) {
          loadTree(null);
          return;
        }
        selecting = true;
        startActivityForResult(
            new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION),
            3);
        return;
      }
      if (!binary) {
        reply("unsupported");
        return;
      }
      remaining = info.getLong("size");
      if (remaining < 0 || remaining > getCacheDir().getUsableSpace()) throw new IOException();
      job = info;
      if (info.has("key") || "share".equals(op) || "shell".equals(op) || "asset".equals(op)) {
        writeKey = info.optString("key", null);
        first = false;
        io.execute(this::beginWrite);
        return;
      }
      Intent create =
          new Intent(Intent.ACTION_CREATE_DOCUMENT)
              .addCategory(Intent.CATEGORY_OPENABLE)
              .setType(info.getString("type"))
              .putExtra(Intent.EXTRA_TITLE, Documents.filename(info.getString("name")));
      selecting = true;
      startActivityForResult(create, 2);
    } catch (Exception ex) {
      selecting = false;
      job = null;
      reply("error");
    }
  }

  void loadTree(Uri uri) {
    io.execute(
        () -> {
          try {
            reply(docs.tree(uri));
          } catch (Exception ex) {
            reply("error");
          }
        });
  }

  void openIncoming(Intent intent) {
    if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;
    Uri uri = intent.getData();
    if (uri == null || !"content".equals(uri.getScheme())) return;
    intent.setAction(Intent.ACTION_MAIN);
    docs.persist(uri, intent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION);
    io.execute(
        () -> {
          try {
            reply(docs.view(uri));
          } catch (Exception ex) {
            reply("open:error");
          }
        });
  }

  @Override
  protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    setIntent(i);
    if (port != null) openIncoming(i);
  }

  void beginWrite() {
    try {
      stage = File.createTempFile("stage", ".tmp", getCacheDir());
      destination = new FileOutputStream(stage);
      reply("ready");
    } catch (Exception ex) {
      stopWrite();
      reply("error");
    }
  }

  void append(byte[] data) {
    try {
      if (data.length > remaining || data.length > 262144 || destination == null)
        throw new IOException();
      destination.write(data);
      remaining -= data.length;
      reply("ready");
    } catch (Exception ex) {
      stopWrite();
      reply("error");
    }
  }

  void finishWrite() {
    String result = "error";
    try {
      if (remaining != 0 || destination == null) throw new IOException();
      destination.getFD().sync();
      destination.close();
      destination = null;
      String op = job.optString("op");
      if (("render".equals(op) || "asset".equals(op)) && getPackageName().equals("os.luma.cut")) {
        String run = job.getString("run");
        String file = job.getString("name");
        if ("render".equals(op)) file = "plan.json";
        else if (!file.matches("[0-9]+([.](bin|png|cube)|_[0-9]{6,9}[.]png)")) throw new IOException();
        if (!stage.renameTo(new File(RenderService.directory(this, run), file)))
          throw new IOException();
        if ("render".equals(op)) RenderService.launch(this, run, writeKey);
        result = "saved";
      } else if ("shell".equals(job.optString("op")) && getPackageName().equals("os.luma.code")) {
        int id = job.getInt("id");
        shells.put(id, new Shell(this, stage, id, job.getInt("cols"), job.getInt("rows")));
        result = "saved";
      } else if ("share".equals(job.optString("op"))) {
        Intent share = docs.share(stage, job.getString("name"), job.getString("type"));
        runOnUiThread(
            () -> {
              try {
                startActivity(share);
              } catch (ActivityNotFoundException ignored) {
              }
            });
        result = "shared";
      } else {
        docs.commit(writeKey, stage, first);
        result = "saved:" + writeKey;
      }
    } catch (Exception | LinkageError ignored) {
    } finally {
      stopWrite();
      reply(result);
    }
  }

  void stopWrite() {
    if (destination != null)
      try {
        destination.close();
      } catch (IOException ignored) {
      }
    destination = null;
    job = null;
    writeKey = null;
    if (stage != null) stage.delete();
    stage = null;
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
    } else if (request == 2 || request == 3) {
      selecting = false;
      if (uri == null || !"content".equals(uri.getScheme())) {
        job = null;
        reply("cancel");
        return;
      }
      docs.persist(uri, data.getFlags());
      if (request == 3) {
        loadTree(uri);
        return;
      }
      try {
        writeKey = docs.grant(uri, true);
        first = true;
        io.execute(this::beginWrite);
      } catch (Exception e) {
        job = null;
        reply("error");
      }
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
    io.execute(
        () -> {
          stopWrite();
          for (Shell shell : shells.values()) shell.close();
        });
    io.shutdown();
    page.destroy();
    super.onDestroy();
  }
}
