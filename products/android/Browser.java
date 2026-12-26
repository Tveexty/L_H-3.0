package os.luma.products;

import android.app.*;
import android.app.role.RoleManager;
import android.content.*;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.view.*;
import android.view.inputmethod.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.json.*;

public class Browser extends Activity {
  static final int DARK = 0xff101b2b;
  static final String DEFAULT_GROUP = "Личные";

  static class Tab {
    WebView web;
    String url = "", title = "", group = DEFAULT_GROUP;
    boolean desktop;
    volatile String host = "";
    boolean failed;
    final AtomicInteger blocked = new AtomicInteger();
    long used;

    Tab(String url) {
      this.url = url;
    }

    Tab(JSONObject obj) {
      url = obj.optString("url");
      title = obj.optString("title");
      group = obj.optString("group", DEFAULT_GROUP);
      desktop = obj.optBoolean("desktop");
    }

    JSONObject json() throws JSONException {
      return new JSONObject()
          .put("url", url)
          .put("title", title)
          .put("group", group)
          .put("desktop", desktop)
          .put("sleeping", web == null && !url.isEmpty());
    }
  }

  final ArrayList<Tab> tabs = new ArrayList<>();
  final ArrayDeque<Tab> closed = new ArrayDeque<>();
  Tab current;
  FrameLayout frame, content;
  LinearLayout layout, bar, findBar;
  EditText address, find;
  SharedPreferences prefs;
  Dashboard dashboard;
  boolean tv, incognito;
  TextView count, results;
  ProgressBar progress;
  View video, pointer;
  WebChromeClient.CustomViewCallback videoCallback;
  ValueCallback<Uri[]> fileCallback;
  String error = "";
  final Map<String, Object> temporary = new HashMap<>();
  final Set<String> exemptions = java.util.concurrent.ConcurrentHashMap.newKeySet();
  volatile boolean ads;
  Downloads downloads;
  final MediaAccess mediaAccess = new MediaAccess(this);
  HorizontalScrollView strip;
  LinearLayout stripTabs;

