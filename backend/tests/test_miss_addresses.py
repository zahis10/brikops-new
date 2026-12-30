"""Where Viola did not do well (the oversight) on the server's own files: the address the app reports to counts a
miss of every signed-in user, and keeps the sentence of a super admin - and of a user the model is open to who
agreed to a consent text that says so, and of nobody else, whatever his app sent; the address of the admin page is
for super admins (contractor_ops/assistant_router.py, assistant_miss.py, assistant_access.keeps).

This file loads contractor_ops.router, as tests/test_memory_addresses.py does: it needs the environment of the
workspace, and it connects to nothing - the database is the stand-in of tests/test_assistant_miss.py with the three
lists of tests/test_assistant_everyone.py, and the pace, the switches and the two checks of a super admin are
stand-ins too. No server, no real database, no network, no model."""
import pytest
from fastapi import HTTPException

from contractor_ops import assistant_access as acc
from contractor_ops import assistant_miss as miss
from contractor_ops import assistant_router as ar
from contractor_ops import rate_limit
from contractor_ops import router as main_router
from test_assistant_everyone import FakeCollection
from test_assistant_miss import FakeDb, kept, run


class Asked:
    def __init__(self, body):
        self.body = body

    async def json(self):
        if isinstance(self.body, Exception):
            raise self.body
        return self.body


@pytest.fixture
def served(monkeypatch):
    miss._done.update(indexes=False, carried=False)
    db, pace = FakeDb(), {'ok': True, 'asked': [], 'switches': ('all', 'all', True, 'a-model'), 'looked': 0}
    db.assistant_chosen, db.assistant_blocked, db.assistant_consent = FakeCollection(), FakeCollection(), FakeCollection()

    async def within(kind, key, most, seconds):
        pace['asked'].append((kind, key, most, seconds))
        return pace['ok']

    async def switches(_db):
        pace['looked'] += 1
        return pace['switches']

    monkeypatch.setattr(main_router, 'get_db', lambda: db)
    monkeypatch.setattr(main_router, 'is_super_admin_phone', lambda phone: {'matched': phone == '+972500000001'})
    monkeypatch.setattr(rate_limit, 'check_reminder_rate_limit', within)
    monkeypatch.setattr(ar, '_switches', switches)
    return db, pace


ADMIN = {'id': 'the-admin', 'platform_role': 'super_admin', 'phone_e164': '+972500000001'}
MANAGER = {'id': 'u1', 'platform_role': 'none', 'phone_e164': '+972500000002'}
ROLE_ONLY = {'id': 'u2', 'platform_role': 'super_admin', 'phone_e164': '+972500000003'}   # the role without the phone list
PHONE_ONLY = {'id': 'u3', 'platform_role': 'none', 'phone_e164': '+972500000001'}         # the phone list without the role
SAID = {'kind': 'silent', 'why': 'late', 'text': 'מה פתוח באינסטלציה בבניין A', 'did': 'היא פתחה לפי החוקים שלה'}
total = lambda db, kind: sum(doc.get(kind, 0) for doc in db.assistant_miss_days.docs.values())
consent = lambda version: {'_id': 'u1', 'consent_version': version, 'consent_at': '2026-12-30T10:00:00+00:00'}


def calls(path, method):
    route = [r for r in ar.router.routes if r.path == path and method in r.methods][0]
    return [d.call for d in route.dependant.dependencies]


def test_the_two_addresses_and_who_they_are_for():
    paths = sorted((route.path, sorted(route.methods)) for route in ar.router.routes if 'miss' in route.path)
    assert paths == [('/api/admin/assistant/misses', ['GET']), ('/api/assistant/miss', ['POST'])]
    assert (ar.MISS_REPORTS, ar.MISS_REPORTS_DAY) == (20, 200)
    assert main_router.require_super_admin in calls('/api/admin/assistant/misses', 'GET')       # the list: super admins alone
    assert main_router.get_current_user in calls('/api/assistant/miss', 'POST') and main_router.require_super_admin not in calls('/api/assistant/miss', 'POST')


