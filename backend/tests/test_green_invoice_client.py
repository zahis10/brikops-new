"""#650-i - the client in morning (Green Invoice) that a document is issued to: the server looks for an existing
client before it creates one (by email when there is one, then by the exact name), and when morning still refuses
the create with 400 / 1010 it uses the client the refusal names only after reading that client back from morning.

Nothing here opens a network connection or a database, and no server is started: inside
contractor_ops/green_invoice_service.py the name httpx is replaced by a stand-in that records what the server
would send and answers what the test tells it to. Every test starts with a stand-in that expects no call, and
with a token already kept, so every recorded call is an API call.
Run: cd backend && python3 -m pytest tests/test_green_invoice_client.py -q
"""
import asyncio
import copy
import inspect
import logging
import time

import httpx
import pytest

from contractor_ops import green_invoice_service as gi
from contractor_ops.green_invoice_service import GreenInvoiceError

BASE = 'https://api.greeninvoice.co.il/api/v1'
SEARCH_URL = BASE + '/clients/search'
CLIENTS_URL = BASE + '/clients'
KEY = 'key-id-123'
SECRET = 'very-secret-value-456'
TOKEN = 'tok-kept-value-789'
# The name of the test organization, in Hebrew. Written with escapes so that this file stays ASCII.
NAME = '\u05d0\u05e8\u05d2\u05d5\u05df \u05d1\u05d3\u05d9\u05e7\u05d4 1'
OTHER_NAME = '\u05d0\u05e8\u05d2\u05d5\u05df \u05d1\u05d3\u05d9\u05e7\u05d4 10'
ID_A = '1a2b3c4d-2222-4333-8444-5555555555ef'
ID_B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
ID_C = '0f0f0f0f-1e1e-4d2d-8c3c-4b4b4b4b4b4b'
EMAIL = 'someone@example.invalid'
TAX = '514000001'
NOT_JSON = object()
REFUSED_1010 = 'Client create refused (400/1010)'
NO_ID = REFUSED_1010 + ' and its answer names no client id (fields: errorCode,errorMessage)'
NOT_REQUESTED = REFUSED_1010 + ' and the client its answer names is not the requested one'


class Answer:
    def __init__(self, status_code=200, body=None):
        self.status_code = status_code
        self._body = body

    def json(self):
        if self._body is NOT_JSON:
            raise ValueError('not json')
        return self._body


class Boom(httpx.RequestError):
    def __init__(self):
        Exception.__init__(self, 'boom')


class Morning:
    """Stands in for httpx inside the service: every client it hands out records its calls here and answers
    from the queue. A call the test did not queue an answer for fails the test."""

    RequestError = httpx.RequestError

    def __init__(self, *answers):
        self.answers = list(answers)
        self.calls = []
        self.timeouts = []

    def AsyncClient(self, *args, **kwargs):
        self.timeouts.append(kwargs.get('timeout'))
        return _Client(self)

    def answer(self, method, url, json, headers):
        self.calls.append({'method': method, 'url': url, 'json': copy.deepcopy(json),
                           'headers': dict(headers) if headers is not None else None})
        assert self.answers, 'the service made a call the test did not expect'
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer

    def sent(self):
        return [(c['method'], c['url'], c['json']) for c in self.calls]


class _Client:
    def __init__(self, morning):
        self.morning = morning

    async def __aenter__(self):
        return self

    async def __aexit__(self, *exc):
        return False

    async def post(self, url, json=None, headers=None):
        return self.morning.answer('POST', url, json, headers)

    async def request(self, method, url, json=None, headers=None):
        return self.morning.answer(method, url, json, headers)


@pytest.fixture(autouse=True)
def clean(monkeypatch):
    monkeypatch.setattr(gi, '_get_config', lambda: (BASE, KEY, SECRET))
    monkeypatch.setattr(gi, '_cached_token', TOKEN)
    monkeypatch.setattr(gi, '_cached_token_expires', time.time() + 3600)
    monkeypatch.setattr(gi, 'httpx', Morning())


def connect(monkeypatch, *answers):
    morning = Morning(*answers)
    monkeypatch.setattr(gi, 'httpx', morning)
    return morning


def run(coro):
    return asyncio.run(coro)


def client(client_id=ID_A, name=NAME, **more):
    """A client as the search or a read returns it (only the fields the server reads)."""
    item = {'id': client_id, 'name': name, 'active': True}
    item.update(more)
    return item


def found(*items, pages=1, page=1):
    """The answer of the clients search, in the shape morning's developer docs give."""
    return Answer(200, {'total': len(items), 'page': page, 'pageSize': 25, 'pages': pages, 'from': 1,
                        'to': len(items), 'items': list(items)})


def refused(code=1010, message=ID_A, status=400):
    return Answer(status, {'errorCode': code, 'errorMessage': message})


def by_name(page=1, name=NAME):
    return ('POST', SEARCH_URL, {'name': name, 'page': page, 'pageSize': 25})


def by_email(email=EMAIL):
    return ('POST', SEARCH_URL, {'email': email, 'page': 1, 'pageSize': 1})


def create(name=NAME, email='', tax_id=''):
    body = {'name': name, 'emails': [email] if email else [], 'country': 'IL', 'active': True}
    if tax_id:
        body['taxId'] = tax_id
    return ('POST', CLIENTS_URL, body)


def read(client_id=ID_A):
    return ('GET', CLIENTS_URL + '/' + client_id, None)


def neighbours(count, start=0):
    """Clients whose names hold the requested name and are not it."""
    return [client('%08d-0000-4000-8000-000000000000' % (start + n), NAME + str(n)) for n in range(count)]


# ---------------------------------------------------------------- the constants and the small readers

def test_the_constants():
    assert gi.GI_ERROR_SAME_DATA == 1010
    assert gi.GI_CLIENT_SEARCH_PAGE_SIZE == 25
    assert gi.GI_CLIENT_SEARCH_MAX_PAGES == 4


