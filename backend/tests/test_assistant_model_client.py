import asyncio
import json

import httpx
import pytest

from contractor_ops import assistant_model
from contractor_ops import assistant_model_client as client

MARK = 'TEST-KEY-MARKER-0123456789'
LOOKS_LIKE_A_KEY = 'sk-' + 'ant-' + 'api03-AAAA_bbbb-1234'   # put together here, so that no file holds anything in the shape of a key
SONNET = 'claude-sonnet-5-5'
GOOD = {'id': 'msg_1', 'type': 'message', 'role': 'assistant', 'model': SONNET, 'stop_reason': 'end_turn', 'stop_sequence': None,
        'content': [{'type': 'thinking', 'thinking': 'hidden', 'signature': 's'}, {'type': 'text', 'text': 'OK'}],
        'usage': {'input_tokens': 12, 'output_tokens': 6}}


@pytest.fixture(autouse=True)
def the_key(monkeypatch):
    monkeypatch.setenv(client.KEY_ENV, MARK)
    monkeypatch.delenv(client.WORKSPACE_ENV, raising=False)


def provider(status=200, body=GOOD, headers=None, seen=None, error=None):
    """A stand-in for the provider: answers every request the same way, and keeps what it was sent."""
    def handler(request):
        if seen is not None:
            seen.append(request)
        if error is not None:
            raise error
        text = body if isinstance(body, str) else json.dumps(body)
        return httpx.Response(status, text=text, headers=headers or {})
    return httpx.MockTransport(handler)


def ask(transport, model=SONNET, max_tokens=64):
    return asyncio.run(client.ask(model, 'SYSTEM-TEXT', 'USER-TEXT', max_tokens, transport=transport))


def test_where_the_request_goes_and_the_name_of_the_key():
    assert client.API_URL == 'https://api.anthropic.com/v1/messages'
    assert client.API_VERSION == '2026-10-21'
    assert client.KEY_ENV == assistant_model.KEY_ENV == 'ANTHROPIC_API_KEY'
    assert client.TIMEOUT_SECONDS <= 30 and client.EFFORT == 'low'


def test_what_is_sent_and_what_is_never_sent():
    body = client.build_body(SONNET, 'SYSTEM-TEXT', 'USER-TEXT', 64)
    assert body == {'model': SONNET, 'max_tokens': 64, 'system': 'SYSTEM-TEXT',
                    'messages': [{'role': 'user', 'content': 'USER-TEXT'}], 'output_config': {'effort': 'low'}}
    assert not {'temperature', 'top_p', 'top_k', 'thinking', 'stream', 'tools', 'tool_choice', 'metadata'} & set(body)


def test_the_headers(monkeypatch):
    assert client.build_headers(MARK) == {'Authorization': 'Bearer ' + MARK, 'anthropic-version': '2026-10-21',
                                          'Content-Type': 'application/json'}
    monkeypatch.setenv(client.WORKSPACE_ENV, '  wrkspc_1  ')
    assert client.build_headers(MARK)['anthropic-workspace-id'] == 'wrkspc_1'
    monkeypatch.setenv(client.WORKSPACE_ENV, '   ')
    assert 'anthropic-workspace-id' not in client.build_headers(MARK)


def test_a_call_that_works():
    seen = []
    out = ask(provider(headers={'request-id': 'req_abc'}, seen=seen))
    assert {k: out[k] for k in ('ok', 'status', 'error', 'message', 'text', 'stop_reason', 'input_tokens', 'output_tokens', 'request_id')} == {
        'ok': True, 'status': 200, 'error': None, 'message': '', 'text': 'OK', 'stop_reason': 'end_turn',
        'input_tokens': 12, 'output_tokens': 6, 'request_id': 'req_abc'}
    assert type(out['duration_ms']) is int and out['duration_ms'] >= 0
    assert len(seen) == 1
    request = seen[0]
    assert request.method == 'POST' and str(request.url) == 'https://api.anthropic.com/v1/messages'
    assert request.headers['authorization'] == 'Bearer ' + MARK and request.headers['anthropic-version'] == '2026-10-21'
    assert request.headers['content-type'] == 'application/json'
    assert 'x-api-key' not in request.headers and 'anthropic-workspace-id' not in request.headers
    assert json.loads(request.content) == client.build_body(SONNET, 'SYSTEM-TEXT', 'USER-TEXT', 64)


def test_tokens_of_a_cache_are_counted_as_input():
    usage = {'input_tokens': 12, 'output_tokens': 6, 'cache_creation_input_tokens': 3, 'cache_read_input_tokens': 5,
             'output_tokens_details': {'thinking_tokens': 4}, 'service_tier': 'standard'}
    out = ask(provider(body={**GOOD, 'usage': usage}))
    assert out['ok'] is True and out['input_tokens'] == 20 and out['output_tokens'] == 6


def test_an_answer_that_stopped_at_the_limit_before_any_text():
    out = ask(provider(body={**GOOD, 'content': [{'type': 'thinking', 'thinking': 'x', 'signature': 's'}], 'stop_reason': 'max_tokens'}))
    assert out['ok'] is True and out['text'] == '' and out['stop_reason'] == 'max_tokens' and out['output_tokens'] == 6
    out = ask(provider(body={**GOOD, 'content': [{'type': 'text', 'text': 'A'}, {'type': 'tool_use', 'id': 't'}, {'type': 'text', 'text': 'B'}, 'x', {'type': 'text', 'text': 5}]}))
    assert out['text'] == 'AB'


@pytest.mark.parametrize('status,name', [(400, 'invalid_request_error'), (401, 'authentication_error'), (402, 'billing_error'),
                                         (403, 'permission_error'), (404, 'not_found_error'), (413, 'request_too_large'),
                                         (429, 'rate_limit_error'), (500, 'api_error'), (504, 'timeout_error'), (529, 'overloaded_error')])
