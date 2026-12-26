package os.luma.products;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import org.json.*;

/** Signature-protected shared SSO session helper across Luma ID, Store, and Browser on Android/TV. */
final class SsoStore {
  static final String PREFS = "luma_sso";
  static final String KEY = "session";
  static String prefix(Context ctx) {
    return ctx.getPackageName().startsWith("os.luma.preview.") ? "os.luma.preview." : "os.luma.";
  }

  static final String[] AUTHORITIES = {
    "id.sso",
    "store.sso",
    "browser.sso",
    "store.tv.sso",
    "browser.tv.sso"
  };

  static JSONObject parse(String raw) {
    if (raw == null || raw.isEmpty()) return null;
    try {
      JSONObject o = new JSONObject(raw);
      return o.optLong("updatedAt", 0) > 0 ? o : null;
    } catch (JSONException e) {
      return null;
    }
  }

  static JSONObject readLocal(Context ctx) {
    return parse(ctx.getSharedPreferences(PREFS, 0).getString(KEY, null));
  }

  static void writeLocal(Context ctx, JSONObject obj) {
    if (obj == null) return;
    ctx.getSharedPreferences(PREFS, 0).edit().putString(KEY, obj.toString()).apply();
  }

  static JSONObject readBest(Context ctx) {
    JSONObject best = readLocal(ctx);
    long bestTs = best == null ? 0 : best.optLong("updatedAt", 0);
    String selfAuth = ctx.getPackageName() + ".sso";
    ContentResolver cr = ctx.getContentResolver();
    for (String suffix : AUTHORITIES) {
      String auth = prefix(ctx) + suffix;
      if (auth.equals(selfAuth)) continue;
      Cursor c = null;
      try {
        c = cr.query(Uri.parse("content://" + auth + "/session"), new String[] {"json"}, null, null, null);
        if (c != null && c.moveToFirst()) {
          JSONObject candidate = parse(c.getString(0));
          long ts = candidate == null ? 0 : candidate.optLong("updatedAt", 0);
          if (ts > bestTs) {
            best = candidate;
            bestTs = ts;
          }
        }
      } catch (Exception ignored) {
      } finally {
        if (c != null) c.close();
      }
    }
    JSONObject local = readLocal(ctx);
    if (best != null && (local == null || bestTs > local.optLong("updatedAt", 0))) {
      writeLocal(ctx, best);
    }
    return best;
  }

  static void saveAndBroadcast(Context ctx, String rawJson) {
    JSONObject obj = parse(rawJson);
    if (obj == null) {
      try {
        obj = new JSONObject(rawJson);
        obj.put("updatedAt", System.currentTimeMillis());
      } catch (JSONException e) {
        return;
      }
    }
    writeLocal(ctx, obj);
    String selfAuth = ctx.getPackageName() + ".sso";
    ContentValues values = new ContentValues();
    values.put("json", obj.toString());
    ContentResolver cr = ctx.getContentResolver();
    for (String suffix : AUTHORITIES) {
      String auth = prefix(ctx) + suffix;
      if (auth.equals(selfAuth)) continue;
      try {
        cr.insert(Uri.parse("content://" + auth + "/session"), values);
      } catch (Exception ignored) {
      }
    }
  }

  static boolean refreshProfile(Context ctx) {
    final String origin = "https://account.luma-os.download";
    JSONObject session = readBest(ctx);
    if (session == null || session.optBoolean("signedOut") || session.optString("token").isEmpty()
        || !origin.equals(session.optString("server"))) return false;
    javax.net.ssl.HttpsURLConnection conn = null;
    try {
      conn = (javax.net.ssl.HttpsURLConnection) new java.net.URL(origin + "/v1/me").openConnection();
      conn.setConnectTimeout(5000);
      conn.setReadTimeout(5000);
      conn.setDoOutput(true);
      conn.setInstanceFollowRedirects(false);
      conn.setRequestProperty("Authorization", "Bearer " + session.getString("token"));
      conn.setRequestProperty("Content-Type", "application/json");
      try (java.io.OutputStream out = conn.getOutputStream()) { out.write(new byte[]{123,125}); }
      if (conn.getResponseCode() == 401) {
        session.put("token","").put("signedOut",true).remove("profile");
      } else {
        if (conn.getResponseCode() != 200) return false;
        JSONObject next = new JSONObject(), old = session.optJSONObject("profile");
        boolean same = old != null;
        try (java.util.Scanner reader = new java.util.Scanner(conn.getInputStream(), "UTF-8")) {
          JSONObject record = new JSONObject(reader.useDelimiter("\\A").next());
          for (String k : new String[]{"id","name","email","avatar","avatar_image"}) {
            next.put(k, record.getString(k));
            same = same && record.getString(k).equals(old.optString(k));
          }
        }
        if (same) return false;
        session.put("profile", next);
      }
      JSONObject latest = readBest(ctx);
      if (latest == null || latest.optLong("updatedAt") != session.optLong("updatedAt")) return false;
      session.put("updatedAt", System.currentTimeMillis());
      saveAndBroadcast(ctx, session.toString());
      return true;
    } catch (Exception ignored) {
      // Keep the last known profile when offline.
      return false;
    } finally {
      if (conn != null) conn.disconnect();
    }
  }

  static JSONObject readPublicProfile(Context ctx) {
    JSONObject out = new JSONObject();
    try {
      JSONObject best = readBest(ctx);
      if (best == null || best.optBoolean("signedOut", false) || best.optString("token", "").isEmpty()) {
        out.put("signedIn", false);
        return out;
      }
      out.put("signedIn", true);
      JSONObject prof = best.optJSONObject("profile");
      if (prof != null) {
        out.put("name", prof.optString("name", ""));
        out.put("email", prof.optString("email", ""));
        out.put("avatar", prof.optString("avatar", "❄"));
        out.put("avatarImage", prof.optString("avatar_image", ""));
      }
    } catch (JSONException ignored) {
    }
    return out;
  }
}