@pytest.mark.parametrize('value', [
    ID_A, ID_B, ID_C,
    '0aaa53de-133d-4a7f-8858-8a5e9ff1bf55',
    'ABCDEF01-2345-6789-ABCD-EF0123456789',
    '00000000-0000-0000-0000-000000000000',
])
def test_a_text_in_the_shape_of_an_id_is_an_id(value):
    assert gi._is_client_id(value) is True


@pytest.mark.parametrize('value', [
    '', ' ', None, 0, 1010, True, [], {}, b'11111111-2222-4333-8444-555555555555', [ID_A],
    ID_A + ' ', ' ' + ID_A, ID_A + '\n', ID_A + '/', ID_A + '/merge', ID_A + '?x=1', ID_A + '#', '/' + ID_A,
    ID_A[:-1], ID_A + '5', ID_A.replace('-', ''), ID_A.replace('-', '_'), ID_A.replace('-', '/'),
    '{' + ID_A + '}', 'urn:uuid:' + ID_A,
    '1111111-22222-4333-8444-555555555555', '11111111-2222-4333-8444-5555-5555555',
    '11111111-2222-4333-8444', '11111111-2222-4333-8444-555555555555-6666',
    'g1111111-2222-4333-8444-555555555555', '11111111-2222-4333-8444-55555555555z',
    '11111111-2222-4333-8444-55555555555.', '........-....-....-....-............',
    '11111111-2222-4333-8444-55555555555/', '11111111-2222-4333-/444-555555555555',
    '../../../documents/1-1-1-1-1', '..%2f..%2fdocuments', 'search', 'me', '*',
    '\u05e7\u05d9\u05d9\u05de\u05ea \u05db\u05d1\u05e8 \u05d1\u05e7\u05e9\u05d4',
    '\u0661\u0661\u0661\u0661\u0661\u0661\u0661\u0661-2222-4333-8444-555555555555',
    'client 11111111-2222-4333-8444-555555555555',
])
def test_anything_else_is_not_an_id(value):
    assert gi._is_client_id(value) is False


@pytest.mark.parametrize('theirs, ours, same', [
    (NAME, NAME, True),
    (' ' + NAME, NAME, True),
    (NAME + '  ', NAME, True),
    (NAME, '  ' + NAME + ' ', True),
    ('\t' + NAME + '\n', NAME, True),
    ('BrikOps Client', 'BrikOps Client', True),
    (OTHER_NAME, NAME, False),
    (NAME, OTHER_NAME, False),
    (NAME[:-1], NAME, False),
    (NAME + ' 2', NAME, False),
    (NAME.replace(' ', '  ', 1), NAME, False),
    (NAME.replace(' ', ''), NAME, False),
    ('BrikOps Client', 'brikops client', False),
    ('BrikOps Client', 'BrikOps  Client', False),
    ('BrikOps Client Ltd', 'BrikOps Client', False),
    ('', '', False),
    (' ', ' ', False),
    ('', NAME, False),
    (NAME, '', False),
    (None, NAME, False),
    (NAME, None, False),
    (None, None, False),
    (5, '5', False),
    ('5', 5, False),
    ([NAME], NAME, False),
    (NAME.encode('utf-8'), NAME, False),
])
def test_a_name_is_the_same_only_when_it_is_exactly_the_same(theirs, ours, same):
    assert gi._same_name(theirs, ours) is same


@pytest.mark.parametrize('theirs, ours, other', [
    ('514000001', '514000001', False),
    (' 514000001 ', '514000001', False),
    (514000001, '514000001', False),
    ('514000001', 514000001, False),
    ('', '514000001', False),
    (None, '514000001', False),
    ('514000001', '', False),
    ('514000001', None, False),
    ('', '', False),
    (None, None, False),
    ('  ', '514000001', False),
    ('514000002', '514000001', True),
    (514000002, '514000001', True),
    ('51400000', '514000001', True),
    ('0514000001', '514000001', True),
    (0, '514000001', True),
])
def test_another_tax_id_is_one_that_is_there_and_differs(theirs, ours, other):
    assert gi._other_tax_id(theirs, ours) is other


@pytest.mark.parametrize('item, tax_id, expected', [
    (client(), '', True),
    (client(name=' ' + NAME + ' '), '', True),
    (client(active=False), '', True),
    ({'id': ID_A, 'name': NAME}, '', True),
    (client(taxId=TAX), TAX, True),
    (client(taxId=TAX), '', True),
    (client(taxId=''), TAX, True),
    (client(taxId=None), TAX, True),
    (client(), TAX, True),
    (client('client-1'), '', True),
    (client(taxId='514000002'), TAX, False),
    (client(name=OTHER_NAME), '', False),
    (client(name=OTHER_NAME, taxId=TAX), TAX, False),
    (client(name=''), '', False),
    (client(name=None), '', False),
    ({'id': ID_A}, '', False),
    ({'name': NAME}, '', False),
    (client(''), '', False),
    (client(None), '', False),
    (client(5), '', False),
    (client([ID_A]), '', False),
    ({}, '', False),
    (None, '', False),
    (NAME, '', False),
    ([client()], '', False),
    (ID_A, '', False),
])
def test_a_client_may_be_used_only_with_an_id_the_exact_name_and_no_other_tax_id(item, tax_id, expected):
    assert gi._is_requested_client(item, NAME, tax_id) is expected


@pytest.mark.parametrize('item, tax_id, rank', [
    (client(), '', (False, True)),
    (client(active=False), '', (False, False)),
    ({'id': ID_A, 'name': NAME}, '', (False, True)),
    (client(active=None), '', (False, True)),
    (client(taxId=TAX), TAX, (True, True)),
    (client(taxId=' ' + TAX), TAX, (True, True)),
    (client(taxId=514000001), TAX, (True, True)),
    (client(taxId=TAX, active=False), TAX, (True, False)),
    (client(taxId=TAX), '', (False, True)),
    (client(taxId=TAX), None, (False, True)),
    (client(taxId=''), '', (False, True)),
    (client(taxId=None), '', (False, True)),
    (client(), TAX, (False, True)),
    (client(taxId='514000002'), TAX, (False, True)),
])
def test_the_rank_of_a_client_is_its_tax_id_and_then_whether_it_is_active(item, tax_id, rank):
    assert gi._client_rank(item, tax_id) == rank


