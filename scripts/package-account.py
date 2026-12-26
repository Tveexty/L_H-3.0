from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import sys

root=Path(__file__).resolve().parents[1]
account=root/'services/account'
with ZipFile(sys.argv[1],'w',compression=ZIP_DEFLATED) as z:
    for name, filename in [('bot_hosting.py','main.py'),('requirements.txt','requirements.txt'),
                           ('README.md','START-RU.md')]:
        z.write(account/name, filename)
    for src in [account/'app.py',account/'cloud.py',*(root/'products/web'/name for name in
                 ['index.html','style.css','cloud.js','ui.js','app.js','qr.js'])]:
        z.write(src,src.relative_to(root))
