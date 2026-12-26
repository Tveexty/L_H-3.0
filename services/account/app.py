"""Luma Account. Run behind HTTPS with a persistent, private SQLite volume."""
import base64
import errno
import hashlib
import io
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import time
from email.message import EmailMessage
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

if __package__:
    from . import cloud
else:
    import cloud
import pyotp
import qrcode
from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

WEB = Path(__file__).resolve().parents[2] / 'products/web'
app = Flask(__name__, static_folder=None)
app.config.update(DATABASE=os.getenv('LUMA_DB', 'account.sqlite'), MAX_CONTENT_LENGTH=524288)
SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts(
 id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT, name TEXT, avatar TEXT,
 avatar_image TEXT DEFAULT '', otp TEXT DEFAULT '', pending TEXT DEFAULT '', used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS codes(
 email TEXT, purpose TEXT, code TEXT, expires INTEGER, PRIMARY KEY(email,purpose));
CREATE TABLE IF NOT EXISTS devices(
 id TEXT PRIMARY KEY, uid TEXT, token TEXT UNIQUE, name TEXT, created INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS pairing(code TEXT PRIMARY KEY, secret TEXT, name TEXT, expires INTEGER, uid TEXT);
CREATE TABLE IF NOT EXISTS sync(uid TEXT, kind TEXT, data TEXT, PRIMARY KEY(uid,kind));
CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY, device TEXT, url TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS remote(device TEXT PRIMARY KEY, command TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS attempts(key TEXT, ts INTEGER);
CREATE INDEX IF NOT EXISTS limits ON attempts(key,ts);
"""


def db():
    if 'db' not in g:
        g.db = sqlite3.connect(app.config['DATABASE'], timeout=10)
        g.db.row_factory = sqlite3.Row
        g.db.executescript(SCHEMA + cloud.SCHEMA)
        cols = {r['name'] for r in g.db.execute('PRAGMA table_info(accounts)').fetchall()}
        if 'avatar_image' not in cols:
            g.db.execute("ALTER TABLE accounts ADD COLUMN avatar_image TEXT DEFAULT ''")
    return g.db


@app.teardown_appcontext
def close(_):
    if 'db' in g:
        g.db.close()


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def smtp_connect(host, port, context):
    if port != 587:
        return smtplib.SMTP_SSL(host, port, timeout=5, context=context)
    smtp = smtplib.SMTP(host, port, timeout=5)
    try:
        smtp.starttls(context=context)
    except Exception:
        smtp.close()
        raise
    return smtp


class MailApiError(OSError):
    def __init__(self, status):
        super().__init__('Mail API rejected the request')
        self.status = status


class NoMailRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def send_resend(email, subject, body):
    key = os.environ['RESEND_API_KEY'].strip()
    sender = os.environ['MAIL_FROM'].strip()
    if not (key and sender):
        raise ValueError('Missing mail API configuration')
    payload = json.dumps({
        'from': sender, 'to': [email], 'subject': subject, 'text': body,
    }).encode('utf-8')
    request = Request('https://api.resend.com/emails', data=payload, headers={
        'Authorization': 'Bearer ' + key,
        'Content-Type': 'application/json',
        'User-Agent': 'Luma-ID/1.0',
    }, method='POST')
    try:
        with build_opener(NoMailRedirects()).open(request, timeout=8) as response:
            try:
                result = json.loads(response.read(65536))
            except (ValueError, UnicodeError):
                raise MailApiError(response.status) from None
            if not isinstance(result, dict) or not result.get('id'):
                raise MailApiError(response.status)
    except HTTPError as exc:
        exc.close()
        raise MailApiError(exc.code) from None


def mail(email, code):
    subject = 'Ваш код Luma ID'
    body = 'Код Luma ID на 10 минут — ' + code + '. Никому его не сообщайте.'
    transport = os.getenv('MAIL_TRANSPORT', 'smtp').strip().lower()
    if transport == 'resend':
        send_resend(email, subject, body)
        return
    if transport != 'smtp':
        raise ValueError('Unknown mail transport')
    host = os.environ['SMTP_HOST'].strip().lower()
    port = int(os.getenv('SMTP_PORT', '465').strip() or '465')
    sender = os.environ['SMTP_FROM'].strip()
    user = os.environ['SMTP_USER'].strip()
    password = os.environ['SMTP_PASSWORD']
    gmail = host in ('smtp.gmail.com', 'smtp.googlemail.com')
    if gmail:
        # Google displays app passwords in groups separated by spaces.
        password = ''.join(password.split())
    if not (host and sender and user and password and 1 <= port <= 65535):
        raise ValueError('Invalid SMTP configuration')

    message = EmailMessage()
    message['From'] = sender
    message['To'] = email
    message['Subject'] = subject
    message.set_content(body)
    context = ssl.create_default_context()
    try:
        smtp = smtp_connect(host, port, context)
    except OSError as exc:
        # Only retry connection failures, never a failed TLS check, login or DATA.
        blocked = isinstance(exc, (ConnectionError, TimeoutError, PermissionError, smtplib.SMTPServerDisconnected))
        if not isinstance(exc, (ssl.SSLError, smtplib.SMTPException)):
            blocked = blocked or exc.errno in (errno.ENETUNREACH, errno.EHOSTUNREACH)
        if not gmail or port != 465 or not blocked:
            raise
        app.logger.warning('Luma ID mail: Gmail 465 unavailable, trying STARTTLS on 587')
        smtp = smtp_connect(host, 587, context)
    try:
        smtp.login(user, password)
        smtp.send_message(message, from_addr=sender, to_addrs=[email])
    finally:
        # A failed QUIT after the server accepted DATA must not invalidate a sent code.
        try:
            smtp.quit()
        except OSError:
            pass
        finally:
            smtp.close()


def mail_failure(exc):
    if isinstance(exc, MailApiError):
        reason = 'MAIL_API_AUTH' if exc.status in (401, 403) else 'MAIL_API'
        message = 'Почтовый API отклонил запрос Luma ID.'
    elif isinstance(exc, smtplib.SMTPAuthenticationError):
        reason = 'MAIL_AUTH'
        message = 'Почтовый сервер отклонил вход отправителя Luma ID.'
    elif isinstance(exc, (ssl.SSLError, smtplib.SMTPNotSupportedError)):
        reason = 'MAIL_TLS'
        message = 'Не удалось установить защищённое соединение с почтой Luma ID.'
    elif isinstance(exc, (KeyError, ValueError)):
        reason = 'MAIL_CONFIG'
        message = 'Проверьте настройки почты на сервере Luma ID.'
    elif isinstance(exc, smtplib.SMTPRecipientsRefused):
        reason = 'MAIL_RECIPIENT'
        message = 'Сервер отклонил адрес получателя. Проверьте почту.'
    elif isinstance(exc, (smtplib.SMTPSenderRefused, smtplib.SMTPDataError)):
        reason = 'MAIL_REJECTED'
        message = 'Почтовый сервер отклонил письмо Luma ID.'
    else:
        reason = 'MAIL_CONNECTION'
        message = 'Не удалось подключиться к почте Luma ID. Попробуйте позже.'
    # SMTP exception bodies can contain credentials, addresses and message contents.
    app.logger.warning('Luma ID mail: %s type=%s smtp=%s errno=%s http=%s', reason,
                       type(exc).__name__, getattr(exc, 'smtp_code', None), getattr(exc, 'errno', None),
                       getattr(exc, 'status', None))
    return {'error': f'{message} ({reason})', 'reason': reason}, 503


def qr(text):
    stream = io.BytesIO()
    qrcode.make(text, box_size=5).save(stream)
    return 'data:image/png;base64,' + base64.b64encode(stream.getvalue()).decode()


@app.after_request
def headers(response):
    # These are bearer-only, cross-origin app requests. No ambient cookie authority.
    response.headers.update({'Access-Control-Allow-Origin': '*',
                             'Access-Control-Allow-Headers': 'Authorization,Content-Type',
                             'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
                             'X-Frame-Options': 'DENY'})
    return response


@app.get('/health')
def health():
    try:
        db().execute('SELECT 1 FROM accounts LIMIT 1')
    except sqlite3.Error:
        return {'ok': False, 'service': 'luma-account'}, 503
    return {'ok': True, 'service': 'luma-account'}, 200, {'X-Luma-Account': '1.5.0'}


@app.get('/')
def start():
    return send_from_directory(WEB, 'index.html')


@app.get('/<any("app.js","style.css","ui.js","qr.js","cloud.js"):asset>')
def assets(asset):
    return send_from_directory(WEB, asset)


@app.get('/download/<token>')
def download(token):
    return cloud.download(db(), token)


def valid_avatar_image(raw):
    if raw == '':
        return ''
    if not isinstance(raw, str) or len(raw) > 140000:
        return None
    m = re.fullmatch(r'data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)', raw)
    if not m:
        return None
    kind, b64 = m.group(1), m.group(2)
    try:
        blob = base64.b64decode(b64, validate=True)
    except (ValueError, base64.binascii.Error):
        return None
    if not blob or len(blob) > 98304:
        return None
    if kind == 'jpeg' and not blob.startswith(b'\xff\xd8\xff'):
        return None
    if kind == 'png' and not blob.startswith(b'\x89PNG\r\n\x1a\n'):
        return None
    if kind == 'webp' and not (len(blob) >= 12 and blob[:4] == b'RIFF' and blob[8:12] == b'WEBP'):
        return None
    return raw


@app.errorhandler(HTTPException)
def failure(e):
    return {'error': 'Недопустимый запрос'}, e.code


def issue(run, uid, name, now):
    token = secrets.token_urlsafe(36)
    did = secrets.token_hex(12)
    run('INSERT INTO devices VALUES(?,?,?,?,?,?)',
        (did, uid, digest(token), name, now, now + 30 * 86400))
    return {'token': token, 'device': did}


def verify_totp(run, user, code, now):
    if not user['otp']:
        return True
    if now // 30 <= user['used'] or not pyotp.TOTP(user['otp']).verify(code, for_time=now):
        return False
    run('UPDATE accounts SET used=? WHERE id=?', (now // 30, user['id']))
    return True


@app.post('/v1/<op>')
def api(op):
    data = request.get_json()
    if not isinstance(data, dict):
        return {'error': 'Ожидается объект'}, 400
    def field(k, size=128):
        value = data.get(k, '')
        return value if isinstance(value, str) and len(value) <= size else ''
    email = field('email', 254).strip().lower()
    password = field('password', 256)
    name = field('device', 64).strip() or 'Luma'
    now = int(time.time())
    denied = {'error': 'Проверьте данные, срок действия кода и второй фактор'}, 401
    invalid = {'error': 'Проверьте заполненные поля'}, 400
    with db() as con:
        run = con.execute
        run('BEGIN IMMEDIATE')
        if op in ('register', 'recover', 'login', 'reset', 'verify', 'pair', 'approve', 'enable', 'disable_otp'):
            run('DELETE FROM attempts WHERE ts<?', (now - 600,))
            limits = [('ip:' + request.remote_addr, 90), (op + ':' + (email or request.remote_addr), 6)]
            for key, cap in limits:
                if run('SELECT count(*) FROM attempts WHERE key=?', (key,)).fetchone()[0] >= cap:
                    return {'error': 'Повторите через 10 минут'}, 429
                run('INSERT INTO attempts VALUES(?,?)', (key, now))
        if op in ('register', 'recover', 'login', 'reset', 'verify'):
            if not re.fullmatch(r'[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}', email):
                return invalid
            user = run('SELECT * FROM accounts WHERE email=?', (email,)).fetchone()
            if op in ('register', 'recover'):
                if bool(user) == (op == 'recover'):
                    code = f'{secrets.randbelow(10**8):08d}'
                    # Commit rate limits and release the write lock before network I/O.
                    con.commit()
                    try:
                        mail(email, code)
                    except (KeyError, ValueError, OSError, smtplib.SMTPException) as exc:
                        return mail_failure(exc)
                    run('BEGIN IMMEDIATE')
                    # An intervening registration or password reset supersedes this request.
                    current = run('SELECT id,password FROM accounts WHERE email=?', (email,)).fetchone()
                    if (current is None and user is None) or (
                            current and user and current['id'] == user['id']
                            and current['password'] == user['password']):
                        run('''INSERT INTO codes VALUES(?,?,?,?)
                               ON CONFLICT(email,purpose) DO UPDATE SET
                               code=excluded.code, expires=excluded.expires
                               WHERE codes.expires <= excluded.expires''',
                            (email, op, digest(code), now+600))
                return {'message': 'Если адрес подходит, на него отправлен код'}
            if len(password) < 10:
                return {'error': 'Пароль должен содержать минимум 10 символов'}, 400
            if op == 'login':
                if not user or not check_password_hash(user['password'], password):
                    return denied
            else:
                purpose = 'register' if op == 'verify' else 'recover'
                if op == 'reset' and user and not verify_totp(run, user, field('otp'), now):
                    return denied
                if op == 'verify':
                    avatar = valid_avatar_image(data.get('avatar_image', ''))
                    if avatar is None:
                        return {'error': 'Проверьте изображение профиля'}, 400
                if bool(user) != (op == 'reset') or not run(
                    'DELETE FROM codes WHERE email=? AND purpose=? AND code=? AND expires>?',
                    (email, purpose, digest(field('code')), now)).rowcount:
                    return denied
                if op == 'verify':
                    uid = secrets.token_hex(8)
                    run('INSERT INTO accounts(id,email,password,name,avatar,avatar_image) VALUES(?,?,?,?,?,?)',
                        (uid, email, generate_password_hash(password), field('name', 40) or 'Luma', '❄', avatar))
                    return {**issue(run, uid, name, now), 'avatarSaved': bool(avatar)}
            if op == 'login' and not verify_totp(run, user, field('otp'), now):
                return denied
            if op == 'reset':
                run('UPDATE accounts SET password=? WHERE email=?', (generate_password_hash(password), email))
                run('UPDATE devices SET expires=0 WHERE uid=?', (user['id'],))
                run('DELETE FROM pairing WHERE uid=?', (user['id'],))
            return issue(run, user['id'], name, now)
        if op == 'pair':
            code, secret = secrets.token_hex(5), secrets.token_urlsafe(32)
            run('DELETE FROM pairing WHERE expires<=?', (now,))
            run('INSERT INTO pairing VALUES(?,?,?,?,NULL)', (code, digest(secret), name, now+180))
            base = (os.getenv('LUMA_ORIGIN') or request.url_root).rstrip('/')
            qr_target = base + '/#pair=' + code if base.startswith(('https://', 'http://')) else 'luma://pair?code=' + code
            return {'secret': secret, 'code': code, 'qr': qr(qr_target)}
        if op == 'poll':
            row = run('SELECT * FROM pairing WHERE secret=? AND expires>?', (digest(field('secret')), now)).fetchone()
            if not row:
                return denied
            if not row['uid']:
                return {'pending': True}
            run('DELETE FROM pairing WHERE code=?', (row['code'],))
            return issue(run, row['uid'], row['name'], now)
        auth = request.headers.get('Authorization', '')
        if not auth.startswith('Bearer '):
            return denied
        dev = run('SELECT * FROM devices WHERE token=? AND expires>?', (digest(auth[7:]), now)).fetchone()
        if not dev:
            return denied
        uid = dev['uid']
        user = run('SELECT * FROM accounts WHERE id=?', (uid,)).fetchone()
        if op == 'cloud':
            return cloud.cloud(run, uid, data, now)
        if op == 'logout':
            run('UPDATE devices SET expires=0 WHERE id=?', (dev['id'],))
            return {'ok': True}
        if op == 'me':
            devices = run('SELECT id,name,created,expires FROM devices WHERE uid=? ORDER BY created DESC LIMIT 100', (uid,))
            return {'id': uid, 'device': dev['id'], 'name': user['name'], 'avatar': user['avatar'],
                    'avatar_image': user['avatar_image'] or '', 'email': user['email'],
                    'otp': bool(user['otp']), 'devices': [dict(i) for i in devices]}
        if op == 'profile':
            if not field('name', 40).strip():
                return invalid
            if 'avatar_image' in data:
                img = valid_avatar_image(data.get('avatar_image'))
                if img is None:
                    return {'error': 'Некорректное изображение аватара'}, 400
                run('UPDATE accounts SET name=?,avatar=?,avatar_image=? WHERE id=?',
                    (field('name', 40), field('avatar', 8), img, uid))
            else:
                run('UPDATE accounts SET name=?,avatar=? WHERE id=?', (field('name', 40), field('avatar', 8), uid))
        elif op == 'setup' and not user['otp']:
            key = pyotp.random_base32()
            run('UPDATE accounts SET pending=? WHERE id=?', (key, uid))
            return {'qr': qr(pyotp.TOTP(key).provisioning_uri(user['email'], issuer_name='Luma')), 'key': key}
        elif op == 'enable':
            if not user['pending'] or not pyotp.TOTP(user['pending']).verify(field('otp')):
                return denied
            run("UPDATE accounts SET otp=pending,pending='',used=? WHERE id=?", (now//30, uid))
        elif op == 'disable_otp':
            if not user['otp'] or not verify_totp(run, user, field('otp'), now):
                return denied
            run("UPDATE accounts SET otp='',pending='' WHERE id=?", (uid,))
        elif op == 'approve':
            if not run('UPDATE pairing SET uid=? WHERE code=? AND expires>? AND uid IS NULL',
                       (uid, field('code'), now)).rowcount:
                return invalid
        elif op == 'revoke':
            if not run('UPDATE devices SET expires=0 WHERE id=? AND uid=?', (field('id'), uid)).rowcount:
                return invalid
        elif op == 'sync' and field('kind') in ('bookmarks', 'library', 'settings', 'browser', 'vault', 'desktop'):
            if 'value' in data:
                if field('kind') == 'vault':
                    v = data['value']
                    if not isinstance(v,dict) or set(v) != {'salt','iv','cipher','v'} or v['v'] != 1:
                        return invalid
                    try:
                        if any(not isinstance(v[k],str) for k in ('salt','iv','cipher')) or not (
                                len(base64.b64decode(v['salt'],validate=True))==16 and
                                len(base64.b64decode(v['iv'],validate=True))==12 and
                                len(base64.b64decode(v['cipher'],validate=True))>=16):
                            return invalid
                    except ValueError:
                        return invalid
                if len(json.dumps(data['value']).encode()) > 460000:
                    return {'error':'Слишком большой профиль для синхронизации'},413
                if 'base' in data:
                    old=run('SELECT data FROM sync WHERE uid=? AND kind=?',(uid,field('kind'))).fetchone()
                    if data['base'] != (digest(old[0]) if old else ''):
                        return {'error':'Обновлено с другого устройства. Сначала получите копию.'},409
                run('INSERT OR REPLACE INTO sync VALUES(?,?,?)', (uid, field('kind'), json.dumps(data['value'])))
            row = run('SELECT data FROM sync WHERE uid=? AND kind=?', (uid, field('kind'))).fetchone()
            return {'value': json.loads(row[0]) if row else None, 'revision': digest(row[0]) if row else ''}
        elif op == 'remote':
            if field('command') not in ('up','down','back','forward','reload'):
                return invalid
            if not run("SELECT id FROM devices WHERE uid=? AND id=? AND expires>? AND name='tv · browser'",
                       (uid, field('id'), now)).fetchone():
                return invalid
            run('INSERT OR REPLACE INTO remote VALUES(?,?,?)', (field('id'), field('command'), now+4))
        elif op == 'control':
            row = run('SELECT command FROM remote WHERE device=? AND expires>?', (dev['id'],now)).fetchone()
            run('DELETE FROM remote WHERE device=?', (dev['id'],))
            return {'command': row[0] if row else ''}
        elif op == 'install':
            prod = field('product', 32)
            if not re.fullmatch(r'[a-z0-9_-]{1,32}', prod):
                return invalid
            ids = data.get('targets', [field('id')])
            if not isinstance(ids,list) or not 1 <= len(ids) <= 20 or not all(isinstance(i,str) for i in ids):
                return invalid
            for target in ids:
                if not run('SELECT id FROM devices WHERE uid=? AND id=? AND expires>?', (uid,target,now)).fetchone():
                    return invalid
            run('DELETE FROM inbox WHERE expires<=?',(now,))
            for target in set(ids):
                if not run('SELECT 1 FROM inbox WHERE device=? AND url=?',(target,'install:'+prod)).fetchone():
                    run('INSERT INTO inbox VALUES(?,?,?,?)', (secrets.token_hex(10),target,'install:'+prod,now+604800))
        elif op == 'queue':
            return {'items':[dict(r) for r in run('''SELECT i.id,i.device,i.url,d.name FROM inbox i JOIN devices d
                     ON d.id=i.device WHERE d.uid=? AND i.expires>? AND d.expires>? AND i.url LIKE 'install:%'
                     ORDER BY i.rowid DESC LIMIT 100''',(uid,now,now))]}
        elif op == 'cancel':
            run("DELETE FROM inbox WHERE id=? AND device IN (SELECT id FROM devices WHERE uid=?) AND url LIKE 'install:%'", (field('id'),uid))
        elif op == 'send':
            url = field('url', 4096)
            if not re.match(r'^https?://[^\s/]+', url) or not run(
                'SELECT id FROM devices WHERE uid=? AND id=? AND expires>?', (uid, field('id'), now)).fetchone():
                return invalid
            run('DELETE FROM inbox WHERE expires<=?', (now,))
            run('INSERT INTO inbox VALUES(?,?,?,?)', (secrets.token_hex(10), field('id'), url, now+604800))
        elif op == 'inbox':
            items = run('SELECT id,url FROM inbox WHERE device=? AND expires>? ORDER BY rowid DESC LIMIT 50', (dev['id'], now))
            return {'items': [dict(i) for i in items]}
        elif op == 'dismiss':
            run('DELETE FROM inbox WHERE device=? AND id=?', (dev['id'], field('id')))
        else:
            return invalid
        return {'ok': True}


if __name__ == '__main__':
    app.run(host='127.0.0.1', port=int(os.getenv('PORT', '8000')))
