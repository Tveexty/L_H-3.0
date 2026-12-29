"""Register the types handled by each editor. File extensions with no
registered MIME type still work via Open and the folder picker."""
import sys
from pathlib import Path
app = sys.argv[1]
mime = {
    "office": """application/vnd.openxmlformats-officedocument.wordprocessingml.document application/vnd.openxmlformats-officedocument.spreadsheetml.sheet application/vnd.openxmlformats-officedocument.presentationml.presentation application/rtf text/rtf application/vnd.oasis.opendocument.text application/msword application/vnd.ms-excel application/vnd.ms-powerpoint application/pdf text/csv text/plain text/markdown""",
    "code": """text/plain text/x-python application/x-python-code text/javascript application/javascript text/typescript application/typescript application/json text/html text/css application/zip application/x-zip-compressed application/pdf image/svg+xml image/png image/jpeg image/webp""",
    "cut": """video/mp4 video/quicktime video/x-matroska video/webm audio/mpeg audio/wav audio/x-wav""",
}
path = Path(sys.argv[2])
s = path.read_text()
filters = '<intent-filter><action android:name="android.intent.action.VIEW"/><category android:name="android.intent.category.DEFAULT"/><data android:scheme="content"/>'
for name in mime[app].split():
    filters += f'<data android:mimeType="{name}"/>'
s = s.replace('</activity>', filters + '''</intent-filter></activity>
 <provider android:name="androidx.core.content.FileProvider" android:authorities="os.luma.''' + app + '''.files" android:exported="false" android:grantUriPermissions="true">
 <meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/share_paths"/>
 </provider>''')
if app == "cut":
    s = s.replace(
        "<application ",
        """<uses-permission android:name="android.permission.RECORD_AUDIO"/>
      <uses-permission android:name="android.permission.INTERNET"/>
      <uses-permission android:name="android.permission.FOREGROUND_SERVICE"/>
      <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC"/>
      <uses-permission android:name="android.permission.POST_NOTIFICATIONS"/>
      <uses-feature android:name="android.hardware.microphone" android:required="false"/>
      <application android:networkSecurityConfig="@xml/network_security_config" """,
    ).replace(
        "</application>",
        """<service android:name="os.luma.editors.RenderService" android:exported="false" android:foregroundServiceType="dataSync"/></application>""",
    )
path.write_text(s)
