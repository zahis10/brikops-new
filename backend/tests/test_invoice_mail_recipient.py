"""#650-j - the customer's mails of an organization find their address (contractor_ops/invoicing.py).

The invoice mail (send_invoice_email), the cancellation mail and the reactivation mail go to one address,
found in one place: _resolve_org_billing_recipient. The order: the organization's billing email, its
manager, a user that holds the organization with the role owner or admin, and last its owner
(owner_user_id). An address that is not usable (not an address, or on a made-up or reserved domain) counts
as no address. morning is given no address, so one mail goes out for a payment. A document that is created
now for an invoice that exists already is mailed too. A mail that cannot go out never stops the invoice.

No network, no database, no mail and no call to morning: the database is a stand-in that keeps documents in
memory and records every call; inside invoicing the name smtplib is replaced by a stand-in that records
what would be sent; the modules config, contractor_ops.email_templates and
contractor_ops.green_invoice_service are replaced by stand-ins for the length of a test.

Run:  cd backend && python3 -m pytest tests/test_invoice_mail_recipient.py -q
"""
import asyncio
import copy
import email
import inspect
import logging
import sys
import types

import pytest

from contractor_ops import invoicing

ORG = 'org-1'
OWNER = 'dana@firm.co.il'
USER_FIELDS = {'_id': 0, 'email': 1, 'name': 1}
ORG_FIELDS = {'_id': 0, 'name': 1, 'manager_id': 1, 'owner_user_id': 1, 'billing_email': 1,
              'billing_contact_name': 1, 'billing.billing_email': 1}
ROLE_FILTER = {'org_id': ORG, 'role': {'$in': ['owner', 'admin']}}
LINK = 'https://files.invalid/doc-1.pdf'
PAYMENT = {'method': 'card', 'reference': 'tx-1', 'card_last4': '4242', 'amount': 1.0}
NO_ADDRESS = '[INVOICE-EMAIL] No owner email found for org=org-1'
HEBREW_NAME = '\u05d3\u05e0\u05d4 \u05dc\u05d5\u05d9'

run = asyncio.run


# ---------------------------------------------------------------- the stand-ins

def _matches(doc, flt):
    for key, want in flt.items():
        have = doc.get(key)
        if isinstance(want, dict):
            assert list(want) == ['$in'], want
            if have not in want['$in']:
                return False
        elif have != want:
            return False
    return True


def _projected(doc, projection):
    """What MongoDB returns for an inclusion projection (the only kind invoicing uses on these reads)."""
    doc = copy.deepcopy(doc)
    if projection is None:
        return doc
    keys = [key for key, value in projection.items() if key != '_id' and value]
    assert not any(a != b and b.startswith(a + '.') for a in keys for b in keys), projection  # a path collision
    if not projection.get('_id', 1):
        doc.pop('_id', None)
    if not keys:
        return doc
    out = {'_id': doc['_id']} if '_id' in doc else {}
    for key in keys:
        head, _, tail = key.partition('.')
        if not tail:
            if head in doc:
                out[head] = doc[head]
        elif isinstance(doc.get(head), dict):
            out.setdefault(head, {})
            if tail in doc[head]:
                out[head][tail] = doc[head][tail]
        elif isinstance(doc.get(head), list):
            out[head] = [{tail: item[tail]} if tail in item else {} for item in doc[head] if isinstance(item, dict)]
    return out


class _Cursor:
    def __init__(self, collection, flt, projection):
        self.collection, self.flt, self.projection, self.order = collection, flt, projection, None

    def sort(self, key, direction):
        assert self.order is None
        self.order = (key, direction)
        return self

    async def to_list(self, length):
        self.collection.db.calls.append(
            ('find', self.collection.name, self.flt, self.projection, self.order, length))
        if self.collection.fail:
            raise RuntimeError('the database is down')
        docs = [doc for doc in self.collection.docs if _matches(doc, self.flt)]
        if self.order:
            docs.sort(key=lambda doc: doc[self.order[0]], reverse=self.order[1] < 0)
        return [_projected(doc, self.projection) for doc in docs[:length]]


class _Collection:
    def __init__(self, db, name):
        self.db, self.name, self.docs, self.fail = db, name, [], False

    async def find_one(self, flt, projection=None):
        self.db.calls.append(('find_one', self.name, flt, projection))
        if self.fail:
            raise RuntimeError('the database is down')
        for doc in self.docs:
            if _matches(doc, flt):
                return _projected(doc, projection)
        return None

    def find(self, flt, projection=None):
        return _Cursor(self, flt, projection)

    async def update_one(self, flt, update):
        self.db.calls.append(('update_one', self.name, flt, update))
        assert list(update) == ['$set'], update
        for doc in self.docs:
            if _matches(doc, flt):
                for key, value in update['$set'].items():
                    head, _, tail = key.partition('.')
                    if tail:
                        doc.setdefault(head, {})[tail] = value
                    else:
                        doc[head] = value
                return

    async def insert_one(self, doc):
        self.db.calls.append(('insert_one', self.name))
        self.docs.append(doc)
        doc.setdefault('_id', 1000 + len(self.docs))

    async def insert_many(self, docs):
        self.db.calls.append(('insert_many', self.name))
        self.docs.extend(docs)


class _Db:
    def __init__(self):
        self.calls = []

    def __getattr__(self, name):
        collection = _Collection(self, name)
        setattr(self, name, collection)
        return collection

    def reads(self, collection):
        return [call for call in self.calls if call[1] == collection and call[0] in ('find_one', 'find')]


class _Session:
    def __init__(self, box, host, port, timeout):
        self.box, self.where, self.steps = box, (host, port, timeout), []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.steps.append('closed')
        return False

    def ehlo(self):
        self.steps.append('ehlo')

    def starttls(self):
        self.steps.append('starttls')

    def login(self, user, password):
        self.steps.append(('login', user, password))

    def sendmail(self, sender, to, text):
        if self.box.fail_at == 'sendmail':
            raise OSError('the mail was refused')
        self.steps.append('sendmail')
        self.box.sent.append((sender, to, text))


class _Smtplib:
    """Stands where invoicing holds smtplib: records what would be sent and opens no connection."""

    def __init__(self):
        self.sessions, self.sent, self.fail_at = [], [], None

    def SMTP(self, host, port, timeout=None):
        if self.fail_at == 'connect':
            raise OSError('no connection')
        session = _Session(self, host, port, timeout)
        self.sessions.append(session)
        return session


class _Morning:
    """Stands where contractor_ops.green_invoice_service is imported: records the two calls of the document step."""

    def __init__(self):
        self.clients, self.documents, self.fail, self.answer = [], [], None, {'id': 'doc-1', 'url': {'he': LINK}}

    async def create_or_get_client(self, name, email_address, tax_id=''):
        self.clients.append((name, email_address, tax_id))
        return 'client-1'

    async def create_document(self, **kwargs):
        self.documents.append(kwargs)
        if self.fail:
            raise self.fail
        return dict(self.answer)


