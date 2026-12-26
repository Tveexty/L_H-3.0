import tempfile
from unittest import TestCase
from unittest.mock import patch
import pyotp
import app


class Account(TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        app.app.config.update(TESTING=True, DATABASE=d.name+'/users.sqlite')
        self.client = app.app.test_client()
        self.token = ''
        self.login = dict(email='owner@example.org', password='passphrase123')
        with patch.object(app, 'mail') as mail:
            self.post('register', **self.login)
            self.post('verify', code='bad', status=401, **self.login)
            self.token = self.post('verify', code=mail.call_args.args[1], **self.login)['token']

    def post(self, op, status=200, **values):
        result = self.client.post('/v1/'+op, json=values, headers={'Authorization':'Bearer '+self.token})
        self.assertEqual(result.status_code, status, result.data)
        return result.json

    def test_pair_sync_revoke(self):
        pairing = self.post('pair', device='TV')
        self.post('approve', code=pairing['code'])
        tv = self.post('poll', secret=pairing['secret'])
        self.post('poll', secret=pairing['secret'], status=401)
        self.post('send', id=tv['device'], url='file:///wrong', status=400)
        self.post('send', id=tv['device'], url='https://example.org')
        self.post('sync', kind='bookmarks', value=['a'])
        owner, self.token = self.token, tv['token']
        self.assertEqual(self.post('sync', kind='bookmarks')['value'], ['a'])
        self.assertEqual(self.post('inbox')['items'][0]['url'], 'https://example.org')
        self.token = owner
        self.post('revoke', id=tv['device'])
        self.token = tv['token']
        self.post('me', status=401)

    def test_remote_and_install_request(self):
        tv = self.post('login', device='tv · browser', **self.login)
        store = self.post('login', device='android · store', **self.login)
        self.post('remote', command='down', id=tv['device'])
        self.post('remote', command='invalid', id=tv['device'], status=400)
        self.post('install', product='browser', id=store['device'])
        self.token = tv['token']
        self.assertEqual(self.post('control')['command'], 'down')
        self.assertEqual(self.post('control')['command'], '')
        self.token = store['token']
        self.assertEqual(self.post('inbox')['items'][0]['url'], 'install:browser')

    def test_second_factor(self):
        key = self.post('setup')['key']
        self.post('enable', otp=pyotp.TOTP(key).now())
        self.post('login', status=401, **self.login)

    def test_recovery(self):
        with patch.object(app, 'mail') as mail:
            self.post('recover', email=self.login['email'])
            self.post('reset', email=self.login['email'], password='changed12345', code=mail.call_args.args[1])
        self.post('me', status=401)
        self.post('login', status=401, **self.login)

    def cloud(self, action, **kwargs):
        return self.post('cloud', action=action, **kwargs)

    def upload(self, folder, body, previous='', name='пример.txt'):
        import base64
        import hashlib
        r = self.cloud('begin', folder=folder, name=name, base=previous,
                       size=len(body), hash=hashlib.sha256(body).hexdigest())
        block = r['block']
        for pos in range(0, len(body), block):
            part = base64.b64encode(body[pos:pos + block]).decode()
            self.cloud('chunk', pos=pos, rev=r['rev'], data=part)
        return self.cloud('commit', rev=r['rev'])

    def test_versions_quota_links_and_trash(self):
        folder = self.cloud('mkdir', name='Фото')['id']
        data = b'01' * 100000
        first = self.upload(folder, data)
        args = dict(folder=folder, file=first['file'], base=first['head'])
        path = self.cloud('link', ttl=900, **args)['path']
        result = self.client.get(path)
        self.assertEqual(result.data, data)
        self.assertTrue(result.headers['Content-Disposition'].startswith('attachment'))
        with patch.object(app.cloud.time, 'time', return_value=9999999999):
            self.assertEqual(self.client.get(path).status_code, 404)
        self.cloud('unlink', **args)
        self.assertEqual(self.client.get(path).status_code, 404)
        second = self.upload(folder, b'2', first['head'])
        self.cloud('delete', status=409, **args)
        self.assertEqual(len(self.cloud('history', **args)['versions']), 2)
        args['base'] = second['head']
        self.cloud('revert', rev=first['head'], **args)
        args['base'] = first['head']
        self.cloud('prune', **args)
        self.assertEqual(self.cloud('list')['used'], len(data))
        with patch.object(app.cloud, 'QUOTA', len(data)):
            self.cloud('begin', folder=folder, name='b', hash='0'*64, size=1, status=413)
        path = self.cloud('link', ttl=3600, **args)['path']
        self.cloud('delete', **args)
        self.assertEqual(self.client.get(path).status_code, 404)
        self.cloud('restore', **args)
        self.assertFalse(self.cloud('files', folder=folder)['files'][0]['deleted'])
        self.cloud('delete', **args)
        self.cloud('purge', **args)
        self.cloud('rmdir', folder=folder)
        self.assertEqual(self.cloud('list')['used'], 0)

    def test_sharing_and_incomplete_content(self):
        folder = self.cloud('mkdir', name='Тест')['id']
        r = self.cloud('begin', folder=folder, name='photo.png', size=3, hash='0'*64)
        self.cloud('chunk', rev=r['rev'], pos=1, data='YWJj', status=409)
        self.cloud('chunk', rev=r['rev'], pos=0, data='YWJj')
        self.cloud('commit', rev=r['rev'], status=409)
        self.assertFalse(self.cloud('files', folder=folder)['files'])
        self.cloud('abort', rev=r['rev'])
        f = self.upload(folder, b'abc')
        args = dict(folder=folder, file=f['file'], rev=f['head'], pos=0)
        friend = dict(email='friend@example.org', password='password123')
        with patch.object(app, 'mail') as mail:
            self.post('register', **friend)
            guest = self.post('verify', code=mail.call_args.args[1], **friend)['token']
        owner, self.token = self.token, guest
        self.cloud('read', status=404, **args)
        self.token = owner
        self.cloud('share', folder=folder, email=friend['email'])
        self.token = guest
        self.assertEqual(self.cloud('read', **args)['data'], 'YWJj')
        self.cloud('history', status=404, **args)
        self.cloud('delete', status=404, base=f['head'], **args)
        self.token = owner
        self.cloud('unshare', folder=folder, email=friend['email'])
        self.token = guest
        self.cloud('read', status=404, **args)

    def test_sync_conflict_and_vault(self):
        import base64
        self.post('sync', kind='vault', value={'password':'plain'}, status=400)
        v = dict(v=1, **{k:base64.b64encode(b'x'*n).decode()
                         for k,n in [('salt',16),('iv',12),('cipher',48)]})
        for kind in ('browser', 'desktop', 'vault'):
            value = v if kind == 'vault' else {'version': 1}
            res = self.post('sync', kind=kind, value=value, base='')
            self.assertEqual(self.post('sync', kind=kind)['value'], value)
            self.post('sync', kind=kind, value=value, base='', status=409)
            self.post('sync', kind=kind, value=value, base=res['revision'])

    def test_two_device_queue_and_photo(self):
        phone, tv = [self.post('login', device=d+' · store', **self.login) for d in ('android','tv')]
        for _ in range(2):
            self.post('install', product='browser', targets=[phone['device'],tv['device']])
        q = self.post('queue')['items']
        self.assertEqual(len(q), 2)
        self.post('cancel', id=next(i['id'] for i in q if i['device']==tv['device']))
        img = 'data:image/png;base64,iVBORw0KGgo='
        self.post('profile', name='Profile', avatar_image=img)
        self.token = tv['token']
        self.assertEqual(self.post('me')['avatar_image'], img)
        self.assertFalse(self.post('inbox')['items'])
        self.post('profile', name='Profile', avatar_image='')
        self.token = phone['token']
        self.assertEqual(self.post('me')['avatar_image'], '')
        self.assertEqual(len(self.post('inbox')['items']), 1)

    def test_photo_on_registration(self):
        login = dict(email='new@example.org', password='preview-000012')
        image = 'data:image/png;base64,iVBORw0KGgo='
        with patch.object(app, 'mail') as mail:
            self.post('register', **login)
            code = mail.call_args.args[1]
            self.post('verify', code=code, avatar_image='bad', status=400, **login)
            session = self.post('verify', code=code, avatar_image=image, **login)
        self.assertTrue(session['avatarSaved'])
        self.token = self.post('login', device='tv · store', **login)['token']
        self.assertEqual(self.post('me')['avatar_image'], image)
