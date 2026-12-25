import io
import json
import os
import smtplib
import sqlite3
import ssl
import tempfile
from urllib.error import HTTPError
from unittest import TestCase
from unittest.mock import call, patch, ANY

import app


class MailDelivery(TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.database = folder.name + '/test.sqlite'
        self.enterContext(patch.dict(app.app.config, TESTING=True, DATABASE=self.database))
        self.enterContext(patch.dict(
            os.environ, MAIL_TRANSPORT='smtp', SMTP_HOST='smtp.gmail.com', SMTP_PORT='465',
            SMTP_USER='sender@example.org', SMTP_FROM='sender@example.org',
            SMTP_PASSWORD='abcd efgh ijkl mnop'))
        self.implicit = self.enterContext(patch('smtplib.SMTP_SSL'))
        self.submission = self.enterContext(patch('smtplib.SMTP'))
        self.client = app.app.test_client()
        self.email = 'owner@example.org'

    def register(self):
        return self.client.post('/v1/register', json={'email': self.email})

    def stored_codes(self):
        con = sqlite3.connect(self.database)
        try:
            return con.execute('SELECT purpose,code,expires FROM codes').fetchall()
        finally:
            con.close()

    def test_resend_registration_uses_https_and_activates_code(self):
        with patch.dict(os.environ, MAIL_TRANSPORT='resend',
                        MAIL_FROM='Luma ID <id@example.org>', RESEND_API_KEY='test-key'):
            with patch('app.build_opener') as opener, patch('app.secrets.randbelow', return_value=12345678):
                http = opener.return_value.open
                http.return_value.__enter__.return_value.read.return_value = b'{"id":"message-id"}'
                self.assertEqual(self.register().status_code, 200)
                request = http.call_args.args[0]
                self.assertEqual(request.full_url, 'https://api.resend.com/emails')
                self.assertEqual(request.get_header('Authorization'), 'Bearer test-key')
                self.assertIsInstance(opener.call_args.args[0], app.NoMailRedirects)
                payload = json.loads(request.data)
                self.assertEqual(payload['from'], 'Luma ID <id@example.org>')
                self.assertEqual(payload['to'], [self.email])
                self.assertIn('12345678', payload['text'])
        self.implicit.assert_not_called()
        self.submission.assert_not_called()
        result = self.client.post('/v1/verify', json={
            'email': self.email, 'password': 'passphrase123', 'code': '12345678'})
        self.assertEqual(result.status_code, 200)

    def test_resend_denial_does_not_log_response_or_activate_code(self):
        with patch.dict(os.environ, MAIL_TRANSPORT='resend',
                        MAIL_FROM='id@example.org', RESEND_API_KEY='test-key'):
            with patch('app.build_opener') as opener, self.assertLogs(app.app.logger) as logs:
                opener.return_value.open.side_effect = HTTPError(
                    'https://api.resend.com/emails', 403, 'Rejected', {}, io.BytesIO(b'test-key'))
                response = self.register()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json['reason'], 'MAIL_API_AUTH')
        self.assertIn('http=403', str(logs.output))
        self.assertNotIn('test-key', str(logs.output) + response.get_data(as_text=True))
        self.assertEqual(self.stored_codes(), [])
        self.implicit.assert_not_called()

    def test_gmail_app_password_and_recipient(self):
        response = self.register()
        self.assertEqual(response.status_code, 200)
        smtp = self.implicit.return_value
        smtp.login.assert_called_once_with('sender@example.org', 'abcdefghijklmnop')
        self.assertTrue(self.implicit.call_args.kwargs['context'].check_hostname)
        self.assertEqual(smtp.send_message.call_args.kwargs['to_addrs'], [self.email])
        self.submission.assert_not_called()
        self.assertEqual(len(self.stored_codes()), 1)

    def test_blocked_gmail_port_tries_verified_starttls_before_login(self):
        self.implicit.side_effect = TimeoutError()
        with self.assertLogs(app.app.logger, level='WARNING'):
            self.assertEqual(self.register().status_code, 200)
        self.submission.assert_called_once_with('smtp.gmail.com', 587, timeout=ANY)
        smtp = self.submission.return_value
        self.assertEqual(smtp.method_calls[:2], [
            call.starttls(context=ANY), call.login('sender@example.org', 'abcdefghijklmnop')])
        self.assertTrue(smtp.starttls.call_args.kwargs['context'].check_hostname)
        smtp.send_message.assert_called_once()

    def test_custom_starttls_preserves_password_and_refuses_plaintext(self):
        os.environ.update(SMTP_HOST='smtp.example.org', SMTP_PORT='587')
        smtp = self.submission.return_value
        smtp.starttls.side_effect = smtplib.SMTPNotSupportedError('No TLS')
        with self.assertLogs(app.app.logger):
            self.assertEqual(self.register().json['reason'], 'MAIL_TLS')
        smtp.login.assert_not_called()
        smtp.close.assert_called_once()
        self.implicit.assert_not_called()
        smtp.starttls.side_effect = None
        self.assertEqual(self.register().status_code, 200)
        smtp.login.assert_called_once_with('sender@example.org', 'abcd efgh ijkl mnop')

    def test_auth_rejection_redacted_and_previous_code_survives(self):
        with patch('app.secrets.randbelow', return_value=12345678):
            self.assertEqual(self.register().status_code, 200)
        existing = self.stored_codes()
        smtp = self.implicit.return_value
        smtp.login.side_effect = smtplib.SMTPAuthenticationError(
            535, b'abcdefghijklmnop owner@example.org sender@example.org 12345678')
        with self.assertLogs(app.app.logger, level='WARNING') as logs:
            response = self.register()
        self.assertEqual(response.status_code, 503)
        self.assertIn('MAIL_AUTH', response.json['error'])
        for value in ('abcdefghijklmnop', 'owner@example.org', 'sender@example.org', '12345678'):
            self.assertNotIn(value, str(logs.output) + response.get_data(as_text=True))
        self.submission.assert_not_called()
        self.assertEqual(self.stored_codes(), existing)
        result = self.client.post('/v1/verify', json={
            'email': self.email, 'password': 'passphrase123', 'code': '12345678'})
        self.assertEqual(result.status_code, 200)

    def test_delivery_failure_never_activates_code_or_retries_data(self):
        smtp = self.implicit.return_value
        smtp.send_message.side_effect = smtplib.SMTPDataError(554, b'rejected')
        with self.assertLogs(app.app.logger):
            self.assertEqual(self.register().json['reason'], 'MAIL_REJECTED')
        self.assertEqual(self.stored_codes(), [])
        self.submission.assert_not_called()

    def test_configuration_and_connection_failures(self):
        with self.assertLogs(app.app.logger):
            with patch.dict(os.environ, SMTP_PORT='65536'):
                self.assertEqual(self.register().json['reason'], 'MAIL_CONFIG')
            self.implicit.assert_not_called()
            self.implicit.side_effect = ssl.SSLCertVerificationError(1, 'Invalid certificate')
            self.assertEqual(self.register().json['reason'], 'MAIL_TLS')
            self.submission.assert_not_called()
            self.implicit.side_effect = ConnectionRefusedError()
            self.submission.side_effect = TimeoutError()
            self.assertEqual(self.register().json['reason'], 'MAIL_CONNECTION')
        self.assertEqual(self.stored_codes(), [])

    def test_accepted_message_stays_valid_if_quit_disconnects(self):
        self.implicit.return_value.quit.side_effect = smtplib.SMTPServerDisconnected()
        self.assertEqual(self.register().status_code, 200)
        self.assertEqual(len(self.stored_codes()), 1)
        self.implicit.return_value.close.assert_called_once()

    def test_blocked_ports_do_not_bypass_limits(self):
        self.implicit.side_effect = PermissionError()
        self.submission.side_effect = ConnectionRefusedError()
        with self.assertLogs(app.app.logger):
            for _ in range(6):
                self.assertEqual(self.register().json['reason'], 'MAIL_CONNECTION')
        self.assertEqual(self.register().status_code, 429)
        self.assertEqual(self.implicit.call_count, 6)
        self.assertEqual(self.submission.call_count, 6)
        self.assertEqual(self.stored_codes(), [])

    def test_health_does_not_send_or_claim_email_delivery(self):
        response = self.client.get('/health')
        self.assertEqual(response.json, {'ok': True, 'service': 'luma-account'})
        self.implicit.assert_not_called()
        self.submission.assert_not_called()
