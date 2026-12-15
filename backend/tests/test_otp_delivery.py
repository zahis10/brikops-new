"""656 - the code of an account deletion is really sent, and the reminder settings are outside the payment gate.

Four parts:
  1. schedule_delivery alone (contractor_ops/otp_delivery.py);
  2. the address POST /api/users/me/request-deletion-otp, called as a plain function - with a stand-in
     for the code service, and with the REAL OTPService over a database in memory and a recording
     SMS client: the code that is sent is the code that is accepted;
  3. a code that is refused: the user is told so in the words of the code service;
  4. the list of addresses the payment gate lets through, read from the text of server.py (the server
     is not loaded).

No server, no real database, no network, no SMS. asyncio.run() is used, as in the other test files here.
"""
import ast
import asyncio
import io
import json
import os
import re

import pytest
from fastapi import BackgroundTasks, HTTPException

from contractor_ops import deletion_router
from contractor_ops.otp_delivery import schedule_delivery

PHONE = '+972500000001'
NO_PASSWORD = {'id': 'u1', 'phone_e164': PHONE}
SENT = {'auth_method': 'otp', 'message': 'קוד אימות נשלח', 'expires_in': 600}


def run(coro):
    return asyncio.run(coro)


def made(**more):
    """What request_otp answers when it has made a new code."""
    return {'success': True, 'status': 'queued', 'rid': 'r1', 'expires_in': 600,
            'message': 'קוד אימות נשלח', '_code': '424242', **more}


class Tasks:
    """Stands in for the background tasks of a request: keeps what was scheduled."""

    def __init__(self):
        self.calls = []

    def add_task(self, func, *args, **kwargs):
        self.calls.append((func, args, kwargs))


class Service:
    """Stands in for OTPService: answers what it was told to, and keeps what it was asked."""

    def __init__(self, answer=None, verdict=None):
        self.answer = made() if answer is None else answer
        self.verdict = {'success': True, 'message': 'אומת בהצלחה'} if verdict is None else verdict
        self.asked = []
        self.delivered = []
        self.checked = []

    async def request_otp(self, phone, platform='web'):
        self.asked.append(phone)
        return dict(self.answer)

    async def deliver_otp_background(self, phone, code, rid, platform='web'):
        self.delivered.append((phone, code, rid, platform))

    async def verify_otp(self, phone, code):
        self.checked.append((phone, code))
        return dict(self.verdict)


@pytest.fixture(autouse=True)
def _the_service_of_the_module_is_put_back():
    before = deletion_router._otp_service_ref
    yield
    deletion_router.set_deletion_otp_service(before)


# ---------------------------------------------------------------------------
# 1. schedule_delivery alone
# ---------------------------------------------------------------------------

def test_a_new_code_is_scheduled_once_with_its_phone_code_and_rid():
    tasks, svc, result = Tasks(), Service(), made()
    assert schedule_delivery(tasks, svc, PHONE, result) is True
    assert tasks.calls == [(svc.deliver_otp_background, (PHONE, '424242', 'r1', 'web'), {})]


def test_the_plain_code_is_taken_out_of_the_answer():
    result = made()
    schedule_delivery(Tasks(), Service(), PHONE, result)
    assert '_code' not in result and '424242' not in json.dumps(result)


def test_the_platform_goes_with_the_task():
    tasks, svc = Tasks(), Service()
    schedule_delivery(tasks, svc, PHONE, made(), platform='android')
    assert tasks.calls[0][1] == (PHONE, '424242', 'r1', 'android')


def test_an_answer_without_a_rid_is_scheduled_with_an_empty_one():
    tasks, result = Tasks(), made()
    del result['rid']
    assert schedule_delivery(tasks, Service(), PHONE, result) is True
    assert tasks.calls[0][1] == (PHONE, '424242', '', 'web')


def test_a_code_that_is_already_on_its_way_is_not_sent_again():
    tasks = Tasks()
    result = {'success': True, 'status': 'queued', 'rid': 'r0', 'idempotent': True, 'message': 'קוד אימות כבר בדרך'}
    assert schedule_delivery(tasks, Service(), PHONE, result) is False
    assert tasks.calls == []


