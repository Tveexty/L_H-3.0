package os.luma.editors;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.WeakHashMap;

/**
 * Companion to the local-only WebView client.
 * Handles WebView startup failures, renderer crashes, and Android 9 chunked fallback transfers.
 * Never exposes a JavascriptInterface and requires zero Android permissions.
 */
public final class WebSupport {
  private static final WeakHashMap<Editor, Long> starts = new WeakHashMap<>();

  static void start(Editor e) {
    if (e.isFinishing() || e.isDestroyed()) return;
    long now = SystemClock.elapsedRealtime();
    Long last = starts.put(e, now);
    if (last != null && now - last < 10000) {
      recover(e, "RENDERER", null);
      return;
    }
    try {
      e.initWebView();
    } catch (RuntimeException | LinkageError ex) {
      recover(e, "START", ex);
    }
  }

  static boolean chunk(Editor e, String msg) {
    if (msg == null || !msg.startsWith("lab64:")) return false;
    e.io.execute(() -> {
      try {
        e.append(Blocks.decode(msg));
      } catch (IllegalArgumentException invalid) {
        e.stopWrite();
        e.reply("error");
      }
    });
    return true;
  }

  static void bridgeError(Editor e, Throwable failure) {
    recover(e, "CHANNEL", failure);
  }

  private static TextView label(Activity a, String text, int size, int rgb) {
    TextView v = new TextView(a);
    v.setTextSize(size);
    v.setTextColor(rgb);
    v.setText(text);
    v.setPadding(0, 12, 0, 16);
    v.setLineSpacing(3, 1.12f);
    return v;
  }

  private static void button(LinearLayout box, String name, Runnable click) {
    Button button = new Button(box.getContext());
    button.setAllCaps(false);
    button.setText(name);
    button.setTextSize(16);
    button.setOnClickListener(v -> click.run());
    box.addView(button);
  }

  private static boolean show(Activity a, String action, String uri) {
    try {
      a.startActivity(new Intent(action, Uri.parse(uri)));
      return true;
    } catch (ActivityNotFoundException | SecurityException ex) {
      return false;
    }
  }

  private static void settings(Activity a, String provider) {
    if (!show(a, Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:" + provider)) {
      try {
        a.startActivity(new Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS));
      } catch (ActivityNotFoundException | SecurityException ignored) {
      }
    }
  }

  private static void recover(Editor e, String stage, Throwable error) {
    if (e.isFinishing() || e.isDestroyed()) return;
    WebView old = e.page;
    e.page = null;
    String provider = "com.google.android.webview";
    String version = "Версия недоступна";
    try {
      PackageInfo p = WebView.getCurrentWebViewPackage();
      if (p != null && p.packageName != null && p.packageName.matches("[A-Za-z0-9_.]+")) {
        provider = p.packageName;
        version = p.versionName;
      }
    } catch (RuntimeException | LinkageError ignored) {
    }
    final String app = provider;
    ScrollView scroll = new ScrollView(e);
    scroll.setFillViewport(true);
    scroll.setBackgroundColor(0xff101117);
    LinearLayout box = new LinearLayout(e);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER_VERTICAL);
    int gap = (int) (24 * e.getResources().getDisplayMetrics().density);
    box.setPadding(gap, gap, gap, gap);
    scroll.addView(box);
    box.addView(label(e, "Luma Editors   ·   1.6.3", 14, 0xffbcaaff));
    box.addView(label(e, "Не удалось запустить редактор", 23, Color.WHITE));
    box.addView(
        label(
            e,
            "Включите или обновите компонент WebView в настройках Android. Затем вернитесь и нажмите «Повторить». Удалять приложение и стирать данные не нужно.",
            16,
            0xffe1dff5));
    button(box, "Повторить", () -> {
      starts.remove(e);
      e.recreate();
    });
    button(box, "Настройки WebView", () -> settings(e, app));
    button(box, "Проверить обновление", () -> {
      if (!show(e, Intent.ACTION_VIEW, "market://details?id=" + app)
          && !show(e, Intent.ACTION_VIEW, "https://play.google.com/store/apps/details?id=" + app)) {
        settings(e, app);
      }
    });
    TextView info =
        label(
            e,
            "WebView · " + app + "\n" + version + "\n" + stage + (error == null ? "" : " · " + error.getClass().getSimpleName()),
            13,
            0xffb5b6d1);
    info.setTextIsSelectable(true);
    box.addView(info);
    e.setContentView(scroll);
    if (old != null) {
      scroll.post(() -> {
        try {
          old.destroy();
        } catch (RuntimeException ignored) {
        }
      });
    }
  }
}
