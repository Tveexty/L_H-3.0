package com.lumaos.connect;

import android.app.Notification;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONObject;

public class SmsReplies extends NotificationListenerService {
  static volatile SmsReplies listener;
  private static final Map<String, String> ids = new HashMap<>();

  public void onListenerConnected() {
    listener = this;
  }

  public void onListenerDisconnected() {
    listener = null;
  }

  private static Notification.Action action(StatusBarNotification n, String sms) {
    if (sms == null || !sms.equals(n.getPackageName())) return null;
    Notification notif = n.getNotification();
    if (notif.actions == null || (notif.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return null;
    for (Notification.Action a : notif.actions) {
      if (a.actionIntent == null || a.getRemoteInputs() == null) continue;
      for (RemoteInput input : a.getRemoteInputs()) if (input.getAllowFreeFormInput()) return a;
    }
    return null;
  }

  static synchronized JSONArray available() {
    JSONArray result = new JSONArray();
    SmsReplies service = listener;
    if (service == null) return result;
    try {
      String sms = Telephony.Sms.getDefaultSmsPackage(service);
      Map<String, String> active = new HashMap<>();
      for (StatusBarNotification n : service.getActiveNotifications()) {
        if (action(n, sms) == null) continue;
        String key = n.getKey() + ":" + n.getPostTime();
        String id = ids.get(key);
        if (id == null) id = UUID.randomUUID().toString();
        Bundle extras = n.getNotification().extras;
        String text = String.valueOf(extras.getCharSequence(Notification.EXTRA_TEXT, ""));
        String title = String.valueOf(extras.getCharSequence(Notification.EXTRA_TITLE, "SMS"));
        if (text.matches("(?s).*\\b[0-9]{4,8}\\b.*")) continue;
        active.put(key, id);
        result.put(
            new JSONObject()
                .put("ID", id)
                .put("Sender", title.substring(0, Math.min(90, title.length())))
                .put("Text", text.substring(0, Math.min(500, text.length()))));
        if (result.length() >= 10) break;
      }
      ids.clear();
      ids.putAll(active);
    } catch (Exception ignored) {
    }
    return result;
  }

  static synchronized boolean reply(Context ctx, String id, String text) throws Exception {
    SmsReplies service = listener;
    if (service == null || text.trim().isEmpty()) return false;
    for (StatusBarNotification n : service.getActiveNotifications()) {
      if (!id.equals(ids.get(n.getKey() + ":" + n.getPostTime()))) continue;
      Notification.Action a = action(n, Telephony.Sms.getDefaultSmsPackage(service));
      if (a == null) return false;
      for (RemoteInput input : a.getRemoteInputs()) {
        if (!input.getAllowFreeFormInput()) continue;
        Bundle data = new Bundle();
        data.putCharSequence(input.getResultKey(), text);
        Intent intent = new Intent();
        RemoteInput.addResultsToIntent(new RemoteInput[] {input}, intent, data);
        a.actionIntent.send(ctx, 0, intent);
        return true;
      }
    }
    return false;
  }
}
