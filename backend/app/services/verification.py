"""Deterministic evidence extraction and shared validation. No AI or network calls."""
import hashlib
import re
import unicodedata
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_PARTS = 100

class HTMLText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.parts = []

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'head'):
            self.hidden += 1

    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'head'):
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)

def normalize(value):
    return ' '.join(re.findall(r'\w+', unicodedata.normalize('NFKC', value or '').casefold()))

def contains(text, phrase):
    phrase = normalize(phrase)
    return bool(phrase and (' ' + phrase + ' ') in (' ' + text + ' '))

def parse_eml(filename, raw):
    if not filename.lower().endswith('.eml') or not raw or len(raw) > MAX_FILE_SIZE:
        raise ValueError('Invalid .eml file or size')
    try:
        msg = BytesParser(policy=policy.default).parsebytes(raw)
        if any(len(msg.get_all(h, [])) != 1 for h in ('From', 'To', 'Subject', 'Date')):
            raise ValueError('Missing or repeated required header')
        if len(msg['From'].addresses) != 1 or not msg['From'].addresses[0].domain:
            raise ValueError('Invalid sender')
        date = msg['Date'].datetime
        if date is None or date.tzinfo is None:
            raise ValueError('Invalid email date')
        recipients = [a.addr_spec.lower() for h in ('To', 'Cc') for field in msg.get_all(h, []) for a in field.addresses if a.domain]
        if not recipients:
            raise ValueError('Missing recipients')
        bodies, attachments = [], []
        def visit(part, depth=0):
            nonlocal count
            count += 1
            if depth > 20 or count > MAX_PARTS or part.defects or any(getattr(v, 'defects', ()) for v in part.values()):
                raise ValueError('Malformed or complex MIME structure')
            if part.get_content_disposition() == 'attachment' or part.get_filename() or part.get_content_maintype() == 'message':
                attachments.append({'filename': part.get_filename(), 'content_type': part.get_content_type()})
                return
            if part.is_multipart():
                for child in part.iter_parts():
                    visit(child, depth+1)
            elif part.get_content_type() in ('text/plain', 'text/html'):
                body = part.get_content()
                if part.get_content_type() == 'text/html':
                    parser = HTMLText()
                    parser.feed(body)
                    body = ' '.join(parser.parts)
                bodies.append(body)
        count = 0
        visit(msg)
        if not bodies:
            raise ValueError('Missing message body')
        return {'sender_email': msg['From'].addresses[0].addr_spec.lower(),
                'sender_name': msg['From'].addresses[0].display_name,
                'recipients': recipients, 'subject': str(msg['Subject']),
                'date': date.isoformat(), 'message_id': str(msg.get('Message-ID', '')),
                'body_text': '\n'.join(bodies), 'attachments': attachments,
                'sha256': hashlib.sha256(raw).hexdigest()}
    except (ValueError, TypeError, AttributeError, LookupError, UnicodeError, RecursionError, IndexError) as exc:
        raise ValueError('Malformed or unsupported email') from exc

def extract_evidence(parsed, config):
    text = normalize(parsed['subject'] + ' ' + parsed['body_text'])
    categories = (
        ('registration_cancelled', ['registration cancelled', 'registration canceled', *config.get('failure_phrases', [])]),
        ('registration_incomplete', ['complete your registration', 'registration incomplete']),
        ('unknown', ['not successful', 'not confirmed', 'not registered', 'not accepted', 'not yet confirmed']),
        ('application_submitted', ['application submitted']),
        ('application_received', ['application received', *config.get('application_phrases', [])]),
        ('shortlisted', ['shortlisted']),
        ('accepted', ['team has been accepted']),
        ('registration_confirmed', config.get('success_phrases', [])),
    )
    status = next((kind for kind, phrases in categories if any(contains(text, p) for p in phrases)), 'unknown')
    return {**parsed, 'registration_status': status,
            'event_match': any(contains(text, p) for p in config.get('event_aliases', []))}

def validate_evidence(evidence, *, student_emails, config, duplicate=False,
                      team_required=False, team_match=False, trusted_authenticity=False):
    """Only trusted server-side callers may supply team/authenticity decisions."""
    checks = {
        'student_match': bool(set(evidence['recipients']) & {x.lower() for x in student_emails if x}),
        'event_match': bool(evidence['event_match']),
        'sender_match': evidence['sender_email'] in {x.lower() for x in config.get('expected_senders', [])},
        'registration_status': evidence['registration_status'] == 'registration_confirmed',
        'team_match': not team_required or team_match,
        'authenticity': trusted_authenticity is True,
        'duplicate_free': not duplicate,
    }
    passed = all(checks.values())
    return {'checks': checks, 'overall_result': 'passed' if passed else 'inconclusive',
            'public_status': 'verified' if passed else 'pending',
            'reasons': [key for key, value in checks.items() if not value]}
