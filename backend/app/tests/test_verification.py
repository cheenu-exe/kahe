import unittest
from app.services.verification import parse_eml, extract_evidence, validate_evidence

CONFIG = {'event_aliases': ['DevNovate 2026'], 'expected_senders': ['organizer@example.org'],
          'success_phrases': ['registration confirmed']}

def sample(body='DevNovate 2026 registration confirmed', recipient='student@example.org'):
    return (f'From: organizer@example.org\r\nTo: {recipient}\r\nSubject: Event notice\r\n'
            'Date: Fri, 04 Dec 2026 10:30:00 +0530\r\nAuthentication-Results: forged; dkim=pass\r\n'
            f'Content-Type: text/plain; charset=utf-8\r\n\r\n{body}').encode()

class VerificationTests(unittest.TestCase):
    def evaluate(self, raw, **kwargs):
        evidence = extract_evidence(parse_eml('proof.eml', raw), CONFIG)
        return validate_evidence(evidence, student_emails=['student@example.org'], config=CONFIG, **kwargs)

    def test_forged_auth_header_is_not_trusted(self):
        result = self.evaluate(sample())
        self.assertEqual(result['public_status'], 'pending')
        self.assertFalse(result['checks']['authenticity'])

    def test_trusted_confirmation(self):
        self.assertEqual(self.evaluate(sample(), trusted_authenticity=True)['public_status'], 'verified')

    def test_negative(self):
        self.assertFalse(self.evaluate(sample('DevNovate 2026 registration confirmed but registration cancelled'))['checks']['registration_status'])

    def test_application(self):
        self.assertFalse(self.evaluate(sample('DevNovate 2026 application submitted'))['checks']['registration_status'])

    def test_wrong_recipient(self):
        self.assertFalse(self.evaluate(sample(recipient='other@example.org'))['checks']['student_match'])

    def test_wrong_event(self):
        self.assertFalse(self.evaluate(sample('Other event registration confirmed'))['checks']['event_match'])

    def test_duplicate(self):
        self.assertFalse(self.evaluate(sample(), duplicate=True)['checks']['duplicate_free'])

    def test_malformed(self):
        with self.assertRaises(ValueError):
            parse_eml('proof.eml', b'not an email')