def test_the_readers_change_nothing_they_are_given():
    item = client(taxId=TAX)
    before = copy.deepcopy(item)
    gi._is_requested_client(item, NAME, TAX)
    gi._client_rank(item, TAX)
    assert item == before


# ---------------------------------------------------------------- the search by name

def test_the_search_is_one_post_with_the_name_the_first_page_and_25_a_page(monkeypatch):
    morning = connect(monkeypatch, found(client()))
    assert run(gi.search_clients_by_name(NAME)) == client()
    assert morning.sent() == [by_name()]
    assert morning.calls[0]['headers'] == {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json'}
    assert morning.timeouts == [30]


def test_the_search_body_has_the_name_as_given_and_nothing_else(monkeypatch):
    morning = connect(monkeypatch, found())
    assert run(gi.search_clients_by_name(' ' + NAME + ' ', TAX)) is None
    assert morning.calls[0]['json'] == {'name': ' ' + NAME + ' ', 'page': 1, 'pageSize': 25}
    assert sorted(morning.calls[0]['json']) == ['name', 'page', 'pageSize']


def test_the_client_with_the_exact_name_is_returned_as_morning_gave_it(monkeypatch):
    item = client(ID_B, emails=['a@example.invalid'], taxId=TAX, remarks='x')
    connect(monkeypatch, found(item))
    assert run(gi.search_clients_by_name(NAME)) == item


def test_clients_whose_names_only_hold_the_name_are_not_used(monkeypatch):
    morning = connect(monkeypatch, found(*neighbours(6)))
    assert run(gi.search_clients_by_name(NAME)) is None
    assert len(morning.calls) == 1


def test_the_client_with_the_exact_name_is_found_among_its_neighbours(monkeypatch):
    items = neighbours(3) + [client(ID_B)] + neighbours(3, 3)
    connect(monkeypatch, found(*items))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_B


@pytest.mark.parametrize('name', [
    OTHER_NAME, NAME[:-1], NAME + ' 2', NAME.replace(' ', '  ', 1), NAME.replace(' ', ''), '', None, 5,
])
def test_a_client_with_another_name_is_never_returned(monkeypatch, name):
    connect(monkeypatch, found(client(name=name)))
    assert run(gi.search_clients_by_name(NAME)) is None


def test_spaces_around_a_name_are_the_only_thing_forgiven(monkeypatch):
    connect(monkeypatch, found(client(ID_B, ' ' + NAME + '  ')))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_B
    connect(monkeypatch, found(client(ID_C, NAME)))
    assert run(gi.search_clients_by_name('  ' + NAME + ' '))['id'] == ID_C


@pytest.mark.parametrize('items', [
    [None, 'x', 5, [], [client()], client(ID_B)],
    [{'name': NAME}, client(''), client(None), client(7), client(ID_B)],
    [client(ID_A, OTHER_NAME), client(ID_B)],
])
def test_items_that_are_not_clients_with_an_id_are_skipped(monkeypatch, items):
    connect(monkeypatch, found(*items))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_B


@pytest.mark.parametrize('items, tax_id, expected', [
    ([client(ID_A), client(ID_B)], '', ID_A),
    ([client(ID_A, active=False), client(ID_B)], '', ID_B),
    ([client(ID_A, active=False), client(ID_B, active=False)], '', ID_A),
    ([client(ID_A, active=False)], '', ID_A),
    ([client(ID_A), client(ID_B, taxId=TAX)], TAX, ID_B),
    ([client(ID_A), client(ID_B, taxId=TAX)], '', ID_A),
    ([client(ID_A), client(ID_B, taxId=TAX, active=False)], TAX, ID_B),
    ([client(ID_A, taxId=TAX, active=False), client(ID_B, taxId=TAX)], TAX, ID_B),
    ([client(ID_A, taxId=TAX), client(ID_B, taxId=TAX)], TAX, ID_A),
    ([client(ID_A, taxId='514000002'), client(ID_B)], TAX, ID_B),
    ([client(ID_A, taxId='514000002'), client(ID_B, active=False)], TAX, ID_B),
    ([client(ID_A, taxId='514000002'), client(ID_B, taxId='')], TAX, ID_B),
    ([client(ID_A, taxId='514000002'), client(ID_B, taxId='514000003')], '', ID_A),
])
def test_of_several_clients_with_the_name_the_tax_id_comes_first_then_an_active_one(monkeypatch, items, tax_id,
                                                                                    expected):
    connect(monkeypatch, found(*items))
    assert run(gi.search_clients_by_name(NAME, tax_id))['id'] == expected


def test_a_client_with_the_name_and_another_tax_id_is_not_used(monkeypatch):
    connect(monkeypatch, found(client(taxId='514000002'), client(ID_B, taxId='514000003')))
    assert run(gi.search_clients_by_name(NAME, TAX)) is None


def test_the_next_page_is_read_when_a_page_holds_no_client_with_the_name(monkeypatch):
    morning = connect(monkeypatch, found(*neighbours(25), pages=3), found(*neighbours(24, 25), client(ID_B), pages=3,
                                                                           page=2))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_B
    assert morning.sent() == [by_name(1), by_name(2)]


def test_no_further_page_is_read_once_the_client_is_found(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B), *neighbours(24), pages=3))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_B
    assert len(morning.calls) == 1


def test_the_reading_stops_at_the_last_page(monkeypatch):
    morning = connect(monkeypatch, found(*neighbours(25), pages=2), found(*neighbours(5, 25), pages=2, page=2))
    assert run(gi.search_clients_by_name(NAME)) is None
    assert morning.sent() == [by_name(1), by_name(2)]


