package os.luma.products;

import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import java.util.*;
import org.json.*;

final class Downloads {
  private final Browser browser;
  private final DownloadManager manager;
  private final ArrayList<Long> ids = new ArrayList<>();

  Downloads(Browser owner) {
    browser = owner;
    manager = owner.getSystemService(DownloadManager.class);
  }

  void request(String url, String ua, String disposition, String mime) {
    if (!Browser.valid(url)) {
      browser.message("Для загрузки нужна прямая ссылка HTTP или HTTPS");
      return;
    }
    String name =
        URLUtil.guessFileName(url, disposition, mime).replaceAll("[^\\p{L}\\p{N}._ -]", "_");
    String file =
        name.isEmpty() || name.startsWith(".") ? "download-" + System.currentTimeMillis() : name;
    String warning =
        browser.incognito
            ? "Файл и запись в загрузках Android останутся после выхода из инкогнито.\n"
            : "";
    new AlertDialog.Builder(browser)
        .setTitle("Скачать файл?")
        .setMessage(warning + Uri.parse(url).getHost() + "\n" + file)
        .setNegativeButton("Отмена", null)
        .setPositiveButton(
            "Скачать",
            (d, i) -> {
              try {
                DownloadManager.Request request =
                    new DownloadManager.Request(Uri.parse(url))
                        .setTitle(file)
                        .setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                if (mime != null) request.setMimeType(mime);
                if (ua != null) request.addRequestHeader("User-Agent", ua);
                if (Build.VERSION.SDK_INT >= 29)
                  request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, file);
                else
                  request.setDestinationInExternalFilesDir(
                      browser, Environment.DIRECTORY_DOWNLOADS, file);
                manager.enqueue(request);
                browser.message("Добавлено в загрузки Android");
              } catch (RuntimeException ex) {
                browser.message("Не удалось начать загрузку");
              }
            })
        .show();
  }

  JSONArray list() throws JSONException {
    ids.clear();
    JSONArray data = new JSONArray();
    try (Cursor cursor = manager.query(new DownloadManager.Query())) {
      if (cursor == null) return data;
      while (cursor.moveToNext() && ids.size() < 100) {
        int code = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
        String state;
        switch (code) {
          case DownloadManager.STATUS_SUCCESSFUL:
            state = "Открыть файл";
            break;
          case DownloadManager.STATUS_FAILED:
            state = "Ошибка загрузки";
            break;
          case DownloadManager.STATUS_PAUSED:
            state = "Приостановлено";
            break;
          default:
            state = "Загружается";
        }
        long bytes =
            cursor.getLong(
                cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
        ids.add(cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_ID)));
        data.put(
            new JSONObject()
                .put(
                    "pending",
                    code == DownloadManager.STATUS_PENDING
                        || code == DownloadManager.STATUS_PAUSED
                        || code == DownloadManager.STATUS_RUNNING)
                .put(
                    "title",
                    cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TITLE)))
                .put(
                    "status",
                    state
                        + " · "
                        + android.text.format.Formatter.formatFileSize(
                            browser, Math.max(0, bytes))));
      }
    } catch (RuntimeException e) {
      browser.message("Не удалось прочитать загрузки");
    }
    return data;
  }

  void cancel(int index) {
    if (index < 0 || index >= ids.size()) return;
    long id = ids.get(index);
    new AlertDialog.Builder(browser)
        .setMessage("Отменить загрузку и удалить скачанную часть?")
        .setNegativeButton("Назад", null)
        .setPositiveButton(
            "Отменить загрузку",
            (d, i) -> {
              int pending =
                  DownloadManager.STATUS_PENDING
                      | DownloadManager.STATUS_RUNNING
                      | DownloadManager.STATUS_PAUSED;
              try (Cursor cursor =
                  manager.query(
                      new DownloadManager.Query().setFilterById(id).setFilterByStatus(pending))) {
                if (cursor != null && cursor.moveToFirst()) manager.remove(id);
                browser.show("downloads");
              } catch (RuntimeException e) {
                browser.message("Не удалось отменить загрузку");
              }
            })
        .show();
  }

  void open(int index) {
    try {
      if (index < 0) {
        browser.startActivity(new Intent(DownloadManager.ACTION_VIEW_DOWNLOADS));
        return;
      }
      long id = ids.get(index);
      Uri uri = manager.getUriForDownloadedFile(id);
      if (uri == null) {
        browser.message("Файл ещё недоступен");
        return;
      }
      browser.startActivity(
          new Intent(Intent.ACTION_VIEW)
              .setDataAndType(uri, manager.getMimeTypeForDownloadedFile(id))
              .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
    } catch (RuntimeException e) {
      browser.message("Не удалось открыть файл");
    }
  }
}
