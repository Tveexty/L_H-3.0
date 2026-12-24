package com.lumaos.connect;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.BatteryManager;
import android.os.Build;
import android.telecom.TelecomManager;
import android.telephony.TelephonyManager;
import java.io.*;
import java.net.*;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.UUID;
import javax.net.ssl.*;
import org.json.JSONArray;
import org.json.JSONObject;

// Session keys are scoped to this process. No automatic reconnection after restart.
final class MobileLink {
  static volatile MobileLink current;
  static volatile boolean calls;
  volatile int sources;
  volatile boolean allowReply;

  synchronized void selectSources(int selection, boolean reply) {
    sources = selection;
    allowReply = selection != 0 && reply;
    SmsReplies.clearIds();
  }

  private synchronized void addMessages(Context ctx, JSONObject report) throws Exception {
    boolean locked = ctx.getSystemService(KeyguardManager.class).isDeviceLocked();
    String mode =
        sources == 0
            ? "off"
            : locked
                ? "locked"
                : SmsReplies.listener == null ? "permission" : allowReply ? "reply" : "read";
    JSONArray messages = new JSONArray();
    if (mode.equals("read") || mode.equals("reply")) {
      try {
        messages = SmsReplies.available(sources, allowReply);
      } catch (Exception e) {
        mode = "unavailable";
        SmsReplies.clearIds();
      }
    }
    report.put("NotificationMode", mode).put("Messages", messages);
  }

  private synchronized boolean sendReply(Context ctx, String id, String text) throws Exception {
    return current == this
        && allowReply
        && !ctx.getSystemService(KeyguardManager.class).isDeviceLocked()
        && SmsReplies.reply(ctx, id, text, sources);
  }

  static volatile JSONArray files = new JSONArray();
  final String base, fingerprint;
  private final SSLSocketFactory sockets;
  private String token = "", previous = "", callId = "", ack = "";
  private boolean accepted;
  private volatile long seen;

  boolean online() {
    return seen > 0 && android.os.SystemClock.elapsedRealtime() - seen < 8000;
  }

