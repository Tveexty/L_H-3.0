"""Read verified release identities from Android build tools, never from filenames."""
import hashlib
import os
from pathlib import Path
import re
import subprocess

PREVIEW = 'a415514220e35d94f699e4ce1eba9dee91c7fff39a0f506d59520423f86d0d82'
LEGACY_CODE = 'c633f965c615b9c05425d1b85146eca49208d6707d1a1c821ed9ad91ad3a6000'
CONNECT = '488d9e6fe65729941f5221d86aef4f107798eefb0c28184964e83e773ed76113'
IDENTITIES = {
    'browser': 'os.luma.preview.browser', 'store': 'os.luma.preview.store',
    'luma_id': 'os.luma.preview.id', 'connect': 'com.lumaos.connect.beta',
    'office_suite': 'os.luma.office', 'cut_studio': 'os.luma.cut', 'code_studio': 'os.luma.code',
}


def metadata(path):
    tools = Path(os.environ['ANDROID_HOME']) / 'build-tools/35.0.0'
    info = subprocess.check_output([tools/'aapt2', 'dump', 'badging', path], text=True)
    match = re.match(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", info)
    certs = subprocess.check_output([tools/'apksigner', 'verify', '--print-certs', path], text=True)
    signers = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([a-f0-9]{64})$', certs, re.M)
    if not match or len(signers) != 1:
        raise ValueError(f'Expected a versioned, single-signer APK: {path}')
    return dict(packageName=match[1], versionCode=int(match[2]), version=match[3],
                signerSha256=signers[0], hash=hashlib.sha256(path.read_bytes()).hexdigest(),
                size=path.stat().st_size, file=path.name)


def verify_preview(path, app, platform):
    if platform not in ('android', 'tv') or (platform == 'tv' and app not in ('browser', 'store')):
        raise ValueError(f'Unsupported device for {app}: {platform}')
    expected = IDENTITIES[app] + ('.tv' if platform == 'tv' else '')
    data = metadata(path)
    expected_signer = CONNECT if app == 'connect' else (LEGACY_CODE if app == 'code_studio' else PREVIEW)
    if data['packageName'] != expected or data['signerSha256'] != expected_signer:
        raise ValueError(f'Wrong package or signing certificate: {path} (expected {expected})')
    return data


def check_upgrade(old, new):
    for key in ('packageName', 'signerSha256'):
        if old[key] != new[key]:
            raise ValueError(f'Changed {key} for {old["packageName"]}')
    if old['hash'] != new['hash'] and new['versionCode'] <= old['versionCode']:
        raise ValueError(f'Increase versionCode for {old["packageName"]}')


if __name__ == '__main__':
    import sys
    verify_preview(Path(sys.argv[1]), sys.argv[2], sys.argv[3])
