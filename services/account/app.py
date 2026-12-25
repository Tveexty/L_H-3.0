"""Luma Account. Run behind HTTPS with a persistent, private SQLite volume."""
import base64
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

import pyotp
import qrcode
from flask import Flask, g, request, send_from_directory
from werkzeug.exceptions import HTTPException
from werkzeug.security import check_password_hash, generate_password_hash

WEB = Path(__file__).resolve().parents[2] / 'products/web'
app = Flask(__name__, static_folder=None)
app.config.update(DATABASE=os.getenv('LUMA_DB', 'account.sqlite'), MAX_CONTENT_LENGTH=262144)
SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts(
 id TEXT PRIMARY KEY, email TEXT UNIQUE, password TEXT, name TEXT, avatar TEXT,
 otp TEXT DEFAULT '', pending TEXT DEFAULT '', used INTEGER DEFAULT 0);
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
        g.db.executescript(SCHEMA)
    return g.db


@app.teardown_appcontext
def close(_):
    if 'db' in g:
        g.db.close()


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def mail(email, code):
    message = EmailMessage()
    message['From'] = os.environ['SMTP_FROM']
    message['To'] = email
    message['Subject'] = 'Ваш код Luma ID'
    message.set_content('Код Luma ID на 10 минут — ' + code + '. Никому его не сообщайте.')
    with smtplib.SMTP_SSL(os.environ['SMTP_HOST'], int(os.getenv('SMTP_PORT', '465')),
                          timeout=10, context=ssl.create_default_context()) as smtp:
        smtp.login(os.environ['SMTP_USER'], os.environ['SMTP_PASSWORD'])
        smtp.send_message(message)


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


@app.get('/')
def start():
    return send_from_directory(WEB, 'index.html')


@app.get('/<any("app.js","style.css","ui.js"):asset>')
def assets(asset):
    return send_from_directory(WEB, asset)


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
        if op in ('register', 'recover', 'login', 'reset', 'verify', 'pair', 'approve', 'enable'):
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
                    run('INSERT OR REPLACE INTO codes VALUES(?,?,?,?)', (email, op, digest(code), now+600))
                    con.commit()
                    try:
                        mail(email, code)
                    except (KeyError, ValueError, OSError, smtplib.SMTPException):
                        return {'error': 'Почтовый сервис недоступен'}, 503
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
                if bool(user) != (op == 'reset') or not run(
                    'DELETE FROM codes WHERE email=? AND purpose=? AND code=? AND expires>?',
                    (email, purpose, digest(field('code')), now)).rowcount:
                    return denied
                if op == 'verify':
                    uid = secrets.token_hex(8)
                    run('INSERT INTO accounts(id,email,password,name,avatar) VALUES(?,?,?,?,?)',
                        (uid, email, generate_password_hash(password), field('name', 40) or 'Luma', '❄'))
                    return issue(run, uid, name, now)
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
            base = os.getenv('LUMA_ORIGIN', '').rstrip('/')
            return {'secret': secret, 'code': code,
                    'qr': qr(base+'/#pair='+code) if base.startswith('https://') else ''}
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
        if op == 'me':
            devices = run('SELECT id,name,created,expires FROM devices WHERE uid=? ORDER BY created DESC LIMIT 100', (uid,))
            return {'id': uid, 'device': dev['id'], 'name': user['name'], 'avatar': user['avatar'],
                    'email': user['email'], 'otp': bool(user['otp']), 'devices': [dict(i) for i in devices]}
        if op == 'profile':
            if not field('name', 40).strip():
                return invalid
            run('UPDATE accounts SET name=?,avatar=? WHERE id=?', (field('name', 40), field('avatar', 8), uid))
        elif op == 'setup' and not user['otp']:
            key = pyotp.random_base32()
            run('UPDATE accounts SET pending=? WHERE id=?', (key, uid))
            return {'qr': qr(pyotp.TOTP(key).provisioning_uri(user['email'], issuer_name='Luma')), 'key': key}
        elif op == 'enable':
            if not user['pending'] or not pyotp.TOTP(user['pending']).verify(field('otp')):
                return denied
            run("UPDATE accounts SET otp=pending,pending='',used=? WHERE id=?", (now//30, uid))
        elif op == 'approve':
            if not run('UPDATE pairing SET uid=? WHERE code=? AND expires>? AND uid IS NULL',
                       (uid, field('code'), now)).rowcount:
                return invalid
        elif op == 'revoke':
            if not run('UPDATE devices SET expires=0 WHERE id=? AND uid=?', (field('id'), uid)).rowcount:
                return invalid
        elif op == 'sync' and field('kind') in ('bookmarks', 'library', 'settings'):
            if 'value' in data:
                run('INSERT OR REPLACE INTO sync VALUES(?,?,?)', (uid, field('kind'), json.dumps(data['value'])))
            row = run('SELECT data FROM sync WHERE uid=? AND kind=?', (uid, field('kind'))).fetchone()
            return {'value': json.loads(row[0]) if row else None}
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
            if field('product') not in ('browser','store'):
                return invalid
            if not run("SELECT id FROM devices WHERE uid=? AND id=? AND expires>? AND name LIKE '% · store'",
                       (uid, field('id'), now)).fetchone():
                return invalid
            run('INSERT INTO inbox VALUES(?,?,?,?)', (secrets.token_hex(10), field('id'), 'install:'+field('product'), now+604800))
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
