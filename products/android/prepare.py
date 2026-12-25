"""Package the desktop browser's icons and domain rules for the Android WebView."""
import gzip
import json
from pathlib import Path
import re
import sys

output = Path(sys.argv[1])
icons = Path('products/web/ui.js').read_text()
for icon in ('home','back','forward','refresh','plus','menu','bookmark','x','mic','tabs','shield','globe'):
    path = re.search(r'\b'+icon+r""":\s*['"]([a-zA-Z0-9 ,.\-]+)['"]""", icons).group(1)
    (output/'res/drawable'/f'nav_{icon}.xml').write_text(f"""<vector
 xmlns:android="http://schemas.android.com/apk/res/android"
 android:width="23dp" android:height="23dp" android:viewportWidth="24" android:viewportHeight="24">
 <path android:strokeColor="#e2eefb" android:strokeWidth="1.8" android:strokeLineCap="round"
 android:strokeLineJoin="round" android:pathData="{path}"/>
</vector>""")

with gzip.open('browser/filters/rules.gz') as src:
    rules = json.load(src)
domains = set()
for rule in rules:
    condition = rule['condition']
    if rule['action']['type'] == 'block' and set(condition) <= {'requestDomains','excludedResourceTypes'}:
        domains.update(condition.get('requestDomains', []))
if not domains:
    raise ValueError('Desktop domain rules missing')
with gzip.GzipFile(output/'assets/domains.gz', 'wb', mtime=0) as dest:
    dest.write('\n'.join(sorted(domains)).encode('ascii'))
