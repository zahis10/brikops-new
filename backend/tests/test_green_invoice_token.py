"""#650-g - the get-token call to morning (Green Invoice), in the structure its API asks for since its update.

Nothing here opens a network connection or a database, and no server is started: inside
contractor_ops/green_invoice_service.py the name httpx is replaced by a stand-in that records what the server
would send and answers what the test tells it to.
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

BASE = 'https://morning.invalid/api/v1'
KEY = 'key-id-123'
SECRET = 'very-secret-value-456'
NEW_BODY = {'id': KEY, 'secret': SECRET, 'grant_type': 'client_credentials'}
NOW = 1_800_000_000.0
NOT_JSON = object()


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


def connect(monkeypatch, *answers):
    morning = Morning(*answers)
    monkeypatch.setattr(gi, 'httpx', morning)
    return morning


def run(coro):
    return asyncio.run(coro)


def old_shape(token='tok-old', seconds=3600):
    return {'token': token, 'expires': int(time.time()) + seconds}


def new_shape(token='tok-new', seconds=3600):
    return {'access_token': token, 'token_type': 'Bearer', 'expires_in': seconds}


# ---------------------------------------------------------------- the body of the call

def test_the_body_has_id_secret_and_grant_type():
    assert gi._token_request_body(KEY, SECRET) == NEW_BODY


def test_the_grant_type_is_client_credentials():
    assert gi.GI_TOKEN_GRANT_TYPE == 'client_credentials'
    assert gi._token_request_body('a', 'b')['grant_type'] == 'client_credentials'


@pytest.mark.parametrize('key_id, secret', [('a', 'b'), ('b', 'a'), ('', 'x'), ('id with space', 's/e=c+r&e?t')])
def test_the_body_carries_id_and_secret_as_given(key_id, secret):
    body = gi._token_request_body(key_id, secret)
    assert body['id'] == key_id and body['secret'] == secret
    assert sorted(body) == ['grant_type', 'id', 'secret']


def test_the_body_is_a_new_dict_on_every_call():
    first = gi._token_request_body(KEY, SECRET)
    first['id'] = 'changed'
    assert gi._token_request_body(KEY, SECRET) == NEW_BODY


# ---------------------------------------------------------------- reading the answer

@pytest.mark.parametrize('data, expected', [
    ({'token': 't', 'expires': 1_800_003_600}, ('t', 1_800_003_600)),
    ({'token': 't', 'expires': 1_800_003_600.5}, ('t', 1_800_003_600.5)),
    ({'access_token': 'a', 'token_type': 'Bearer', 'expires_in': 3600}, ('a', NOW + 3600)),
    ({'token': 't', 'expires': 3600}, ('t', NOW + 3600)),
    ({'access_token': 'a', 'expires': 1_800_003_600}, ('a', 1_800_003_600)),
    ({'token': 't', 'expires_in': 900}, ('t', NOW + 900)),
    ({'token': 't', 'expires_in': 0.5}, ('t', NOW + 0.5)),
    ({'token': 't', 'access_token': 'a', 'expires': 1_800_003_600}, ('t', 1_800_003_600)),
    ({'token': '', 'access_token': 'a', 'expires_in': 60}, ('a', NOW + 60)),
    ({'token': None, 'access_token': 'a', 'expires_in': 60}, ('a', NOW + 60)),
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
    ({'token': 't', 'expires': [1_800_003_600]}, ('t', 0)),
])
def test_the_answer_is_read_in_both_shapes(data, expected):
    assert gi._read_token_response(data, NOW) == expected


@pytest.mark.parametrize('data', [
    {}, None, [], 'token', 7, {'jwt': 'x', 'expires_in': 60}, {'token': ''}, {'token': None}, {'access_token': ''},
    {'token': 123, 'expires_in': 60}, {'token': {'value': 't'}}, {'access_token': ['a']}, [{'token': 't'}],
])
def test_an_answer_without_a_usable_token_gives_none(data):
    assert gi._read_token_response(data, NOW) == ('', 0)


def test_reading_changes_nothing_it_is_given():
    data = {'access_token': 'a', 'expires_in': 3600, 'extra': {'k': [1, 2]}}
    before = copy.deepcopy(data)
    gi._read_token_response(data, NOW)
    assert data == before


def test_the_reader_uses_the_time_it_is_given():
    assert gi._read_token_response({'token': 't', 'expires_in': 10}, 5.0) == ('t', 15.0)
    assert gi._read_token_response({'token': 't', 'expires': 10}, 5.0) == ('t', 15.0)


# ---------------------------------------------------------------- get_token against the stand-in

def test_the_call_is_one_post_with_the_new_body(monkeypatch):
    morning = connect(monkeypatch, Answer(200, old_shape()))
    assert run(gi.get_token()) == 'tok-old'
    assert len(morning.calls) == 1
    call = morning.calls[0]
    assert call['method'] == 'POST'
    assert call['url'] == BASE + '/account/token'
    assert call['json'] == NEW_BODY
    assert call['headers'] is None
    assert morning.timeouts == [15]


def test_a_token_in_the_old_shape_is_kept_until_two_minutes_before_its_end(monkeypatch):
    answer = old_shape()
    morning = connect(monkeypatch, Answer(200, answer))
    assert run(gi.get_token()) == 'tok-old'
    assert gi._cached_token == 'tok-old'
    assert gi._cached_token_expires == answer['expires'] - 120
    assert run(gi.get_token()) == 'tok-old'
    assert len(morning.calls) == 1


def test_a_token_in_the_new_shape_is_kept_until_two_minutes_before_its_end(monkeypatch):
    morning = connect(monkeypatch, Answer(200, new_shape()))
    before = time.time()
    assert run(gi.get_token()) == 'tok-new'
    after = time.time()
    assert gi._cached_token == 'tok-new'
    assert before + 3600 - 120 <= gi._cached_token_expires <= after + 3600 - 120
    assert run(gi.get_token()) == 'tok-new'
    assert len(morning.calls) == 1


def test_expires_given_in_seconds_from_now_is_kept_the_same_way(monkeypatch):
    morning = connect(monkeypatch, Answer(200, {'token': 'tok-rel', 'expires': 3600}))
    before = time.time()
    assert run(gi.get_token()) == 'tok-rel'
    after = time.time()
    assert before + 3600 - 120 <= gi._cached_token_expires <= after + 3600 - 120
    assert run(gi.get_token()) == 'tok-rel'
    assert len(morning.calls) == 1


def test_a_token_without_an_expiry_works_and_is_not_kept(monkeypatch):
    morning = connect(monkeypatch, Answer(200, {'token': 'one'}), Answer(200, {'access_token': 'two'}))
    assert run(gi.get_token()) == 'one'
    assert gi._cached_token_expires == 0
    assert run(gi.get_token()) == 'two'
    assert len(morning.calls) == 2
    assert [c['json'] for c in morning.calls] == [NEW_BODY, NEW_BODY]


def test_a_token_that_lives_less_than_the_margin_is_not_kept(monkeypatch):
    morning = connect(monkeypatch, Answer(200, new_shape('short', 60)), Answer(200, new_shape('next', 3600)))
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
    morning = connect(monkeypatch, Answer(200, new_shape()))
    monkeypatch.setattr(gi, '_cached_token', 'stale')
    monkeypatch.setattr(gi, '_cached_token_expires', time.time() - 1)
    assert run(gi.get_token()) == 'tok-new'
    assert len(morning.calls) == 1 and morning.calls[0]['json'] == NEW_BODY


@pytest.mark.parametrize('status, body, message', [
    (401, {'errorCode': 401, 'errorMessage': 'bad credentials'}, 'Auth failed: errorCode=401 errorMessage=bad credentials'),
    (400, {'error': 'invalid_request', 'error_description': 'grant_type is missing'},
     'Auth failed: error=invalid_request error_description=grant_type is missing'),
    (422, {'message': 'no', 'errorCode': 0, 'errorMessage': ''}, 'Auth failed: errorCode=0 message=no'),
    (403, NOT_JSON, 'Auth failed'),
    (500, ['x'], 'Auth failed'),
    (400, {}, 'Auth failed'),
    (400, {'token': 'looks-fine', 'expires_in': 3600}, 'Auth failed'),
    (404, None, 'Auth failed'),
    (300, {'token': 'looks-fine', 'expires_in': 3600}, 'Auth failed'),
    (302, {'access_token': 'looks-fine', 'expires_in': 3600}, 'Auth failed'),
    (199, {'token': 'looks-fine', 'expires_in': 3600}, 'Auth failed'),
])
def test_a_refusal_raises_with_the_status_and_what_morning_said(monkeypatch, status, body, message):
    morning = connect(monkeypatch, Answer(status, body))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_token())
    assert str(exc.value) == message
    assert exc.value.status_code == status
    assert gi._cached_token is None and gi._cached_token_expires == 0
    assert len(morning.calls) == 1


@pytest.mark.parametrize('status', [200, 201, 202, 299])
def test_any_2xx_answer_with_a_token_is_taken(monkeypatch, status):
    morning = connect(monkeypatch, Answer(status, new_shape('tok-2xx')))
    assert run(gi.get_token()) == 'tok-2xx'
    assert gi._cached_token == 'tok-2xx'
    assert len(morning.calls) == 1


@pytest.mark.parametrize('data, expected', [
    ({'errorCode': 401, 'errorMessage': 'bad credentials'}, 'errorCode=401 errorMessage=bad credentials'),
    ({'message': 'm', 'error_description': 'd', 'error': 'e', 'errorMessage': 'M', 'errorCode': 7},
     'errorCode=7 errorMessage=M error=e error_description=d message=m'),
    ({'errorCode': 0, 'errorMessage': '', 'error': None}, 'errorCode=0'),
    ({'error': {'code': 5}}, "error={'code': 5}"),
    ({'other': 'x', 'token': 'y'}, ''),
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
    connect(monkeypatch, Answer(400, {'errorMessage': 'x' * 500}))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_token())
    assert str(exc.value) == 'Auth failed: errorMessage=' + 'x' * 120


def test_the_secret_never_comes_back_in_the_refusal(monkeypatch, caplog):
    connect(monkeypatch, Answer(400, {'message': 'bad secret ' + SECRET + ' given'}))
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GreenInvoiceError) as exc:
            run(gi.get_token())
    assert str(exc.value) == 'Auth failed: message=bad secret *** given'
    assert SECRET not in caplog.text


@pytest.mark.parametrize('body, fields', [
    ({'expires': 1_800_003_600}, 'expires'),
    ({'jwt': 'abc-value', 'expires_in': 10}, 'expires_in,jwt'),
    ({'token': '', 'b': 1, 'a': 2}, 'a,b,token'),
    ({'token': 123}, 'token'),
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
    assert len(morning.calls) == 1


def test_no_log_line_holds_the_secret_or_the_token(monkeypatch, caplog):
    with caplog.at_level(logging.DEBUG):
        connect(monkeypatch, Answer(200, old_shape('tok-old-value')))
        run(gi.get_token())
        monkeypatch.setattr(gi, '_cached_token', None)
        connect(monkeypatch, Answer(200, new_shape('tok-new-value')))
        run(gi.get_token())
        monkeypatch.setattr(gi, '_cached_token', None)
        for answer in (Answer(401, {'errorMessage': 'no'}), Answer(200, {'nothing': 1}), Boom()):
            connect(monkeypatch, answer)
            with pytest.raises(GreenInvoiceError):
                run(gi.get_token())
    assert 'Token refreshed' in caplog.text and 'Auth failed: status=401 errorMessage=no' in caplog.text
    assert SECRET not in caplog.text
    assert 'tok-old-value' not in caplog.text and 'tok-new-value' not in caplog.text


# ---------------------------------------------------------------- an API call goes on working with the token

def test_an_api_call_carries_the_token_of_the_new_shape(monkeypatch):
    morning = connect(monkeypatch, Answer(200, new_shape()), Answer(200, {'id': 'doc-1'}))
    assert run(gi.get_document('doc-1')) == {'id': 'doc-1'}
    assert [c['method'] for c in morning.calls] == ['POST', 'GET']
    assert morning.calls[0]['url'] == BASE + '/account/token' and morning.calls[0]['json'] == NEW_BODY
    assert morning.calls[1]['url'] == BASE + '/documents/doc-1'
    assert morning.calls[1]['headers']['Authorization'] == 'Bearer tok-new'


def test_an_api_call_carries_the_token_of_the_old_shape(monkeypatch):
    morning = connect(monkeypatch, Answer(200, old_shape()), Answer(200, {'items': []}))
    assert run(gi.search_clients('someone@example.invalid')) is None
    assert morning.calls[1]['method'] == 'POST' and morning.calls[1]['url'] == BASE + '/clients/search'
    assert morning.calls[1]['headers']['Authorization'] == 'Bearer tok-old'


def test_a_401_from_the_api_asks_for_a_new_token_in_the_new_structure(monkeypatch):
    morning = connect(monkeypatch, Answer(401, {}), Answer(200, new_shape()), Answer(200, {'id': 'doc-1'}))
    monkeypatch.setattr(gi, '_cached_token', 'stale')
    monkeypatch.setattr(gi, '_cached_token_expires', time.time() + 600)
    assert run(gi.get_document('doc-1')) == {'id': 'doc-1'}
    assert [c['method'] for c in morning.calls] == ['GET', 'POST', 'GET']
    assert morning.calls[0]['headers']['Authorization'] == 'Bearer stale'
    assert morning.calls[1]['json'] == NEW_BODY
    assert morning.calls[2]['headers']['Authorization'] == 'Bearer tok-new'


def test_a_refused_token_stops_the_api_call(monkeypatch):
    morning = connect(monkeypatch, Answer(401, {'errorMessage': 'no'}))
    with pytest.raises(GreenInvoiceError) as exc:
        run(gi.get_document('doc-1'))
    assert exc.value.status_code == 401
    assert len(morning.calls) == 1


# ---------------------------------------------------------------- the source, read as text

def function_source(name):
    tree = ast.parse(SOURCE)
    nodes = [n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name == name]
    assert len(nodes) == 1, name
    return ast.get_source_segment(SOURCE, nodes[0])


def test_get_token_builds_its_body_with_the_helper_and_writes_none_by_hand():
    source = function_source('get_token')
    assert source.count('_token_request_body(key_id, secret)') == 1
    assert '"secret":' not in source and "'secret':" not in source
    assert source.count('/account/token') == 1


def test_the_grant_type_is_written_once_in_the_file():
    assert SOURCE.count('client_credentials') == 1
    assert SOURCE.count('"grant_type"') == 1


def test_the_service_still_takes_its_settings_from_config_only():
    source = function_source('_get_config')
    assert 'from config import GI_BASE_URL, GI_API_KEY_ID, GI_API_SECRET' in source
