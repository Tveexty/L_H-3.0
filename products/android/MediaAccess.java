package os.luma.products;

import android.Manifest;
import android.app.AlertDialog;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.WebView;
import java.util.ArrayList;

// Grant only the requested capture devices and only to the visible top-level HTTPS origin.
final class MediaAccess {
  static final int REQUEST = 23;
  final Browser owner;
  PermissionRequest pending;
  WebView source;
  AlertDialog prompt;
  String[] permissions;
  boolean awaitingSystem;

  MediaAccess(Browser owner) {
    this.owner = owner;
  }

  private boolean current() {
    if (pending == null
        || source == null
        || owner.current == null
        || owner.current.web != source
        || !source.isShown()
        || source.getUrl() == null) return false;
    Uri origin = pending.getOrigin(), page = Uri.parse(source.getUrl());
    return "https".equals(origin.getScheme())
        && "https".equals(page.getScheme())
        && origin.getHost() != null
        && origin.getHost().equals(page.getHost())
        && origin.getPort() == page.getPort();
  }

  void ask(WebView web, PermissionRequest request) {
    if (awaitingSystem || pending != null || !owner.hasWindowFocus()) {
      request.deny();
      return;
    }
    pending = request;
    source = web;
    if (!current()) {
      finish(false);
      return;
    }
    ArrayList<String> list = new ArrayList<>(), labels = new ArrayList<>();
    for (String resource : request.getResources()) {
      switch (resource) {
        case PermissionRequest.RESOURCE_AUDIO_CAPTURE:
          list.add(Manifest.permission.RECORD_AUDIO);
          labels.add("микрофон");
          break;
        case PermissionRequest.RESOURCE_VIDEO_CAPTURE:
          list.add(Manifest.permission.CAMERA);
          labels.add("камеру");
          break;
        default:
          finish(false);
          return;
      }
    }
    if (list.isEmpty()) {
      finish(false);
      return;
    }
    permissions = list.toArray(new String[0]);
    prompt =
        new AlertDialog.Builder(owner)
            .setTitle(request.getOrigin().toString())
            .setMessage("Разрешить сайту использовать " + String.join(" и ", labels) + "?")
            .setNegativeButton("Отклонить", (d, i) -> finish(false))
            .setOnCancelListener(d -> finish(false))
            .setPositiveButton(
                "Разрешить",
                (d, i) -> {
                  if (!current()) {
                    finish(false);
                    return;
                  }
                  for (String item : permissions)
                    if (owner.checkSelfPermission(item) != PackageManager.PERMISSION_GRANTED) {
                      awaitingSystem = true;
                      owner.requestPermissions(permissions, REQUEST);
                      return;
                    }
                  finish(true);
                })
            .show();
  }

  void result(int[] results) {
    awaitingSystem = false;
    if (pending == null) return;
    for (int granted : results)
      if (granted != PackageManager.PERMISSION_GRANTED) {
        finish(false);
        return;
      }
    finish(results.length == permissions.length);
  }

  void cancel(PermissionRequest request) {
    if (request != pending) return;
    pending = null;
    source = null;
    if (prompt != null) prompt.dismiss();
    prompt = null;
  }

  void finish(boolean approved) {
    if (pending == null) return;
    boolean allow = approved && current();
    PermissionRequest request = pending;
    cancel(request);
    if (allow) request.grant(request.getResources());
    else request.deny();
  }
}
