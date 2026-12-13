"""#650-h - the get-token call to morning (Green Invoice): its address and its field names, as morning's
developer docs give them (the call moved to another host than the API).

Nothing here opens a network connection or a database, and no server is started: inside
contractor_ops/green_invoice_service.py the name httpx is replaced by a stand-in that records what the server
would send and answers what the test tells it to. Every test starts with a stand-in that expects no call.
Run: cd backend && python3 -m pytest tests/test_green_invoice_token.py -q
"""
import ast
import asyncio
import copy
import logging
import time
from pathlib import Path

import httpx
import pytest

from contractor_ops import green_invoice_service as gi
from contractor_ops.green_invoice_service import GreenInvoiceError

SERVICE_FILE = Path(__file__).resolve().parents[1] / 'contractor_ops' / 'green_invoice_service.py'
SOURCE = SERVICE_FILE.read_text(encoding='utf-8')

BASE = 'https://api.greeninvoice.co.il/api/v1'
TOKEN_URL = 'https://api.morning.co/idp/v1/oauth/token'
SANDBOX_BASE = 'https://sandbox.d.greeninvoice.co.il/api/v1'
SANDBOX_TOKEN_URL = 'https://api.sandbox.morning.dev/idp/v1/oauth/token'
UNKNOWN_BASE = 'https://morning.invalid/api/v1'
KEY = 'key-id-123'
SECRET = 'very-secret-value-456'
NEW_BODY = {'grant_type': 'client_credentials', 'client_id': KEY, 'client_secret': SECRET}
NOW = 1_800_000_000.0
NOT_JSON = object()
NO_ADDRESS = 'Auth failed: no token address is known for the host of GI_BASE_URL'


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
    monkeypatch.setattr(gi, '_cached_token', None)
    monkeypatch.setattr(gi, '_cached_token_expires', 0)
    monkeypatch.setattr(gi, 'httpx', Morning())


def connect(monkeypatch, *answers):
    morning = Morning(*answers)
    monkeypatch.setattr(gi, 'httpx', morning)
    return morning


def use_base(monkeypatch, base):
    monkeypatch.setattr(gi, '_get_config', lambda: (base, KEY, SECRET))


def run(coro):
    return asyncio.run(coro)


def docs_shape(token='tok-docs', seconds=3600):
    """The answer as morning's developer docs give it."""
    return {'accessToken': token, 'tokenType': 'Bearer', 'expiresAt': int(time.time()) + seconds}


def old_shape(token='tok-old', seconds=3600):
    return {'token': token, 'expires': int(time.time()) + seconds}


def oauth_shape(token='tok-oauth', seconds=3600):
    return {'access_token': token, 'token_type': 'Bearer', 'expires_in': seconds}


# ---------------------------------------------------------------- the address of the call

def test_the_token_addresses_are_the_two_of_the_docs():
    assert gi.GI_TOKEN_URLS == {
        'api.greeninvoice.co.il': TOKEN_URL,
        'sandbox.d.greeninvoice.co.il': SANDBOX_TOKEN_URL,
    }


@pytest.mark.parametrize('base, expected', [
    (BASE, TOKEN_URL),
    (BASE + '/', TOKEN_URL),
    ('https://api.greeninvoice.co.il', TOKEN_URL),
    ('https://API.GreenInvoice.co.il/api/v1', TOKEN_URL),
    ('https://api.greeninvoice.co.il:443/api/v1', TOKEN_URL),
    ('http://api.greeninvoice.co.il/api/v1', TOKEN_URL),
    (SANDBOX_BASE, SANDBOX_TOKEN_URL),
    (SANDBOX_BASE + '/', SANDBOX_TOKEN_URL),
    ('https://SANDBOX.d.greeninvoice.co.il:8443/api/v1', SANDBOX_TOKEN_URL),
])
def test_the_token_address_follows_the_host_of_the_base_address(base, expected):
    assert gi._token_url(base) == expected