  @Override
  public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
    super.onRequestPermissionsResult(code, permissions, results);
    if (code == MediaAccess.REQUEST) mediaAccess.result(results);
  }

  int dp(int n) {
    return Math.round(getResources().getDisplayMetrics().density * n);
  }

  void message(String s) {
    Toast.makeText(this, s, Toast.LENGTH_SHORT).show();
  }

  boolean option(String key) {
    return temporary.containsKey(key)
        ? Boolean.TRUE.equals(temporary.get(key))
        : prefs.getBoolean(key, key.equals("restore") || key.equals("ads"));
  }

  String value(String key, String fallback) {
    return temporary.containsKey(key)
        ? temporary.get(key).toString()
        : prefs.getString(key, fallback);
  }

  void put(String key, Object setting) {
    if (incognito) temporary.put(key, setting);
    else if (setting instanceof Boolean) prefs.edit().putBoolean(key, (Boolean) setting).apply();
    else prefs.edit().putString(key, setting.toString()).apply();
  }

  JSONArray array(String key) {
    try {
      return new JSONArray(value(key, "[]"));
    } catch (JSONException ex) {
      return new JSONArray();
    }
  }

  static boolean valid(String url) {
    if (url == null || url.length() > 16384 || !url.matches("(?i)https?://.+")) return false;
    Uri u = Uri.parse(url);
    return u.getHost() != null && !u.getHost().isEmpty() && u.getUserInfo() == null;
  }

  String engine() {
    return value("engine", "Google");
  }

  int zoom() {
    return Integer.parseInt(value("zoom", "100"));
  }

  String resolve(String text) {
    String url = text.trim();
    if (valid(url)) return Uri.parse(url).normalizeScheme().toString();
    if (url.matches("[^\\s/:]+\\.[^\\s/:]+(:\\d+)?(/.*)?") && valid("https://" + url))
      return "https://" + url;
    String prefix = "https://www.google.com/search?q=";
    switch (engine()) {
      case "Яндекс":
        prefix = "https://yandex.ru/search/?text=";
        break;
      case "DuckDuckGo":
        prefix = "https://duckduckgo.com/?q=";
        break;
      case "Bing":
        prefix = "https://www.bing.com/search?q=";
        break;
    }
    return prefix + Uri.encode(url);
  }

  @Override
  protected void onCreate(Bundle saved) {
    super.onCreate(saved);
    tv = getPackageName().endsWith(".tv");
    incognito = this instanceof PrivateBrowser;
    prefs = getSharedPreferences("prefs", 0);
    ads = option("ads");
    exemptions.addAll(prefs.getStringSet("exceptions", Collections.emptySet()));
    downloads = new Downloads(this);
    frame = new FrameLayout(this);
    layout = new LinearLayout(this);
    layout.setOrientation(LinearLayout.VERTICAL);
    layout.setBackgroundColor(DARK);
    content = new FrameLayout(this);
    progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    progress.setProgressTintList(android.content.res.ColorStateList.valueOf(0xff92efdd));
    frame.addView(layout);
    dashboard = new Dashboard(this);
    frame.addView(dashboard);
    setContentView(frame);
    getWindow().setStatusBarColor(DARK);
    getWindow().setNavigationBarColor(DARK);
    toolbar();
    String incoming =
        Intent.ACTION_VIEW.equals(getIntent().getAction()) ? getIntent().getDataString() : null;
    if (!incognito && option("restore")) {
      JSONArray list = array("session");
      for (int i = 0; i < list.length(); i++) {
        JSONObject obj = list.optJSONObject(i);
        if (obj != null && (valid(obj.optString("url")) || obj.optString("url").isEmpty()))
          tabs.add(new Tab(obj));
      }
    }
    if (valid(incoming) && saved == null) create(incoming);
    else if (tabs.isEmpty()) create("");
    else select(tabs.get(Math.max(0, Math.min(tabs.size() - 1, prefs.getInt("active", 0)))));
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    if (Intent.ACTION_VIEW.equals(intent.getAction()) && valid(intent.getDataString()))
      create(intent.getDataString());
  }

  @Override
  public void onConfigurationChanged(Configuration config) {
    super.onConfigurationChanged(config);
    toolbar();
  }

  void decorate(View v, String label, Runnable action) {
    v.setContentDescription(label);
    v.setTooltipText(label);
    v.setBackgroundColor(Color.TRANSPARENT);
    v.setOnFocusChangeListener(
        (view, f) -> view.setBackgroundColor(f ? 0xff345ab4 : Color.TRANSPARENT));
    v.setOnClickListener(view -> action.run());
  }

  void icon(LinearLayout parent, String name, String label, Runnable action) {
    ImageButton v = new ImageButton(this);
    v.setImageResource(getResources().getIdentifier("nav_" + name, "drawable", getPackageName()));
    decorate(v, label, action);
    parent.addView(v, new LinearLayout.LayoutParams(0, dp(48), 1));
  }

  EditText field(String hint) {
    EditText input = new EditText(this);
    input.setSingleLine();
    input.setTextSize(tv ? 19 : 16);
    input.setTextColor(Color.WHITE);
    input.setHintTextColor(0xffc2cbdb);
    input.setHint(hint);
    input.setSelectAllOnFocus(true);
    input.setInputType(
        android.text.InputType.TYPE_CLASS_TEXT
            | android.text.InputType.TYPE_TEXT_VARIATION_URI
            | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    input.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
    input.setPadding(dp(15), 0, dp(12), 0);
    GradientDrawable bg = new GradientDrawable();
    bg.setColor(incognito ? 0xff482c72 : 0xff22304a);
    bg.setCornerRadius(dp(22));
    input.setBackground(bg);
    return input;
  }

  void toolbar() {
    if (current != null) endFind();
    layout.removeAllViews();
    bar = new LinearLayout(this);
    bar.setOrientation(LinearLayout.VERTICAL);
    bar.setPadding(dp(6), dp(4), dp(6), dp(4));
    boolean wide = tv || getResources().getConfiguration().screenWidthDp >= 700;
    boolean top = wide || (prefs.contains("top") ? option("top") : true);
    stripTabs = null;
    if (wide) {
      strip = new HorizontalScrollView(this);
      strip.setHorizontalScrollBarEnabled(false);
      stripTabs = new LinearLayout(this);
      strip.addView(stripTabs);
      bar.addView(strip, -1, dp(42));
    }
    LinearLayout row = new LinearLayout(this);
    row.setGravity(Gravity.CENTER_VERTICAL);
    address = field(incognito ? "Инкогнито · Поиск или адрес" : "Поиск или адрес");
    address.setOnEditorActionListener(
        (v, a, e) -> {
          navigate(v.getText().toString());
          return true;
        });
    address.setOnFocusChangeListener(
        (v, f) -> {
          if (!f && current != null) address.setText(current.url);
        });
    if (wide) {
      icon(row, "back", "Назад", this::backPage);
      icon(row, "forward", "Вперёд", () -> current.web.goForward());
      icon(row, "home", "Главная", () -> show("home"));
      row.addView(address, new LinearLayout.LayoutParams(0, dp(46), 6));
      icon(
          row,
          "refresh",
          "Обновить или остановить",
          () -> {
            if (progress.getProgress() > 0) {
              current.web.stopLoading();
              progress.setProgress(0);
            } else current.web.reload();
          });
      if (!incognito) icon(row, "bookmark", "Избранное", () -> show("marks"));
      icon(row, "mic", "Голосовой поиск", this::voice);
      icon(row, "plus", "Новая вкладка", () -> create(""));
      count = new TextView(this);
      count.setGravity(Gravity.CENTER);
      count.setTextSize(17);
      count.setTextColor(0xff98f5e1);
      decorate(count, "Вкладки", () -> show("tabs"));
      row.addView(count, new LinearLayout.LayoutParams(0, dp(48), 1));
      icon(row, "menu", "Меню", () -> show("menu"));
    } else {
      bar.setPadding(dp(6), dp(6), dp(6), dp(6));
      ImageButton homeBtn = new ImageButton(this);
      homeBtn.setImageResource(getResources().getIdentifier("nav_home", "drawable", getPackageName()));
      decorate(homeBtn, "Главная", () -> show("home"));
      row.addView(homeBtn, new LinearLayout.LayoutParams(dp(42), dp(44)));
      GradientDrawable pill = new GradientDrawable();
      pill.setColor(incognito ? 0xff482c72 : 0xff1b2940);
      pill.setCornerRadius(dp(21));
      address.setBackground(pill);
      address.setTextSize(15);
      LinearLayout.LayoutParams addrLp = new LinearLayout.LayoutParams(0, dp(42), 1);
      addrLp.setMargins(dp(4), 0, dp(4), 0);
      row.addView(address, addrLp);
      ImageButton plusBtn = new ImageButton(this);
      plusBtn.setImageResource(getResources().getIdentifier("nav_plus", "drawable", getPackageName()));
      decorate(plusBtn, "Новая вкладка", () -> create(""));
      row.addView(plusBtn, new LinearLayout.LayoutParams(dp(40), dp(44)));
      FrameLayout badgeWrap = new FrameLayout(this);
      count = new TextView(this);
      count.setGravity(Gravity.CENTER);
      count.setTextSize(12);
      count.setTypeface(null, android.graphics.Typeface.BOLD);
      count.setTextColor(incognito ? 0xffe6beff : 0xff98f5e1);
      GradientDrawable box = new GradientDrawable();
      box.setCornerRadius(dp(7));
      box.setStroke(dp(2), incognito ? 0xffe6beff : 0xff98f5e1);
      box.setColor(Color.TRANSPARENT);
      count.setBackground(box);
      FrameLayout.LayoutParams cLp = new FrameLayout.LayoutParams(dp(24), dp(24), Gravity.CENTER);
      badgeWrap.addView(count, cLp);
      decorate(badgeWrap, "Вкладки", () -> show("tabs"));
      row.addView(badgeWrap, new LinearLayout.LayoutParams(dp(40), dp(44)));
      ImageButton menuBtn = new ImageButton(this);
      menuBtn.setImageResource(getResources().getIdentifier("nav_menu", "drawable", getPackageName()));
      decorate(menuBtn, "Меню", () -> show("menu"));
      row.addView(menuBtn, new LinearLayout.LayoutParams(dp(40), dp(44)));
    }
    bar.addView(row);
    findBar = new LinearLayout(this);
    findBar.setGravity(Gravity.CENTER_VERTICAL);
    find = field("Найти на странице");
    findBar.addView(find, new LinearLayout.LayoutParams(0, dp(44), 4));
    results = new TextView(this);
    findBar.addView(results);
    find.setOnEditorActionListener(
        (v, a, e) -> {
          current.web.findAllAsync(v.getText().toString());
          hideKeyboard();
          return true;
        });
    icon(findBar, "back", "Предыдущее", () -> current.web.findNext(false));
    icon(findBar, "forward", "Следующее", () -> current.web.findNext(true));
    icon(findBar, "x", "Готово", this::endFind);
    findBar.setVisibility(View.GONE);
    layout.addView(findBar);
    if (top) layout.addView(bar);
    layout.addView(progress, -1, dp(2));
    layout.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
    if (!top) layout.addView(bar);
    updateBar();
  }

  void endFind() {
    if (findBar == null || findBar.getVisibility() == View.GONE) return;
    if (current.web != null) current.web.clearMatches();
    findBar.setVisibility(View.GONE);
    bar.setVisibility(View.VISIBLE);
    hideKeyboard();
  }

  void hideKeyboard() {
    getSystemService(InputMethodManager.class).hideSoftInputFromWindow(frame.getWindowToken(), 0);
  }

  void focus(EditText input) {
    input.requestFocus();
    input.selectAll();
    input.post(
        () ->
            getSystemService(InputMethodManager.class)
                .showSoftInput(input, InputMethodManager.SHOW_IMPLICIT));
  }

  void renderStrip() {
    if (stripTabs == null) return;
    stripTabs.removeAllViews();
    for (Tab t : tabs) {
      LinearLayout row = new LinearLayout(this);
      row.setBackgroundColor(t == current ? (incognito ? 0xff482c72 : 0xff263d59) : DARK);
      TextView title = new TextView(this);
      title.setSingleLine();
      title.setEllipsize(android.text.TextUtils.TruncateAt.END);
      title.setGravity(Gravity.CENTER_VERTICAL);
      title.setPadding(dp(10), 0, 0, 0);
      title.setTextColor(t == current ? 0xffa3fbe8 : 0xffc2cbdb);
      title.setTextSize(tv ? 16 : 14);
      title.setText(t.title.isEmpty() ? t.url.isEmpty() ? "Новая вкладка" : t.host : t.title);
      decorate(title, t.group + " · " + title.getText(), () -> select(t));
      row.addView(title, dp(tv ? 168 : 142), dp(40));
      icon(row, "x", "Закрыть вкладку", () -> close(t));
      row.getChildAt(1).setLayoutParams(new LinearLayout.LayoutParams(dp(40), dp(40)));
      stripTabs.addView(row);
      if (t == current)
        row.post(
            () ->
                row.requestRectangleOnScreen(
                    new Rect(0, 0, row.getWidth(), row.getHeight()), true));
    }
  }

  void updateBar() {
    if (current == null) return;
    if (!address.hasFocus()) address.setText(current.url);
    count.setText(String.valueOf(tabs.size()));
    count.setContentDescription("Вкладок · " + tabs.size());
    renderStrip();
  }

  void create(String url) {
    Tab t = new Tab(valid(url) ? url : "");
    if (current != null) t.group = current.group;
    tabs.add(t);
    select(t);
  }

  void select(Tab t) {
    mediaAccess.finish(false);
    endFind();
    exitVideo();
    stopPointer();
    hideKeyboard();
    if (current != null && current.web != null) current.web.onPause();
    content.removeAllViews();
    current = t;
    current.used = SystemClock.elapsedRealtime();
    progress.setProgress(0);
    if (t.web == null && !t.url.isEmpty()) load(t, t.url);
    if (t.web != null) {
      content.addView(t.web);
      t.web.onResume();
      resumePage();
    } else show("home");
    updateBar();
    trim(tv ? 3 : 5);
  }

  void trim(int limit) {
    List<Tab> live = new ArrayList<>();
    for (Tab tab : tabs) if (tab != current && tab.web != null) live.add(tab);
    live.sort(Comparator.comparingLong(t -> t.used));
    for (int i = 0; i <= live.size() - limit; i++) destroy(live.get(i));
  }

  @Override
  public void onTrimMemory(int level) {
    super.onTrimMemory(level);
    if (level >= TRIM_MEMORY_RUNNING_LOW) trim(1);
  }

  void destroy(Tab t) {
    if (t.web != null) {
      if (mediaAccess.source == t.web) mediaAccess.finish(false);
      t.web.destroy();
      t.web = null;
    }
  }

  void close(Tab t) {
    int index = tabs.indexOf(t);
    if (index < 0) return;
    if (current == t) {
      endFind();
      content.removeAllViews();
      current = null;
    }
    tabs.remove(index);
    destroy(t);
    if (!t.url.isEmpty() && !incognito) {
      closed.addFirst(t);
      if (closed.size() > 30) closed.removeLast();
    }
    if (tabs.isEmpty()) {
      if (incognito) {
        finishAndRemoveTask();
        return;
      }
      create("");
    } else if (current == null) select(tabs.get(Math.min(index, tabs.size() - 1)));
    else updateBar();
  }

  void restoreTab() {
    if (closed.isEmpty()) return;
    Tab restored = closed.removeFirst();
    tabs.add(restored);
    select(restored);
  }

  void navigate(String text) {
    if (text == null || text.trim().isEmpty()) {
      show("home");
      return;
    }
    String url = resolve(text);
    if (!valid(url)) {
      message("Проверьте адрес");
      return;
    }
    boolean fresh = current.web == null;
    load(current, url);
    if (fresh) content.addView(current.web);
    resumePage();
  }

  void load(Tab tab, String url) {
    tab.url = url;
    tab.host = Uri.parse(url).getHost();
    if (tab.web == null) tab.web = makeWeb(tab);
    tab.web.loadUrl(url);
  }

  void resumePage() {
    if (current.web == null) {
      show("home");
      return;
    }
    dashboard.setVisibility(View.GONE);
    layout.setVisibility(View.VISIBLE);
    current.web.requestFocus();
    hideKeyboard();
    updateBar();
  }

  void backPage() {
    if (current.web != null && current.web.canGoBack()) current.web.goBack();
    else show("home");
  }

  void visit(Tab t, String url) {
    if (!valid(url)) return;
    t.url = url;
    t.host = Uri.parse(url).getHost();
    if (t == current && !address.hasFocus()) address.setText(t.url);
  }

  void remember(Tab t) {
    if (incognito || !valid(t.url)) return;
    try {
      JSONArray history = array("history"), next = new JSONArray();
      next.put(
          new JSONObject()
              .put("title", t.title)
              .put("url", t.url)
              .put("time", System.currentTimeMillis()));
      for (int i = 0; i < history.length() && next.length() < 500; i++) {
        JSONObject item = history.getJSONObject(i);
        if (!t.url.equals(item.optString("url"))) next.put(item);
      }
      put("history", next);
    } catch (JSONException e) {
      message("Ошибка истории");
    }
  }

  boolean protects(Tab tab) {
    return ads && !exemptions.contains(tab.host);
  }

  void settings(WebView w, Tab tab) {
    WebSettings s = w.getSettings();
    s.setTextZoom(zoom());
    s.setUseWideViewPort(true);
    s.setLoadWithOverviewMode(true);
    s.setUserAgentString(
        tab.desktop
            ? WebSettings.getDefaultUserAgent(this)
                .replaceFirst("\\(Linux[^)]*\\)", "(X11; Linux x86_64)")
                .replace(" Mobile", "")
            : null);
    CookieManager.getInstance().setAcceptThirdPartyCookies(w, option("cookies"));
  }

  WebView makeWeb(Tab tab) {
    WebView w = new WebView(this);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setBuiltInZoomControls(true);
    s.setDisplayZoomControls(false);
    s.setAllowContentAccess(false);
    s.setAllowFileAccess(false);
    s.setSupportMultipleWindows(true);
    if (incognito) {
      s.setCacheMode(WebSettings.LOAD_NO_CACHE);
      w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    }
    settings(w, tab);
    w.setBackgroundColor(DARK);
    w.setFindListener(
        (index, total, done) -> {
          if (tab == current) results.setText((total > 0 ? index + 1 : 0) + " / " + total);
        });
    w.setDownloadListener(
        (url, ua, disposition, mime, length) -> {
          if (tab == current) downloads.request(url, ua, disposition, mime);
        });
    w.setOnLongClickListener(
        v -> {
          WebView.HitTestResult hit = w.getHitTestResult();
          String link = hit.getExtra();
          if (!valid(link)) return false;
          new AlertDialog.Builder(this)
              .setTitle(Uri.parse(link).getHost())
              .setItems(
                  new String[] {"Открыть в новой вкладке", "Скачать файл"},
                  (d, i) -> {
                    if (i == 0) create(link);
                    else downloads.request(link, s.getUserAgentString(), null, null);
                  })
              .show();
          return true;
        });
    w.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public void onPermissionRequest(PermissionRequest req) {
            mediaAccess.ask(w, req);
          }

          @Override
          public void onPermissionRequestCanceled(PermissionRequest req) {
            mediaAccess.cancel(req);
          }

          @Override
          public void onProgressChanged(WebView view, int p) {
            if (tab == current) progress.setProgress(p == 100 ? 0 : p);
          }

          @Override
          public void onReceivedTitle(WebView v, String title) {
            tab.title = title == null ? "" : title.substring(0, Math.min(title.length(), 160));
            if (tabs.contains(tab)) renderStrip();
          }

          @Override
          public void onShowCustomView(View v, CustomViewCallback cb) {
            if (video != null || current != tab || dashboard.isShown()) {
              cb.onCustomViewHidden();
              return;
            }
            stopPointer();
            video = v;
            videoCallback = cb;
            frame.addView(v, -1, -1);
            getWindow()
                .getDecorView()
                .setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
          }

          @Override
          public void onHideCustomView() {
            exitVideo();
          }

          @Override
          public boolean onShowFileChooser(
              WebView web, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (current != tab || dashboard.isShown() || fileCallback != null) return false;
            Intent intent =
                new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*");
            if (params.getAcceptTypes().length > 0 && params.getAcceptTypes()[0].contains("/"))
              intent.putExtra(Intent.EXTRA_MIME_TYPES, params.getAcceptTypes());
            intent.putExtra(
                Intent.EXTRA_ALLOW_MULTIPLE,
                params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
              startActivityForResult(intent, 22);
              fileCallback = callback;
              return true;
            } catch (ActivityNotFoundException e) {
              message("Не установлен файловый менеджер");
              return false;
            }
          }

          @Override
          public boolean onCreateWindow(
              WebView view, boolean dialog, boolean gesture, Message result) {
            if (!gesture || tab != current || dashboard.isShown()) return false;
            Tab popup = new Tab("");
            popup.group = tab.group;
            popup.web = makeWeb(popup);
            tabs.add(popup);
            select(popup);
            ((WebView.WebViewTransport) result.obj).setWebView(popup.web);
            result.sendToTarget();
            return true;
          }

          @Override
          public void onCloseWindow(WebView window) {
            if (tabs.contains(tab)) close(tab);
          }
        });
    w.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !valid(r.getUrl().toString());
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri uri = r.getUrl();
            if (uri.getHost() != null && uri.getHost().endsWith(".luma.invalid"))
              return Client.deny();
            if (!r.isForMainFrame() && protects(tab)) {
              Shield.load(getAssets());
              if (Shield.blocks(uri.getHost())) {
                tab.blocked.incrementAndGet();
                return Client.deny();
              }
            }
            return null;
          }

          @Override
          public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (mediaAccess.source == view) mediaAccess.finish(false);
            tab.failed = false;
            tab.blocked.set(0);
            visit(tab, url);
          }

          @Override
          public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
            visit(tab, url);
          }

          @Override
          public void onPageFinished(WebView view, String url) {
            if (tab.web != view || !valid(url) || !url.equals(view.getUrl())) return;
            visit(tab, url);
            if (!tab.failed) remember(tab);
          }

          @Override
          public void onReceivedError(
              WebView view, WebResourceRequest request, WebResourceError reason) {
            if (request.isForMainFrame()) tab.failed = true;
            if (request.isForMainFrame() && tab == current && !dashboard.isShown()) {
              error = reason.getDescription().toString();
              show("error");
            }
          }

          @Override
          public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (tab.web == view) {
              content.removeView(view);
              destroy(tab);
            }
            if (tab == current && !isFinishing()) {
              error = "Страница выгружена из памяти";
              show("error");
            }
            return true;
          }
        });
    return w;
  }

  JSONArray snapshots() throws JSONException {
    JSONArray list = new JSONArray();
    for (Tab t : tabs) list.put(t.json());
    return list;
  }

  void show(String page) {
    show(page, "");
  }

  void show(String page, String text) {
    if (current == null) return;
    mediaAccess.finish(false);
    endFind();
    exitVideo();
    stopPointer();
    hideKeyboard();
    layout.setVisibility(View.GONE);
    dashboard.setVisibility(View.VISIBLE);
    dashboard.requestFocus();
    try {
      String wall = value("wall", "glacier");
      if (!Arrays.asList("glacier", "nebula", "ember", "jade", "velvet", "solaris", "cyber", "abyss", "solid").contains(wall))
        wall = "glacier";
      JSONObject snap =
          current
              .json()
              .put("tabs", snapshots())
              .put("active", tabs.indexOf(current))
              .put("closed", closed.size())
              .put("tv", tv)
              .put("private", incognito)
              .put("engine", engine())
              .put("wall", wall)
              .put("zoom", zoom())
              .put("remote", remote != null)
              .put("error", error)
              .put("protect", protects(current))
              .put("blocked", current.blocked.get())
              .put("canBack", current.web != null && current.web.canGoBack())
              .put("canForward", current.web != null && current.web.canGoForward());
      for (String key : new String[] {"restore", "ads", "cookies"})
        snap.put(key, option(key));
      snap.put("top", prefs.contains("top") ? option("top") : true);
      snap.put("defaultBrowser", isDefaultBrowser());
      for (String key : new String[] {"marks", "history"})
        snap.put(key, incognito ? new JSONArray() : array(key));
      if (!incognito && prefs.contains("pins")) snap.put("pins", array("pins"));
      if (!incognito) snap.put("account", SsoStore.readPublicProfile(this));
      if ("downloads".equals(page) && !incognito) snap.put("files", downloads.list());
      dashboard.show(snap, page, text);
    } catch (JSONException e) {
      message("Не удалось открыть панель");
    }
  }

  void command(JSONObject cmd) throws JSONException {
    int index = cmd.optInt("index");
    String action = cmd.getString("action"),
        key = cmd.optString("key"),
        value = cmd.optString("value");
    String url = current.url;
    if (incognito
        && Arrays.asList(
                "save",
                "account",
                "downloads",
                "file",
                "files",
                "cancelDownload",
                "print",
                "copy",
                "share")
            .contains(action)) return;
    switch (action) {
      case "open":
        navigate(cmd.getString("url"));
        return;
      case "resume":
        resumePage();
        return;
      case "back":
        if (current.web != null && current.web.canGoBack()) {
          resumePage();
          current.web.goBack();
        }
        return;
      case "forward":
        if (current.web != null && current.web.canGoForward()) {
          resumePage();
          current.web.goForward();
        }
        return;
      case "home":
        show("home");
        return;
      case "new":
        create("");
        return;
      case "select":
        if (index >= 0 && index < tabs.size()) select(tabs.get(index));
        return;
      case "close":
        if (index >= 0 && index < tabs.size()) {
          close(tabs.get(index));
          show("tabs");
        }
        return;
      case "group":
        if (index >= 0 && index < tabs.size())
          tabs.get(index).group =
              cmd.optString("folder").isEmpty() ? DEFAULT_GROUP : cmd.getString("folder");
        show("tabs");
        return;
      case "save":
        if (Arrays.asList("marks", "pins", "history").contains(key)) {
          JSONArray items = cmd.getJSONArray("items");
          for (int i = 0; i < items.length(); i++)
            if (!valid(items.getJSONObject(i).optString("url"))) {
              message("Проверьте адрес");
              return;
            }
          put(key, items);
          show(cmd.getString("page"));
        }
        return;
      case "preference":
        switch (key) {
          case "zoom":
            put(key, Math.max(60, Math.min(220, zoom() + Integer.parseInt(value))));
            break;
          case "wall":
          case "engine":
            put(key, value);
            break;
          case "top":
          case "ads":
          case "cookies":
          case "restore":
            put(key, !option(key));
            ads = option("ads");
            if (key.equals("top")) toolbar();
            if (key.equals("restore") && !option(key) && !incognito)
              prefs.edit().remove("session").apply();
            break;
          default:
            return;
        }
        for (Tab t : tabs)
          if (t.web != null) {
            t.web.getSettings().setTextZoom(zoom());
            CookieManager.getInstance().setAcceptThirdPartyCookies(t.web, option("cookies"));
          }
        show(cmd.getString("page"));
        return;
      case "erase":
        String what =
            value.equals("history")
                ? "историю и список закрытых вкладок"
                : value.equals("cache") ? "кеш" : "cookie и данные сайтов";
        new AlertDialog.Builder(this)
            .setMessage("Удалить " + what + "?")
            .setNegativeButton("Отмена", null)
            .setPositiveButton(
                "Удалить",
                (d, i) -> {
                  if (value.equals("history")) {
                    put("history", new JSONArray());
                    closed.clear();
                    for (Tab t : tabs) if (t.web != null) t.web.clearHistory();
                    show("history");
                  } else if (value.equals("cache")) {
                    dashboard.clearCache(true);
                    message("Кеш очищен");
                  } else {
                    CookieManager.getInstance().removeAllCookies(null);
                    WebStorage.getInstance().deleteAllData();
                    message("Данные сайтов удалены. Войдите в Luma ID заново.");
                  }
                })
            .show();
        return;
      case "restore":
        restoreTab();
        return;
      case "incognito":
        if (incognito) finishAndRemoveTask();
        else
          startActivity(
              new Intent(this, PrivateBrowser.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return;
      case "voice":
        voice();
        return;
      case "account":
        Intent account = new Intent(this, Client.class).putExtra("url", url);
        String tabList = snapshots().toString();
        if (tabList.length() <= 120000) account.putExtra("tabs", tabList);
        if (current.web == null || !valid(url)) startActivityForResult(account, 21);
        else {
          account.putExtra("title", current.title);
          current.web.evaluateJavascript("document.body ? document.body.innerText.slice(0,80000) : ''",
              raw -> {
                try {
                  if (url.equals(current.url)) account.putExtra("article", new JSONArray("[" + raw + "]").optString(0, ""));
                } catch (JSONException ignored) {}
                if (!isFinishing() && !isDestroyed()) startActivityForResult(account, 21);
              });
        }
        return;
      case "setDefaultBrowser":
        requestDefaultBrowser();
        return;
      case "disconnect":
        stopRemote();
        show("menu");
        return;
      case "downloads":
        show("downloads");
        return;
      case "files":
        downloads.open(-1);
        return;
      case "cancelDownload":
        downloads.cancel(index);
        return;
      case "file":
        downloads.open(index);
        return;
      case "reload":
        if (current.web == null) select(current);
        else {
          resumePage();
          current.web.reload();
        }
        return;
    }
    if (current.web == null) return;
    switch (action) {
      case "pointer":
        resumePage();
        startPointer();
        break;
      case "find":
        resumePage();
        findBar.setVisibility(View.VISIBLE);
        bar.setVisibility(View.GONE);
        results.setText("");
        focus(find);
        break;
      case "desktop":
        current.desktop = !current.desktop;
        settings(current.web, current);
        resumePage();
        current.web.reload();
        break;
      case "shield":
        if (!ads) {
          ads = true;
          put("ads", true);
          exemptions.remove(current.host);
        } else if (!exemptions.remove(current.host)) exemptions.add(current.host);
        if (!incognito) prefs.edit().putStringSet("exceptions", new HashSet<>(exemptions)).apply();
        resumePage();
        current.web.reload();
        break;
      case "reader":
        Tab source = current;
        source.web.evaluateJavascript(
            "(document.querySelector('article,main')||document.body).innerText.slice(0,300000)",
            result -> {
              if (source != current || !dashboard.isShown()) return;
              try {
                String text = new JSONArray("[" + result + "]").optString(0, "");
                if (text.trim().isEmpty() || text.equals("null")) message("Текст не найден");
                else show("reader", text);
              } catch (JSONException ex) {
                message("Текст не найден");
              }
            });
        break;
      case "translate":
        new AlertDialog.Builder(this)
            .setMessage("Передать адрес страницы сервису Google Translate?")
            .setPositiveButton(
                "Перевести",
                (d, n) ->
                    create(
                        "https://translate.google.com/translate?sl=auto&tl=ru&u="
                            + Uri.encode(url)))
            .setNegativeButton("Отмена", null)
            .show();
        break;
      case "copy":
        getSystemService(ClipboardManager.class)
            .setPrimaryClip(ClipData.newPlainText("Luma Browser", url));
        message("Ссылка скопирована");
        break;
      case "print":
        android.print.PrintManager printer = getSystemService(android.print.PrintManager.class);
        if (printer == null) {
          message("Печать недоступна");
          break;
        }
        resumePage();
        String name = current.title.isEmpty() ? current.host : current.title;
        try {
          printer.print(name, current.web.createPrintDocumentAdapter(name), null);
        } catch (IllegalStateException e) {
          message("Печать недоступна");
        }
        break;
      case "share":
        startActivity(
            Intent.createChooser(
                new Intent(Intent.ACTION_SEND)
                    .setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, url),
                "Поделиться"));
        break;
    }
  }

  void exitVideo() {
    if (video == null) return;
    frame.removeView(video);
    video = null;
    getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
    WebChromeClient.CustomViewCallback callback = videoCallback;
    videoCallback = null;
    callback.onCustomViewHidden();
  }

  void startPointer() {
    if (!tv) return;
    pointer = new View(this);
    GradientDrawable dot = new GradientDrawable();
    dot.setShape(GradientDrawable.OVAL);
    dot.setColor(Color.WHITE);
    dot.setStroke(dp(2), 0xff143559);
    pointer.setBackground(dot);
    pointer.setX(content.getWidth() / 2f);
    pointer.setY(content.getHeight() / 2f);
    content.addView(pointer, dp(16), dp(16));
    message("Стрелки перемещают курсор, OK нажимает, Назад выключает курсор");
  }

  void stopPointer() {
    if (pointer != null) content.removeView(pointer);
    pointer = null;
  }

  boolean movePointer(KeyEvent e) {
    int key = e.getKeyCode(), dx = 0, dy = 0;
    switch (key) {
      case KeyEvent.KEYCODE_DPAD_LEFT:
        dx = -1;
        break;
      case KeyEvent.KEYCODE_DPAD_RIGHT:
        dx = 1;
        break;
      case KeyEvent.KEYCODE_DPAD_UP:
        dy = -1;
        break;
      case KeyEvent.KEYCODE_DPAD_DOWN:
        dy = 1;
        break;
      case KeyEvent.KEYCODE_DPAD_CENTER:
      case KeyEvent.KEYCODE_ENTER:
        break;
      default:
        return false;
    }
    if (e.getAction() != KeyEvent.ACTION_DOWN) return true;
    int step = dp(e.getRepeatCount() > 6 ? 28 : 9);
    float x = pointer.getX() + step * dx, y = pointer.getY() + step * dy;
    if (y < 0 || y > content.getHeight() - dp(16)) current.web.scrollBy(0, dy * step * 3);
    pointer.setX(Math.max(0, Math.min(content.getWidth() - dp(16), x)));
    pointer.setY(Math.max(0, Math.min(content.getHeight() - dp(16), y)));
    if (dx == 0 && dy == 0 && e.getRepeatCount() == 0) {
      long now = SystemClock.uptimeMillis();
      for (int action : new int[] {MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
        MotionEvent tap = MotionEvent.obtain(now, now, action, x + dp(8), y + dp(8), 0);
        current.web.dispatchTouchEvent(tap);
        tap.recycle();
      }
    }
    return true;
  }

  @Override
  public boolean dispatchKeyEvent(KeyEvent event) {
    if (pointer != null && movePointer(event)) return true;
    if (current != null
        && event.getAction() == KeyEvent.ACTION_DOWN
        && event.getRepeatCount() == 0) {
      int key = event.getKeyCode();
      if (key == KeyEvent.KEYCODE_MENU) {
        show("menu");
        return true;
      }
      if (event.isCtrlPressed())
        switch (key) {
          case KeyEvent.KEYCODE_T:
            if (event.isShiftPressed()) restoreTab();
            else create("");
            return true;
          case KeyEvent.KEYCODE_W:
            close(current);
            return true;
          case KeyEvent.KEYCODE_TAB:
            select(
                tabs.get(
                    (tabs.indexOf(current) + (event.isShiftPressed() ? -1 : 1) + tabs.size())
                        % tabs.size()));
            return true;
          case KeyEvent.KEYCODE_L:
            if (current.web != null) {
              resumePage();
              focus(address);
            } else dashboard.evaluateJavascript("document.querySelector('#term')?.focus()", null);
            return true;
          case KeyEvent.KEYCODE_R:
            if (current.web != null) current.web.reload();
            return true;
          case KeyEvent.KEYCODE_H:
            if (!incognito) show("history");
            return true;
          case KeyEvent.KEYCODE_J:
            if (!incognito) show("downloads");
            return true;
          case KeyEvent.KEYCODE_D:
            if (!incognito) show("marks");
            return true;
          case KeyEvent.KEYCODE_F:
            if (current.web != null) {
              resumePage();
              bar.setVisibility(View.GONE);
              findBar.setVisibility(View.VISIBLE);
              focus(find);
            }
            return true;
        }
    }
    return super.dispatchKeyEvent(event);
  }

  void voice() {
    try {
      startActivityForResult(
          new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
              .putExtra(
                  RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                  RecognizerIntent.LANGUAGE_MODEL_WEB_SEARCH),
          20);
    } catch (ActivityNotFoundException e) {
      message("Голосовой поиск не поддерживается");
    }
  }

  boolean isDefaultBrowser() {
    try {
      if (Build.VERSION.SDK_INT >= 29) {
        RoleManager rm = getSystemService(RoleManager.class);
        if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_BROWSER))
          return rm.isRoleHeld(RoleManager.ROLE_BROWSER);
      }
      Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com"));
      ResolveInfo ri =
          getPackageManager()
              .resolveActivity(probe, android.content.pm.PackageManager.MATCH_DEFAULT_ONLY);
      return ri != null
          && ri.activityInfo != null
          && getPackageName().equals(ri.activityInfo.packageName);
    } catch (Exception e) {
      return false;
    }
  }

  void requestDefaultBrowser() {
    try {
      if (Build.VERSION.SDK_INT >= 29) {
        RoleManager rm = getSystemService(RoleManager.class);
        if (rm != null
            && rm.isRoleAvailable(RoleManager.ROLE_BROWSER)
            && !rm.isRoleHeld(RoleManager.ROLE_BROWSER)) {
          startActivityForResult(rm.createRequestRoleIntent(RoleManager.ROLE_BROWSER), 41);
          return;
        }
      }
      startActivity(new Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS));
    } catch (Exception e) {
      message("Откройте «Приложения по умолчанию» в настройках Android");
    }
  }

  protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (request == 22 && fileCallback != null) {
      Uri[] chosen = WebChromeClient.FileChooserParams.parseResult(result, data);
      if (chosen != null)
        for (Uri uri : chosen)
          if (uri == null || !"content".equals(uri.getScheme())) {
            chosen = null;
            break;
          }
      fileCallback.onReceiveValue(chosen);
      fileCallback = null;
      return;
    }
    if (request == 41) {
      if (dashboard.isShown()) show("settings");
      return;
    }
    if (result != RESULT_OK || data == null) {
      if (request == 21 && dashboard.isShown()) show("menu");
      return;
    }
    if (request == 21 && !incognito && data.hasExtra("restoreTabs")) {
      try {
        JSONArray list = new JSONArray(data.getStringExtra("restoreTabs"));
        Tab first = null;
        for (int i=0;i<Math.min(list.length(),50);i++){
          Tab tab = new Tab(list.getJSONObject(i));
          if (!valid(tab.url)) continue;
          tabs.add(tab);
          if(first==null)first=tab;
        }
        if(first!=null)select(first);
      } catch (JSONException ex) { message("Не удалось открыть группу"); }
      return;
    }
    if (request == 21 && tv && !incognito && data.hasExtra("token")) {
      startRemote(data.getStringExtra("server"), data.getStringExtra("token"));
      resumePage();
      return;
    }
    if (request == 21 && valid(data.getStringExtra("url"))) create(data.getStringExtra("url"));
    if (request == 20) {
      ArrayList<String> list = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
      if (list != null && !list.isEmpty()) navigate(list.get(0));
    }
  }

  @Override
  public void onBackPressed() {
    if (video != null) {
      exitVideo();
      return;
    }
    if (pointer != null) {
      stopPointer();
      return;
    }
    if (findBar.isShown()) {
      endFind();
      return;
    }
    if (dashboard.isShown()) {
      dashboard.evaluateJavascript(
          "!!window.backPanel?.()",
          result -> {
            if (!"true".equals(result) && dashboard.isShown()) {
              if (tabs.size() > 1) close(current);
              else finish();
            }
          });
    } else backPage();
  }

  java.util.concurrent.ScheduledExecutorService remote;

  void startRemote(String server, String token) {
    stopRemote();
    if (!server.startsWith("https://")) return;
    message("Пульт включён на 15 минут. Выход из браузера отключит его.");
    final long until = SystemClock.elapsedRealtime() + 900000;
    final java.util.concurrent.ScheduledExecutorService worker =
        java.util.concurrent.Executors.newSingleThreadScheduledExecutor();
    remote = worker;
    worker.scheduleWithFixedDelay(
        () -> {
          javax.net.ssl.HttpsURLConnection connection = null;
          try {
            if (SystemClock.elapsedRealtime() > until) throw new java.io.IOException();
            connection =
                (javax.net.ssl.HttpsURLConnection)
                    new java.net.URL(server + "/v1/control").openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(4000);
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setDoOutput(true);
            try (java.io.OutputStream out = connection.getOutputStream()) {
              out.write(new byte[] {123, 125});
            }
            String command;
            try (java.util.Scanner reader =
                new java.util.Scanner(connection.getInputStream(), "UTF-8")) {
              command = new JSONObject(reader.useDelimiter("\\A").next()).getString("command");
            }
            runOnUiThread(
                () -> {
                  if (worker != remote || current == null || !hasWindowFocus()) return;
                  WebView w = current.web;
                  if (w == null || dashboard.isShown()) return;
                  switch (command) {
                    case "up":
                      w.pageUp(false);
                      break;
                    case "down":
                      w.pageDown(false);
                      break;
                    case "back":
                      if (w.canGoBack()) w.goBack();
                      break;
                    case "forward":
                      if (w.canGoForward()) w.goForward();
                      break;
                    case "reload":
                      w.reload();
                      break;
                  }
                });
          } catch (Exception ex) {
            runOnUiThread(
                () -> {
                  if (worker == remote) {
                    stopRemote();
                    message("Пульт отключён");
                  }
                });
          } finally {
            if (connection != null) connection.disconnect();
          }
        },
        0,
        850,
        java.util.concurrent.TimeUnit.MILLISECONDS);
  }

  void stopRemote() {
    if (remote != null) remote.shutdownNow();
    remote = null;
  }

  @Override
  protected void onStop() {
    stopRemote();
    if (!incognito && option("restore"))
      try {
        prefs
            .edit()
            .putString("session", snapshots().toString())
            .putInt("active", tabs.indexOf(current))
            .apply();
      } catch (JSONException e) {
        message("Не удалось сохранить вкладки");
      }
    super.onStop();
  }

  @Override
  protected void onPause() {
    if (current != null && current.web != null) current.web.onPause();
    super.onPause();
  }

  @Override
  protected void onResume() {
    super.onResume();
    if (current != null && current.web != null) current.web.onResume();
    if (!incognito) {
      updateAccountBadge();
      if (SystemClock.elapsedRealtime() - lastAccountRefresh >= 15000) {
        lastAccountRefresh = SystemClock.elapsedRealtime();
        new Thread(() -> {
          if (SsoStore.refreshProfile(getApplicationContext())) runOnUiThread(this::updateAccountBadge);
        }, "LumaProfile").start();
      }
    }
  }

  private long lastAccountRefresh = -60000;

  void updateAccountBadge() {
    if (!incognito && !isDestroyed() && dashboard != null && dashboard.isShown()) {
      dashboard.evaluateJavascript(
          "if(typeof state==='object'&&typeof panel==='string'&&typeof render==='function'){state.account="
              + SsoStore.readPublicProfile(this)
              + ";state.defaultBrowser="
              + isDefaultBrowser()
              + ";if(panel==='home'||panel==='menu'||panel==='settings')render(panel);}",
          null);
    }
  }

  @Override
  protected void onDestroy() {
    stopRemote();
    exitVideo();
    if (fileCallback != null) fileCallback.onReceiveValue(null);
    content.removeAllViews();
    frame.removeAllViews();
    if (incognito) dashboard.clearCache(true);
    dashboard.destroy();
    for (Tab t : tabs) destroy(t);
    super.onDestroy();
  }
}