@pytest.mark.parametrize('pages', [1, 0, -1, None, '3', True, [3], 'many'])
def test_one_page_is_read_when_the_answer_names_no_further_page(monkeypatch, pages):
    morning = connect(monkeypatch, found(*neighbours(25), pages=pages))
    assert run(gi.search_clients_by_name(NAME)) is None
    assert len(morning.calls) == 1


def test_one_page_is_read_when_the_answer_has_no_pages_field(monkeypatch):
    morning = connect(monkeypatch, Answer(200, {'items': neighbours(25)}))
    assert run(gi.search_clients_by_name(NAME)) is None
    assert len(morning.calls) == 1


def test_an_empty_page_ends_the_reading(monkeypatch):
    morning = connect(monkeypatch, found(*neighbours(25), pages=9), found(pages=9, page=2))
    assert run(gi.search_clients_by_name(NAME)) is None
    assert len(morning.calls) == 2


def test_four_pages_are_read_at_most_and_the_log_says_so(monkeypatch, caplog):
    answers = [found(*neighbours(25, 25 * n), pages=9, page=n + 1) for n in range(4)]
    morning = connect(monkeypatch, *answers)
    with caplog.at_level(logging.DEBUG):
        assert run(gi.search_clients_by_name(NAME)) is None
    assert morning.sent() == [by_name(1), by_name(2), by_name(3), by_name(4)]
    assert '[GI] Client search by name: no client with the exact name in the first 4 of 9 pages' in caplog.text


def test_the_client_on_the_fourth_page_is_found(monkeypatch):
    answers = [found(*neighbours(25, 25 * n), pages=4, page=n + 1) for n in range(3)]
    morning = connect(monkeypatch, *answers, found(client(ID_C), pages=4, page=4))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_C
    assert len(morning.calls) == 4


def test_a_page_number_with_a_fraction_is_read_as_a_number(monkeypatch):
    morning = connect(monkeypatch, found(*neighbours(25), pages=2.0), found(client(ID_B), pages=2.0, page=2))
    assert run(gi.search_clients_by_name(NAME))['id'] == ID_B
    assert len(morning.calls) == 2


@pytest.mark.parametrize('body, fields', [
    ([client()], 'list'),
    ('text', 'str'),
    (7, 'int'),
    (None, 'NoneType'),
    ({}, ''),
    ({'clients': [client()]}, 'clients'),
    ({'items': None, 'total': 0}, 'items,total'),
    ({'items': {'0': client()}}, 'items'),
    ({'items': 'none'}, 'items'),
    ({'data': {'items': [client()]}, 'ok': True}, 'data,ok'),
])
def test_an_answer_without_a_list_of_items_finds_nothing_and_the_log_names_its_fields(monkeypatch, caplog, body,
                                                                                      fields):
    morning = connect(monkeypatch, Answer(200, body))
    with caplog.at_level(logging.DEBUG):
        assert run(gi.search_clients_by_name(NAME)) is None
    assert len(morning.calls) == 1
    assert '[GI] Client search by name: the answer has no list of items (fields: %s)' % fields in caplog.text
    assert ID_A not in caplog.text


def test_an_answer_that_is_not_json_finds_nothing(monkeypatch):
    connect(monkeypatch, Answer(200, NOT_JSON))
    assert run(gi.search_clients_by_name(NAME)) is None


@pytest.mark.parametrize('name', ['', ' ', '\t\n', None, 5, [NAME], NAME.encode('utf-8')])
def test_no_search_is_made_without_a_name(name):
    assert run(gi.search_clients_by_name(name)) is None
    assert gi.httpx.calls == []


def test_a_refused_search_raises_what_morning_said(monkeypatch):
    connect(monkeypatch, refused(1006, 'bad request'))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.search_clients_by_name(NAME))
    assert (str(exc.value), exc.value.status_code, exc.value.error_code) == ('bad request', 400, 1006)


def test_the_log_of_a_found_client_names_its_id_and_where_it_was(monkeypatch, caplog):
    connect(monkeypatch, found(*neighbours(2), client(ID_B, active=False), client(ID_C, active=False)))
    with caplog.at_level(logging.DEBUG):
        assert run(gi.search_clients_by_name(NAME))['id'] == ID_B
    assert ('[GI] Client found by name: id=%s active=False (page 1, 2 of its 4 items have the name)' % ID_B
            in caplog.text)


# ---------------------------------------------------------------- create_or_get_client: found, or created

def test_an_existing_client_with_the_name_is_used_and_none_is_created(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B)))
    assert run(gi.create_or_get_client(NAME, '')) == ID_B
    assert morning.sent() == [by_name()]


def test_a_new_client_is_created_only_when_none_is_found(monkeypatch):
    morning = connect(monkeypatch, found(), Answer(201, client(ID_C)))
    assert run(gi.create_or_get_client(NAME, '')) == ID_C
    assert morning.sent() == [by_name(), create()]


def test_a_client_whose_name_only_holds_the_name_does_not_stop_the_create(monkeypatch):
    morning = connect(monkeypatch, found(*neighbours(4)), Answer(201, client(ID_C)))
    assert run(gi.create_or_get_client(NAME, '')) == ID_C
    assert morning.sent() == [by_name(), create()]


def test_the_default_name_goes_the_same_way(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B, 'BrikOps Client')))
    assert run(gi.create_or_get_client('BrikOps Client', '')) == ID_B
    assert morning.sent() == [by_name(name='BrikOps Client')]


def test_the_tax_id_goes_to_the_search_and_to_the_create(monkeypatch):
    morning = connect(monkeypatch, found(client(taxId='514000002')), Answer(201, client(ID_C, taxId=TAX)))
    assert run(gi.create_or_get_client(NAME, '', TAX)) == ID_C
    assert morning.sent() == [by_name(), create(tax_id=TAX)]


def test_the_tax_id_picks_among_clients_with_the_name(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_A), client(ID_B, taxId=TAX)))
    assert run(gi.create_or_get_client(NAME, '', TAX)) == ID_B
    assert len(morning.calls) == 1