@pytest.mark.parametrize('base', [
    UNKNOWN_BASE,
    'https://api.morning.co/api/v1',
    'https://greeninvoice.co.il/api/v1',
    'https://www.greeninvoice.co.il/api/v1',
    'https://xapi.greeninvoice.co.il/api/v1',
    'https://api.greeninvoice.co.il.example.invalid/api/v1',
    'https://api.greeninvoice.co.il@example.invalid/api/v1',
    'https://example.invalid/api.greeninvoice.co.il/api/v1',
    'https://example.invalid/?host=api.greeninvoice.co.il',
    'https://api.greeninvoice.co.il./api/v1',
    'api.greeninvoice.co.il/api/v1',
    '/api/v1',
    'https://',
    'https://[bad',
    '',
    None,
    123,
    b'https://api.greeninvoice.co.il/api/v1',
    ['https://api.greeninvoice.co.il/api/v1'],
])
def test_a_base_address_of_another_host_has_no_token_address(base):
    assert gi._token_url(base) == ''


@pytest.mark.parametrize('base, host', [
    (BASE, 'api.greeninvoice.co.il'),
    ('https://API.GreenInvoice.co.il:8443/api/v1', 'api.greeninvoice.co.il'),
    ('https://someone:pw-in-url@Example.Invalid/x', 'example.invalid'),
    ('example.invalid/api/v1', ''),
    ('https://[bad', ''),
    ('', ''),
    (None, ''),
    (123, ''),
])
def test_the_host_of_a_base_address_is_read_without_the_rest(base, host):
    assert gi._base_host(base) == host


# ---------------------------------------------------------------- the body of the call

def test_the_body_has_grant_type_client_id_and_client_secret():
    assert gi._token_request_body(KEY, SECRET) == NEW_BODY


def test_the_grant_type_is_client_credentials():
    assert gi.GI_TOKEN_GRANT_TYPE == 'client_credentials'
    assert gi._token_request_body('a', 'b')['grant_type'] == 'client_credentials'


@pytest.mark.parametrize('key_id, secret', [('a', 'b'), ('b', 'a'), ('', 'x'), ('id with space', 's/e=c+r&e?t')])
def test_the_body_carries_the_key_id_and_the_secret_as_given(key_id, secret):
    body = gi._token_request_body(key_id, secret)
    assert body['client_id'] == key_id and body['client_secret'] == secret
    assert sorted(body) == ['client_id', 'client_secret', 'grant_type']


def test_the_body_has_none_of_the_old_field_names():
    body = gi._token_request_body(KEY, SECRET)
    assert 'id' not in body and 'secret' not in body


def test_the_body_is_a_new_dict_on_every_call():
    first = gi._token_request_body(KEY, SECRET)
    first['client_id'] = 'changed'
    assert gi._token_request_body(KEY, SECRET) == NEW_BODY


# ---------------------------------------------------------------- reading the answer

