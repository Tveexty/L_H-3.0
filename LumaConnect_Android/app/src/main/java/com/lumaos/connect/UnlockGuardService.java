package com.lumaos.connect;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.VibrationEffect;
import android.os.Vibrator;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import org.json.JSONObject;

/**
 * Persistent background Unlock Guard Service ("Это вы? Да / Нет"). Polls the paired Luma OS 2.0 PC
 * every 1.2 seconds; the moment the PC attempts to unlock, immediately vibrates, shows a
 * high-priority heads-up notification with Да/Нет buttons, AND pops up UnlockPromptActivity right
 * on the smartphone!
 */
public class UnlockGuardService extends Service {
  public static final String ACTION_START = "com.lumaos.connect.START_GUARD";
  public static final String ACTION_STOP = "com.lumaos.connect.STOP_GUARD";

  private static final String CH_PERSISTENT = "luma_unlock_guard_bg";
  private static final String CH_ALERTS = "luma_unlock_alerts";
  private static final int NOTIF_BG_ID = 2002;
  public static final int NOTIF_PROMPT_ID = 2003;

  public static volatile boolean isRunning = false;
  private volatile boolean alive = false;
  private Thread pollThread, exchangeThread;
  private String lastShownChallengeId = "";

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public synchronized int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && ACTION_STOP.equals(intent.getAction())) {
      if (MobileLink.current != null) MobileLink.current.disconnect();
      stopService(new Intent(this, ScreenMirrorService.class));
      stopGuardLoop();
      stopSelf();
      return START_NOT_STICKY;
    }
    startGuardForeground();
    if (!alive) {
      alive = true;
      isRunning = true;
      pollThread = new Thread(this::pollLoop, "LumaUnlockGuardLongPoll");
      pollThread.setDaemon(true);
      pollThread.start();
      exchangeThread =
          new Thread(
              () -> {
                long lastSuccess = android.os.SystemClock.elapsedRealtime();
                while (alive && !Thread.currentThread().isInterrupted()) {
                  MobileLink link = MobileLink.current;
                  if (link == null) break;
                  try {
                    link.exchange(this);
                    lastSuccess = android.os.SystemClock.elapsedRealtime();
                  } catch (SecurityException denied) {
                    if (MobileLink.current == link) link.disconnect();
                    break;
                  } catch (Exception ignored) {
                    if (android.os.SystemClock.elapsedRealtime() - lastSuccess >= 30_000) {
                      if (MobileLink.current == link) link.disconnect();
                      break;
                    }
                  }
                  try {
                    Thread.sleep(1200);
                  } catch (InterruptedException e) {
                    return;
                  }
                }
                if (MobileLink.current == null) {
                  stopService(new Intent(this, ScreenMirrorService.class));
                  stopSelf();
                }
              },
              "LumaCompanion");
      exchangeThread.start();
    }
    return START_NOT_STICKY;
  }

  private synchronized void stopGuardLoop() {
    alive = false;
    if (exchangeThread != null) exchangeThread.interrupt();
    isRunning = false;
    if (pollThread != null) {
      pollThread.interrupt();
      pollThread = null;
    }
  }

  private void startGuardForeground() {
    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationChannel bg =
          new NotificationChannel(
              CH_PERSISTENT, "Защита разблокировки ПК", NotificationManager.IMPORTANCE_MIN);
      nm.createNotificationChannel(bg);
      NotificationChannel hi =
          new NotificationChannel(
              CH_ALERTS, "Запросы входа в Luma OS", NotificationManager.IMPORTANCE_HIGH);
      hi.enableVibration(true);
      nm.createNotificationChannel(hi);
    }
    Intent openApp = new Intent(this, MainActivity.class);
    PendingIntent pi =
        PendingIntent.getActivity(
            this, 0, openApp, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Notification.Builder nb =
        Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CH_PERSISTENT)
            : new Notification.Builder(this);
    Notification n =
        nb.setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Luma Connect · Связь с ПК")
            .setContentText("Нажмите для управления или отключения")
            .addAction(
                new Notification.Action.Builder(
                        null,
                        "Отключить",
                        PendingIntent.getService(
                            this,
                            77,
                            new Intent(this, UnlockGuardService.class).setAction(ACTION_STOP),
                            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                    .build())
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(NOTIF_BG_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
    } else {
      startForeground(NOTIF_BG_ID, n);
    }
  }

  private void pollLoop() {
    long backoffMs = 2000L;
    while (alive && !Thread.currentThread().isInterrupted()) {
      boolean ok = false;
      HttpURLConnection conn = null;
      try {
        SharedPreferences prefs = getSharedPreferences("luma_connect_20", MODE_PRIVATE);
        MobileLink link = MobileLink.current;
        if (link != null && prefs.getBoolean("guard_on", false)) {
          String baseUrl = link.base, pin = "";
          // Long-polling (?wait_ms=12000) with PIN strictly in HTTP headers (NEVER in URL!)
          conn = MobileLink.open(baseUrl + "/api/connect2/unlock-challenge/status?wait_ms=12000");
          conn.setConnectTimeout(5000);
          conn.setReadTimeout(18000);
          conn.setRequestProperty("X-Luma-Pin", pin);
          conn.setRequestProperty("X-Oxygen-PIN", pin);
          conn.setRequestProperty("X-Luma-Device", Build.MODEL);
          if (conn.getResponseCode() == 200) {
            ok = true;
            backoffMs = 2000L;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br =
                new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
              String line;
              while ((line = br.readLine()) != null) sb.append(line);
            }
            JSONObject root = new JSONObject(sb.toString());
            JSONObject ch = root.optJSONObject("challenge");
            if (ch != null && "pending".equals(ch.optString("status"))) {
              String cid = ch.optString("id", "");
              String pcName = ch.optString("pc_name", "Luma OS PC");
              if (!cid.isEmpty() && !cid.equals(lastShownChallengeId)) {
                lastShownChallengeId = cid;
                triggerUnlockPrompt(baseUrl, pin, cid, pcName);
              }
            }
          }
        }
      } catch (Throwable ignored) {
      } finally {
        if (conn != null) conn.disconnect();
      }

      long sleepMs = ok ? 500L : backoffMs;
      if (!ok) {
        backoffMs = Math.min(15000L, backoffMs * 2L);
      }
      try {
        Thread.sleep(sleepMs);
      } catch (InterruptedException ignored) {
        Thread.currentThread().interrupt();
        break;
      }
    }
  }

  private void triggerUnlockPrompt(String baseUrl, String pin, String challengeId, String pcName) {
    try {
      Vibrator vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
      if (vib != null) {
        if (Build.VERSION.SDK_INT >= 26) {
          vib.vibrate(VibrationEffect.createWaveform(new long[] {0, 140, 80, 180}, -1));
        } else {
          vib.vibrate(new long[] {0, 140, 80, 180}, -1);
        }
      }
    } catch (Throwable ignored) {
    }

    // 1. Launch clean translucent Liquid Glass dialog popup
    Intent dialogIntent = new Intent(this, UnlockPromptActivity.class);
    dialogIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    dialogIntent.putExtra("base_url", baseUrl);
    dialogIntent.putExtra("pin", pin);
    dialogIntent.putExtra("challenge_id", challengeId);
    dialogIntent.putExtra("pc_name", pcName);
    try {
      startActivity(dialogIntent);
    } catch (Throwable ignored) {
    }

    // 2. Also show high-priority heads-up notification with instant Да / Нет actions!
    PendingIntent fullScreenPi =
        PendingIntent.getActivity(
            this,
            10,
            dialogIntent,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

    Intent yesInt = new Intent(this, UnlockActionReceiver.class);
    yesInt.putExtra("decision", "approve");
    yesInt.putExtra("base_url", baseUrl);
    yesInt.putExtra("pin", pin);
    yesInt.putExtra("challenge_id", challengeId);
    PendingIntent yesPi =
        PendingIntent.getBroadcast(
            this, 11, yesInt, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

    Intent noInt = new Intent(this, UnlockActionReceiver.class);
    noInt.putExtra("decision", "deny");
    noInt.putExtra("base_url", baseUrl);
    noInt.putExtra("pin", pin);
    noInt.putExtra("challenge_id", challengeId);
    PendingIntent noPi =
        PendingIntent.getBroadcast(
            this, 12, noInt, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

    NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    Notification.Builder nb =
        Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(this, CH_ALERTS)
            : new Notification.Builder(this).setPriority(Notification.PRIORITY_HIGH);
    Notification alert =
        nb.setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle("Это вы? Разблокировка " + pcName)
            .setContentText(
                "Нажмите «Да», чтобы разблокировать ПК, или «Нет», чтобы заблокировать доступ.")
            .setAutoCancel(true)
            .setContentIntent(fullScreenPi)
            .setFullScreenIntent(fullScreenPi, true)
            .addAction(android.R.drawable.ic_menu_send, "Да · Войти", yesPi)
            .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Нет · Блокировать", noPi)
            .build();
    nm.notify(NOTIF_PROMPT_ID, alert);
  }

  @Override
  public void onDestroy() {
    stopGuardLoop();
    super.onDestroy();
  }
}