def test_an_answer_marked_as_already_on_its_way_is_not_sent_even_with_a_code_in_it():
    tasks, result = Tasks(), made(idempotent=True)
    assert schedule_delivery(tasks, Service(), PHONE, result) is False
    assert tasks.calls == [] and '_code' not in result


@pytest.mark.parametrize('result', [
    {'success': False, 'error': 'rate_limited', 'message': 'נא להמתין 80 שניות לפני שליחה חוזרת.'},
    {'success': False, 'error': 'too_many_attempts', 'message': 'חשבון נעול. נסה שוב מאוחר יותר.'},
    {'success': False, 'error': 'rate_limited', 'message': 'x', '_code': '424242'},
    {'success': True, 'rid': 'r1'},
    {'success': True, 'rid': 'r1', '_code': ''},
    {'success': True, 'rid': 'r1', '_code': None},
    {},
])
def test_nothing_is_scheduled_when_no_new_code_was_made(result):
    tasks = Tasks()
    assert schedule_delivery(tasks, Service(), PHONE, result) is False
    assert tasks.calls == [] and '_code' not in result


def test_the_scheduled_task_is_the_sending_of_the_service():
    tasks, svc = BackgroundTasks(), Service()
    schedule_delivery(tasks, svc, PHONE, made())
    assert svc.delivered == []
    run(tasks())
    assert svc.delivered == [(PHONE, '424242', 'r1', 'web')]


# ---------------------------------------------------------------------------
# 2. the address: POST /api/users/me/request-deletion-otp
# ---------------------------------------------------------------------------

def ask(user, svc, tasks=None):
    deletion_router.set_deletion_otp_service(svc)
    tasks = Tasks() if tasks is None else tasks
    return run(deletion_router.request_deletion_otp(tasks, user=dict(user))), tasks


def test_a_user_without_a_password_gets_the_code_sent_to_his_own_phone():
    svc = Service()
    answer, tasks = ask(NO_PASSWORD, svc)
    assert svc.asked == [PHONE]
    assert tasks.calls == [(svc.deliver_otp_background, (PHONE, '424242', 'r1', 'web'), {})]
    assert answer == SENT


def test_the_answer_of_the_address_never_carries_the_code():
    answer, _ = ask(NO_PASSWORD, Service())
    assert '424242' not in json.dumps(answer, ensure_ascii=False) and '_code' not in answer


def test_a_user_with_a_password_is_asked_for_it_and_no_code_is_made_or_sent():
    svc = Service()
    answer, tasks = ask({'id': 'u2', 'phone_e164': PHONE, 'password_hash': 'x'}, svc)
    assert answer == {'auth_method': 'password', 'message': 'יש להזין סיסמה לאישור'}
    assert svc.asked == [] and tasks.calls == []


def test_a_code_that_is_already_on_its_way_is_answered_and_not_sent_again():
    svc = Service({'success': True, 'status': 'queued', 'rid': 'r0', 'expires_in': 600, 'idempotent': True})
    answer, tasks = ask(NO_PASSWORD, svc)
    assert answer == SENT and tasks.calls == []


@pytest.mark.parametrize('error, status', [('rate_limited', 429), ('too_many_attempts', 429), ('something_else', 422)])
def test_a_refusal_of_the_service_is_a_refusal_and_nothing_is_sent(error, status):
    svc, tasks = Service({'success': False, 'error': error, 'message': 'סירוב'}), Tasks()
    deletion_router.set_deletion_otp_service(svc)
    with pytest.raises(HTTPException) as e:
        run(deletion_router.request_deletion_otp(tasks, user=dict(NO_PASSWORD)))
    assert (e.value.status_code, e.value.detail) == (status, 'סירוב') and tasks.calls == []


def test_a_user_without_a_phone_is_refused_before_a_code_is_made():
    svc, tasks = Service(), Tasks()
    deletion_router.set_deletion_otp_service(svc)
    with pytest.raises(HTTPException) as e:
        run(deletion_router.request_deletion_otp(tasks, user={'id': 'u3'}))
    assert e.value.status_code == 400 and svc.asked == [] and tasks.calls == []


def test_without_a_code_service_the_address_says_so():
    deletion_router.set_deletion_otp_service(None)
    tasks = Tasks()
    with pytest.raises(HTTPException) as e:
        run(deletion_router.request_deletion_otp(tasks, user=dict(NO_PASSWORD)))
    assert e.value.status_code == 503 and tasks.calls == []