@pytest.mark.parametrize('data, expected', [
    ({'accessToken': 'A', 'tokenType': 'Bearer', 'expiresAt': 1_800_003_600}, ('A', 1_800_003_600)),
    ({'accessToken': 'A', 'expiresAt': 1_800_003_600.5}, ('A', 1_800_003_600.5)),
    ({'accessToken': 'A', 'expiresAt': 3600}, ('A', NOW + 3600)),
    ({'accessToken': 'A', 'expiresAt': 1_000_000_000}, ('A', NOW + 1_000_000_000)),
    ({'accessToken': 'A', 'expiresAt': 1_000_000_001}, ('A', 1_000_000_001)),
    ({'accessToken': 'A', 'access_token': 'a', 'token': 't', 'expiresAt': 1_800_003_600}, ('A', 1_800_003_600)),
    ({'accessToken': 'A', 'token': 't', 'expires_in': 60}, ('A', NOW + 60)),
    ({'access_token': 'a', 'token': 't', 'expires_in': 60}, ('a', NOW + 60)),
    ({'accessToken': '', 'access_token': 'a', 'expires_in': 60}, ('a', NOW + 60)),
    ({'accessToken': None, 'access_token': '', 'token': 't', 'expires_in': 60}, ('t', NOW + 60)),
    ({'accessToken': 'A', 'expiresAt': 1_800_003_600, 'expires': 1_800_000_060, 'expires_in': 5}, ('A', 1_800_003_600)),
    ({'accessToken': 'A', 'expiresAt': 1_800_003_600, 'expires_in': 5}, ('A', 1_800_003_600)),
    ({'accessToken': 'A', 'expires': 1_800_000_060, 'expires_in': 5}, ('A', 1_800_000_060)),
    ({'accessToken': 'A', 'expiresAt': 0, 'expires': 1_800_000_060}, ('A', 1_800_000_060)),
    ({'accessToken': 'A', 'expiresAt': -5, 'expires': 900}, ('A', NOW + 900)),
    ({'accessToken': 'A', 'expiresAt': True, 'expires': 900}, ('A', NOW + 900)),
    ({'accessToken': 'A', 'expiresAt': 'soon', 'expires_in': 600}, ('A', NOW + 600)),
    ({'accessToken': 'A', 'expiresAt': None, 'expires_in': 600}, ('A', NOW + 600)),
    ({'accessToken': 'A', 'expires_in': 900}, ('A', NOW + 900)),
    ({'accessToken': 'A'}, ('A', 0)),
    ({'accessToken': 'A', 'tokenType': 'Bearer'}, ('A', 0)),
    ({'accessToken': 'A', 'expiresAt': 0}, ('A', 0)),
    ({'accessToken': 'A', 'expiresAt': -5}, ('A', 0)),
    ({'accessToken': 'A', 'expiresAt': True}, ('A', 0)),
    ({'accessToken': 'A', 'expiresAt': '1800003600'}, ('A', 0)),
    ({'accessToken': 'A', 'expiresAt': [1_800_003_600]}, ('A', 0)),
    ({'accessToken': 'A', 'expiresat': 1_800_003_600}, ('A', 0)),
    ({'token': 't', 'expires': 1_800_003_600}, ('t', 1_800_003_600)),
    ({'token': 't', 'expires': 1_800_003_600.5}, ('t', 1_800_003_600.5)),
    ({'access_token': 'a', 'token_type': 'Bearer', 'expires_in': 3600}, ('a', NOW + 3600)),
    ({'token': 't', 'expires': 3600}, ('t', NOW + 3600)),
    ({'access_token': 'a', 'expires': 1_800_003_600}, ('a', 1_800_003_600)),
    ({'token': 't', 'expires_in': 900}, ('t', NOW + 900)),
    ({'token': 't', 'expires_in': 0.5}, ('t', NOW + 0.5)),
    ({'token': 't', 'expiresAt': 1_800_003_600}, ('t', 1_800_003_600)),
    ({'token': 't', 'expires': 1_800_003_600, 'expires_in': 5}, ('t', 1_800_003_600)),
    ({'token': 't', 'expires': 0, 'expires_in': 600}, ('t', NOW + 600)),
    ({'token': 't', 'expires': 'soon', 'expires_in': 600}, ('t', NOW + 600)),
    ({'token': 't', 'expires': None, 'expires_in': 600}, ('t', NOW + 600)),
    ({'token': 't', 'expires': 1_000_000_000}, ('t', NOW + 1_000_000_000)),
    ({'token': 't', 'expires': 1_000_000_001}, ('t', 1_000_000_001)),
    ({'token': 't'}, ('t', 0)),
    ({'token': 't', 'expires': 0}, ('t', 0)),
    ({'token': 't', 'expires': -5}, ('t', 0)),
    ({'token': 't', 'expires': True}, ('t', 0)),
    ({'token': 't', 'expires': '1800003600'}, ('t', 0)),
    ({'token': 't', 'expires_in': True}, ('t', 0)),
    ({'token': 't', 'expires_in': -1}, ('t', 0)),
    ({'token': 't', 'expires_in': '3600'}, ('t', 0)),
    ({'token': 't', 'expires_in': 0}, ('t', 0)),
    ({'token': 't', 'expires_in': 2_000_000_000}, ('t', NOW + 2_000_000_000)),
    ({'accessToken': 'A', 'expires_in': 0}, ('A', 0)),
    ({'token': 't', 'expires': [1_800_003_600]}, ('t', 0)),
])
def test_the_answer_is_read_in_the_shape_of_the_docs_and_in_the_older_ones(data, expected):
    assert gi._read_token_response(data, NOW) == expected


