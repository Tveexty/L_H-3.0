package os.luma.products;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.PackageInfo;
import android.content.pm.SigningInfo;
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
  static final int SAVE_FILE = 33;
  static final int INSTALL_PERMISSION = 34;
  File pendingExport;
  boolean preview;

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
    preview = getPackageName().startsWith("os.luma.preview.");
    store = getPackageName().contains(".store");
    idApp = getPackageName().equals(SsoStore.prefix(this) + "id");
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
              String[] accept = fileChooserParams.getAcceptTypes();
              intent.setType(accept.length>0 && accept[0].startsWith("image/") ? "image/*" : "*/*");
              intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, fileChooserParams.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
              startActivityForResult(Intent.createChooser(intent, "Выбрать файлы"), REQ_FILE);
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
                    : preview && store && file.matches("Luma[A-Za-z0-9_.-]+\\.apk") ? "application/octet-stream"
                        : file.equals("store_catalog.json") || preview && file.equals("preview.json") ? "application/json"
                    : file.equals("style.css")
                        ? "text/css"
                        : file.equals("store-hero.jpg")
                            ? "image/jpeg"
                            : file.equals("ui.js") || file.equals("qr.js") || file.equals("cloud.js") || file.equals("app.js")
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
                      .put("preview", preview)
                    .put("kind", kind)
                      .put("platform", tv ? "tv" : "android");
              JSONObject sso = SsoStore.readBest(Client.this);
              if (sso != null) host.put("sso", sso);
              String pairCode = extractPairCode(getIntent());
              if (pairCode != null) host.put("pairCode", pairCode);
              if (store) host.put("installed", versions());
              else if (!idApp)
                host.put("url", getIntent().getStringExtra("url"))
                    .put("history", new JSONArray(getSharedPreferences("prefs",0).getString("history","[]")))
                    .put("tabs",new JSONArray(getIntent().getStringExtra("tabs")==null?"[]":getIntent().getStringExtra("tabs")))
                    .put("article",new JSONObject().put("text",getIntent().getStringExtra("article")).put("title",getIntent().getStringExtra("title")))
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
    if(req==INSTALL_PERMISSION){
      if(getPackageManager().canRequestPackageInstalls())bridge.openInstaller();
      else error("Установка не разрешена. Повторите из очереди.");
      return;
    }
    if(req==SAVE_FILE && pendingExport!=null){
      File source=pendingExport;
      pendingExport=null;
      Uri dest=data==null?null:data.getData();
      if(resultCode!=RESULT_OK||dest==null){source.delete();return;}
      new Thread(()->{
        try(InputStream in=new FileInputStream(source);OutputStream stream=getContentResolver().openOutputStream(dest)){
          if(stream==null)throw new IOException();
          byte[] buffer=new byte[65536];
          int n;
          while((n=in.read(buffer))!=-1)stream.write(buffer,0,n);
        }catch(Exception ex){error("Не удалось сохранить файл");}
        finally{source.delete();}
      }).start();
      return;
    }
    if (req == REQ_FILE && pendingFiles != null) {
      ValueCallback<Uri[]> cb = pendingFiles;
      pendingFiles = null;
      Uri[] out = null;
      if (resultCode == RESULT_OK && data != null && data.getData() != null) {
        out = new Uri[] {data.getData()};
      }
      if(resultCode==RESULT_OK && data!=null && data.getClipData()!=null){
        ClipData clip=data.getClipData();
        out=new Uri[clip.getItemCount()];
        for(int i=0;i<out.length;i++)out[i]=clip.getItemAt(i).getUri();
      }
      cb.onReceiveValue(out);
    }
  }

  JSONObject versions() {
    JSONObject result = new JSONObject();
    String suffix = getPackageName().endsWith(".tv") ? ".tv" : "";
    String[][] defaults = {
      {"browser", SsoStore.prefix(this) + "browser" + suffix},
      {"store", SsoStore.prefix(this) + "store" + suffix},
      {"luma_id", SsoStore.prefix(this) + "id"},
      {"connect", "com.lumaos.connect.beta"}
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
                        ? SsoStore.prefix(Client.this) + "browser" + suffix
                        : "luma_id".equals(id)
                            ? SsoStore.prefix(Client.this) + "id"
                            : "connect".equals(id)
                                ? "com.lumaos.connect.beta"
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
    String expectedSigner = "";
    long expectedVersion;
    String installError = "";

    private String fingerprint(SigningInfo info) throws GeneralSecurityException {
      if (info == null || info.hasMultipleSigners()) return "";
      byte[] hash = MessageDigest.getInstance("SHA-256").digest(info.getApkContentsSigners()[0].toByteArray());
      StringBuilder result = new StringBuilder();
      for (byte b : hash) result.append(String.format(Locale.ROOT, "%02x", b & 255));
      return result.toString();
    }

    @JavascriptInterface
    public String installedSigner(String pkg) throws GeneralSecurityException {
      if (!store) return "";
      try {
        return fingerprint(getPackageManager().getPackageInfo(pkg,
            PackageManager.GET_SIGNING_CERTIFICATES).signingInfo);
      } catch (PackageManager.NameNotFoundException missing) {
        return "";
      }
    }

    @JavascriptInterface
    public String lastInstallError() { return installError; }

    private boolean reject(String reason) {
      file.delete();
      installError = reason;
      error(reason);
      return false;
    }

    private boolean compatible(SigningInfo installed, SigningInfo candidate) {
      if (installed == null || candidate == null) return false;
      if (installed.hasMultipleSigners() || candidate.hasMultipleSigners()) {
        return new java.util.HashSet<>(java.util.Arrays.asList(installed.getApkContentsSigners()))
            .equals(new java.util.HashSet<>(java.util.Arrays.asList(candidate.getApkContentsSigners())));
      }
      return java.util.Arrays.asList(candidate.getSigningCertificateHistory())
          .contains(installed.getApkContentsSigners()[0]);
    }
    OutputStream export;
    String exportName;
    @JavascriptInterface public void beginFile(String name)throws IOException{
      if(pendingExport!=null)throw new IOException("Уже выполняется сохранение");
      pendingExport=File.createTempFile("cloud-", ".tmp",getCacheDir());
      exportName=new File(name).getName();
      export=new FileOutputStream(pendingExport);
    }
    @JavascriptInterface public void filePart(String data)throws IOException{
      export.write(Base64.decode(data,Base64.DEFAULT));
    }
    @JavascriptInterface public void finishFile()throws IOException{
      export.close();
      runOnUiThread(()->{
        try{
          startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream")
            .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,exportName),SAVE_FILE);
        }catch(ActivityNotFoundException e){
          pendingExport.delete();pendingExport=null;error("Выбор папки недоступен");
        }
      });
    }
    MessageDigest digest;
    final File file = new File(getCacheDir(), "package.apk");

    @JavascriptInterface
    public void post(String raw) {
      if (store || idApp) return;
      try {
        JSONObject msg = new JSONObject(raw);
        if(msg.has("history"))getSharedPreferences("prefs",0).edit().putString("history",msg.getJSONArray("history").toString()).apply();
        if(msg.has("restoreTabs")){
          String tabs=msg.getJSONArray("restoreTabs").toString();
          if(tabs.length()>180000){error("Слишком большая группа");return;}
          runOnUiThread(()->{setResult(RESULT_OK,new Intent().putExtra("restoreTabs",tabs));finish();});
        }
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
      installError = "";
      expectedSigner = "";
      expectedVersion = 0;
      expected = hash;
      expectedPkg = pkg == null ? "" : pkg;
      digest = MessageDigest.getInstance("SHA-256");
      out = new FileOutputStream(file);
    }

    @JavascriptInterface
    public void beginVerifiedPkg(String name, String hash, String pkg, String cert, long version)
        throws Exception {
      if (pkg == null || pkg.isEmpty() || version <= 0 || !cert.matches("[a-f0-9]{64}"))
        throw new SecurityException("Invalid release identity");
      beginPkg(name, hash, pkg);
      expectedSigner = cert;
      expectedVersion = version;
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
    public boolean install() throws Exception {
      out.close();
      out = null;
      StringBuilder hex = new StringBuilder();
      for (byte b : digest.digest()) hex.append(String.format(Locale.ROOT, "%02x", b & 255));
      if (!hex.toString().equals(expected)) return reject("Повреждённый пакет");
      PackageInfo info = getPackageManager().getPackageArchiveInfo(
          file.getPath(), PackageManager.GET_SIGNING_CERTIFICATES);
      if (info == null || info.signingInfo == null || info.packageName == null)
        return reject("Не удалось проверить подпись APK");
      if (expectedPkg.isEmpty()
          ? !(info.packageName.startsWith("os.luma.") || info.packageName.equals("com.lumaos.connect.beta"))
          : !info.packageName.equals(expectedPkg))
        return reject("Другой идентификатор приложения");
      if (preview && expectedSigner.isEmpty())
        return reject("В каталоге нет сертификата приложения");
      if (!expectedSigner.isEmpty() && (!expectedSigner.equals(fingerprint(info.signingInfo))
          || expectedVersion != info.getLongVersionCode()))
        return reject("Версия или сертификат APK отличаются от каталога");
      try {
        PackageInfo present = getPackageManager().getPackageInfo(
            info.packageName, PackageManager.GET_SIGNING_CERTIFICATES);
        if (present.getLongVersionCode() > info.getLongVersionCode())
          return reject("На устройстве уже установлена более новая версия");
        if (!compatible(present.signingInfo, info.signingInfo))
          return reject("Другой ключ подписи. Сохраните приложение и обновите его из исходного источника.");
      } catch (PackageManager.NameNotFoundException firstInstall) {
        // The candidate was verified against the catalog above.
      }
      if(!getPackageManager().canRequestPackageInstalls()){
        runOnUiThread(()->{
          try{startActivityForResult(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName())),INSTALL_PERMISSION);}
          catch(ActivityNotFoundException e){error("Разрешите установку из Luma Store в настройках Android");}
        });
      }else openInstaller();
      return true;
    }

    void openInstaller(){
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
