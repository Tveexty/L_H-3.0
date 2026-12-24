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