@pytest.mark.parametrize('data', [
    {}, None, [], 'accessToken', 7, {'jwt': 'x', 'expiresAt': 1_800_003_600}, {'accessToken': ''},
    {'accessToken': None}, {'accesstoken': 'x', 'expiresAt': 1_800_003_600},
    {'accessToken': 123, 'expiresAt': 1_800_003_600}, {'accessToken': {'value': 'A'}}, {'accessToken': ['A']},
    [{'accessToken': 'A'}], {'token': ''}, {'token': None},
    {'access_token': ''}, {'token': 123, 'expires_in': 60}, {'token': {'value': 't'}}, {'access_token': ['a']},
    {'tokenType': 'Bearer', 'expiresAt': 1_800_003_600},
])
def test_an_answer_without_a_usable_token_gives_none(data):
    assert gi._read_token_response(data, NOW) == ('', 0)


def test_reading_changes_nothing_it_is_given():
    data = {'accessToken': 'A', 'tokenType': 'Bearer', 'expiresAt': 1_800_003_600, 'extra': {'k': [1, 2]}}
    before = copy.deepcopy(data)
    gi._read_token_response(data, NOW)
    assert data == before


def test_the_reader_uses_the_time_it_is_given():
    assert gi._read_token_response({'accessToken': 'A', 'expiresAt': 10}, 5.0) == ('A', 15.0)
    assert gi._read_token_response({'token': 't', 'expires_in': 10}, 5.0) == ('t', 15.0)
    assert gi._read_token_response({'token': 't', 'expires': 10}, 5.0) == ('t', 15.0)


# ---------------------------------------------------------------- get_token against the stand-in

def test_the_call_is_one_post_to_the_token_address_with_the_new_body(monkeypatch):
    morning = connect(monkeypatch, Answer(200, docs_shape()))
    assert run(gi.get_token()) == 'tok-docs'
    assert len(morning.calls) == 1
    call = morning.calls[0]
    assert call['method'] == 'POST'
    assert call['url'] == TOKEN_URL
    assert call['json'] == NEW_BODY
    assert call['headers'] is None
    assert morning.timeouts == [15]


def test_the_call_does_not_go_to_the_api_host_or_to_the_old_path(monkeypatch):
    morning = connect(monkeypatch, Answer(200, docs_shape()))
    run(gi.get_token())
    url = morning.calls[0]['url']
    assert not url.startswith(BASE) and 'greeninvoice' not in url and 'account/token' not in url


def test_a_sandbox_base_address_goes_to_the_sandbox_token_address(monkeypatch):
    use_base(monkeypatch, SANDBOX_BASE)
    morning = connect(monkeypatch, Answer(200, docs_shape()), Answer(200, {'id': 'doc-1'}))
    assert run(gi.get_document('doc-1')) == {'id': 'doc-1'}
    assert [c['method'] for c in morning.calls] == ['POST', 'GET']
    assert morning.calls[0]['url'] == SANDBOX_TOKEN_URL and morning.calls[0]['json'] == NEW_BODY
    assert morning.calls[1]['url'] == SANDBOX_BASE + '/documents/doc-1'


@pytest.mark.parametrize('base, host', [
    (UNKNOWN_BASE, 'morning.invalid'),
    ('https://api.morning.co/api/v1', 'api.morning.co'),
    ('https://someone:pw-in-url@Other.Invalid/api/v1', 'other.invalid'),
    ('no-scheme.invalid/api/v1', ''),
    ('https://[bad', ''),
])
def test_a_base_address_of_another_host_raises_and_makes_no_call(monkeypatch, caplog, base, host):
    use_base(monkeypatch, base)
    morning = connect(monkeypatch)
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.get_token())
    assert str(exc.value) == NO_ADDRESS
    assert exc.value.status_code == 0
    assert morning.calls == [] and morning.timeouts == []
    assert f'[GI] Auth failed: no token address is known for host {host!r}' in caplog.text
    assert KEY not in caplog.text and SECRET not in caplog.text and 'pw-in-url' not in caplog.text
    assert gi._cached_token is None and gi._cached_token_expires == 0


def test_a_base_address_of_another_host_stops_the_api_call(monkeypatch):
    use_base(monkeypatch, UNKNOWN_BASE)
    morning = connect(monkeypatch)
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_document('doc-1'))
    assert str(exc.value) == NO_ADDRESS
    assert morning.calls == []