def test_the_id_returned_is_a_text(monkeypatch):
    connect(monkeypatch, found(client(ID_B)))
    assert type(run(gi.create_or_get_client(NAME, ''))) is str


@pytest.mark.parametrize('created', [{}, {'id': ''}, {'id': None}, {'name': NAME}])
def test_a_create_that_returns_no_id_raises_as_today(monkeypatch, created):
    morning = connect(monkeypatch, found(), Answer(201, created))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == 'Client creation returned no id'
    assert len(morning.calls) == 2


# ---------------------------------------------------------------- create_or_get_client: the email comes first, as today

def test_a_client_found_by_email_is_used_and_the_name_is_not_searched(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B, 'Any Name')))
    assert run(gi.create_or_get_client(NAME, EMAIL)) == ID_B
    assert morning.sent() == [by_email()]


def test_without_a_client_by_email_the_name_is_searched_next(monkeypatch):
    morning = connect(monkeypatch, found(), found(client(ID_B)))
    assert run(gi.create_or_get_client(NAME, EMAIL)) == ID_B
    assert morning.sent() == [by_email(), by_name()]


def test_without_a_client_by_email_or_by_name_one_is_created_with_the_email(monkeypatch):
    morning = connect(monkeypatch, found(), found(), Answer(201, client(ID_C)))
    assert run(gi.create_or_get_client(NAME, EMAIL, TAX)) == ID_C
    assert morning.sent() == [by_email(), by_name(), create(email=EMAIL, tax_id=TAX)]


def test_without_an_email_no_search_by_email_is_made(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B)))
    run(gi.create_or_get_client(NAME, ''))
    assert all('email' not in c['json'] for c in morning.calls)


def test_a_refused_search_by_email_raises_as_today(monkeypatch):
    morning = connect(monkeypatch, refused(1006, 'bad request'))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.create_or_get_client(NAME, EMAIL))
    assert str(exc.value) == 'bad request' and len(morning.calls) == 1


# ---------------------------------------------------------------- create_or_get_client: a search by name that fails

@pytest.mark.parametrize('answers, line', [
    ([refused(1006, 'bad request')], 'status=400 code=1006 fields=errorCode,errorMessage'),
    ([Answer(404, {'message': 'no such route'})], 'status=404 code=0 fields=message'),
    ([Answer(422, NOT_JSON)], 'status=422 code=0 fields='),
    ([Answer(500, {}), Answer(502, {'errorCode': 9, 'errorMessage': 'down', 'trace': 'x'})],
     'status=502 code=9 fields=errorCode,errorMessage,trace'),
    ([Boom()], 'status=0 code=0 fields='),
])
def test_a_search_by_name_that_fails_is_logged_and_the_create_is_still_tried(monkeypatch, caplog, answers, line):
    morning = connect(monkeypatch, *answers, Answer(201, client(ID_C)))
    with caplog.at_level(logging.DEBUG):
        assert run(gi.create_or_get_client(NAME, '')) == ID_C
    assert morning.sent()[-1] == create()
    assert morning.sent()[0] == by_name()
    assert '[GI] Client search by name failed, going on to create: ' + line in caplog.text


def test_after_a_search_that_fails_a_refused_create_still_goes_through_the_read(monkeypatch):
    morning = connect(monkeypatch, refused(1006, 'bad request'), refused(), Answer(200, client()))
    assert run(gi.create_or_get_client(NAME, '')) == ID_A
    assert morning.sent() == [by_name(), create(), read()]


# ---------------------------------------------------------------- create_or_get_client: the create refused with 400 / 1010

def test_the_client_a_1010_refusal_names_is_read_and_used_when_it_has_the_name(monkeypatch, caplog):
    morning = connect(monkeypatch, found(), refused(), Answer(200, client()))
    with caplog.at_level(logging.DEBUG):
        assert run(gi.create_or_get_client(NAME, '')) == ID_A
    assert morning.sent() == [by_name(), create(), read()]
    assert morning.calls[2]['headers']['Authorization'] == 'Bearer ' + TOKEN
    assert '[GI] Client create refused: status=400 code=1010 fields=errorCode,errorMessage' in caplog.text
    assert '[GI] Client found after the refusal: id=%s active=True' % ID_A in caplog.text


@pytest.mark.parametrize('message', [' ' + ID_A, ID_A + '\n', '  ' + ID_A + '  '])
def test_spaces_around_the_id_in_the_refusal_are_dropped(monkeypatch, message):
    morning = connect(monkeypatch, found(), refused(message=message), Answer(200, client()))
    assert run(gi.create_or_get_client(NAME, '')) == ID_A
    assert morning.sent()[2] == read()


@pytest.mark.parametrize('read_back', [
    client(active=False),
    client(name=' ' + NAME + ' '),
    client(taxId=TAX, emails=[], remarks='x'),
])
def test_a_client_read_back_with_the_id_and_the_name_is_used(monkeypatch, read_back):
    connect(monkeypatch, found(), refused(), Answer(200, read_back))
    assert run(gi.create_or_get_client(NAME, '')) == ID_A


@pytest.mark.parametrize('read_back, same_id, same_name, fields', [
    (client(name=OTHER_NAME), True, False, 'active,id,name'),
    (client(name=NAME + ' 2'), True, False, 'active,id,name'),
    (client(name=''), True, False, 'active,id,name'),
    ({'id': ID_A}, True, False, 'id'),
    (client(ID_B), False, True, 'active,id,name'),
    (client(ID_A.upper()), False, True, 'active,id,name'),
    (client(ID_B, OTHER_NAME), False, False, 'active,id,name'),
    ({'name': NAME}, False, True, 'name'),
    (client(None), False, True, 'active,id,name'),
    ({}, False, False, ''),
    ({'items': [client()]}, False, False, 'items'),
    ([client()], False, False, 'list'),
    ('text', False, False, 'str'),
    (None, False, False, 'NoneType'),
    (NOT_JSON, False, False, ''),
])
def test_a_client_read_back_that_is_not_the_requested_one_is_never_returned(monkeypatch, caplog, read_back, same_id,
                                                                            same_name, fields):
    morning = connect(monkeypatch, found(), refused(), Answer(200, read_back))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == NOT_REQUESTED
    assert (exc.value.status_code, exc.value.error_code) == (400, 1010)
    assert exc.value.raw == {'errorCode': 1010, 'errorMessage': ID_A}
    assert morning.sent() == [by_name(), create(), read()]
    assert ('[GI] Client named by the refusal is not the requested one: same_id=%s same_name=%s fields=%s'
            % (same_id, same_name, fields)) in caplog.text