@pytest.fixture(autouse=True)
def world(monkeypatch, caplog):
    """Every test starts with an empty database, a mail box that records, made-up settings and no morning."""
    box, morning = _Smtplib(), _Morning()
    config = types.ModuleType('config')
    config.SMTP_HOST, config.SMTP_PORT = 'smtp.invalid', 587
    config.SMTP_USER, config.SMTP_PASS = 'user-of-the-tests', 'pass-of-the-tests'
    config.GI_BASE_URL = 'https://morning.invalid/api/v1'
    templates = types.ModuleType('contractor_ops.email_templates')
    templates.wrap_email = lambda html, kind: html
    service = types.ModuleType('contractor_ops.green_invoice_service')
    service.create_or_get_client = morning.create_or_get_client
    service.create_document = morning.create_document
    monkeypatch.setitem(sys.modules, 'config', config)
    monkeypatch.setitem(sys.modules, 'contractor_ops.email_templates', templates)
    monkeypatch.setitem(sys.modules, 'contractor_ops.green_invoice_service', service)
    monkeypatch.setattr(invoicing, 'smtplib', box)
    monkeypatch.setattr(invoicing, '_db', _Db())
    caplog.set_level(logging.INFO, logger='contractor_ops.invoicing')
    return types.SimpleNamespace(box=box, morning=morning, config=config, log=caplog)


def _fill(org=None, users=()):
    """Puts one organization and its users into the stand-in database of this test and returns the database."""
    db = invoicing.get_db()
    if org is not None:
        db.organizations.docs.append(dict({'_id': 1, 'id': ORG, 'name': 'Firm Ltd'}, **org))
    for n, user in enumerate(users, 1):
        db.users.docs.append(dict({'_id': n}, **user))
    return db


def _owner_org(address=OWNER, name='Dana Levi'):
    """The shape of a production organization today: an owner id and nothing else to go by."""
    user = {'id': 'u-o', 'name': name}
    if address is not None:
        user['email'] = address
    return _fill({'owner_user_id': 'u-o'}, [user])


def _mail(text):
    """The headers and the two bodies of a mail as the stand-in received it."""
    message = email.message_from_string(text)
    bodies = [part.get_payload(decode=True).decode('utf-8') for part in message.walk() if not part.is_multipart()]
    return message, bodies


def _invoice(**fields):
    return dict({'id': 'inv-1', 'org_id': ORG, 'period_ym': '2026-12', 'total_amount': 1.0,
                 'gi_download_url': LINK}, **fields)


# ---------------------------------------------------------------- 1. what a usable address is

@pytest.mark.parametrize('address', [
    'dana@firm.co.il', 'a@b.co', 'Dana.Levi@Gmail.com', "o'brien@firm.co.il", 'x+tag@sub.domain.org',
    'a_b%c@d-e.io', '1@2.33', 'office@brikops.com', 'u@mytest.com', 'u@test.com.au', 'u@contest.com',
    'u@mail.test.com', 'u@testbrikops.com', 'u@test.brikops.com.co', 'u@example.co', 'u@example.com.au',
    'u@test.org', 'u@contractor-ops.co', 'u@privaterelay.appleid.com', 'u@firm.latest', 'u@invalid.co',
    'u@localhost.co.il', 'x' * 242 + '@firm.co.il', 'x' * 243 + '@firm.co.il',
])
def test_a_usable_address_is_returned_as_it_is(address):
    assert len(address) <= 254
    assert invoicing._usable_mail_address(address) == address


@pytest.mark.parametrize('given', [' dana@firm.co.il', 'dana@firm.co.il ', '  dana@firm.co.il  ',
                                   'dana@firm.co.il\n', '\tdana@firm.co.il', '\r\n dana@firm.co.il \r\n'])
def test_the_spaces_around_an_address_are_dropped(given):
    assert invoicing._usable_mail_address(given) == 'dana@firm.co.il'


class _NotAText:
    """A value that is not a text and reads as an address when it is turned into one."""

    def __str__(self):
        return 'dana@firm.co.il'

    def __repr__(self):
        return '_NotAText()'


@pytest.mark.parametrize('value', [
    None, 0, 5, 1.5, True, False, [], ['dana@firm.co.il'], {}, {'email': 'dana@firm.co.il'},
    ('dana@firm.co.il',), b'dana@firm.co.il', _NotAText(),
], ids=repr)
def test_a_value_that_is_not_a_text_is_no_address(value):
    assert invoicing._usable_mail_address(value) == ''


@pytest.mark.parametrize('text', [
    '', ' ', '\n', 'dana', 'dana@', '@firm.co.il', 'dana@firm', 'dana@@firm.co.il', 'dana@firm@co.il',
    'da na@firm.co.il', 'dana@fi rm.co.il', 'dana@firm.co.il, other@firm.co.il', 'dana@firm.co.il;other@firm.co.il',
    'dana@firm.co.il\nBcc: other@firm.co.il', 'dana@firm.co.il\r\nSubject: x', 'dana\n@firm.co.il',
    'Dana <dana@firm.co.il>', '<dana@firm.co.il>', '"dana"@firm.co.il', 'dana@firm..co.il', 'dana@.firm.co.il',
    'dana@firm.co.il.', 'dana@firm.c_o', 'dana@firm,co.il', 'dana(at)firm.co.il', 'mailto:dana@firm.co.il',
    '\u05d3\u05e0\u05d4@firm.co.il', 'dana@\u05d7\u05d1\u05e8\u05d4.co.il', 'dana@firm.co.il\u200f',
    'x' * 244 + '@firm.co.il', 'x' * 400 + '@firm.co.il',
], ids=ascii)
def test_a_text_that_is_not_one_address_is_no_address(text):
    assert invoicing._usable_mail_address(text) == ''


@pytest.mark.parametrize('address', [
    'pm@test.brikops.com', 'PM@TEST.BRIKOPS.COM', 'x@test.com', 'x@Test.Com', 'x@contractor-ops.com',
    'x@CONTRACTOR-OPS.com', 'x@example.com', 'x@example.net', 'x@example.org', 'x@EXAMPLE.ORG', ' x@example.com ',
    'x@anything.test', 'x@a.b.test', 'x@firm.example', 'x@host.invalid', 'x@my.localhost', 'x@A.TEST',
    'x@firm.Invalid',
])
def test_an_address_of_a_made_up_or_reserved_domain_is_no_address(address):
    assert invoicing._usable_mail_address(address) == ''