def test_a_token_in_the_shape_of_the_docs_is_kept_until_two_minutes_before_its_end(monkeypatch):
    answer = docs_shape()
    morning = connect(monkeypatch, Answer(200, answer))
    assert run(gi.get_token()) == 'tok-docs'
    assert gi._cached_token == 'tok-docs'
    assert gi._cached_token_expires == answer['expiresAt'] - 120
    assert run(gi.get_token()) == 'tok-docs'
    assert len(morning.calls) == 1


def test_a_token_in_the_old_shape_is_kept_until_two_minutes_before_its_end(monkeypatch):
    answer = old_shape()
    morning = connect(monkeypatch, Answer(200, answer))
    assert run(gi.get_token()) == 'tok-old'
    assert gi._cached_token == 'tok-old'
    assert gi._cached_token_expires == answer['expires'] - 120
    assert run(gi.get_token()) == 'tok-old'
    assert len(morning.calls) == 1


def test_a_token_with_expires_in_is_kept_until_two_minutes_before_its_end(monkeypatch):
    morning = connect(monkeypatch, Answer(200, oauth_shape()))
    before = time.time()
    assert run(gi.get_token()) == 'tok-oauth'
    after = time.time()
    assert gi._cached_token == 'tok-oauth'
    assert before + 3600 - 120 <= gi._cached_token_expires <= after + 3600 - 120
    assert run(gi.get_token()) == 'tok-oauth'
    assert len(morning.calls) == 1


def test_expires_at_given_in_seconds_from_now_is_kept_the_same_way(monkeypatch):
    morning = connect(monkeypatch, Answer(200, {'accessToken': 'tok-rel', 'expiresAt': 3600}))
    before = time.time()
    assert run(gi.get_token()) == 'tok-rel'
    after = time.time()
    assert before + 3600 - 120 <= gi._cached_token_expires <= after + 3600 - 120
    assert run(gi.get_token()) == 'tok-rel'
    assert len(morning.calls) == 1


def test_a_token_without_an_expiry_works_and_is_not_kept(monkeypatch):
    morning = connect(monkeypatch, Answer(200, {'accessToken': 'one'}), Answer(200, {'accessToken': 'two'}))
    assert run(gi.get_token()) == 'one'
    assert gi._cached_token_expires == 0
    assert run(gi.get_token()) == 'two'
    assert len(morning.calls) == 2
    assert [c['url'] for c in morning.calls] == [TOKEN_URL, TOKEN_URL]
    assert [c['json'] for c in morning.calls] == [NEW_BODY, NEW_BODY]


def test_a_token_that_lives_less_than_the_margin_is_not_kept(monkeypatch):
    morning = connect(monkeypatch, Answer(200, docs_shape('short', 60)), Answer(200, docs_shape('next', 3600)))
    assert run(gi.get_token()) == 'short'
    assert run(gi.get_token()) == 'next'
    assert len(morning.calls) == 2


def test_a_kept_token_is_used_without_a_call(monkeypatch):
    morning = connect(monkeypatch)
    monkeypatch.setattr(gi, '_cached_token', 'kept')
    monkeypatch.setattr(gi, '_cached_token_expires', time.time() + 600)
    assert run(gi.get_token()) == 'kept'
    assert morning.calls == []


def test_a_token_past_its_time_is_asked_again(monkeypatch):
    morning = connect(monkeypatch, Answer(200, docs_shape()))
    monkeypatch.setattr(gi, '_cached_token', 'stale')
    monkeypatch.setattr(gi, '_cached_token_expires', time.time() - 1)
    assert run(gi.get_token()) == 'tok-docs'
    assert len(morning.calls) == 1
    assert morning.calls[0]['url'] == TOKEN_URL and morning.calls[0]['json'] == NEW_BODY


