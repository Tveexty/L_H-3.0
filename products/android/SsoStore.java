package os.luma.products;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import org.json.*;

/** Signature-protected shared SSO session helper across Luma ID, Store, and Browser on Android/TV. */
final class SsoStore {
  static final String PREFS = "luma_sso";
  static final String KEY = "session";
  static final String[] AUTHORITIES = {
    "os.luma.id.sso",
    "os.luma.store.sso",
    "os.luma.browser.sso",
    "os.luma.store.tv.sso",
    "os.luma.browser.tv.sso"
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
    for (String auth : AUTHORITIES) {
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
    for (String auth : AUTHORITIES) {
      if (auth.equals(selfAuth)) continue;
      try {
        cr.insert(Uri.parse("content://" + auth + "/session"), values);
      } catch (Exception ignored) {
      }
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