def test_a_client_read_back_with_another_tax_id_is_never_returned(monkeypatch):
    connect(monkeypatch, found(), refused(), Answer(200, client(taxId='514000002')))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.create_or_get_client(NAME, '', TAX))
    assert str(exc.value) == NOT_REQUESTED


@pytest.mark.parametrize('answers, said, line', [
    ([Answer(404, {'errorCode': 1110, 'errorMessage': 'not found'})], '404/1110',
     'status=404 code=1110 fields=errorCode,errorMessage'),
    ([Answer(403, {'message': 'no'})], '403/0', 'status=403 code=0 fields=message'),
    ([Answer(400, NOT_JSON)], '400/0', 'status=400 code=0 fields='),
    ([Answer(500, {}), Answer(503, {'errorCode': 5, 'errorMessage': 'down'})], '503/5',
     'status=503 code=5 fields=errorCode,errorMessage'),
    ([Boom()], '0/0', 'status=0 code=0 fields='),
])
def test_a_client_that_cannot_be_read_back_is_never_returned(monkeypatch, caplog, answers, said, line):
    morning = connect(monkeypatch, found(), refused(), *answers)
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == REFUSED_1010 + ' and the client its answer names was not read (%s)' % said
    assert (exc.value.status_code, exc.value.error_code) == (400, 1010)
    assert exc.value.raw == {'errorCode': 1010, 'errorMessage': ID_A}
    assert morning.sent()[:3] == [by_name(), create(), read()]
    assert '[GI] Client named by the refusal was not read: ' + line in caplog.text


@pytest.mark.parametrize('message', [
    '\u05e7\u05d9\u05d9\u05de\u05ea \u05db\u05d1\u05e8 \u05d1\u05e7\u05e9\u05d4 \u05e2\u05dd '
    '\u05e0\u05ea\u05d5\u05e0\u05d9\u05dd \u05d6\u05d4\u05d9\u05dd.',
    '', ' ', 'client-1', 'Client already exists: ' + ID_A, ID_A + ',' + ID_B, ID_A[:-1], ID_A.replace('-', ''),
    ID_A + '/merge', '../documents/' + ID_A, ID_A + '?x=1', '{' + ID_A + '}', None, 1010, 0, True, [ID_A],
    {'id': ID_A},
])
def test_a_1010_refusal_that_names_no_id_raises_and_reads_nothing(monkeypatch, message):
    morning = connect(monkeypatch, found(), refused(message=message))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == NO_ID
    assert (exc.value.status_code, exc.value.error_code) == (400, 1010)
    assert morning.sent() == [by_name(), create()]


@pytest.mark.parametrize('body, fields', [
    ({'errorCode': 1010}, 'errorCode'),
    ({'errorCode': 1010, 'id': ID_A}, 'errorCode,id'),
    ({'errorCode': 1010, 'message': ID_A, 'clientId': ID_A}, 'clientId,errorCode,message'),
    ({'errorCode': 1010, 'errorMessage': {'id': ID_A}, 'data': [ID_A]}, 'data,errorCode,errorMessage'),
])
def test_an_id_is_taken_from_the_message_of_the_refusal_only(monkeypatch, caplog, body, fields):
    morning = connect(monkeypatch, found(), Answer(400, body))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == REFUSED_1010 + ' and its answer names no client id (fields: %s)' % fields
    assert len(morning.calls) == 2
    assert '[GI] Client create refused: status=400 code=1010 fields=%s' % fields in caplog.text


def test_the_text_of_the_error_is_never_read_as_an_id(monkeypatch):
    morning = connect(monkeypatch, Answer(200, client()))
    refusal = GreenInvoiceError(ID_A, status_code=400, error_code=1010, raw={'errorCode': 1010})
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi._client_named_by_refusal(refusal, NAME))
    assert str(exc.value) == REFUSED_1010 + ' and its answer names no client id (fields: errorCode)'
    assert morning.calls == []


# ---------------------------------------------------------------- create_or_get_client: any other refusal stays as today

@pytest.mark.parametrize('answers, message, status, code, fields', [
    ([refused(1006, 'bad request')], 'bad request', 400, 1006, 'errorCode,errorMessage'),
    ([refused(1011, ID_A)], ID_A, 400, 1011, 'errorCode,errorMessage'),
    ([refused(0, ID_A)], ID_A, 400, 0, 'errorCode,errorMessage'),
    ([Answer(400, {'errorMessage': ID_A})], ID_A, 400, 0, 'errorMessage'),
    ([Answer(400, NOT_JSON)], 'HTTP 400', 400, 0, ''),
    ([refused(1010, ID_A, status=403)], ID_A, 403, 1010, 'errorCode,errorMessage'),
    ([refused(1010, ID_A, status=404)], ID_A, 404, 1010, 'errorCode,errorMessage'),
    ([refused(1010, ID_A, status=409)], ID_A, 409, 1010, 'errorCode,errorMessage'),
    ([refused(1010, ID_A, status=422)], ID_A, 422, 1010, 'errorCode,errorMessage'),
    ([Answer(500, {}), refused(1010, ID_A, status=500)], ID_A, 500, 1010, 'errorCode,errorMessage'),
    ([Boom()], 'Request error: Boom', 0, 0, ''),
])
def test_any_other_refusal_of_the_create_raises_as_today_and_reads_nothing(monkeypatch, caplog, answers, message,
                                                                           status, code, fields):
    morning = connect(monkeypatch, found(), *answers)
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.create_or_get_client(NAME, ''))
    assert (str(exc.value), exc.value.status_code, exc.value.error_code) == (message, status, code)
    assert all(c['method'] == 'POST' for c in morning.calls) and morning.answers == []
    assert '[GI] Client create refused: status=%s code=%s fields=%s' % (status, code, fields) in caplog.text
    assert 'Client named by the refusal' not in caplog.text


