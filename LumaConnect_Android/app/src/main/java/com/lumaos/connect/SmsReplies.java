package com.lumaos.connect;

import android.app.Notification;
import android.app.RemoteInput;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.Arrays;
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
    clearIds();
    MobileLink link = MobileLink.current;
    if (link != null) link.selectSources(0, false);
  }

  static synchronized void clearIds() {
    ids.clear();
  }

  private static Notification.Action action(Notification n) {
    if (n.actions == null) return null;
    for (Notification.Action a : n.actions) {
      if (a == null || a.actionIntent == null || a.getRemoteInputs() == null) continue;
      if (Build.VERSION.SDK_INT >= 28
          && a.getSemanticAction() != Notification.Action.SEMANTIC_ACTION_NONE
          && a.getSemanticAction() != Notification.Action.SEMANTIC_ACTION_REPLY) continue;
      for (RemoteInput input : a.getRemoteInputs()) if (input.getAllowFreeFormInput()) return a;
    }
    return null;
  }

  private static String source(StatusBarNotification n, String sms, int mask) {
    Notification notif = n.getNotification();
    if (!android.os.Process.myUserHandle().equals(n.getUser())
        || notif.visibility == Notification.VISIBILITY_SECRET
        || (notif.flags & (Notification.FLAG_GROUP_SUMMARY | Notification.FLAG_ONGOING_EVENT)) != 0)
      return null;
    String app = MessagePolicy.source(n.getPackageName(), sms, mask);
    if (app == null) return null;
    if (!app.equals("SMS")
        && !Notification.CATEGORY_MESSAGE.equals(notif.category)
        && action(notif) == null
        && !notif.extras.containsKey(Notification.EXTRA_MESSAGES)) return null;
    return app;
  }

  private static String key(StatusBarNotification n) {
    return n.getKey() + ":" + n.getPostTime();
  }

  static synchronized JSONArray available(int mask, boolean replies) throws Exception {
    JSONArray result = new JSONArray();
    SmsReplies service = listener;
    if (service == null) return result;
    String sms = Telephony.Sms.getDefaultSmsPackage(service);
    Map<String, String> active = new HashMap<>();
    StatusBarNotification[] list = service.getActiveNotifications();
    Arrays.sort(list, (a, b) -> Long.compare(b.getPostTime(), a.getPostTime()));
    for (StatusBarNotification n : list) {
      String app = source(n, sms, mask);
      if (app == null) continue;
      Notification notif = n.getNotification();
      Bundle extras = notif.extras;
      String title = extras.getCharSequence(Notification.EXTRA_TITLE, app).toString();
      String body = extras.getCharSequence(Notification.EXTRA_TEXT, "").toString();
      if (!MessagePolicy.displayable(title, body)) continue;
      String key = key(n), id = ids.get(key);
      if (id == null) id = UUID.randomUUID().toString();
      active.put(key, id);
      result.put(
          new JSONObject()
              .put("ID", id)
              .put("App", app)
              .put("Time", n.getPostTime())
              .put("Sender", MessagePolicy.clip(title, 90))
              .put("Text", MessagePolicy.clip(body, 500))
              .put("CanReply", replies && action(notif) != null));
      if (result.length() >= 12) break;
    }
    ids.clear();
    ids.putAll(active);
    return result;
  }

  static synchronized boolean reply(Context ctx, String id, String text, int mask)
      throws Exception {
    SmsReplies service = listener;
    if (service == null || text.trim().isEmpty() || text.length() > 480) return false;
    String sms = Telephony.Sms.getDefaultSmsPackage(service);
    for (StatusBarNotification n : service.getActiveNotifications()) {
      if (!id.equals(ids.get(key(n))) || source(n, sms, mask) == null) continue;
      Notification.Action a = action(n.getNotification());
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