  MobileLink(String ip) throws Exception {
    if (!ip.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}"))
      throw new IOException("Укажите IPv4 с экрана ПК");
    base = "https://" + ip + ":49223";
    HttpURLConnection c =
        (HttpURLConnection) new URL("http://" + ip + ":49218/api/mobile/cert").openConnection();
    c.setInstanceFollowRedirects(false);
    c.setUseCaches(false);
    c.setConnectTimeout(4000);
    c.setReadTimeout(4000);
    X509Certificate cert;
    try (InputStream in = c.getInputStream()) {
      cert = (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(in);
    } finally {
      c.disconnect();
    }
    cert.checkValidity();
    byte[] digest = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
    StringBuilder display = new StringBuilder();
    for (int i = 0; i < 8; i++) display.append(String.format("%02X", digest[i]));
    fingerprint = display.toString();
    KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
    store.load(null, null);
    store.setCertificateEntry("pc", cert);
    TrustManagerFactory trust =
        TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
    trust.init(store);
    SSLContext tls = SSLContext.getInstance("TLS");
    tls.init(null, trust.getTrustManagers(), null);
    sockets = tls.getSocketFactory();
  }

  private HttpsURLConnection request(String path) throws IOException {
    HttpsURLConnection c = (HttpsURLConnection) new URL(base + path).openConnection();
    c.setSSLSocketFactory(sockets);
    c.setInstanceFollowRedirects(false);
    c.setConnectTimeout(4000);
    c.setReadTimeout(6000);
    c.setRequestProperty("X-Mobile-Session", token);
    return c;
  }

  static HttpURLConnection open(String url) throws IOException {
    MobileLink link = current;
    if (link == null || !url.startsWith(link.base + "/"))
      throw new IOException("Сначала выполните сопряжение");
    return link.request(url.substring(link.base.length()));
  }

  private JSONObject post(String path, JSONObject body, String code) throws Exception {
    HttpsURLConnection c = request(path);
    try {
      c.setRequestMethod("POST");
      c.setDoOutput(true);
      if (code != null) c.setRequestProperty("X-Pair", code);
      c.setRequestProperty("X-Action-Result", accepted ? "ok" : "failed");
      c.setRequestProperty("Content-Type", "application/json");
      try (OutputStream out = c.getOutputStream()) {
        out.write(body.toString().getBytes("UTF-8"));
      }
      int status = c.getResponseCode();
      if (status == 401 || status == 403)
        throw new SecurityException("Код или сеанс недействителен");
      if (status != 200) throw new IOException("HTTP " + status);
      StringBuilder data = new StringBuilder();
      try (BufferedReader in =
          new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"))) {
        String line;
        while ((line = in.readLine()) != null) data.append(line);
      }
      return new JSONObject(data.toString());
    } finally {
      c.disconnect();
    }
  }

  void pair(String code) throws Exception {
    token = post("/pair", new JSONObject(), code).getString("token");
    if (token.length() != 64) throw new IOException("Ошибка сопряжения");
    current = this;
  }

  void disconnect() {
    if (current == this) current = null;
    calls = false;
    selectSources(0, false);
    files = new JSONArray();
    new Thread(
            () -> {
              try {
                HttpURLConnection c = request("/disconnect");
                c.setRequestMethod("POST");
                c.getResponseCode();
                c.disconnect();
              } catch (Exception ignored) {
              }
            })
        .start();
  }

  private String call(Context ctx) {
    if (!calls || Build.VERSION.SDK_INT < 26) return "";
    try {
      int state = ctx.getSystemService(TelephonyManager.class).getCallState();
      if (state == TelephonyManager.CALL_STATE_RINGING) return "ringing";
      if (state == TelephonyManager.CALL_STATE_OFFHOOK) return "active";
      return "idle";
    } catch (Exception ignored) {
      return "";
    }
  }

  void exchange(Context ctx) throws Exception {
    String state = call(ctx);
    if (!state.equals(previous)) {
      previous = state;
      callId = UUID.randomUUID().toString();
    }
    JSONObject report =
        new JSONObject()
            .put("Device", Build.MODEL)
            .put(
                "Battery",
                ctx.getSystemService(BatteryManager.class)
                    .getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY))
            .put("Call", state)
            .put("CallID", callId)
            .put("Ack", ack);
    addMessages(ctx, report);
    JSONObject response = post("/exchange", report, null);
    if (current != this) return;
    seen = android.os.SystemClock.elapsedRealtime();
    files = response.optJSONArray("files");
    if (files == null) files = new JSONArray();
    JSONObject cmd = response.optJSONObject("command");
    if (cmd == null) return;
    ack = cmd.getString("ID");
    accepted = false;
    String kind = cmd.getString("Kind"), target = cmd.getString("Target");
    try {
      if ("reply".equals(kind)) {
        accepted = sendReply(ctx, target, cmd.getString("Text"));
      } else if (calls && target.equals(callId) && state.equals(call(ctx))) {
        TelecomManager tm = ctx.getSystemService(TelecomManager.class);
        if ("answer".equals(kind) && "ringing".equals(state) && Build.VERSION.SDK_INT >= 26) {
          tm.acceptRingingCall();
          accepted = true;
        } else if (Build.VERSION.SDK_INT >= 28
            && (("reject".equals(kind) && "ringing".equals(state))
                || ("end".equals(kind) && "active".equals(state)))) accepted = tm.endCall();
      }
    } catch (Exception ignored) {
      accepted = false;
    }
  }

  void download(Context ctx, android.net.Uri uri, JSONObject item) throws Exception {
    String path = "/file?id=" + item.getString("ID");
    HttpsURLConnection c = request(path);
    long count = 0;
    try (InputStream in = c.getInputStream();
        OutputStream out = ctx.getContentResolver().openOutputStream(uri, "w")) {
      if (out == null) throw new IOException("Нет доступа к файлу");
      byte[] buf = new byte[65536];
      int n;
      while ((n = in.read(buf)) != -1) {
        out.write(buf, 0, n);
        count += n;
      }
    } finally {
      c.disconnect();
    }
    if (count != item.getLong("Size")) throw new IOException("Файл получен не полностью");
    c = request(path);
    try {
      c.setRequestMethod("DELETE");
      c.getResponseCode();
    } finally {
      c.disconnect();
    }
  }
}