def test_a_refusal_of_the_provider(status, name):
    body = {'type': 'error', 'error': {'type': name, 'message': 'something  went\nwrong'}, 'request_id': 'req_err'}
    out = ask(provider(status=status, body=body))
    assert (out['ok'], out['status'], out['error'], out['message'], out['request_id']) == (False, status, name, 'something went wrong', 'req_err')
    assert out['text'] == '' and out['input_tokens'] == 0 and out['output_tokens'] == 0


@pytest.mark.parametrize('status,body', [(502, '<html>Bad Gateway</html>'), (500, ''), (400, '[1, 2]'), (400, '{"error": "text"}'),
                                         (400, '{"type": "error", "error": {"type": "Not A Name!", "message": 7}}'),
                                         (302, ''), (201, json.dumps(GOOD))])
def test_an_error_that_is_not_in_the_usual_shape(status, body):
    out = ask(provider(status=status, body=body))
    assert (out['ok'], out['status'], out['error'], out['message']) == (False, status, 'http_error', '')


@pytest.mark.parametrize('body', ['not json', '[]', 'null', '{}', json.dumps({**GOOD, 'usage': None}),
                                  json.dumps({**GOOD, 'usage': {'input_tokens': '12', 'output_tokens': 6}}),
                                  json.dumps({**GOOD, 'usage': {'input_tokens': 12}}),
                                  json.dumps({**GOOD, 'usage': {'input_tokens': True, 'output_tokens': 6}}),
                                  json.dumps({**GOOD, 'type': 'error'})])
def test_a_200_that_cannot_be_read(body):
    out = ask(provider(body=body))
    assert (out['ok'], out['status'], out['error'], out['text']) == (False, 200, 'bad_answer', '')


@pytest.mark.parametrize('error,name', [(httpx.ReadTimeout('slow'), 'timeout'), (httpx.ConnectTimeout('slow'), 'timeout'),
                                        (httpx.ConnectError('down'), 'network'), (httpx.ReadError('cut'), 'network'),
                                        (RuntimeError('anything'), 'network')])
def test_no_answer_at_all(error, name):
    out = ask(provider(error=error))
    assert (out['ok'], out['status'], out['error'], out['message'], out['text']) == (False, None, name, '', '')
    assert type(out['duration_ms']) is int


@pytest.mark.parametrize('value', [None, '', '   '])
def test_without_a_key_nothing_is_sent(monkeypatch, value):
    seen = []
    if value is None:
        monkeypatch.delenv(client.KEY_ENV)
    else:
        monkeypatch.setenv(client.KEY_ENV, value)
    out = ask(provider(seen=seen))
    assert (out['ok'], out['status'], out['error']) == (False, None, 'no_key') and seen == []


def test_a_redirect_is_not_followed():
    seen = []
    out = ask(provider(status=302, body='', headers={'location': 'https://elsewhere.example/v1/messages'}, seen=seen))
    assert len(seen) == 1 and (out['ok'], out['status'], out['error']) == (False, 302, 'http_error')


def test_the_key_never_comes_back():
    echo = f'bad key {MARK} and {LOOKS_LIKE_A_KEY} were sent'
    for transport in (provider(), provider(status=401, body={'type': 'error', 'error': {'type': 'authentication_error', 'message': echo}}),
                      provider(error=httpx.ConnectError(MARK)), provider(body='not json ' + MARK)):
        out = ask(transport)
        assert MARK not in json.dumps(out) and 'sk-ant-' not in json.dumps(out)
    out = ask(provider(status=401, body={'type': 'error', 'error': {'type': 'authentication_error', 'message': echo}}))
    assert out['message'] == 'bad key [key] and [key] were sent'


def test_a_message_of_the_provider_is_cut_short_and_cleaned():
    assert client.scrub(None) == '' and client.scrub(7) == '' and client.scrub(['x']) == ''
    assert client.scrub(' a\n\n b\t c ') == 'a b c'
    assert len(client.scrub('x' * 5000)) == 200
    assert client.scrub('key=' + LOOKS_LIKE_A_KEY, None) == 'key=[key]'


def test_one_sentence_for_every_ending():
    assert client.explain({'ok': True}) == 'המודל ענה'
    sentences = {name: client.explain({'ok': False, 'error': name, 'message': ''}) for name in (
        'no_key', 'timeout', 'network', 'bad_answer', 'authentication_error', 'billing_error', 'permission_error', 'not_found_error',
        'rate_limit_error', 'request_too_large', 'invalid_request_error', 'overloaded_error', 'api_error', 'timeout_error')}
    assert all(any('א' <= ch <= 'ת' for ch in s) for s in sentences.values()) and 'הבדיקה נכשלה.' not in sentences.values()
    assert sentences['authentication_error'] == 'ספק המודל לא קיבל את המפתח שבשרת. צריך לבדוק את המפתח.'
    assert sentences['billing_error'] == 'בעיית חיוב אצל ספק המודל. ייתכן שהקרדיט נגמר.'
    assert client.explain({'ok': False, 'error': 'http_error'}) == 'הבדיקה נכשלה.'
    assert client.explain({'ok': False, 'error': None}) == 'הבדיקה נכשלה.'
    own = {'ok': False, 'error': 'invalid_request_error', 'message': 'You have reached your specified API usage limits. You will regain access on 2027-01-01.'}
    assert client.explain(own) == 'הגעת לתקרת השימוש שהוגדרה אצל ספק המודל.'
    assert client.explain({'ok': False, 'error': 'invalid_request_error', 'message': 'max_tokens: must be at least 1'}) == 'ספק המודל דחה את הבקשה.'