@pytest.mark.parametrize('status, body, message', [
    (401, {'error': 'invalid_client', 'error_description': 'Invalid client credentials'},
     'Auth failed: error=invalid_client error_description=Invalid client credentials'),
    (400, {'error': 'invalid_request', 'error_description': 'The request is missing a required parameter'},
     'Auth failed: error=invalid_request error_description=The request is missing a required parameter'),
    (400, {'error': 'unsupported_grant_type', 'error_description': 'The authorization grant type is not supported'},
     'Auth failed: error=unsupported_grant_type error_description=The authorization grant type is not supported'),
    (400, {'error': 'invalid_grant', 'error_description': 'The provided authorization grant is invalid or expired'},
     'Auth failed: error=invalid_grant error_description=The provided authorization grant is invalid or expired'),
    (400, {'error': 'unauthorized_client', 'error_description': 'The client is not authorized to use this grant type'},
     'Auth failed: error=unauthorized_client error_description=The client is not authorized to use this grant type'),
    (401, {'error': 'invalid_client'}, 'Auth failed: error=invalid_client'),
    (401, {'errorCode': 401, 'errorMessage': 'bad credentials'}, 'Auth failed: errorCode=401 errorMessage=bad credentials'),
    (422, {'message': 'no', 'errorCode': 0, 'errorMessage': ''}, 'Auth failed: errorCode=0 message=no'),
    (404, {'message': 'Not Found'}, 'Auth failed: message=Not Found'),
    (404, None, 'Auth failed'),
    (404, NOT_JSON, 'Auth failed'),
    (403, NOT_JSON, 'Auth failed'),
    (500, ['x'], 'Auth failed'),
    (400, {}, 'Auth failed'),
    (400, {'accessToken': 'looks-fine', 'expiresAt': 1_800_003_600}, 'Auth failed'),
    (300, {'accessToken': 'looks-fine', 'expiresAt': 1_800_003_600}, 'Auth failed'),
    (302, {'access_token': 'looks-fine', 'expires_in': 3600}, 'Auth failed'),
    (199, {'token': 'looks-fine', 'expires_in': 3600}, 'Auth failed'),
])
def test_a_refusal_raises_with_the_status_and_what_morning_said(monkeypatch, caplog, status, body, message):
    morning = connect(monkeypatch, Answer(status, body))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.get_token())
    assert str(exc.value) == message
    assert exc.value.status_code == status
    assert ('[GI] Auth failed: status=%d %s' % (status, message[len('Auth failed: '):])) in caplog.text
    assert gi._cached_token is None and gi._cached_token_expires == 0
    assert len(morning.calls) == 1 and morning.calls[0]['url'] == TOKEN_URL


@pytest.mark.parametrize('status', [200, 201, 202, 299])
def test_any_2xx_answer_with_a_token_is_taken(monkeypatch, status):
    morning = connect(monkeypatch, Answer(status, docs_shape('tok-2xx')))
    assert run(gi.get_token()) == 'tok-2xx'
    assert gi._cached_token == 'tok-2xx'
    assert len(morning.calls) == 1


@pytest.mark.parametrize('data, expected', [
    ({'error': 'invalid_client', 'error_description': 'Invalid client credentials'},
     'error=invalid_client error_description=Invalid client credentials'),
    ({'errorCode': 401, 'errorMessage': 'bad credentials'}, 'errorCode=401 errorMessage=bad credentials'),
    ({'message': 'm', 'error_description': 'd', 'error': 'e', 'errorMessage': 'M', 'errorCode': 7},
     'errorCode=7 errorMessage=M error=e error_description=d message=m'),
    ({'errorCode': 0, 'errorMessage': '', 'error': None}, 'errorCode=0'),
    ({'error': {'code': 5}}, "error={'code': 5}"),
    ({'other': 'x', 'accessToken': 'y'}, ''),
    ({}, ''), (None, ''), ([], ''), ('text', ''), (5, ''),
])
def test_the_refusal_is_told_from_the_known_fields_only(data, expected):
    assert gi._auth_refusal_detail(data) == expected


def test_an_answer_that_is_not_json_reads_as_none():
    assert gi._answer_json(Answer(200, NOT_JSON)) is None
    assert gi._answer_json(Answer(200, {'a': 1})) == {'a': 1}
    assert gi._answer_json(Answer(500, None)) is None


@pytest.mark.parametrize('data, expected', [
    ({'b': 1, 'a': 2}, 'a,b'), ({}, ''), (None, 'NoneType'), ([1], 'list'), ('s', 'str'),
    ({str(n): n for n in range(30)}, '0,1,10,11,12,13,14,15,16,17,18,19'), ({1: 'x', 'a': 'y'}, '1,a'),
])
def test_only_the_names_of_the_fields_are_told(data, expected):
    assert gi._answer_fields(data) == expected


def test_what_morning_said_is_cut_short(monkeypatch):
    connect(monkeypatch, Answer(400, {'error_description': 'x' * 500}))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_token())
    assert str(exc.value) == 'Auth failed: error_description=' + 'x' * 120


