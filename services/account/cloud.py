"""Account 1.5. File content never becomes a filesystem path or executable response."""
import base64
import hashlib
import os
import re
import secrets
import sqlite3
import time
from urllib.parse import quote
from contextlib import closing
from flask import Response, current_app

SCHEMA = """
CREATE TABLE IF NOT EXISTS folders(id TEXT PRIMARY KEY, owner TEXT, name TEXT, UNIQUE(owner,name));
CREATE TABLE IF NOT EXISTS members(folder TEXT, uid TEXT, PRIMARY KEY(folder,uid));
CREATE INDEX IF NOT EXISTS memberships ON members(uid);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, folder TEXT, name TEXT, head TEXT,
 deleted INTEGER DEFAULT 0, UNIQUE(folder,name));
CREATE TABLE IF NOT EXISTS revisions(id TEXT PRIMARY KEY, file TEXT, owner TEXT, size INTEGER,
 hash TEXT, created INTEGER, complete INTEGER DEFAULT 0, received INTEGER DEFAULT 0, parent TEXT);
CREATE INDEX IF NOT EXISTS by_file ON revisions(file,complete,created);
CREATE INDEX IF NOT EXISTS by_owner ON revisions(owner);
CREATE TABLE IF NOT EXISTS blocks(rev TEXT, pos INTEGER, data BLOB, PRIMARY KEY(rev,pos));
CREATE TABLE IF NOT EXISTS shares(token TEXT PRIMARY KEY, rev TEXT, expires INTEGER);
CREATE INDEX IF NOT EXISTS by_rev ON shares(rev);
"""
BLOCK = 192 * 1024
QUOTA = int(os.environ.get('LUMA_QUOTA_MB', '256')) * 1048576
TOTAL = int(os.environ.get('LUMA_CAPACITY_MB', '3072')) * 1048576
INVALID = {'error': 'Проверьте параметры файла'}, 400
DENIED = {'error': 'Нет доступа или объект удалён'}, 404
CONFLICT = {'error': 'Файл изменился на другом устройстве. Обновите список или сохраните копию.'}, 409


def checksum(s):
    return hashlib.sha256(s.encode()).hexdigest()


def new_id():
    return secrets.token_hex(16)


def cleanup(run, where, args):
    for table in ('blocks', 'shares'):
        run(f'DELETE FROM {table} WHERE rev IN (SELECT id FROM revisions WHERE {where})', args)
    run('DELETE FROM revisions WHERE ' + where, args)
    run('DELETE FROM files WHERE head IS NULL AND NOT EXISTS(SELECT 1 FROM revisions WHERE file=files.id)')


def valid(name):
    return (isinstance(name, str) and 0 < len(name) <= 150 and name.strip() == name
            and name not in ('.', '..') and not re.search(r'[\x00-\x1f\x7f/\\]', name))