def test_the_domains_that_are_not_mailed_and_the_two_limits():
    assert invoicing._MAIL_DOMAINS_NOT_MAILED == (
        'test.brikops.com', 'test.com', 'contractor-ops.com', 'example.com', 'example.net', 'example.org')
    assert invoicing._MAIL_DOMAIN_ENDINGS_NOT_MAILED == ('.test', '.example', '.invalid', '.localhost')
    assert invoicing._MAIL_ADDRESS_MAX_LENGTH == 254
    assert invoicing._OWNER_USERS_READ == 10


@pytest.mark.parametrize('user, expected', [
    ({'email': OWNER, 'name': 'Dana Levi'}, (OWNER, 'Dana Levi')),
    ({'email': ' ' + OWNER + ' ', 'name': ' Dana '}, (OWNER, ' Dana ')),
    ({'email': OWNER, 'name': HEBREW_NAME}, (OWNER, HEBREW_NAME)),
    ({'email': OWNER, 'name': ''}, (OWNER, '')),
    ({'email': OWNER}, (OWNER, '')),
    ({'email': OWNER, 'name': None}, (OWNER, '')),
    ({'email': OWNER, 'name': 7}, (OWNER, '')),
    ({'email': OWNER, 'name': ['Dana']}, (OWNER, '')),
    ({'name': 'Dana Levi'}, None),
    ({'email': None, 'name': 'Dana Levi'}, None),
    ({'email': '', 'name': 'Dana Levi'}, None),
    ({'email': 'dana', 'name': 'Dana Levi'}, None),
    ({'email': 'pm@test.brikops.com', 'name': 'Dana Levi'}, None),
    ({'email': [OWNER], 'name': 'Dana Levi'}, None),
    ({}, None),
    (None, None),
    (OWNER, None),
    ([{'email': OWNER}], None),
    (5, None),
], ids=ascii)
def test_the_recipient_a_user_document_gives(user, expected):
    assert invoicing._recipient_of(user) == expected


# ---------------------------------------------------------------- 2. the one lookup and its order

MANAGER = {'id': 'u-m', 'email': 'manager@firm.co.il', 'name': 'Manager'}
ROLE_USER = {'id': 'u-r', 'org_id': ORG, 'role': 'admin', 'email': 'admin@firm.co.il', 'name': 'Admin'}
OWNER_USER = {'id': 'u-o', 'email': OWNER, 'name': 'Dana Levi'}
OTHER_ORG_USER = {'id': 'u-x', 'org_id': 'org-2', 'role': 'owner', 'email': 'other@firm.co.il', 'name': 'Other'}
PLAIN_MEMBER = {'id': 'u-p', 'org_id': ORG, 'role': 'project_manager', 'email': 'pm@firm.co.il', 'name': 'Pm'}
ALL_IDS = {'manager_id': 'u-m', 'owner_user_id': 'u-o'}
EVERYONE = [OTHER_ORG_USER, PLAIN_MEMBER, MANAGER, ROLE_USER, OWNER_USER]


def _without_address(user, address=None):
    out = dict(user)
    out.pop('email')
    if address is not None:
        out['email'] = address
    return out


ORDER = [
    ('the billing email comes first',
     dict(ALL_IDS, billing_email='billing@firm.co.il', billing_contact_name='Bookkeeper',
          billing={'billing_email': 'nested@firm.co.il'}), EVERYONE, ('billing@firm.co.il', 'Bookkeeper')),
    ('the spaces around the billing email and around the contact name are dropped',
     dict(ALL_IDS, billing_email=' billing@firm.co.il ', billing_contact_name='  Book Keeper \n'), EVERYONE,
     ('billing@firm.co.il', 'Book Keeper')),
    ('a billing email without a contact name greets nobody by name',
     dict(ALL_IDS, billing_email='billing@firm.co.il'), EVERYONE, ('billing@firm.co.il', '')),
    ('a contact name that is not a text is no name',
     dict(ALL_IDS, billing_email='billing@firm.co.il', billing_contact_name=5), EVERYONE,
     ('billing@firm.co.il', '')),
    ('the billing email of the billing object comes second',
     dict(ALL_IDS, billing_contact_name='Bookkeeper', billing={'billing_email': 'nested@firm.co.il'}), EVERYONE,
     ('nested@firm.co.il', 'Bookkeeper')),
    ('an empty billing email goes on to the one of the billing object',
     dict(ALL_IDS, billing_email='', billing={'billing_email': 'nested@firm.co.il', 'gi_client_id': 'c-1'}),
     EVERYONE, ('nested@firm.co.il', '')),
    ('a billing email that is no address goes on to the one of the billing object',
     dict(ALL_IDS, billing_email='call me', billing={'billing_email': 'nested@firm.co.il'}), EVERYONE,
     ('nested@firm.co.il', '')),
    ('a billing email of a made-up domain goes on to the one of the billing object',
     dict(ALL_IDS, billing_email='x@test.com', billing={'billing_email': 'nested@firm.co.il'}), EVERYONE,
     ('nested@firm.co.il', '')),
    ('two billing emails that are not usable go on to the manager',
     dict(ALL_IDS, billing_email='x@example.com', billing_contact_name='Bookkeeper',
          billing={'billing_email': 'nobody'}), EVERYONE, ('manager@firm.co.il', 'Manager')),
    ('a billing object without an email goes on to the manager',
     dict(ALL_IDS, billing={'gi_client_id': 'c-1'}), EVERYONE, ('manager@firm.co.il', 'Manager')),
    ('a billing field that is no object goes on to the manager',
     dict(ALL_IDS, billing='x'), EVERYONE, ('manager@firm.co.il', 'Manager')),
    ('a billing field that is a list goes on to the manager',
     dict(ALL_IDS, billing=[{'billing_email': 'list@firm.co.il'}]), EVERYONE, ('manager@firm.co.il', 'Manager')),
    ('the manager comes before the user with the role and before the owner',
     ALL_IDS, EVERYONE, ('manager@firm.co.il', 'Manager')),
    ('a manager without an address goes on to the user with the role',
     ALL_IDS, [_without_address(MANAGER), ROLE_USER, OWNER_USER], ('admin@firm.co.il', 'Admin')),
    ('a manager with an address of a made-up domain goes on to the user with the role',
     ALL_IDS, [_without_address(MANAGER, 'm@test.brikops.com'), ROLE_USER, OWNER_USER], ('admin@firm.co.il', 'Admin')),
    ('a manager id that finds no user goes on to the user with the role',
     ALL_IDS, [ROLE_USER, OWNER_USER], ('admin@firm.co.il', 'Admin')),
    ('the user with the role comes before the owner',
     {'owner_user_id': 'u-o'}, [OWNER_USER, ROLE_USER], ('admin@firm.co.il', 'Admin')),
    ('a user with the role owner counts as a user with the role admin does',
     {'owner_user_id': 'u-o'}, [OWNER_USER, dict(ROLE_USER, role='owner')], ('admin@firm.co.il', 'Admin')),
    ('a user of another role, or of another organization, is not the user with the role',
     {'owner_user_id': 'u-o'}, [OTHER_ORG_USER, PLAIN_MEMBER, OWNER_USER], (OWNER, 'Dana Levi')),
    ('a user with the role and no address goes on to the owner',
     ALL_IDS, [_without_address(MANAGER), _without_address(ROLE_USER), OWNER_USER], (OWNER, 'Dana Levi')),
    ('a user with the role and an address that is no address goes on to the owner',
     {'owner_user_id': 'u-o'}, [_without_address(ROLE_USER, 'x@example.org'), OWNER_USER], (OWNER, 'Dana Levi')),
    ('the owner, when nothing else is there: an organization as production holds it today',
     {'owner_user_id': 'u-o'}, [OWNER_USER], (OWNER, 'Dana Levi')),
    ('the owner is found among users that hold no organization',
     {'owner_user_id': 'u-o'}, [MANAGER, dict(PLAIN_MEMBER, org_id=None), OWNER_USER], (OWNER, 'Dana Levi')),
    ('an owner without a name is greeted without one',
     {'owner_user_id': 'u-o'}, [{'id': 'u-o', 'email': OWNER}], (OWNER, '')),
    ('an owner whose name is not a text is greeted without one',
     {'owner_user_id': 'u-o'}, [{'id': 'u-o', 'email': OWNER, 'name': None}], (OWNER, '')),
    ('the spaces around the address of the owner are dropped',
     {'owner_user_id': 'u-o'}, [{'id': 'u-o', 'email': ' ' + OWNER + '\n', 'name': 'Dana Levi'}], (OWNER, 'Dana Levi')),
    ('an owner without an address: nobody',
     {'owner_user_id': 'u-o'}, [_without_address(OWNER_USER)], (None, None)),
    ('an owner whose address is an empty text: nobody',
     {'owner_user_id': 'u-o'}, [_without_address(OWNER_USER, '')], (None, None)),
    ('an owner with an address of a test domain: nobody',
     {'owner_user_id': 'u-o'}, [_without_address(OWNER_USER, 'owner@test.brikops.com')], (None, None)),
    ('an owner with an address of test.com: nobody',
     {'owner_user_id': 'u-o'}, [_without_address(OWNER_USER, 'owner@test.com')], (None, None)),
    ('an owner of a demo organization (contractor-ops.com): nobody',
     {'owner_user_id': 'u-o'}, [_without_address(OWNER_USER, 'pm@contractor-ops.com')], (None, None)),
    ('an owner id that finds no user: nobody',
     {'owner_user_id': 'u-o'}, [MANAGER, PLAIN_MEMBER], (None, None)),
    ('an organization without an owner id, a manager or a user with the role: nobody',
     {}, [MANAGER, PLAIN_MEMBER, OWNER_USER], (None, None)),
    ('an empty owner id is no owner id',
     {'owner_user_id': '', 'manager_id': ''}, [{'id': '', 'email': OWNER, 'name': 'Nobody'}], (None, None)),
    ('an owner id and a manager id that are None are no ids',
     {'owner_user_id': None, 'manager_id': None}, [{'id': None, 'email': OWNER, 'name': 'Nobody'}], (None, None)),
]


