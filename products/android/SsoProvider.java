package os.luma.products;

import android.content.*;
import android.database.*;
import android.net.Uri;
import org.json.JSONObject;

/** Signature-gated ContentProvider exposing the Luma ID SSO session to sibling Luma apps. */
public class SsoProvider extends ContentProvider {
  @Override
  public boolean onCreate() {
    return true;
  }

  @Override
  public String getType(Uri uri) {
    return "application/json";
  }

  @Override
  public Cursor query(Uri uri, String[] cols, String sel, String[] args, String sort) {
    MatrixCursor cursor = new MatrixCursor(new String[] {"json"});
    Context ctx = getContext();
    if (ctx != null && "/session".equals(uri.getPath())) {
      JSONObject local = SsoStore.readLocal(ctx);
      if (local != null) cursor.addRow(new Object[] {local.toString()});
    }
    return cursor;
  }

  @Override
  public Uri insert(Uri uri, ContentValues values) {
    Context ctx = getContext();
    if (ctx == null || values == null || !"/session".equals(uri.getPath())) return null;
    JSONObject incoming = SsoStore.parse(values.getAsString("json"));
    if (incoming == null) return null;
    JSONObject current = SsoStore.readLocal(ctx);
    if (current == null || incoming.optLong("updatedAt", 0) >= current.optLong("updatedAt", 0)) {
      SsoStore.writeLocal(ctx, incoming);
    }
    return uri;
  }

  @Override
  public int delete(Uri uri, String sel, String[] args) {
    return 0;
  }

  @Override
  public int update(Uri uri, ContentValues values, String sel, String[] args) {
    return insert(uri, values) != null ? 1 : 0;
  }
}
