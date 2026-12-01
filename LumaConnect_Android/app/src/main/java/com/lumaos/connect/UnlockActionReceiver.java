package com.lumaos.connect;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Handles one-tap "Да · Войти" and "Нет · Блокировать" action buttons right from Android notifications.
 */
public class UnlockActionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        final String decision = intent.getStringExtra("decision");
        final String baseUrl = intent.getStringExtra("base_url");
        final String pin = intent.getStringExtra("pin");
        final String cid = intent.getStringExtra("challenge_id");

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(UnlockGuardService.NOTIF_PROMPT_ID);
        if (baseUrl == null || decision == null) return;

        final PendingResult pr = goAsync();
        new Thread(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("challenge_id", cid == null ? "" : cid);
                body.put("decision", decision);
                body.put("device_name", Build.MODEL);
                byte[] bytes = body.toString().getBytes("UTF-8");

                HttpURLConnection conn = (HttpURLConnection) new URL(baseUrl + "/api/connect2/unlock-challenge/respond?pin=" + pin).openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("X-Oxygen-PIN", pin == null ? "" : pin);
                OutputStream os = conn.getOutputStream();
                os.write(bytes);
                os.flush();
                os.close();
                conn.getResponseCode();
                conn.disconnect();
            } catch (Throwable ignored) {
            } finally {
                pr.finish();
            }
        }).start();
    }
}
