"""The one place that talks to the provider of the AI model.

One request, one answer: no streaming, no tools, no retries, no redirects. What goes out: the model, a limit on the
answer, the system text and the user's text. What comes back to the caller: whether it worked, the text, the token
counts the provider reports, and — when it did not work — the provider's status and the type of its error.
The key is read from the environment of the server at the moment of the call. It goes into the Authorization header
of that one request and nowhere else: it is never returned, stored or logged, and a message of the provider is
scrubbed of anything that is or looks like a key before it leaves this module."""
import json
import os
import re
import time

import httpx

API_URL = 'https://api.anthropic.com/v1/messages'
API_VERSION = '2026-10-21'
KEY_ENV = 'ANTHROPIC_API_KEY'
WORKSPACE_ENV = 'ANTHROPIC_WORKSPACE_ID'  # needed only when the key is scoped to the whole organization
EFFORT = 'low'
TIMEOUT_SECONDS = 20.0
CONNECT_SECONDS = 5.0
MESSAGE_LIMIT = 200
_KEYLIKE = re.compile(r'sk-ant-[A-Za-z0-9_\-]+')
_ERROR_NAME = re.compile(r'[a-z_]{1,40}')

# What to tell a person when a call did not work (the admin page shows it; the provider's own words stay beside it).
_EXPLAIN = {
    'no_key': 'בשרת לא מוגדר מפתח.',
    'timeout': 'ספק המודל לא ענה בזמן. נסה שוב.',
    'network': 'לא הצלחנו להגיע לספק המודל. נסה שוב.',
    'bad_answer': 'ספק המודל ענה, אבל התשובה לא ברורה.',
    'authentication_error': 'ספק המודל לא קיבל את המפתח שבשרת. צריך לבדוק את המפתח.',
    'billing_error': 'בעיית חיוב אצל ספק המודל. ייתכן שהקרדיט נגמר.',
    'permission_error': 'למפתח שבשרת אין הרשאה למודל הזה.',
    'not_found_error': 'ספק המודל לא מכיר את המודל הזה.',
    'rate_limit_error': 'ספק המודל מגביל כרגע את קצב הבקשות. נסה שוב בעוד דקה.',
    'request_too_large': 'הבקשה גדולה מדי.',
    'invalid_request_error': 'ספק המודל דחה את הבקשה.',
    'overloaded_error': 'ספק המודל עמוס כרגע. נסה שוב בעוד כמה דקות.',
    'api_error': 'תקלה אצל ספק המודל. נסה שוב בעוד כמה דקות.',
    'timeout_error': 'תקלה אצל ספק המודל. נסה שוב בעוד כמה דקות.',
}
_OWN_LIMIT = 'You have reached your specified API usage limits'


def scrub(text, key=None) -> str:
    """A message of the provider as it may leave this module: one line, short, with nothing that is or looks like a key."""
    if not isinstance(text, str):
        return ''
    if key:
        text = text.replace(key, '[key]')
    return ' '.join(_KEYLIKE.sub('[key]', text).split())[:MESSAGE_LIMIT]


def build_body(model, system, user_text, max_tokens) -> dict:
    """What is sent. No sampling settings (this API version refuses them), no `thinking` (each model accepts other
    values; left out, every model uses its own default), no tools, no stream."""
    return {'model': model, 'max_tokens': max_tokens, 'system': system,
            'messages': [{'role': 'user', 'content': user_text}], 'output_config': {'effort': EFFORT}}


def build_headers(key) -> dict:
    headers = {'Authorization': 'Bearer ' + key, 'anthropic-version': API_VERSION, 'Content-Type': 'application/json'}
    workspace = (os.environ.get(WORKSPACE_ENV) or '').strip()
    if workspace:
        headers['anthropic-workspace-id'] = workspace
    return headers


def _count(value) -> int:
    return value if type(value) is int and value >= 0 else 0


def _blank(status=None, error=None) -> dict:
    return {'ok': False, 'status': status, 'error': error, 'message': '', 'text': '', 'stop_reason': None,
            'input_tokens': 0, 'output_tokens': 0, 'request_id': None, 'duration_ms': 0}


def read_answer(status, text, request_id=None, key=None) -> dict:
    """The provider's answer, reduced to what the caller may know."""
    out = _blank(status)
    if isinstance(request_id, str) and request_id:
        out['request_id'] = request_id[:80]
    try:
        data = json.loads(text)
    except Exception:
        data = None
    if status != 200:
        err = data.get('error') if isinstance(data, dict) else None
        name = err.get('type') if isinstance(err, dict) else None
        out['error'] = name if isinstance(name, str) and _ERROR_NAME.fullmatch(name) else 'http_error'
        out['message'] = scrub(err.get('message') if isinstance(err, dict) else '', key)
        if not out['request_id'] and isinstance(data, dict) and isinstance(data.get('request_id'), str):
            out['request_id'] = data['request_id'][:80]
        return out
    usage = data.get('usage') if isinstance(data, dict) else None
    if (not isinstance(usage, dict) or data.get('type') != 'message'
            or type(usage.get('input_tokens')) is not int or type(usage.get('output_tokens')) is not int):
        out['error'] = 'bad_answer'
        return out
    blocks = data.get('content') if isinstance(data.get('content'), list) else []
    out['text'] = ''.join(b['text'] for b in blocks
                          if isinstance(b, dict) and b.get('type') == 'text' and isinstance(b.get('text'), str))
    out['stop_reason'] = data.get('stop_reason') if isinstance(data.get('stop_reason'), str) else None
    out['input_tokens'] = (_count(usage.get('input_tokens')) + _count(usage.get('cache_creation_input_tokens'))
                           + _count(usage.get('cache_read_input_tokens')))
    out['output_tokens'] = _count(usage.get('output_tokens'))
    out['ok'] = True
    return out


def explain(answer) -> str:
    """One Hebrew sentence about how a call ended."""
    if answer.get('ok'):
        return 'המודל ענה'
    if answer.get('error') == 'invalid_request_error' and str(answer.get('message') or '').startswith(_OWN_LIMIT):
        return 'הגעת לתקרת השימוש שהוגדרה אצל ספק המודל.'
    return _EXPLAIN.get(answer.get('error'), 'הבדיקה נכשלה.')


async def ask(model, system, user_text, max_tokens, transport=None) -> dict:
    """One request to the provider. Never raises: what went wrong is in 'error'. `transport` is for tests only."""
    started = time.monotonic()
    key = (os.environ.get(KEY_ENV) or '').strip()
    if not key:
        return _blank(error='no_key')
    try:
        body = json.dumps(build_body(model, system, user_text, max_tokens)).encode('utf-8')
        timeout = httpx.Timeout(TIMEOUT_SECONDS, connect=CONNECT_SECONDS)
        async with httpx.AsyncClient(timeout=timeout, transport=transport, follow_redirects=False) as client:
            response = await client.post(API_URL, headers=build_headers(key), content=body)
        answer = read_answer(response.status_code, response.text, response.headers.get('request-id'), key)
    except httpx.TimeoutException:
        answer = _blank(error='timeout')
    except Exception:
        answer = _blank(error='network')
    answer['duration_ms'] = int((time.monotonic() - started) * 1000)
    return answer
