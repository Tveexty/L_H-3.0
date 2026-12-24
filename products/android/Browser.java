package os.luma.products;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.speech.RecognizerIntent;
import android.view.*;
import android.view.inputmethod.*;
import android.webkit.*;
import android.widget.*;
import java.util.*;
import org.json.*;

public class Browser extends Activity {
  static class Tab {
    WebView web;
    String group = "Личные";

    Tab(WebView page) {
      web = page;
    }
  }

  ArrayList<Tab> tabs = new ArrayList<>();
  Tab current;
  FrameLayout content;
  LinearLayout layout, bar;
  EditText address;
  SharedPreferences prefs;
  boolean tv, incognito;
  Button count;
  ProgressBar progress;

  int dp(int n) {
    return Math.round(getResources().getDisplayMetrics().density * n);
  }

  void message(String s) {
    Toast.makeText(this, s, Toast.LENGTH_LONG).show();
  }

  int dark = 0xff101827;
  static final String HOME = "https://home.luma.invalid/";
  static final Set<String> block =
      new HashSet<>(
          Arrays.asList(
              "doubleclick.net",
              "googlesyndication.com",
              "googleadservices.com",
              "adservice.google.com",
              "ads.yahoo.com",
              "adnxs.com",
              "adfox.ru",
              "adsrvr.org",
              "ads.pubmatic.com",
              "criteo.com",
              "taboola.com",
              "outbrain.com",
              "ads-twitter.com",
              "ads.linkedin.com",
              "amazon-adsystem.com"));

  Button button(LinearLayout parent, String label, String hint, Runnable task) {
    Button b = new Button(this);
    b.setText(label);
    b.setContentDescription(hint);
    b.setTooltipText(hint);
    b.setTextColor(Color.WHITE);
    b.setAllCaps(false);
    b.setTextSize(tv ? 21 : 16);
    b.setPadding(dp(7), 0, dp(7), 0);
    b.setMinimumWidth(0);
    b.setMinWidth(0);
    b.setBackgroundColor(dark);
    b.setOnFocusChangeListener((v, f) -> v.setBackgroundColor(f ? 0xff436fd7 : dark));
    b.setOnClickListener(v -> task.run());
    parent.addView(b, new LinearLayout.LayoutParams(0, dp(tv ? 58 : 50), 1));
    return b;
  }

  void toolbar() {
    layout.removeAllViews();
    boolean top = tv || prefs.getBoolean("top", false);
    if (top) layout.addView(bar);
    layout.addView(progress, -1, dp(3));
    layout.addView(content, new LinearLayout.LayoutParams(-1, 0, 1));
    if (!top) layout.addView(bar);
  }

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    tv = getPackageName().endsWith(".tv");
    incognito = this instanceof PrivateBrowser;
    prefs = getSharedPreferences("prefs", 0);
    layout = new LinearLayout(this);
    layout.setOrientation(1);
    layout.setBackgroundColor(dark);
    content = new FrameLayout(this);
    progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    bar = new LinearLayout(this);
    bar.setOrientation(1);
    address = new EditText(this);
    address.setSingleLine();
    address.setTextSize(tv ? 21 : 16);
    address.setTextColor(Color.WHITE);
    address.setHintTextColor(0xffc2cbdb);
    address.setHint(incognito ? "◐ Инкогнито · Поиск или адрес" : "Поиск или адрес");
    address.setInputType(
        android.text.InputType.TYPE_CLASS_TEXT
            | android.text.InputType.TYPE_TEXT_VARIATION_URI
            | android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
    address.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
    address.setSelectAllOnFocus(true);
    address.setPadding(dp(18), 0, dp(18), 0);
    GradientDrawable bg = new GradientDrawable();
    bg.setColor(incognito ? 0xff482c72 : 0xff22304a);
    bg.setCornerRadius(dp(20));
    address.setBackground(bg);
    address.setOnEditorActionListener(
        (v, action, event) -> {
          navigate(v.getText().toString());
          return true;
        });
    bar.addView(address, -1, dp(tv ? 56 : 46));
    LinearLayout row = new LinearLayout(this);
    bar.addView(row);
    button(
        row,
        "‹",
        "Назад",
        () -> {
          if (current.web.canGoBack()) current.web.goBack();
        });
    button(row, "›", "Вперёд", () -> current.web.goForward());
    button(row, "☆", "Избранное", this::favorites);
    button(row, "＋", "Новая вкладка", () -> create(""));
    count = button(row, "1", "Вкладки", this::tabsDialog);
    if (tv) button(row, "Поиск", "Голосовой поиск", this::voice);
    button(row, "•••", "Меню", this::menu);
    toolbar();
    setContentView(layout);
    create(getIntent().getDataString());
    if (incognito) message("Вкладки удаляются при выходе. Сайты и сеть видят вашу активность.");
  }