@pytest.mark.parametrize('org, users, expected', [case[1:] for case in ORDER], ids=[case[0] for case in ORDER])
def test_the_order_of_the_lookup(org, users, expected):
    db = _fill(org, users)
    found_org, address, name = run(invoicing._resolve_org_billing_recipient(ORG))
    assert (address, name) == expected
    assert found_org == _projected(db.organizations.docs[0], ORG_FIELDS)
    assert found_org['name'] == 'Firm Ltd'


def test_an_organization_that_is_not_there():
    db = _fill({'owner_user_id': 'u-o'}, [OWNER_USER])
    assert run(invoicing._resolve_org_billing_recipient('org-9')) == (None, None, None)
    assert db.calls == [('find_one', 'organizations', {'id': 'org-9'}, ORG_FIELDS)]


def test_the_lookup_gives_three_values_as_the_two_other_mails_expect():
    _fill({'owner_user_id': 'u-o'}, [OWNER_USER])
    result = run(invoicing._resolve_org_billing_recipient(ORG))
    assert isinstance(result, tuple) and len(result) == 3
    assert list(inspect.signature(invoicing._resolve_org_billing_recipient).parameters) == ['org_id']
    assert inspect.iscoroutinefunction(invoicing._resolve_org_billing_recipient)


def test_the_organization_is_read_once_with_its_needed_fields_and_never_its_whole_billing_object():
    db = _fill(dict(ALL_IDS, billing={'billing_email': '', 'gi_client_id': 'c-1', 'card_token': 'never-read'}),
               EVERYONE)
    found_org, _, _ = run(invoicing._resolve_org_billing_recipient(ORG))
    reads = db.reads('organizations')
    assert reads == [('find_one', 'organizations', {'id': ORG}, ORG_FIELDS)]
    assert 'billing' not in reads[0][3]
    assert found_org['billing'] == {'billing_email': ''}


def test_a_usable_billing_email_reads_no_user():
    db = _fill(dict(ALL_IDS, billing_email='billing@firm.co.il'), EVERYONE)
    run(invoicing._resolve_org_billing_recipient(ORG))
    assert db.calls == [('find_one', 'organizations', {'id': ORG}, ORG_FIELDS)]


def test_a_usable_nested_billing_email_reads_no_user():
    db = _fill(dict(ALL_IDS, billing={'billing_email': 'nested@firm.co.il'}), EVERYONE)
    run(invoicing._resolve_org_billing_recipient(ORG))
    assert db.calls == [('find_one', 'organizations', {'id': ORG}, ORG_FIELDS)]


def test_a_manager_with_an_address_ends_the_lookup():
    db = _fill(ALL_IDS, EVERYONE)
    run(invoicing._resolve_org_billing_recipient(ORG))
    assert db.calls[1:] == [('find_one', 'users', {'id': 'u-m'}, USER_FIELDS)]


def test_a_user_with_the_role_ends_the_lookup():
    db = _fill({'owner_user_id': 'u-o'}, EVERYONE)
    run(invoicing._resolve_org_billing_recipient(ORG))
    assert db.calls[1:] == [('find_one', 'users', ROLE_FILTER, USER_FIELDS)]


def test_the_reads_that_lead_to_the_owner_and_their_order():
    db = _fill(ALL_IDS, [_without_address(MANAGER), _without_address(ROLE_USER), OWNER_USER])
    run(invoicing._resolve_org_billing_recipient(ORG))
    assert db.calls == [
        ('find_one', 'organizations', {'id': ORG}, ORG_FIELDS),
        ('find_one', 'users', {'id': 'u-m'}, USER_FIELDS),
        ('find_one', 'users', ROLE_FILTER, USER_FIELDS),
        ('find', 'users', {'id': 'u-o'}, USER_FIELDS, ('_id', 1), 10),
    ]