@pytest.mark.parametrize('answers, calls', [
    ([RuntimeError('not morning')], [by_name()]),
    ([found(), RuntimeError('not morning')], [by_name(), create()]),
    ([found(), refused(), RuntimeError('not morning')], [by_name(), create(), read()]),
])
def test_an_error_that_is_not_one_of_mornings_is_not_handled_here(monkeypatch, answers, calls):
    morning = connect(monkeypatch, *answers)
    with pytest.raises(RuntimeError, match='not morning'):
        run(gi.create_or_get_client(NAME, ''))
    assert morning.sent() == calls


# ---------------------------------------------------------------- the logs

def test_no_log_line_and_no_error_holds_the_token_the_key_id_or_the_secret(monkeypatch, caplog):
    stories = [
        [found(client())],
        [found(), Answer(201, client(ID_C))],
        [found(*neighbours(25), pages=9), found(pages=9, page=2), Answer(201, client(ID_C))],
        [refused(1006, 'bad request'), Answer(201, client(ID_C))],
        [Answer(200, [client()]), Answer(201, client(ID_C))],
        [found(), refused(), Answer(200, client())],
        [found(), refused(), Answer(200, client(name=OTHER_NAME))],
        [found(), refused(), Answer(404, {'errorCode': 1110, 'errorMessage': 'not found'})],
        [found(), refused(message='no id here')],
        [found(), refused(1006, 'bad request')],
        [found(), Boom()],
    ]
    said = []
    with caplog.at_level(logging.DEBUG):
        for answers in stories:
            morning = connect(monkeypatch, *answers)
            try:
                said.append(run(gi.create_or_get_client(NAME, '', TAX)))
            except GreenInvoiceError as exc:
                said.append(str(exc))
            assert morning.answers == []
    text = caplog.text + ' '.join(said)
    assert TOKEN not in text and KEY not in text and SECRET not in text and 'Bearer' not in text
    assert caplog.text.count('[GI] Client create refused: ') == 6
    assert caplog.text.count('[GI] Client found by name: ') == 1
    assert caplog.text.count('[GI] Client found after the refusal: ') == 1


def test_the_log_of_a_refusal_names_fields_and_never_their_values(monkeypatch, caplog):
    body = {'errorCode': 1010, 'errorMessage': 'no id here', 'secretHint': 'value-that-must-not-show',
            'details': {'inner': 'another-value-that-must-not-show'}}
    connect(monkeypatch, found(), Answer(400, body))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.create_or_get_client(NAME, ''))
    assert '[GI] Client create refused: status=400 code=1010 fields=details,errorCode,errorMessage,secretHint' \
        in caplog.text
    assert 'must-not-show' not in caplog.text and 'must-not-show' not in str(exc.value)


# ---------------------------------------------------------------- a stand-in that behaves as morning is believed to

