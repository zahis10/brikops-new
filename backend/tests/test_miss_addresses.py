"""Where Viola did not do well (the oversight, step 1) on the server's own files: the address the app reports to
counts a miss of every signed-in user and keeps a sentence of a super admin alone, and the address of the admin
page is for super admins (contractor_ops/assistant_router.py, assistant_miss.py).

This file loads contractor_ops.router, as tests/test_memory_addresses.py does: it needs the environment of the
workspace, and it connects to nothing - the database is the stand-in of tests/test_assistant_miss.py, and the pace
and the two checks of a super admin are stand-ins too. No server, no real database, no network, no model."""
import pytest
from fastapi import HTTPException

from contractor_ops import assistant_miss as miss
from contractor_ops import assistant_router as ar
from contractor_ops import rate_limit
from contractor_ops import router as main_router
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
    db, pace = FakeDb(), {'ok': True, 'asked': []}

    async def within(kind, key, most, seconds):
        pace['asked'].append((kind, key, most, seconds))
        return pace['ok']

    monkeypatch.setattr(main_router, 'get_db', lambda: db)
    monkeypatch.setattr(main_router, 'is_super_admin_phone', lambda phone: {'matched': phone == '+972500000001'})
    monkeypatch.setattr(rate_limit, 'check_reminder_rate_limit', within)
    return db, pace


ADMIN = {'id': 'the-admin', 'platform_role': 'super_admin', 'phone_e164': '+972500000001'}
MANAGER = {'id': 'u1', 'platform_role': 'none', 'phone_e164': '+972500000002'}
ROLE_ONLY = {'id': 'u2', 'platform_role': 'super_admin', 'phone_e164': '+972500000003'}   # the role without the phone list
PHONE_ONLY = {'id': 'u3', 'platform_role': 'none', 'phone_e164': '+972500000001'}         # the phone list without the role
days = lambda db: {day: {k: v for k, v in doc.items() if k != '_id'} for day, doc in db.assistant_miss_days.docs.items()}
total = lambda db, kind: sum(doc.get(kind, 0) for doc in db.assistant_miss_days.docs.values())


def calls(path, method):
    route = [r for r in ar.router.routes if r.path == path and method in r.methods][0]
    return [d.call for d in route.dependant.dependencies]


def test_the_two_addresses_and_who_they_are_for():
    paths = sorted((route.path, sorted(route.methods)) for route in ar.router.routes if 'miss' in route.path)
    assert paths == [('/api/admin/assistant/misses', ['GET']), ('/api/assistant/miss', ['POST'])]
    assert (ar.MISS_REPORTS, ar.MISS_REPORTS_DAY) == (20, 200)
    assert main_router.require_super_admin in calls('/api/admin/assistant/misses', 'GET')       # the list: super admins alone
    assert main_router.get_current_user in calls('/api/assistant/miss', 'POST') and main_router.require_super_admin not in calls('/api/assistant/miss', 'POST')


def test_of_a_regular_user_only_the_number_is_kept_whatever_his_app_sent(served):
    db, pace = served
    body = {'kind': 'silent', 'why': 'late', 'text': 'מה פתוח באינסטלציה בבניין A', 'did': 'היא פתחה לפי החוקים שלה', 'user_id': 'the-admin', 'platform_role': 'super_admin'}
    for user in (MANAGER, ROLE_ONLY, PHONE_ONLY):
        assert run(ar.assistant_miss(Asked(body), user=user)) == {'ok': True, 'kept': False}
    assert total(db, 'silent') == 3 and db.assistant_misses.docs == {}                           # counted three times; not one sentence was written
    assert sum(doc.get('why', {}).get('late', 0) for doc in db.assistant_miss_days.docs.values()) == 3
    assert all(set(doc) <= {'_id', 'wrong', 'silent', 'cannot', 'why'} for doc in db.assistant_miss_days.docs.values())   # a day holds numbers alone


def test_of_a_super_admin_the_sentence_is_kept_too_and_the_admin_page_reads_it(served):
    db, pace = served
    assert run(ar.assistant_miss(Asked({'kind': 'wrong', 'text': ' ליקויים פתוחים בבניין B ', 'did': 'היא פתחה לפי ה-AI: רשימת הליקויים'}), user=ADMIN)) == {'ok': True, 'kept': True}
    assert run(ar.assistant_miss(Asked({'kind': 'cannot', 'text': 'הסיסמה היא 1234'}), user=ADMIN)) == {'ok': True, 'kept': False}   # counted; a secret is never kept
    assert run(ar.assistant_miss(Asked({'kind': 'silent', 'why': 'busy'}), user=ADMIN)) == {'ok': True, 'kept': False}              # counted; there was no sentence
    assert (total(db, 'wrong'), total(db, 'cannot'), total(db, 'silent')) == (1, 1, 1)
    assert [(i['kind'], i['text'], i['did']) for i in kept(db)] == [('wrong', 'ליקויים פתוחים בבניין B', 'היא פתחה לפי ה-AI: רשימת הליקויים')]
    assert 'the-admin' not in repr(db.assistant_misses.docs) and 'the-admin' not in repr(db.assistant_miss_days.docs)   # nothing of who reported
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
    assert refused.value.status_code == 400 and pace['asked'] == [] and db.assistant_miss_days.docs == {} and db.assistant_misses.docs == {}


def test_a_user_who_reports_too_fast_is_stopped(served):
    db, pace = served
    pace['ok'] = False
    with pytest.raises(HTTPException) as stopped:
        run(ar.assistant_miss(Asked({'kind': 'wrong', 'text': 'מה פתוח'}), user=ADMIN))
    assert stopped.value.status_code == 429 and db.assistant_miss_days.docs == {} and db.assistant_misses.docs == {}
    assert run(ar.assistant_misses(user=ADMIN)) == {'days': 30, 'counts': {'wrong': 0, 'silent': 0, 'cannot': 0}, 'items': []}