def test_an_organization_of_today_reads_the_role_and_then_the_owner():
    db = _fill({'owner_user_id': 'u-o'}, [OWNER_USER])
    run(invoicing._resolve_org_billing_recipient(ORG))
    assert db.calls[1:] == [
        ('find_one', 'users', ROLE_FILTER, USER_FIELDS),
        ('find', 'users', {'id': 'u-o'}, USER_FIELDS, ('_id', 1), 10),
    ]


def test_without_an_owner_id_no_owner_is_read():
    db = _fill({'manager_id': 'u-m'}, [_without_address(MANAGER)])
    assert run(invoicing._resolve_org_billing_recipient(ORG))[1:] == (None, None)
    assert db.calls[1:] == [
        ('find_one', 'users', {'id': 'u-m'}, USER_FIELDS),
        ('find_one', 'users', ROLE_FILTER, USER_FIELDS),
    ]


def _same_id(*users):
    """Users that share the owner id; each is (its _id, its address or None, its name), in the order they are kept."""
    out = []
    for _id, address, name in users:
        user = {'_id': _id, 'id': 'u-o', 'name': name}
        if address is not None:
            user['email'] = address
        out.append(user)
    return out


SEVERAL = [
    ('the older of two has no address: the newer one',
     _same_id((1, None, 'Old'), (2, 'new@firm.co.il', 'New')), ('new@firm.co.il', 'New')),
    ('the same two, kept in the other order',
     _same_id((2, 'new@firm.co.il', 'New'), (1, None, 'Old')), ('new@firm.co.il', 'New')),
    ('both have an address: the older by _id',
     _same_id((1, 'old@firm.co.il', 'Old'), (2, 'new@firm.co.il', 'New')), ('old@firm.co.il', 'Old')),
    ('both have an address and the newer is kept first: still the older by _id',
     _same_id((7, 'new@firm.co.il', 'New'), (3, 'old@firm.co.il', 'Old')), ('old@firm.co.il', 'Old')),
    ('the older has an address of a made-up domain: the newer one',
     _same_id((1, 'old@test.com', 'Old'), (2, 'new@firm.co.il', 'New')), ('new@firm.co.il', 'New')),
    ('the older has an address that is no address: the newer one',
     _same_id((1, 'old', 'Old'), (2, 'new@firm.co.il', 'New')), ('new@firm.co.il', 'New')),
    ('the newer has an address of a made-up domain: the older one',
     _same_id((2, 'new@test.com', 'New'), (1, 'old@firm.co.il', 'Old')), ('old@firm.co.il', 'Old')),
    ('three, and only the middle one by _id is usable',
     _same_id((9, None, 'Last'), (5, 'mid@firm.co.il', 'Mid'), (2, 'x@example.com', 'First')),
     ('mid@firm.co.il', 'Mid')),
    ('the organization of production with two users for its owner id: no address and test.com',
     _same_id((1, None, 'First'), (2, 'second@test.com', 'Second')), (None, None)),
    ('none of three is usable: nobody',
     _same_id((1, None, 'A'), (2, '', 'B'), (3, 'c@host.invalid', 'C')), (None, None)),
    ('the tenth by _id is still read',
     _same_id(*[(n, None, 'N') for n in range(1, 10)] + [(10, 'tenth@firm.co.il', 'Tenth')]),
     ('tenth@firm.co.il', 'Tenth')),
    ('the eleventh by _id is not read',
     _same_id(*[(11, 'eleventh@firm.co.il', 'Eleventh')] + [(n, None, 'N') for n in range(1, 11)]), (None, None)),
]


@pytest.mark.parametrize('users, expected', [case[1:] for case in SEVERAL], ids=[case[0] for case in SEVERAL])
def test_several_users_for_one_owner_id(users, expected):
    db = invoicing.get_db()
    db.organizations.docs.append({'_id': 1, 'id': ORG, 'name': 'Firm Ltd', 'owner_user_id': 'u-o'})
    db.users.docs.extend(users)
    for _ in range(3):
        assert run(invoicing._resolve_org_billing_recipient(ORG))[1:] == expected


# ---------------------------------------------------------------- 3. the invoice mail

def test_the_invoice_mail_goes_to_the_owner(world):
    _owner_org()
    run(invoicing.send_invoice_email(ORG, _invoice()))
    assert [(sender, to) for sender, to, _ in world.box.sent] == [('invoice@brikops.com', OWNER)]
    message, bodies = _mail(world.box.sent[0][2])
    assert message['To'] == OWNER
    assert message['From'] == 'BrikOps <invoice@brikops.com>'
    assert len(bodies) == 2 and all(LINK in body and 'Dana Levi' in body for body in bodies)
    assert '[INVOICE-EMAIL] Sent to dana@firm.co.il for org=org-1 period=2026-12' in world.log.messages


def test_the_invoice_mail_is_one_session_with_the_settings_of_the_server(world):
    _owner_org()
    run(invoicing.send_invoice_email(ORG, _invoice()))
    assert len(world.box.sessions) == 1
    session = world.box.sessions[0]
    assert session.where == ('smtp.invalid', 587, 10)
    assert session.steps == ['ehlo', 'starttls', 'ehlo', ('login', 'user-of-the-tests', 'pass-of-the-tests'),
                             'sendmail', 'closed']


def test_the_invoice_mail_greets_a_hebrew_name(world):
    _owner_org(name=HEBREW_NAME)
    run(invoicing.send_invoice_email(ORG, _invoice()))
    _, bodies = _mail(world.box.sent[0][2])
    assert all(HEBREW_NAME in body for body in bodies)


def test_the_invoice_mail_goes_to_the_billing_email_when_there_is_one(world):
    db = _fill({'owner_user_id': 'u-o', 'billing_email': 'billing@firm.co.il', 'billing_contact_name': 'Bookkeeper'},
               [OWNER_USER])
    run(invoicing.send_invoice_email(ORG, _invoice()))
    assert [to for _, to, _ in world.box.sent] == ['billing@firm.co.il']
    message, bodies = _mail(world.box.sent[0][2])
    assert message['To'] == 'billing@firm.co.il'
    assert all('Bookkeeper' in body and 'Dana Levi' not in body for body in bodies)
    assert db.reads('users') == []


@pytest.mark.parametrize('org, users, to', [(case[1], case[2], case[3][0]) for case in ORDER if case[3][0]],
                         ids=[case[0] for case in ORDER if case[3][0]])
def test_the_invoice_mail_goes_where_the_lookup_says(world, org, users, to):
    _fill(org, users)
    run(invoicing.send_invoice_email(ORG, _invoice()))
    assert [(sender, sent_to) for sender, sent_to, _ in world.box.sent] == [('invoice@brikops.com', to)]
    assert _mail(world.box.sent[0][2])[0]['To'] == to