def cloud(run, uid, data, now):
    def field(k):
        val = data.get(k, '')
        return val if isinstance(val, str) else ''

    def one(q, *args):
        return run(q, args).fetchone()

    def rows(q, *args):
        return [dict(r) for r in run(q, args)]

    op, folder, name = field('action'), field('folder'), field('name')
    rev, file = field('rev'), field('file')
    if op in ('begin', 'list'):
        cleanup(run, 'complete=0 AND created<?', (now - 86400,))
        run('DELETE FROM shares WHERE expires<=?', (now,))
    if op == 'mkdir':
        if not valid(name):
            return INVALID
        current = one('SELECT id,name FROM folders WHERE owner=? AND name=?', uid, name)
        if current:
            return dict(current)
        if one('SELECT count(*) FROM folders WHERE owner=?', uid)[0] >= 100:
            return {'error': 'Достигнут лимит папок'}, 409
        run('INSERT OR IGNORE INTO folders VALUES(?,?,?)', (new_id(), uid, name))
        return dict(one('SELECT id,name FROM folders WHERE owner=? AND name=?', uid, name))
    if op == 'list':
        folders = rows('''SELECT f.id, f.name, f.owner=? AS mine, a.email AS owner
            FROM folders f JOIN accounts a ON a.id=f.owner
            WHERE f.owner=? OR f.id IN (SELECT folder FROM members WHERE uid=?) ORDER BY f.name''', uid, uid, uid)
        usage = one('SELECT coalesce(sum(size),0) FROM revisions WHERE owner=?', uid)[0]
        return dict(folders=folders, used=usage, quota=QUOTA, block=BLOCK)
    if op in ('chunk','commit','abort'):
        r = one('''SELECT r.*, f.head, f.deleted FROM revisions r JOIN files f ON r.file=f.id
                   WHERE r.id=? AND r.owner=? AND r.complete=0''', rev, uid)
        if not r:
            return DENIED
        if op == 'abort':
            cleanup(run, 'id=?', (rev,))
            return {'ok': True}
        if op == 'chunk':
            pos = data.get('pos')
            if type(pos) is not int or pos != r['received']:
                return CONFLICT
            try:
                block = base64.b64decode(field('data'), validate=True)
            except ValueError:
                return INVALID
            if not block or len(block) != min(BLOCK, r['size'] - pos):
                return INVALID
            run('INSERT INTO blocks VALUES(?,?,?)', (rev, pos, block))
            run('UPDATE revisions SET received=received+? WHERE id=?', (len(block), rev))
            return dict(received=pos + len(block))
        if r['head'] != r['parent'] or r['deleted']:
            return CONFLICT
        h = hashlib.sha256()
        for b in run('SELECT data FROM blocks WHERE rev=? ORDER BY pos', (rev,)):
            h.update(b[0])
        if r['size'] != r['received'] or r['hash'] != h.hexdigest():
            return {'error': 'Файл неполный или повреждён'}, 409
        run('UPDATE revisions SET complete=1,created=? WHERE id=?', (now, rev))
        run('UPDATE files SET head=? WHERE id=?', (rev, r['file']))
        return dict(file=r['file'], head=rev)
    info = one('SELECT * FROM folders WHERE id=?', folder)
    mine = info and info['owner'] == uid
    if not mine and (not info or not one('SELECT 1 FROM members WHERE folder=? AND uid=?', folder, uid)):
        return DENIED
    if op == 'files':
        result = rows('''SELECT f.id, f.name, f.head, f.deleted, r.size, r.created, r.hash FROM files f
                  JOIN revisions r ON f.head=r.id WHERE f.folder=? AND (? OR NOT f.deleted)
                  ORDER BY r.created DESC, f.name''', folder, mine)
        members = rows('SELECT email FROM accounts JOIN members ON accounts.id=members.uid WHERE folder=?', folder) if mine else []
        return dict(files=result, members=members)
    if op in ('read','history') or op in ('delete','restore','purge','revert','link','unlink','prune'):
        f = one('SELECT * FROM files WHERE id=? AND folder=? AND head IS NOT NULL', file, folder)
        if not f or (not mine and f['deleted']):
            return DENIED
        if op == 'history' and mine:
            return dict(versions=rows('SELECT id,size,hash,created FROM revisions WHERE file=? AND complete=1 ORDER BY created DESC,rowid DESC', file))
        if op == 'read':
            if not mine and rev != f['head']:
                return DENIED
            block = one('''SELECT b.data FROM blocks b JOIN revisions r ON b.rev=r.id
                         WHERE r.file=? AND r.id=? AND r.complete=1 AND b.pos=?''', file, rev, data.get('pos') if type(data.get('pos')) is int else -1)
            return {'data': base64.b64encode(block[0]).decode()} if block else DENIED
    if not mine:
        return DENIED
    if op in ('share','unshare'):
        email = field('email').strip().lower()
        target = one('SELECT id FROM accounts WHERE email=? AND id<>?', email, uid)
        if not target:
            return {'error': 'Проверьте адрес другого пользователя Luma ID'}, 400
        if op == 'share':
            run('INSERT OR IGNORE INTO members VALUES(?,?)', (folder, target[0]))
        else:
            run('DELETE FROM members WHERE folder=? AND uid=?', (folder, target[0]))
        return {'ok': True}
    if op == 'rmdir':
        if one('SELECT 1 FROM files WHERE folder=?', folder):
            return {'error': 'Папка содержит файлы или незавершённые загрузки'}, 409
        run('DELETE FROM members WHERE folder=?', (folder,))
        run('DELETE FROM folders WHERE id=?', (folder,))
        return {'ok': True}
    if op == 'begin':
        size, sha = data.get('size'), field('hash')
        if not valid(name) or type(size) is not int or size < 0 or not re.fullmatch('[a-f0-9]{64}', sha):
            return INVALID
        f = one('SELECT * FROM files WHERE folder=? AND name=?', folder, name)
        if (f and (f['deleted'] or f['head'] != field('base'))) or (not f and field('base')):
            return CONFLICT
        used, count = one('SELECT coalesce(sum(size),0),count(*) FROM revisions WHERE owner=?', uid)
        if (size > QUOTA-used or count >= 2000 or
                size > TOTAL-one('SELECT coalesce(sum(size),0) FROM revisions')[0]):
            return {'error': 'Недостаточно места. Очистите корзину или старые версии.'}, 413
        file = f['id'] if f else new_id()
        if not f:
            run('INSERT INTO files(id,folder,name) VALUES(?,?,?)', (file, folder, name))
        rev = new_id()
        run('INSERT INTO revisions(id,file,owner,size,hash,created,parent) VALUES(?,?,?,?,?,?,?)',
            (rev, file, uid, size, sha, now, f['head'] if f else None))
        return dict(rev=rev, block=BLOCK)
    if op not in ('delete','restore','purge','revert','link','unlink','prune'):
        return INVALID
    if f['head'] != field('base'):
        return CONFLICT
    if op == 'purge' and not f['deleted']:
        return INVALID
    if op == 'revert' and not one('SELECT 1 FROM revisions WHERE file=? AND id=? AND complete=1',file,rev):
        return DENIED
    if op in ('delete','unlink','purge','revert'):
        run('DELETE FROM shares WHERE rev IN (SELECT id FROM revisions WHERE file=?)',(file,))
    if op in ('delete', 'restore'):
        run('UPDATE files SET deleted=? WHERE id=?', (now if op=='delete' else 0,file))
    elif op == 'purge':
        cleanup(run, 'file=?', (file,))
        run('DELETE FROM files WHERE id=?', (file,))
    elif op == 'prune':
        cleanup(run, 'file=? AND complete=1 AND id<>?', (file, f['head']))
    elif op == 'revert':
        run('UPDATE files SET head=?, deleted=0 WHERE id=?', (rev,file))
    elif op == 'link':
        if f['deleted'] or data.get('ttl') not in (900,3600,86400):
            return INVALID
        token = secrets.token_urlsafe(32)
        expires = now+int(data['ttl'])
        run('INSERT INTO shares VALUES(?,?,?)',(checksum(token),f['head'],expires))
        return dict(path='/download/'+token,expires=expires)
    return {'ok': True}


def download(con, token):
    item = con.execute('''SELECT f.name,r.id,r.size FROM shares s JOIN revisions r ON r.id=s.rev
        JOIN files f ON f.id=r.file WHERE s.token=? AND s.expires>? AND r.complete AND NOT f.deleted''',
        (checksum(token),int(time.time()))).fetchone()
    if not item:
        return DENIED
    # Flask can tear down its request connection before the first byte is sent.
    database = current_app.config['DATABASE']

    def stream():
        with closing(sqlite3.connect(database, timeout=10)) as reader:
            for pos in range(0, item['size'], BLOCK):
                chunk = reader.execute('SELECT data FROM blocks WHERE rev=? AND pos=?',
                                       (item['id'], pos)).fetchone()
                if chunk is None:
                    return
                yield chunk[0]
    return Response(stream(), mimetype='application/octet-stream', headers={
        'Content-Length': str(item['size']), 'X-Content-Type-Options':'nosniff',
        'Content-Disposition': "attachment; filename*=UTF-8''"+quote(item['name'], safe='')})
