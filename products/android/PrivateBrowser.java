package os.luma.products;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.*;
import java.io.File;

public final class PrivateBrowser extends Browser {
  private static void erase(File f) {
    File[] entries = f.listFiles();
    if (entries != null) for (File child : entries) erase(child);
    if (f.exists() && !f.delete())
      throw new IllegalStateException("Не удалось очистить приватный профиль");
  }

  private static boolean initialized;

  protected void onCreate(Bundle state) {
    if (!initialized) {
      WebView.setDataDirectorySuffix("private");
      erase(new File(getDataDir(), "app_webview_private"));
      initialized = true;
    }
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    super.onCreate(state);
  }

  protected void onDestroy() {
    boolean exit = isFinishing();
    if (exit) {
      CookieManager.getInstance().removeAllCookies(null);
      WebStorage.getInstance().deleteAllData();
    }
    super.onDestroy();
    if (exit) android.os.Process.killProcess(android.os.Process.myPid());
  }
}