def test_of_a_user_who_did_not_agree_to_it_only_the_number_is_kept_whatever_his_app_sent(served):
    db, pace = served
    body = {**SAID, 'user_id': 'the-admin', 'platform_role': 'super_admin', 'keeps': True, 'consent_version': 2}
    for user in (MANAGER, ROLE_ONLY, PHONE_ONLY):                                                # nobody of them has a consent at all
        assert run(ar.assistant_miss(Asked(body), user=user)) == {'ok': True, 'kept': False}
    db.assistant_consent.docs['u1'] = consent(1)                                                 # he agreed before this step: to sending, not to keeping
    assert run(ar.assistant_miss(Asked(body), user=MANAGER)) == {'ok': True, 'kept': False}
    db.assistant_consent.docs['u1'] = {**consent(None), 'withdrawn_at': '2026-12-30T10:05:00+00:00'}   # he took his consent back
    assert run(ar.assistant_miss(Asked(body), user=MANAGER)) == {'ok': True, 'kept': False}
    for not_a_version in (0, 3, '2', 2.0, True):
        db.assistant_consent.docs['u1'] = consent(not_a_version)
        assert run(ar.assistant_miss(Asked(body), user=MANAGER)) == {'ok': True, 'kept': False}
    assert total(db, 'silent') == 10 and db.assistant_miss_kept.docs == []                       # counted every time; not one sentence was written
    assert all(set(doc) <= {'_id', 'wrong', 'silent', 'cannot', 'why', 'expires_at'} for doc in db.assistant_miss_days.docs.values())   # a day holds numbers alone


def test_of_a_user_who_agreed_to_the_text_that_says_so_the_sentence_is_kept_with_nothing_of_him(served):
    db, pace = served
    db.assistant_consent.docs['u1'] = consent(acc.CONSENT_VERSION)
    assert run(ar.assistant_miss(Asked(SAID), user=MANAGER)) == {'ok': True, 'kept': True}
    assert [(i['kind'], i['why'], i['text'], i['did']) for i in kept(db)] == [('silent', 'late', 'מה פתוח באינסטלציה בבניין A', 'היא פתחה לפי החוקים שלה')]
    assert 'u1' not in repr(db.assistant_miss_kept.docs) and '+972' not in repr(db.assistant_miss_kept.docs)   # nothing of who reported
    db.assistant_consent.docs.clear()
    db.assistant_chosen.docs['u1'] = consent(acc.CONSENT_VERSION)                                # … the same for one of the chosen, whose consent is in the list
    assert run(ar.assistant_miss(Asked({'kind': 'wrong', 'text': 'ליקויים בבניין B'}), user=MANAGER)) == {'ok': True, 'kept': True}
    assert len(db.assistant_miss_kept.docs) == 2


@pytest.mark.parametrize('closed', ['blocked', 'her switch is off', 'the model is off', 'no key', 'only the chosen, and he is not one'])
def test_when_the_model_is_not_open_to_him_nothing_of_his_is_kept_even_with_a_consent(served, closed):
    db, pace = served
    db.assistant_consent.docs['u1'] = consent(acc.CONSENT_VERSION)
    if closed == 'blocked':
        db.assistant_blocked.docs['u1'] = {'_id': 'u1'}
    pace['switches'] = {'her switch is off': ('off', 'all', True, 'm'), 'the model is off': ('all', 'off', True, 'm'), 'no key': ('all', 'all', False, 'm'),
                        'only the chosen, and he is not one': ('all', 'chosen', True, 'm')}.get(closed, pace['switches'])
    assert run(ar.assistant_miss(Asked(SAID), user=MANAGER)) == {'ok': True, 'kept': False}
    assert total(db, 'silent') == 1 and db.assistant_miss_kept.docs == []


