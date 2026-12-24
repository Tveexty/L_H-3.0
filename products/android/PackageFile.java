package os.luma.products;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

public class PackageFile extends ContentProvider {
  public boolean onCreate() {
    return true;
  }

  public String getType(Uri uri) {
    return "application/vnd.android.package-archive";
  }

  private File apk() {
    return new File(getContext().getCacheDir(), "package.apk");
  }

  public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    if (!mode.equals("r") || !uri.getPath().equals("/update.apk"))
      throw new FileNotFoundException();
    return ParcelFileDescriptor.open(apk(), ParcelFileDescriptor.MODE_READ_ONLY);
  }

  public Cursor query(Uri u, String[] cols, String sel, String[] args, String sort) {
    MatrixCursor c =
        new MatrixCursor(new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
    c.addRow(new Object[] {"update.apk", apk().length()});
    return c;
  }

  public Uri insert(Uri u, ContentValues v) {
    throw new UnsupportedOperationException();
  }

  public int delete(Uri u, String s, String[] args) {
    throw new UnsupportedOperationException();
  }

  public int update(Uri u, ContentValues v, String s, String[] args) {
    throw new UnsupportedOperationException();
  }
}
