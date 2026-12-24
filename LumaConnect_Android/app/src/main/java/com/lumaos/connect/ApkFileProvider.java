package com.lumaos.connect;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Zero-dependency secure ContentProvider serving downloaded GitHub APK updates
 * to Android's PackageInstaller (Android 7.0 through Android 15+).
 */
public class ApkFileProvider extends ContentProvider {
    public static final String AUTHORITY = "com.lumaos.connect.beta.apkprovider";

    public static Uri uriForUpdateApk() {
        return Uri.parse("content://" + AUTHORITY + "/LumaConnect_update.apk");
    }

    public static File getUpdateApkFile(android.content.Context ctx) {
        File dir = ctx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) dir = ctx.getFilesDir();
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "LumaConnect_update.apk");
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (getContext() == null) throw new FileNotFoundException("No context");
        File f = getUpdateApkFile(getContext());
        if (!f.exists()) throw new FileNotFoundException("APK not found: " + f.getAbsolutePath());
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        return "application/vnd.android.package-archive";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        if (getContext() == null) return null;
        File f = getUpdateApkFile(getContext());
        String[] cols = new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor mc = new MatrixCursor(cols, 1);
        mc.addRow(new Object[]{f.getName(), f.exists() ? f.length() : 0L});
        return mc;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) { return null; }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) { return 0; }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) { return 0; }
}