def test_a_report_with_no_sentence_asks_nothing_about_the_user(served):
    db, pace = served
    db.assistant_consent.docs['u1'] = consent(acc.CONSENT_VERSION)
    for body in ({'kind': 'cannot'}, {'kind': 'silent', 'why': 'busy'}, {'kind': 'wrong', 'text': 5}, {'kind': 'wrong', 'text': None}):
        assert run(ar.assistant_miss(Asked(body), user=MANAGER)) == {'ok': True, 'kept': False}
    assert pace['looked'] == 0 and (total(db, 'cannot'), total(db, 'silent'), total(db, 'wrong')) == (1, 1, 2)


def test_of_a_super_admin_the_sentence_is_kept_too_and_the_admin_page_reads_it(served):
    db, pace = served
    assert run(ar.assistant_miss(Asked({'kind': 'wrong', 'text': ' ליקויים פתוחים בבניין B ', 'did': 'היא פתחה לפי ה-AI: רשימת הליקויים'}), user=ADMIN)) == {'ok': True, 'kept': True}
    assert run(ar.assistant_miss(Asked({'kind': 'cannot', 'text': 'הסיסמה היא 1234'}), user=ADMIN)) == {'ok': True, 'kept': False}   # counted; a secret is never kept
    assert run(ar.assistant_miss(Asked({'kind': 'silent', 'why': 'busy'}), user=ADMIN)) == {'ok': True, 'kept': False}              # counted; there was no sentence
    assert pace['looked'] == 0                                                                   # a super admin is not looked up in the lists of the consent
    assert (total(db, 'wrong'), total(db, 'cannot'), total(db, 'silent')) == (1, 1, 1)
    assert [(i['kind'], i['text'], i['did']) for i in kept(db)] == [('wrong', 'ליקויים פתוחים בבניין B', 'היא פתחה לפי ה-AI: רשימת הליקויים')]
    assert 'the-admin' not in repr(db.assistant_miss_kept.docs) and 'the-admin' not in repr(db.assistant_miss_days.docs)   # nothing of who reported
    got = run(ar.assistant_misses(user=ADMIN))
    assert got['days'] == 30 and got['counts'] == {'wrong': 1, 'silent': 1, 'cannot': 1}
    assert [(i['kind'], i['text']) for i in got['items']] == [('wrong', 'ליקויים פתוחים בבניין B')] and set(got['items'][0]) == {'id', 'at', 'kind', 'text', 'did'}
    assert {asked[:2] for asked in pace['asked']} == {('assistant_miss_minute', 'the-admin'), ('assistant_miss_day', 'the-admin')}
    assert {asked[2:] for asked in pace['asked']} == {(20, 60), (200, 86400)}                    # reading the list is not held back by the pace


@pytest.mark.parametrize('body', [{}, {'kind': ''}, {'kind': None}, {'kind': 'other'}, {'kind': 5}, {'kind': ['wrong']}, {'text': 'מה פתוח'}, 'x', ['x'], None, ValueError('not json')])
def test_what_is_not_a_miss_is_refused_before_anything_is_counted_or_written(served, body):
    db, pace = served
    with pytest.raises(HTTPException) as refused:
        run(ar.assistant_miss(Asked(body), user=ADMIN))
    assert refused.value.status_code == 400 and pace['asked'] == [] and db.assistant_miss_days.docs == {} and db.assistant_miss_kept.docs == [] and db.log == []


def test_a_user_who_reports_too_fast_is_stopped(served):
    db, pace = served
    pace['ok'] = False
    with pytest.raises(HTTPException) as stopped:
        run(ar.assistant_miss(Asked({'kind': 'wrong', 'text': 'מה פתוח'}), user=ADMIN))
    assert stopped.value.status_code == 429 and db.assistant_miss_days.docs == {} and db.assistant_miss_kept.docs == []
    assert run(ar.assistant_misses(user=ADMIN)) == {'days': 30, 'counts': {'wrong': 0, 'silent': 0, 'cannot': 0}, 'items': []}