@pytest.mark.parametrize('org, users', [case[1:3] for case in ORDER if not case[3][0]],
                         ids=[case[0] for case in ORDER if not case[3][0]])
def test_without_a_usable_address_no_invoice_mail_goes_out_and_the_log_says_so(world, org, users):
    _fill(org, users)
    assert run(invoicing.send_invoice_email(ORG, _invoice())) is None
    assert world.box.sessions == [] and world.box.sent == []
    assert NO_ADDRESS in world.log.messages


def test_an_invoice_mail_for_an_organization_that_is_not_there(world):
    db = _owner_org()
    assert run(invoicing.send_invoice_email('org-9', _invoice())) is None
    assert world.box.sessions == []
    assert '[INVOICE-EMAIL] Org not found org=org-9' in world.log.messages
    assert NO_ADDRESS not in world.log.messages
    assert db.calls == [('find_one', 'organizations', {'id': 'org-9'}, ORG_FIELDS)]


def test_the_invoice_mail_reads_the_organization_through_the_lookup_alone(world):
    db = _owner_org()
    run(invoicing.send_invoice_email(ORG, _invoice()))
    assert db.calls == [
        ('find_one', 'organizations', {'id': ORG}, ORG_FIELDS),
        ('find_one', 'users', ROLE_FILTER, USER_FIELDS),
        ('find', 'users', {'id': 'u-o'}, USER_FIELDS, ('_id', 1), 10),
        ('find_one', 'subscriptions', {'org_id': ORG}, {'_id': 0, 'plan_id': 1}),
    ]


@pytest.mark.parametrize('user, password', [('', 'pass'), ('user', ''), ('', ''), (None, None)])
def test_without_the_mail_settings_nothing_is_read_and_nothing_is_sent(world, user, password):
    db = _owner_org()
    world.config.SMTP_USER, world.config.SMTP_PASS = user, password
    assert run(invoicing.send_invoice_email(ORG, _invoice())) is None
    assert db.calls == [] and world.box.sessions == []


@pytest.mark.parametrize('invoice', [_invoice(gi_download_url=''), _invoice(gi_download_url=None),
                                     {'id': 'inv-1', 'period_ym': '2026-12', 'total_amount': 1.0}], ids=ascii)
def test_an_invoice_without_a_link_is_not_mailed_and_nobody_is_looked_up(world, invoice):
    db = _owner_org()
    assert run(invoicing.send_invoice_email(ORG, invoice)) is None
    assert db.calls == [] and world.box.sessions == []


@pytest.mark.parametrize('fail_at', ['connect', 'sendmail'])
def test_a_mail_server_that_fails_is_logged_and_raises_nothing(world, fail_at):
    _owner_org()
    world.box.fail_at = fail_at
    assert run(invoicing.send_invoice_email(ORG, _invoice())) is None
    assert world.box.sent == []
    assert any(line.startswith('[INVOICE-EMAIL] SMTP failed for org=org-1: ') for line in world.log.messages)
    assert not any(line.startswith('[INVOICE-EMAIL] Sent to') for line in world.log.messages)


# ---------------------------------------------------------------- 4. the cancellation and the reactivation mail

SUB = {'plan_id': 'standard', 'paid_until': '2027-01-31T00:00:00+00:00', 'expires_at': '2027-01-31T00:00:00+00:00'}
ACTOR = {'id': 'u-a', 'name': 'Actor', 'email': 'actor@firm.co.il'}


def _cancel():
    return invoicing.send_cancellation_email_user(ORG, SUB, ACTOR, 'too expensive')


def _reactivate():
    return invoicing.send_reactivation_email_user(ORG, SUB, ACTOR)


@pytest.mark.parametrize('send', [_cancel, _reactivate], ids=['cancellation', 'reactivation'])
def test_the_two_other_mails_go_to_the_owner_and_not_to_the_user_who_pressed(world, send):
    _owner_org()
    run(send())
    assert [(sender, to) for sender, to, _ in world.box.sent] == [('invoice@brikops.com', OWNER)]
    message, bodies = _mail(world.box.sent[0][2])
    assert message['To'] == OWNER
    assert all('Dana Levi' in body and 'Actor' not in body for body in bodies)


@pytest.mark.parametrize('send', [_cancel, _reactivate], ids=['cancellation', 'reactivation'])
@pytest.mark.parametrize('org, users, to', [(case[1], case[2], case[3][0]) for case in ORDER if case[3][0]],
                         ids=[case[0] for case in ORDER if case[3][0]])
def test_the_two_other_mails_go_where_the_lookup_says(world, send, org, users, to):
    _fill(org, users)
    run(send())
    assert [sent_to for _, sent_to, _ in world.box.sent] == [to]


@pytest.mark.parametrize('send, line', [
    (_cancel, '[CANCEL-EMAIL-USER] No recipient found for org=org-1'),
    (_reactivate, '[REACTIVATE-EMAIL-USER] No recipient found for org=org-1'),
], ids=['cancellation', 'reactivation'])
@pytest.mark.parametrize('org, users', [case[1:3] for case in ORDER if not case[3][0]],
                         ids=[case[0] for case in ORDER if not case[3][0]])
def test_without_a_usable_address_the_two_other_mails_do_not_go_out(world, send, line, org, users):
    _fill(org, users)
    assert run(send()) is None
    assert world.box.sessions == []
    assert line in world.log.messages


@pytest.mark.parametrize('org, users', [case[1:3] for case in ORDER], ids=[case[0] for case in ORDER])
def test_the_three_mails_of_an_organization_go_to_the_same_address(world, org, users):
    _fill(org, users)
    run(invoicing.send_invoice_email(ORG, _invoice()))
    run(_cancel())
    run(_reactivate())
    sent_to = [to for _, to, _ in world.box.sent]
    assert len(sent_to) in (0, 3) and len(set(sent_to)) <= 1
    assert sent_to == [run(invoicing._resolve_org_billing_recipient(ORG))[1]] * len(sent_to)


# ---------------------------------------------------------------- 5. morning is given no address

def _document(db, **kwargs):
    return invoicing._try_create_gi_document(db, ORG, 'inv-1', 1.0, '2026-12', **kwargs)


RICH_ORG = dict(ALL_IDS, tax_id='514000000', billing_email='billing@firm.co.il',
                billing={'billing_email': 'nested@firm.co.il'})


