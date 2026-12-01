package com.lumaos.connect;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * GitHub OTA Updater for Luma Connect 2.0 Android APK.
 * Checks https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/version.json,
 * downloads updated LumaConnect_2.0.apk with progress, and opens Android PackageInstaller!
 */
public class GitHubUpdater {
    public static final int CURRENT_VERSION_CODE = 200;
    public static final String CURRENT_VERSION_NAME = "2.0.0";
    public static final String MANIFEST_URL =
            "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/version.json";
    public static final String FALLBACK_APK_URL =
            "https://raw.githubusercontent.com/Tveexty/L_H-3.0/main/LumaConnect_Android/LumaConnect_2.0.apk";

    public interface CheckCallback {
        void onResult(boolean hasUpdate, int remoteCode, String remoteName, String apkUrl, String notes, String error);
    }

    public interface DownloadCallback {
        void onProgress(int pct, String status);
        void onDone(boolean ok, String error);
    }

    public static void checkForUpdate(final CheckCallback cb) {
        final Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try {
                HttpURLConnection conn = (HttpURLConnection) new URL(MANIFEST_URL + "?t=" + System.currentTimeMillis()).openConnection();
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("User-Agent", "LumaConnect-Android/2.0");
                int code = conn.getResponseCode();
                if (code != 200) {
                    main.post(() -> cb.onResult(false, CURRENT_VERSION_CODE, CURRENT_VERSION_NAME, FALLBACK_APK_URL, "", "GitHub HTTP " + code));
                    return;
                }
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();
                conn.disconnect();

                JSONObject obj = new JSONObject(sb.toString());
                int remoteCode = obj.optInt("versionCode", CURRENT_VERSION_CODE);
                String remoteName = obj.optString("versionName", CURRENT_VERSION_NAME);
                String apkUrl = obj.optString("apkUrl", FALLBACK_APK_URL);
                String notes = obj.optString("releaseNotes", "");
                boolean hasUpd = remoteCode > CURRENT_VERSION_CODE;
                main.post(() -> cb.onResult(hasUpd, remoteCode, remoteName, apkUrl, notes, null));
            } catch (Exception e) {
                main.post(() -> cb.onResult(false, CURRENT_VERSION_CODE, CURRENT_VERSION_NAME, FALLBACK_APK_URL, "", e.getMessage()));
            }
        }).start();
    }

    public static void downloadAndInstall(final Context ctx, final String apkUrl, final DownloadCallback cb) {
        final Handler main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try {
                String targetUrl = (apkUrl == null || apkUrl.isEmpty()) ? FALLBACK_APK_URL : apkUrl;
                main.post(() -> cb.onProgress(5, "Подключение к GitHub…"));
                HttpURLConnection conn = (HttpURLConnection) new URL(targetUrl).openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "LumaConnect-Android/2.0");
                int code = conn.getResponseCode();
                if (code != 200) {
                    main.post(() -> cb.onDone(false, "Ошибка загрузки GitHub HTTP " + code));
                    return;
                }
                long total = conn.getContentLengthLong();
                File outFile = ApkFileProvider.getUpdateApkFile(ctx);
                InputStream in = conn.getInputStream();
                FileOutputStream fos = new FileOutputStream(outFile);
                byte[] buf = new byte[16384];
                long readSum = 0;
                int n;
                int lastPct = 5;
                while ((n = in.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    readSum += n;
                    if (total > 0) {
                        int pct = (int) Math.min(98, (readSum * 100L) / total);
                        if (pct != lastPct) {
                            lastPct = pct;
                            final int p = pct;
                            main.post(() -> cb.onProgress(p, "Загрузка из GitHub: " + p + "%"));
                        }
                    }
                }
                fos.flush();
                fos.close();
                in.close();
                conn.disconnect();

                main.post(() -> {
                    cb.onProgress(100, "Запуск установки обновления…");
                    try {
                        Uri contentUri = ApkFileProvider.uriForUpdateApk();
                        Intent install = new Intent(Intent.ACTION_VIEW);
                        install.setDataAndType(contentUri, "application/vnd.android.package-archive");
                        install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        if (Build.VERSION.SDK_INT >= 24) {
                            install.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
                        }
                        ctx.startActivity(install);
                        cb.onDone(true, null);
                    } catch (Exception ex) {
                        cb.onDone(false, "Не удалось открыть установщик: " + ex.getMessage());
                    }
                });
            } catch (Exception e) {
                main.post(() -> cb.onDone(false, e.getMessage()));
            }
        }).start();
    }
}