class Collection:
    """A collection in memory: only what OTPService asks of one."""

    def __init__(self):
        self.docs = []

    @staticmethod
    def fits(doc, query):
        for key, want in query.items():
            have = doc.get(key)
            if isinstance(want, dict):
                if '$gt' in want and not (have is not None and have > want['$gt']):
                    return False
                if '$gte' in want and not (have is not None and have >= want['$gte']):
                    return False
            elif have != want:
                return False
        return True

    async def find_one(self, query, projection=None):
        for doc in self.docs:
            if self.fits(doc, query):
                return dict(doc)
        return None

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def count_documents(self, query):
        return sum(1 for doc in self.docs if self.fits(doc, query))

    async def update_one(self, query, update):
        for doc in self.docs:
            if self.fits(doc, query):
                doc.update(update.get('$set', {}))
                return

    async def delete_one(self, query):
        for doc in self.docs:
            if self.fits(doc, query):
                self.docs.remove(doc)
                return

    async def delete_many(self, query):
        self.docs = [doc for doc in self.docs if not self.fits(doc, query)]


class Database:
    def __init__(self):
        self.otp_codes = Collection()
        self.otp_metrics = Collection()


class Sms:
    """Stands in for the SMS client: keeps what it was asked to send."""

    enabled = True

    def __init__(self):
        self.sent = []

    async def send_sms(self, to_phone, text, context=''):
        self.sent.append((to_phone, text, context))
        return {'status': 'sent', 'provider_message_id': 'SM-test'}


def real_service():
    from contractor_ops.otp_service import OTPService
    db, sms = Database(), Sms()
    return OTPService(db, sms_client=sms, sms_mode='live', app_mode='prod'), db, sms


def test_with_the_real_service_one_sms_goes_out_and_its_code_is_the_code_that_is_accepted():
    svc, db, sms = real_service()
    answer, tasks = ask(NO_PASSWORD, svc, BackgroundTasks())
    assert answer == SENT
    assert sms.sent == []                       # nothing goes out before the answer does
    assert db.otp_codes.docs[0]['delivery_status'] == 'queued'
    run(tasks())                                # what the server does right after the answer
    assert len(sms.sent) == 1
    to, text, context = sms.sent[0]
    assert (to, context) == (PHONE, 'otp')
    code = re.search(r'\d{6}', text).group(0)
    assert code not in json.dumps(answer, ensure_ascii=False)
    assert db.otp_codes.docs[0]['delivery_status'] == 'sent'
    assert run(svc.verify_otp(PHONE, code))['success'] is True


def test_with_the_real_service_a_second_request_right_away_sends_no_second_sms():
    svc, db, sms = real_service()
    _, first = ask(NO_PASSWORD, svc, BackgroundTasks())
    run(first())
    answer, second = ask(NO_PASSWORD, svc, BackgroundTasks())
    run(second())
    assert answer == SENT and len(sms.sent) == 1


# ---------------------------------------------------------------------------
# 3. a code that is refused
# ---------------------------------------------------------------------------

def check(user, body, svc):
    deletion_router.set_deletion_otp_service(svc)
    return run(deletion_router._verify_auth_for_deletion(dict(user), body, None))


def test_the_right_code_is_checked_against_the_phone_of_the_user_and_passes():
    svc = Service()
    assert check(NO_PASSWORD, {'otp_code': ' 424242 '}, svc) is None
    assert svc.checked == [(PHONE, '424242')]


@pytest.mark.parametrize('verdict', [
    {'success': False, 'error': 'invalid_code', 'message': 'קוד אימות שגוי או שפג תוקפו.'},
    {'success': False, 'error': 'invalid_or_expired', 'message': 'קוד אימות שגוי או שפג תוקפו.'},
    {'success': False, 'error': 'locked', 'message': 'נא לנסות שוב מאוחר יותר.', 'locked_until': 'x'},
    {'success': False, 'error': 'expired', 'message': 'קוד האימות בוטל. נא לבקש קוד חדש.'},
])
def test_a_refused_code_is_answered_in_the_words_of_the_service_not_its_error_key(verdict):
    with pytest.raises(HTTPException) as e:
        check(NO_PASSWORD, {'otp_code': '111111'}, Service(verdict=verdict))
    assert (e.value.status_code, e.value.detail) == (403, verdict['message'])