def test_the_secret_never_comes_back_in_the_refusal(monkeypatch, caplog):
    connect(monkeypatch, Answer(401, {'error': 'invalid_client', 'error_description': 'bad secret ' + SECRET + ' given'}))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.get_token())
    assert str(exc.value) == 'Auth failed: error=invalid_client error_description=bad secret *** given'
    assert SECRET not in caplog.text


@pytest.mark.parametrize('body, fields', [
    ({'expiresAt': 1_800_003_600}, 'expiresAt'),
    ({'tokenType': 'Bearer', 'expiresAt': 1_800_003_600}, 'expiresAt,tokenType'),
    ({'jwt': 'abc-value', 'expires_in': 10}, 'expires_in,jwt'),
    ({'accessToken': '', 'b': 1, 'a': 2}, 'a,accessToken,b'),
    ({'accessToken': 123}, 'accessToken'),
    ({}, ''),
    ([], 'list'),
    (None, 'NoneType'),
    (NOT_JSON, 'NoneType'),
])
def test_an_answer_without_a_token_raises_and_names_only_its_fields(monkeypatch, caplog, body, fields):
    morning = connect(monkeypatch, Answer(200, body))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.get_token())
    assert str(exc.value) == f'Auth response missing token (fields: {fields})'
    assert exc.value.status_code == 0
    assert f'Auth response missing token: status=200 fields={fields}' in caplog.text
    assert 'abc-value' not in str(exc.value) and 'abc-value' not in caplog.text
    assert gi._cached_token is None and gi._cached_token_expires == 0
    assert len(morning.calls) == 1


def test_a_network_error_raises_as_today(monkeypatch):
    morning = connect(monkeypatch, Boom())
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_token())
    assert str(exc.value) == 'Auth request failed: Boom'
    assert gi._cached_token is None
    assert len(morning.calls) == 1 and morning.calls[0]['url'] == TOKEN_URL


def test_no_log_line_holds_the_key_id_the_secret_or_the_token(monkeypatch, caplog):
    with caplog.at_level(logging.DEBUG):
        for shape, token in ((docs_shape, 'tok-docs-value'), (old_shape, 'tok-old-value'), (oauth_shape, 'tok-oauth-value')):
            connect(monkeypatch, Answer(200, shape(token)))
            assert run(gi.get_token()) == token
            monkeypatch.setattr(gi, '_cached_token', None)
        for answer in (Answer(401, {'error': 'invalid_client'}), Answer(200, {'nothing': 1}), Boom()):
            connect(monkeypatch, answer)
            with pytest.raises(GreenInvoiceError):
                run(gi.get_token())
        use_base(monkeypatch, UNKNOWN_BASE)
        connect(monkeypatch)
        with pytest.raises(GreenInvoiceError):
            run(gi.get_token())
    assert caplog.text.count('Token refreshed') == 3 and 'Auth failed: status=401 error=invalid_client' in caplog.text
    assert "no token address is known for host 'morning.invalid'" in caplog.text
    assert SECRET not in caplog.text and KEY not in caplog.text
    assert 'tok-docs-value' not in caplog.text and 'tok-old-value' not in caplog.text
    assert 'tok-oauth-value' not in caplog.text


# ---------------------------------------------------------------- an API call goes on working with the token

def test_an_api_call_goes_to_the_base_address_with_the_token_of_the_docs_shape(monkeypatch):
    morning = connect(monkeypatch, Answer(200, docs_shape()), Answer(200, {'id': 'doc-1'}))
    assert run(gi.get_document('doc-1')) == {'id': 'doc-1'}
    assert [c['method'] for c in morning.calls] == ['POST', 'GET']
    assert morning.calls[0]['url'] == TOKEN_URL and morning.calls[0]['json'] == NEW_BODY
    assert morning.calls[1]['url'] == BASE + '/documents/doc-1'
    assert morning.calls[1]['headers'] == {'Authorization': 'Bearer tok-docs', 'Content-Type': 'application/json'}
    assert morning.timeouts == [15, 30]