def test_morning_gets_the_name_and_the_tax_id_and_no_address(world):
    db = _fill(RICH_ORG, EVERYONE)
    db.invoices.docs.append({'_id': 1, 'id': 'inv-1', 'org_id': ORG, 'period_ym': '2026-12'})
    assert run(_document(db, payment=PAYMENT)) == 'doc-1'
    assert world.morning.clients == [('Firm Ltd', '', '514000000')]
    assert len(world.morning.documents) == 1
    assert world.morning.documents[0]['client_email'] == ''
    assert world.morning.documents[0]['client_id'] == 'client-1'
    assert world.morning.documents[0]['client_name'] == 'Firm Ltd'


def test_the_document_step_reads_no_user(world):
    db = _fill(RICH_ORG, EVERYONE)
    run(_document(db, payment=PAYMENT))
    assert db.reads('users') == []
    assert db.reads('organizations') == [
        ('find_one', 'organizations', {'id': ORG}, {'_id': 0, 'name': 1, 'billing': 1, 'tax_id': 1})]


def test_a_client_that_morning_knows_already_gets_a_document_without_an_address(world):
    db = _fill(dict(RICH_ORG, billing={'billing_email': 'nested@firm.co.il', 'gi_client_id': 'client-7'}), EVERYONE)
    assert run(_document(db, payment=PAYMENT)) == 'doc-1'
    assert world.morning.clients == []
    assert world.morning.documents[0]['client_email'] == ''
    assert world.morning.documents[0]['client_id'] == 'client-7'


def test_the_document_step_keeps_the_id_and_the_link_as_today(world):
    db = _fill(RICH_ORG, EVERYONE)
    db.invoices.docs.append({'_id': 1, 'id': 'inv-1', 'org_id': ORG, 'period_ym': '2026-12'})
    run(_document(db, payment=PAYMENT))
    assert db.invoices.docs[0]['gi_document_id'] == 'doc-1'
    assert db.invoices.docs[0]['gi_download_url'] == LINK
    assert db.organizations.docs[0]['billing']['gi_client_id'] == 'client-1'
    assert world.box.sessions == []


# ---------------------------------------------------------------- 6. an invoice that exists already

def _existing(db, **fields):
    db.invoices.docs.append(dict({'_id': 1, 'id': 'inv-1', 'org_id': ORG, 'period_ym': '2026-12',
                                  'status': 'paid', 'total_amount': 1.0}, **fields))


def _pay(**kwargs):
    return invoicing.generate_invoice(ORG, '2026-12', 'payplus_webhook', payment=PAYMENT,
                                      paid_until='2027-01-07T00:00:00+00:00', **kwargs)


def test_a_document_created_now_for_an_invoice_that_exists_is_mailed(world):
    db = _owner_org()
    _existing(db)
    result = run(_pay())
    assert result['id'] == 'inv-1' and result['gi_document_id'] == 'doc-1' and result['gi_download_url'] == LINK
    assert result['line_items'] == []
    assert [(sender, to) for sender, to, _ in world.box.sent] == [('invoice@brikops.com', OWNER)]
    _, bodies = _mail(world.box.sent[0][2])
    assert all(LINK in body for body in bodies)
    assert world.morning.clients == [('Firm Ltd', '', '')]
    assert '[INVOICE-EMAIL] Sent to dana@firm.co.il for org=org-1 period=2026-12' in world.log.messages


def test_the_link_of_the_mail_is_read_back_from_the_invoice_after_the_document_step(world):
    db = _owner_org()
    _existing(db)
    run(_pay())
    reads = db.reads('invoices')
    assert reads == [
        ('find_one', 'invoices', {'org_id': ORG, 'period_ym': '2026-12'}, {'_id': 0}),
        ('find_one', 'invoices', {'id': 'inv-1'}, {'_id': 0, 'gi_download_url': 1}),
    ]
    order = [call[:2] for call in db.calls]
    assert order.index(('update_one', 'invoices')) < len(order) - 1 - order[::-1].index(('find_one', 'invoices'))


def test_a_second_payment_of_the_month_makes_no_second_document_and_no_second_mail(world):
    db = _owner_org()
    _existing(db)
    run(_pay())
    again = run(_pay())
    assert again['gi_document_id'] == 'doc-1'
    assert len(world.morning.documents) == 1 and len(world.box.sent) == 1


def test_an_invoice_that_has_its_document_already_is_not_mailed(world):
    db = _owner_org()
    _existing(db, gi_document_id='doc-0', gi_download_url=LINK)
    result = run(_pay())
    assert result['gi_document_id'] == 'doc-0'
    assert world.morning.documents == [] and world.box.sessions == []
    assert db.reads('organizations') == [] and db.reads('users') == []


@pytest.mark.parametrize('answer', [None, ''], ids=ascii)
def test_no_document_now_means_no_mail(world, monkeypatch, answer):
    db = _owner_org()
    _existing(db)

    async def no_document(*args, **kwargs):
        return answer

    monkeypatch.setattr(invoicing, '_try_create_gi_document', no_document)
    result = run(_pay())
    assert 'gi_document_id' not in result and 'gi_download_url' not in result
    assert world.box.sessions == []
    assert len(db.reads('invoices')) == 1 and db.reads('organizations') == []


def test_a_document_step_that_fails_is_logged_as_today_and_nothing_is_mailed(world):
    db = _owner_org()
    _existing(db)
    world.morning.fail = RuntimeError('morning said no')
    result = run(_pay())
    assert result['id'] == 'inv-1' and 'gi_document_id' not in result
    assert world.box.sessions == []
    assert '[INVOICING:GI] Backfill FAILED for existing invoice inv-1: morning said no' in world.log.messages
    assert not any(line.startswith('[INVOICE-EMAIL]') for line in world.log.messages)


def test_a_document_without_a_link_in_the_database_is_not_mailed(world, monkeypatch):
    db = _owner_org()
    _existing(db)

    async def document_without_a_link(*args, **kwargs):
        return 'doc-1'

    monkeypatch.setattr(invoicing, '_try_create_gi_document', document_without_a_link)
    result = run(_pay())
    assert result['gi_document_id'] == 'doc-1' and 'gi_download_url' not in result
    assert world.box.sessions == []
    assert '[INVOICE-EMAIL] No GI URL \u2014 skipping email for org=org-1' in world.log.messages


@pytest.mark.parametrize('org, users', [case[1:3] for case in ORDER if not case[3][0]],
                         ids=[case[0] for case in ORDER if not case[3][0]])
def test_an_organization_without_an_address_gets_its_document_and_no_mail(world, org, users):
    db = _fill(org, users)
    _existing(db)
    result = run(_pay())
    assert result['gi_document_id'] == 'doc-1' and result['gi_download_url'] == LINK
    assert db.invoices.docs[0]['gi_document_id'] == 'doc-1'
    assert world.box.sessions == []
    assert NO_ADDRESS in world.log.messages