  void navigate(String text) {
    String url = text == null ? "" : text.trim();
    if (url.isEmpty()) url = HOME;
    else if (!url.matches("(?i)https?://.+")) {
      if (url.matches("[^\\s/:]+\\.[^\\s/:]+(:\\d+)?(/.*)?")) url = "https://" + url;
      else url = "https://www.google.com/search?q=" + Uri.encode(url);
    }
    current.web.loadUrl(url);
    current.web.requestFocus();
    getSystemService(InputMethodManager.class).hideSoftInputFromWindow(address.getWindowToken(), 0);
  }

  void create(String url) {
    WebView w = new WebView(this);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setBuiltInZoomControls(true);
    s.setDisplayZoomControls(false);
    s.setAllowContentAccess(false);
    s.setAllowFileAccess(false);
    s.setSupportMultipleWindows(false);
    if (incognito) s.setCacheMode(WebSettings.LOAD_NO_CACHE);
    CookieManager.getInstance().setAcceptThirdPartyCookies(w, false);
    w.setBackgroundColor(dark);
    w.setWebChromeClient(
        new WebChromeClient() {
          public void onProgressChanged(WebView v, int p) {
            if (current.web == v) progress.setProgress(p == 100 ? 0 : p);
          }
        });
    w.setWebViewClient(
        new WebViewClient() {
          public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !r.getUrl().toString().matches("(?i)https?://.+");
          }

          public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
            if (req.getUrl().toString().equals(HOME)) {
              String html =
                  "<meta name=viewport content='width=device-width,"
                      + " initial-scale=1'><style>body{background:radial-gradient(ellipse at 70%"
                      + " 0,#283970,#0a1121 74%);color:white;font:18px"
                      + " system-ui;text-align:center;padding:15vh"
                      + " 4vw}small{color:#83efe1}h1{letter-spacing:-2px;font-size:2.2em}</style><small>L"
                      + " U M A　/　3.0</small><h1>"
                      + (incognito ? "◐ Инкогнито" : "Luma Browser")
                      + "</h1>"
                      + (tv
                          ? "Выберите поиск или откройте избранное"
                          : "Введите адрес или запрос в строке поиска");
              return new WebResourceResponse(
                  "text/html",
                  "UTF-8",
                  new java.io.ByteArrayInputStream(
                      html.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
            }
            String host = req.getUrl().getHost();
            if (!req.isForMainFrame() && prefs.getBoolean("ads", true) && host != null) {
              while (host.contains(".")) {
                if (block.contains(host.toLowerCase(Locale.ROOT))) return Client.deny();
                host = host.substring(host.indexOf('.') + 1);
              }
            }
            return null;
          }

          public void onPageStarted(WebView v, String url, Bitmap icon) {
            if (current.web == v) location(url);
          }

          public void onPageFinished(WebView v, String url) {
            if (current.web == v) location(v.getUrl());
          }

          public void doUpdateVisitedHistory(WebView v, String url, boolean reload) {
            if (current.web == v) location(url);
          }
        });
    Tab t = new Tab(w);
    if (current != null) t.group = current.group;
    tabs.add(t);
    select(t);
    navigate(url);
  }

  String url() {
    String u = current.web.getUrl();
    return u == null || u.equals(HOME) ? "" : u;
  }

  void location(String u) {
    address.setText(u == null || u.equals(HOME) ? "" : u);
  }

  void select(Tab t) {
    if (current != null) current.web.onPause();
    content.removeAllViews();
    current = t;
    content.addView(t.web);
    t.web.onResume();
    location(url());
    count.setText("" + tabs.size());
  }

  void closeTab() {
    Tab t = current;
    tabs.remove(t);
    content.removeAllViews();
    t.web.destroy();
    current = null;
    if (tabs.isEmpty()) finish();
    else select(tabs.get(tabs.size() - 1));
  }

  void choose(String title, List<String> labels, java.util.function.IntConsumer onSelect) {
    new AlertDialog.Builder(this)
        .setTitle(title)
        .setItems(labels.toArray(new String[0]), (d, i) -> onSelect.accept(i))
        .show();
  }

  void tabsDialog() {
    List<Tab> order = new ArrayList<>(tabs);
    order.sort(Comparator.comparing(t -> t.group));
    List<String> items = new ArrayList<>(Arrays.asList("Закрыть текущую", "Изменить группу"));
    for (Tab t : order)
      items.add((t == current ? "● " : "") + t.group + "  /  " + t.web.getTitle());
    choose(
        "Вкладки",
        items,
        i -> {
          if (i == 0) closeTab();
          else if (i == 1) {
            EditText text = new EditText(this);
            text.setText(current.group);
            new AlertDialog.Builder(this)
                .setTitle("Группа вкладки")
                .setView(text)
                .setPositiveButton(
                    "Переместить", (d, n) -> current.group = text.getText().toString())
                .show();
          } else select(order.get(i - 2));
        });
  }