class Account:
    """A morning account, as the server is believed to meet it: a clients search that filters by name (exactly,
    by a part of the name, or not at all), a create that refuses a client whose data is the same as an existing
    one's with 400 / 1010 and the id of that client in errorMessage, and a read of one client. What morning really
    answers was not checked: this only shows that the server gets to the right client in each of these cases."""

    RequestError = httpx.RequestError

    def __init__(self, clients=(), search='exact'):
        self.clients = [dict(c) for c in clients]
        self.search = search
        self.calls = []
        self.created = 0

    def AsyncClient(self, *args, **kwargs):
        return _Client(self)

    def answer(self, method, url, json, headers):
        assert url.startswith(BASE + '/') and headers['Authorization'] == 'Bearer ' + TOKEN
        path = url[len(BASE):]
        self.calls.append((method, path))
        if (method, path) == ('POST', '/clients/search'):
            return self._search(json)
        if (method, path) == ('POST', '/clients'):
            return self._create(json)
        if method == 'GET' and path.startswith('/clients/'):
            hits = [c for c in self.clients if c['id'] == path[len('/clients/'):]]
            return Answer(200, dict(hits[0])) if hits else Answer(404, {'errorCode': 1110, 'errorMessage': 'x'})
        raise AssertionError('a call the stand-in does not know: %s %s' % (method, path))

    def _search(self, body):
        if self.search == 'refuses':
            return Answer(400, {'errorCode': 1006, 'errorMessage': 'bad request'})
        hits = list(self.clients)
        if 'email' in body:
            hits = [c for c in hits if body['email'] in c.get('emails', [])]
        if 'name' in body and self.search == 'exact':
            hits = [c for c in hits if c['name'] == body['name']]
        if 'name' in body and self.search == 'part':
            hits = [c for c in hits if body['name'] in c['name']]
        if 'name' in body and self.search == 'blind':
            hits = []
        size, page = body['pageSize'], body['page']
        pages = max(1, -(-len(hits) // size))
        return Answer(200, {'total': len(hits), 'page': page, 'pageSize': size, 'pages': pages,
                            'items': [dict(c) for c in hits[(page - 1) * size:page * size]]})

    def _create(self, body):
        same = [c for c in self.clients
                if (c['name'], c.get('emails', []), c.get('taxId', '')) ==
                (body['name'], body['emails'], body.get('taxId', ''))]
        if same:
            return Answer(400, {'errorCode': 1010, 'errorMessage': same[0]['id']})
        self.created += 1
        new = dict(body, id='%08d-0000-4000-8000-00000000cccc' % self.created)
        self.clients.append(new)
        return Answer(201, dict(new))


def open_account(monkeypatch, clients=(), search='exact'):
    account = Account(clients, search)
    monkeypatch.setattr(gi, 'httpx', account)
    return account


def april_client(client_id=ID_A, name=NAME, **more):
    return dict({'id': client_id, 'name': name, 'emails': [], 'country': 'IL', 'active': True}, **more)


@pytest.mark.parametrize('search, calls', [
    ('exact', [('POST', '/clients/search')]),
    ('part', [('POST', '/clients/search')]),
    ('blind', [('POST', '/clients/search'), ('POST', '/clients'), ('GET', '/clients/' + ID_A)]),
    ('refuses', [('POST', '/clients/search'), ('POST', '/clients'), ('GET', '/clients/' + ID_A)]),
])
def test_the_client_opened_in_april_is_reached_however_the_search_behaves(monkeypatch, search, calls):
    account = open_account(monkeypatch, [april_client(ID_B, OTHER_NAME), april_client()], search)
    assert run(gi.create_or_get_client(NAME, '')) == ID_A
    assert account.calls == calls and account.created == 0


def test_the_client_is_reached_behind_a_hundred_neighbours(monkeypatch):
    crowd = [april_client('%08d-0000-4000-8000-000000000000' % n, NAME + str(n)) for n in range(80)]
    account = open_account(monkeypatch, crowd + [april_client()], 'part')
    assert run(gi.create_or_get_client(NAME, '')) == ID_A
    assert account.calls == [('POST', '/clients/search')] * 4 and account.created == 0


def test_a_client_too_deep_in_the_search_is_still_reached_through_the_refusal(monkeypatch):
    crowd = [april_client('%08d-0000-4000-8000-000000000000' % n, NAME + str(n)) for n in range(130)]
    account = open_account(monkeypatch, crowd + [april_client()], 'part')
    assert run(gi.create_or_get_client(NAME, '')) == ID_A
    assert account.calls == [('POST', '/clients/search')] * 4 + [('POST', '/clients'), ('GET', '/clients/' + ID_A)]
    assert account.created == 0


@pytest.mark.parametrize('search', ['exact', 'part', 'blind', 'refuses'])
def test_a_client_is_created_once_and_found_from_then_on(monkeypatch, search):
    account = open_account(monkeypatch, [april_client(ID_B, OTHER_NAME)], search)
    first = run(gi.create_or_get_client(NAME, ''))
    assert first not in (ID_A, ID_B) and account.created == 1
    assert run(gi.create_or_get_client(NAME, '')) == first
    assert run(gi.create_or_get_client(NAME, '')) == first
    assert account.created == 1 and len(account.clients) == 2


@pytest.mark.parametrize('search', ['exact', 'part', 'blind', 'refuses'])
def test_two_names_get_two_clients(monkeypatch, search):
    account = open_account(monkeypatch, [], search)
    first = run(gi.create_or_get_client(NAME, ''))
    second = run(gi.create_or_get_client(OTHER_NAME, ''))
    assert first != second and account.created == 2
    assert run(gi.create_or_get_client(NAME, '')) == first
    assert run(gi.create_or_get_client(OTHER_NAME, '')) == second
    assert account.created == 2


def test_a_refusal_that_names_a_client_with_another_name_gives_no_id(monkeypatch):
    account = open_account(monkeypatch, [april_client()], 'blind')
    account.clients[0]['name'] = OTHER_NAME
    account._create = lambda body: Answer(400, {'errorCode': 1010, 'errorMessage': ID_A})
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == NOT_REQUESTED
    assert account.calls[-1] == ('GET', '/clients/' + ID_A)


def test_a_refusal_that_names_something_that_is_not_a_client_gives_no_id(monkeypatch):
    account = open_account(monkeypatch, [], 'blind')
    account._create = lambda body: Answer(400, {'errorCode': 1010, 'errorMessage': ID_A})
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.create_or_get_client(NAME, ''))
    assert str(exc.value) == REFUSED_1010 + ' and the client its answer names was not read (404/1110)'
    assert account.calls[-1] == ('GET', '/clients/' + ID_A)


# ---------------------------------------------------------------- what the callers see stays as it was

@pytest.mark.parametrize('name, parameters', [
    ('create_or_get_client', "(name: str, email: str, tax_id: str = '') -> str"),
    ('create_client', "(name: str, email: str, tax_id: str = '') -> dict"),
    ('search_clients', '(email: str) -> Optional[dict]'),
    ('search_clients_by_name', "(name: str, tax_id: str = '') -> Optional[dict]"),
])
def test_the_functions_are_called_as_before(name, parameters):
    function = getattr(gi, name)
    assert inspect.iscoroutinefunction(function)
    assert str(inspect.signature(function)).replace('typing.', '') == parameters


def test_the_search_by_email_is_as_it_was(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B, 'Any Name')), found())
    assert run(gi.search_clients(EMAIL)) == client(ID_B, 'Any Name')
    assert run(gi.search_clients(EMAIL)) is None
    assert morning.sent() == [by_email(), by_email()]


def test_the_create_call_is_as_it_was(monkeypatch):
    morning = connect(monkeypatch, Answer(201, client(ID_C)), Answer(201, client(ID_B)))
    assert run(gi.create_client(NAME, '')) == client(ID_C)
    assert run(gi.create_client(NAME, EMAIL, TAX)) == client(ID_B)
    assert morning.sent() == [create(), create(email=EMAIL, tax_id=TAX)]


def test_a_document_still_goes_out_with_the_id_of_the_client(monkeypatch):
    morning = connect(monkeypatch, found(client(ID_B)), Answer(200, {'id': 'doc-1'}))
    client_id = run(gi.create_or_get_client(NAME, ''))
    assert run(gi.create_document(NAME, '', 'x', 1.0, client_id=client_id)) == {'id': 'doc-1'}
    assert morning.calls[1]['url'] == BASE + '/documents'
    assert morning.calls[1]['json']['client'] == {'id': ID_B}


def test_without_a_stand_in_answer_no_call_gets_through():
    with pytest.raises(AssertionError):
        run(gi.create_or_get_client(NAME, ''))
    assert isinstance(gi.httpx, Morning) and len(gi.httpx.calls) == 1