def test_an_api_call_carries_the_token_of_the_old_shape(monkeypatch):
    morning = connect(monkeypatch, Answer(200, old_shape()), Answer(200, {'items': []}))
    assert run(gi.search_clients('someone@example.invalid')) is None
    assert morning.calls[0]['url'] == TOKEN_URL
    assert morning.calls[1]['method'] == 'POST' and morning.calls[1]['url'] == BASE + '/clients/search'
    assert morning.calls[1]['json'] == {'email': 'someone@example.invalid', 'page': 1, 'pageSize': 1}
    assert morning.calls[1]['headers']['Authorization'] == 'Bearer tok-old'


def test_a_new_client_is_posted_to_the_base_address(monkeypatch):
    morning = connect(monkeypatch, Answer(200, docs_shape()), Answer(200, {'id': 'client-1'}))
    assert run(gi.create_client('Someone', 'someone@example.invalid')) == {'id': 'client-1'}
    assert morning.calls[1]['method'] == 'POST' and morning.calls[1]['url'] == BASE + '/clients'
    assert morning.calls[1]['headers']['Authorization'] == 'Bearer tok-docs'


def test_a_401_from_the_api_asks_for_a_new_token_at_the_token_address(monkeypatch):
    morning = connect(monkeypatch, Answer(401, {}), Answer(200, docs_shape()), Answer(200, {'id': 'doc-1'}))
    monkeypatch.setattr(gi, '_cached_token', 'stale')
    monkeypatch.setattr(gi, '_cached_token_expires', time.time() + 600)
    assert run(gi.get_document('doc-1')) == {'id': 'doc-1'}
    assert [c['method'] for c in morning.calls] == ['GET', 'POST', 'GET']
    assert morning.calls[0]['headers']['Authorization'] == 'Bearer stale'
    assert morning.calls[1]['url'] == TOKEN_URL and morning.calls[1]['json'] == NEW_BODY
    assert morning.calls[2]['url'] == BASE + '/documents/doc-1'
    assert morning.calls[2]['headers']['Authorization'] == 'Bearer tok-docs'


def test_a_refused_token_stops_the_api_call(monkeypatch):
    refusal = {'error': 'invalid_client', 'error_description': 'Invalid client credentials'}
    morning = connect(monkeypatch, Answer(401, refusal))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_document('doc-1'))
    assert exc.value.status_code == 401
    assert len(morning.calls) == 1 and morning.calls[0]['url'] == TOKEN_URL


def test_without_a_stand_in_answer_no_call_gets_through():
    with pytest.raises(AssertionError):
        run(gi.get_token())
    assert isinstance(gi.httpx, Morning) and len(gi.httpx.calls) == 1


# ---------------------------------------------------------------- the source, read as text

def function_source(name):
    tree = ast.parse(SOURCE)
    nodes = [n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name == name]
    assert len(nodes) == 1, name
    return ast.get_source_segment(SOURCE, nodes[0])


def test_get_token_takes_its_address_and_its_body_from_the_helpers():
    source = function_source('get_token')
    assert source.count('_token_url(base_url)') == 1
    assert source.count('_token_request_body(key_id, secret)') == 1
    assert source.count('client.post(url, json=payload)') == 1
    assert '"client_secret"' not in source and "'client_secret'" not in source
    assert 'http' not in source.replace('httpx', '')


def test_the_old_address_and_the_old_field_names_are_gone_from_the_file():
    assert SOURCE.count('/account/token') == 0
    assert SOURCE.count('"secret":') == 0 and SOURCE.count('"id": key_id') == 0


def test_the_new_field_names_and_the_addresses_are_written_once_in_the_file():
    assert SOURCE.count('client_credentials') == 1
    assert SOURCE.count('"grant_type"') == 1
    assert SOURCE.count('"client_id"') == 1
    assert SOURCE.count('"client_secret"') == 1
    assert SOURCE.count('/idp/v1/oauth/token') == 2
    assert SOURCE.count(TOKEN_URL) == 1 and SOURCE.count(SANDBOX_TOKEN_URL) == 1


def test_an_api_call_still_builds_its_address_from_the_base_address():
    source = function_source('_request')
    assert 'base_url = _get_config()[0]' in source and 'url = f"{base_url}{path}"' in source
    assert '_token_url' not in source


def test_the_service_still_takes_its_settings_from_config_only():
    source = function_source('_get_config')
    assert 'from config import GI_BASE_URL, GI_API_KEY_ID, GI_API_SECRET' in source