  void favorites() {
    if (incognito) {
      message("Закладки недоступны в инкогнито");
      return;
    }
    try {
      JSONArray data = new JSONArray(prefs.getString("marks", "[]"));
      List<String> labels = new ArrayList<>();
      int found = -1;
      for (int i = 0; i < data.length(); i++) {
        JSONObject b = data.getJSONObject(i);
        if (url().equals(b.optString("url"))) found = i;
        labels.add(b.optString("title") + "  ·  " + b.optString("url"));
      }
      int index = found;
      labels.add(0, index < 0 ? "Добавить текущую" : "Удалить текущую");
      choose(
          "Избранное",
          labels,
          i -> {
            try {
              if (i > 0) {
                navigate(data.getJSONObject(i - 1).getString("url"));
                return;
              }
              if (url().isEmpty()) return;
              if (index < 0)
                data.put(new JSONObject().put("title", current.web.getTitle()).put("url", url()));
              else data.remove(index);
              prefs.edit().putString("marks", data.toString()).apply();
            } catch (Exception ex) {
              message("Ошибка закладок");
            }
          });
    } catch (Exception e) {
      message("Не удаётся открыть избранное");
    }
  }

  void menu() {
    List<String> items =
        new ArrayList<>(
            Arrays.asList(
                "Обновить",
                incognito ? "Закрыть инкогнито" : "Окно инкогнито",
                "Режим чтения",
                "Перевести на русский",
                "Реклама · " + (prefs.getBoolean("ads", true) ? "фильтр включён" : "без фильтра"),
                "Голосовой поиск"));
    if (!incognito) items.add("Luma ID · Отправить страницу");
    if (!tv) items.add("Переместить адресную строку");
    if (tv && remote != null) items.add("Отключить пульт телефона");
    choose(
        "Luma Browser 3.0",
        items,
        i -> {
          switch (i) {
            case 0:
              current.web.reload();
              break;
            case 1:
              if (incognito) finishAndRemoveTask();
              else
                startActivity(
                    new Intent(this, PrivateBrowser.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
              break;
            case 2:
              current.web.evaluateJavascript(
                  "(()=>{const"
                      + " text=(document.querySelector('article,main')||document.body).innerText;document.body.replaceChildren();const"
                      + " a=document.createElement('article');a.style='max-width:42em;margin:auto;padding:24px;white-space:pre-wrap;font:21px/1.7"
                      + " serif;background:white;color:black';a.textContent=text;document.body.append(a)})()",
                  null);
              break;
            case 3:
              if (!url().isEmpty())
                new AlertDialog.Builder(this)
                    .setMessage("Передать адрес страницы сервису Google Translate?")
                    .setPositiveButton(
                        "Перевести",
                        (d, n) ->
                            create(
                                "https://translate.google.com/translate?sl=auto&tl=ru&u="
                                    + Uri.encode(url())))
                    .setNegativeButton("Отмена", null)
                    .show();
              break;
            case 4:
              prefs.edit().putBoolean("ads", !prefs.getBoolean("ads", true)).apply();
              current.web.reload();
              break;
            case 5:
              voice();
              break;
            case 6:
              if (!incognito) {
                startActivityForResult(new Intent(this, Client.class).putExtra("url", url()), 21);
                break;
              }
            default:
              if (tv) {
                stopRemote();
                break;
              }
              prefs.edit().putBoolean("top", !prefs.getBoolean("top", false)).apply();
              toolbar();
          }
        });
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

  protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (result != RESULT_OK || data == null) return;
    if (request == 21 && tv && !incognito && data.hasExtra("token")) {
      startRemote(data.getStringExtra("server"), data.getStringExtra("token"));
      return;
    }
    if (request == 21) create(data.getStringExtra("url"));
    if (request == 20) {
      ArrayList<String> list = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
      if (list != null && !list.isEmpty()) navigate(list.get(0));
    }
  }

  @Override
  public void onBackPressed() {
    if (current != null && current.web.canGoBack()) current.web.goBack();
    else if (tabs.size() > 1) closeTab();
    else finish();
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
    super.onStop();
  }

  @Override
  protected void onDestroy() {
    content.removeAllViews();
    for (Tab t : tabs) {
      if (incognito) t.web.clearCache(true);
      t.web.destroy();
    }
    super.onDestroy();
  }
}