def test_a_mail_step_that_raises_does_not_stop_the_invoice(world, monkeypatch):
    db = _owner_org()
    _existing(db)

    async def boom(org_id, invoice):
        raise RuntimeError('boom')

    monkeypatch.setattr(invoicing, 'send_invoice_email', boom)
    result = run(_pay())
    assert result['id'] == 'inv-1' and result['gi_document_id'] == 'doc-1'
    assert '[INVOICE-EMAIL] Failed for org=org-1: boom' in world.log.messages
    assert not any('Backfill FAILED' in line for line in world.log.messages)


def test_a_lookup_that_raises_does_not_stop_the_invoice(world):
    db = _owner_org()
    _existing(db)
    db.users.fail = True
    result = run(_pay())
    assert result['id'] == 'inv-1' and result['gi_document_id'] == 'doc-1'
    assert world.box.sessions == []
    assert '[INVOICE-EMAIL] Failed for org=org-1: the database is down' in world.log.messages
    assert not any('Backfill FAILED' in line for line in world.log.messages)


@pytest.mark.parametrize('fail_at', ['connect', 'sendmail'])
def test_a_mail_server_that_fails_does_not_stop_the_invoice(world, fail_at):
    db = _owner_org()
    _existing(db)
    world.box.fail_at = fail_at
    result = run(_pay())
    assert result['gi_document_id'] == 'doc-1' and db.invoices.docs[0]['gi_document_id'] == 'doc-1'
    assert world.box.sent == []
    assert any(line.startswith('[INVOICE-EMAIL] SMTP failed for org=org-1: ') for line in world.log.messages)


def test_a_cancelled_invoice_of_the_month_still_raises_and_nothing_is_mailed(world):
    db = _owner_org()
    _existing(db, status='void')
    with pytest.raises(ValueError):
        run(_pay())
    assert world.morning.documents == [] and world.box.sessions == []


# ---------------------------------------------------------------- 7. a new invoice

@pytest.fixture
def preview(monkeypatch):
    async def build(org_id, period_ym):
        return {'org_id': org_id, 'period_ym': period_ym, 'total_amount': 0, 'currency': 'ILS',
                'due_at': '2027-01-07T00:00:00+00:00', 'line_items': []}

    monkeypatch.setattr(invoicing, 'build_invoice_preview', build)


def test_a_new_invoice_ends_with_one_mail_to_the_owner_and_no_address_for_morning(world, preview):
    db = _owner_org()
    result = run(_pay(override_amount=1.0))
    assert result['gi_document_id'] == 'doc-1' and result['gi_download_url'] == LINK
    assert [(sender, to) for sender, to, _ in world.box.sent] == [('invoice@brikops.com', OWNER)]
    _, bodies = _mail(world.box.sent[0][2])
    assert all(LINK in body and 'Dana Levi' in body for body in bodies)
    assert world.morning.clients == [('Firm Ltd', '', '')]
    assert world.morning.documents[0]['client_email'] == ''
    assert len(db.invoices.docs) == 1 and db.invoices.docs[0]['gi_document_id'] == 'doc-1'


def test_a_new_invoice_and_then_a_second_payment_of_the_month_one_mail_in_all(world, preview):
    _owner_org()
    first = run(_pay(override_amount=1.0))
    second = run(_pay(override_amount=1.0))
    assert second['id'] == first['id']
    assert len(world.morning.documents) == 1 and len(world.box.sent) == 1


def test_a_new_invoice_whose_document_step_failed_is_mailed_by_the_next_payment_that_creates_it(world, preview):
    db = _owner_org()
    world.morning.fail = RuntimeError('morning said no')
    first = run(_pay(override_amount=1.0))
    assert 'gi_document_id' not in first and world.box.sent == []
    world.morning.fail = None
    second = run(_pay(override_amount=1.0))
    assert second['id'] == first['id'] and second['gi_document_id'] == 'doc-1'
    assert [to for _, to, _ in world.box.sent] == [OWNER]
    assert db.invoices.docs[0]['gi_download_url'] == LINK


@pytest.mark.parametrize('org, users', [case[1:3] for case in ORDER if not case[3][0]],
                         ids=[case[0] for case in ORDER if not case[3][0]])
def test_a_new_invoice_of_an_organization_without_an_address_is_created_and_not_mailed(world, preview, org, users):
    db = _fill(org, users)
    result = run(_pay(override_amount=1.0))
    assert result['status'] == 'issued' and result['gi_document_id'] == 'doc-1'
    assert len(db.invoices.docs) == 1
    assert world.box.sessions == []
    assert NO_ADDRESS in world.log.messages


@pytest.mark.parametrize('fail_at', ['connect', 'sendmail'])
def test_a_new_invoice_is_created_when_the_mail_server_fails(world, preview, fail_at):
    db = _owner_org()
    world.box.fail_at = fail_at
    result = run(_pay(override_amount=1.0))
    assert result['gi_document_id'] == 'doc-1' and len(db.invoices.docs) == 1
    assert world.box.sent == []


def test_a_new_invoice_is_created_when_the_lookup_raises(world, preview):
    db = _owner_org()
    db.users.fail = True
    result = run(_pay(override_amount=1.0))
    assert result['gi_document_id'] == 'doc-1' and len(db.invoices.docs) == 1
    assert '[INVOICE-EMAIL] Failed for org=org-1: the database is down' in world.log.messages


# ---------------------------------------------------------------- 8. what stays as it is

def test_the_functions_keep_their_parameters():
    params = lambda function: list(inspect.signature(function).parameters)
    assert params(invoicing.send_invoice_email) == ['org_id', 'invoice']
    assert params(invoicing.send_cancellation_email_user) == ['org_id', 'sub', 'user', 'reason']
    assert params(invoicing.send_reactivation_email_user) == ['org_id', 'sub', 'user']
    assert params(invoicing._try_create_gi_document) == [
        'db', 'org_id', 'invoice_id', 'amount', 'period_ym', 'paid_until', 'payment']
    assert params(invoicing.generate_invoice) == [
        'org_id', 'period_ym', 'created_by', 'payment', 'paid_until', 'override_amount']


def test_the_mail_to_zahi_about_a_cancellation_does_not_use_the_lookup(world):
    db = _owner_org(address=None)
    run(invoicing.send_cancellation_email_zahi(ORG, SUB, ACTOR, 'too expensive'))
    assert len(world.box.sent) == 1 and world.box.sent[0][1] != OWNER
    assert db.reads('users') == []
    assert db.reads('organizations') == [('find_one', 'organizations', {'id': ORG}, {'_id': 0, 'name': 1})]


def test_the_stand_ins_are_in_place_so_no_test_reaches_a_mail_server_a_database_or_morning(world):
    assert invoicing.smtplib is world.box
    assert isinstance(invoicing.get_db(), _Db) and invoicing.get_db().calls == []
    assert sys.modules['config'] is world.config
    assert sys.modules['contractor_ops.green_invoice_service'].create_document == world.morning.create_document