@pytest.mark.parametrize('verdict', [{'success': False, 'error': 'invalid_code'}, {'success': False, 'error': 'x', 'message': ''}, {}])
def test_a_refusal_without_words_still_gets_hebrew_words(verdict):
    with pytest.raises(HTTPException) as e:
        check(NO_PASSWORD, {'otp_code': '111111'}, Service(verdict=verdict))
    assert (e.value.status_code, e.value.detail) == (403, 'קוד אימות שגוי')


def test_without_a_code_nothing_is_checked():
    svc = Service()
    with pytest.raises(HTTPException) as e:
        check(NO_PASSWORD, {}, svc)
    assert e.value.status_code == 400 and svc.checked == []


def test_with_the_real_service_a_wrong_code_is_refused_in_hebrew_and_the_right_one_still_passes():
    svc, db, sms = real_service()
    _, tasks = ask(NO_PASSWORD, svc, BackgroundTasks())
    run(tasks())
    code = re.search(r'\d{6}', sms.sent[0][1]).group(0)
    wrong = '111111' if code != '111111' else '222222'
    with pytest.raises(HTTPException) as e:
        check(NO_PASSWORD, {'otp_code': wrong}, svc)
    assert (e.value.status_code, e.value.detail) == (403, 'קוד אימות שגוי או שפג תוקפו.')
    assert check(NO_PASSWORD, {'otp_code': code}, svc) is None


# ---------------------------------------------------------------------------
# 4. the payment gate: what it lets through (server.py is read as text, not loaded)
# ---------------------------------------------------------------------------

SERVER = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'server.py')
THE_RULE_OF_THE_GATE = 'exempt = any(request.url.path.startswith(p) for p in PAYWALL_EXEMPT_PREFIXES)'


def server_text():
    return io.open(SERVER, encoding='utf-8').read()


def prefixes():
    for node in ast.parse(server_text()).body:
        if isinstance(node, ast.Assign) and any(getattr(t, 'id', None) == 'PAYWALL_EXEMPT_PREFIXES' for t in node.targets):
            return ast.literal_eval(node.value)
    raise AssertionError('PAYWALL_EXEMPT_PREFIXES is not in server.py')


def let_through(path):
    return any(path.startswith(p) for p in prefixes())      # THE_RULE_OF_THE_GATE


def test_the_gate_still_decides_by_the_rule_this_file_repeats():
    assert server_text().count(THE_RULE_OF_THE_GATE) == 1


def test_the_reminder_settings_of_a_user_are_outside_the_payment_gate():
    assert let_through('/api/users/me/reminder-preferences')


def test_the_list_is_the_list_of_before_and_that_one_address():
    assert prefixes() == (
        '/api/auth/', '/api/billing/', '/api/admin/',
        '/api/debug/', '/api/updates/feed', '/api/webhooks/',
        '/api/users/me/request-deletion', '/api/users/me/request-full-deletion',
        '/api/users/me/cancel-deletion', '/api/users/me/request-deletion-otp',
        '/api/users/me/reminder-preferences',
    )


@pytest.mark.parametrize('path', [
    '/api/users/me/request-deletion-otp', '/api/users/me/request-deletion',
    '/api/users/me/request-full-deletion', '/api/users/me/cancel-deletion',
    '/api/auth/me/whatsapp-notifications', '/api/auth/me/preferred-language', '/api/billing/checkout',
])
def test_what_was_outside_the_gate_is_still_outside(path):
    assert let_through(path)


@pytest.mark.parametrize('path', [
    '/api/tasks', '/api/projects/p1/tasks', '/api/defects/export', '/api/defects/export-list',
    '/api/projects/p1/reminders/digest', '/api/org/transfer/initiate',
    '/api/users/me', '/api/users/me/', '/api/users/me/reminder', '/api/users/u1/reminder-preferences',
    '/api/users/me/deletion-status',
])
def test_what_is_behind_the_gate_stays_behind_it(path):
    assert not let_through(path)
