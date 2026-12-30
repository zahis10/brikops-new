"""The consent to the AI model, now that its text also says what is kept (contractor_ops/assistant_access.py,
assistant_everyone.py, and the three addresses of assistant_router.py).

Zahi: "לאשר פעם אחת שימוש וזהו" - nobody who agreed is asked again. So the text of today is number 2, a consent to
text 1 still stands for SENDING a sentence to the model, and only a consent to a text that says so lets a sentence be
KEPT. Each consent is kept with the number of the text the person was shown - an app of before this step shows
text 1.

This file loads contractor_ops.router, as tests/test_miss_addresses.py does; the database is the stand-in of
tests/test_assistant_everyone.py, and the switches and the audit are stand-ins. No server, no network, no model."""
import pytest
from fastapi import HTTPException

from contractor_ops import assistant_access as acc
from contractor_ops import assistant_everyone as ev
from contractor_ops import assistant_router as ar
from contractor_ops import router as main_router
from test_assistant_everyone import FakeDb, run

doc = lambda version: {'_id': 'u1', 'consent_version': version, 'consent_at': '2026-12-30T10:00:00+00:00'}
USER = {'id': 'u1', 'platform_role': 'none'}


class Asked:
    def __init__(self, body):
        self.body = body

    async def json(self):
        return self.body


@pytest.fixture
def served(monkeypatch):
    db, said = FakeDb(), {'switches': ('all', 'all', True, 'a-model'), 'audit': []}

    async def switches(_db):
        return said['switches']

    async def audit(_db, event_type, actor_id, payload):
        said['audit'].append((event_type, actor_id, payload))

    monkeypatch.setattr(main_router, 'get_db', lambda: db)
    monkeypatch.setattr(ar, '_switches', switches)
    monkeypatch.setattr(ar, '_audit', audit)
    return db, said


def test_the_three_numbers():
    assert (acc.CONSENT_VERSION, acc.SENDS_SINCE, acc.KEEPS_SINCE) == (2, 1, 2) and ev.CONSENT_VERSION is acc.CONSENT_VERSION
    assert acc.SENDS_SINCE <= acc.KEEPS_SINCE <= acc.CONSENT_VERSION                       # a text that keeps is a text that sends


@pytest.mark.parametrize('version,stands,kept', [(1, True, False), (2, True, True), (0, False, False), (3, False, False), (None, False, False),
                                                 ('2', False, False), (2.0, False, False), (True, False, False), ([2], False, False)])
def test_which_consent_stands_for_sending_and_which_for_keeping(version, stands, kept):
    assert acc.known(version) is stands
    assert acc.agreed(doc(version)) is stands and acc.keeps(doc(version)) is kept
    for not_a_document in (None, 'u1', 2, [doc(2)]):
        assert acc.agreed(not_a_document) is False and acc.keeps(not_a_document) is False


@pytest.mark.parametrize('version', [1, 2])
def test_a_consent_is_kept_with_the_number_of_the_text_that_was_shown(version):
    db = FakeDb()
    run(ev.keep_consent(db, 'u9', version))
    assert db.assistant_consent.docs['u9']['consent_version'] == version
    run(acc.add_chosen(db, 'u1', 'admin-1'))
    assert run(acc.agree(db, 'u1', version)) is True and db.assistant_chosen.docs['u1']['consent_version'] == version
    assert run(ev.carry_consent(db, run(acc.get_chosen(db, 'u1')))) is True                  # off the list: his consent goes with him, with its own number
    assert db.assistant_consent.docs['u1']['consent_version'] == version


@pytest.mark.parametrize('version', [0, 3, '2', 2.0, True, None, [2]])
def test_a_number_that_is_not_of_a_text_that_stands_is_refused_everywhere(served, version):
    db, said = served
    run(acc.add_chosen(db, 'u1', 'admin-1'))
    for call in (lambda: ev.keep_consent(db, 'u9', version), lambda: acc.agree(db, 'u1', version)):
        with pytest.raises(ValueError):
            run(call())
    with pytest.raises(HTTPException) as refused:
        run(ar.assistant_agree(Asked({'version': version}), user=USER))
    assert refused.value.status_code == 400 and db.assistant_consent.docs == {} and said['audit'] == []
    assert not acc.agreed(run(acc.get_chosen(db, 'u1')))


def test_what_the_app_is_told_about_the_user(served):
    db, said = served
    assert run(ar.assistant_access(user=USER)) == {'chosen': False, 'model': True, 'consent': False, 'consent_version': 2, 'keeps': False}
    db.assistant_consent.docs['u1'] = doc(1)                                                 # he agreed before this step
    assert run(ar.assistant_access(user=USER)) == {'chosen': False, 'model': True, 'consent': True, 'consent_version': 2, 'keeps': False}
    db.assistant_consent.docs['u1'] = doc(2)
    assert run(ar.assistant_access(user=USER)) == {'chosen': False, 'model': True, 'consent': True, 'consent_version': 2, 'keeps': True}
    db.assistant_consent.docs.clear()
    db.assistant_chosen.docs['u1'] = doc(2)                                                  # one of the chosen: his consent is in the list
    assert run(ar.assistant_access(user=USER)) == {'chosen': True, 'model': True, 'consent': True, 'consent_version': 2, 'keeps': True}


def test_an_app_of_before_agrees_to_text_one_and_the_app_of_today_to_text_two(served):
    db, said = served
    assert run(ar.assistant_agree(Asked({'version': 1}), user=USER)) == {'ok': True, 'consent': True, 'consent_version': 2, 'keeps': False}
    assert db.assistant_consent.docs['u1']['consent_version'] == 1 and run(ar.assistant_access(user=USER))['keeps'] is False
    assert run(ar.assistant_agree(Asked({'version': 2}), user=USER)) == {'ok': True, 'consent': True, 'consent_version': 2, 'keeps': True}   # "מסכים גם לשמירה"
    assert db.assistant_consent.docs['u1']['consent_version'] == 2 and run(ar.assistant_access(user=USER))['keeps'] is True
    assert [a[2] for a in said['audit']] == [{'agreed': True, 'version': 1}, {'agreed': True, 'version': 2}]   # the record says which text
    assert run(ar.assistant_withdraw(user=USER)) == {'ok': True, 'consent': False, 'consent_version': 2, 'keeps': False}
    assert run(ar.assistant_access(user=USER)) == {'chosen': False, 'model': True, 'consent': False, 'consent_version': 2, 'keeps': False}


def test_nobody_agrees_where_the_model_is_not_open_to_him(served):
    db, said = served
    said['switches'] = ('all', 'off', True, 'a-model')
    with pytest.raises(HTTPException) as refused:
        run(ar.assistant_agree(Asked({'version': 2}), user=USER))
    assert refused.value.status_code == 403 and db.assistant_consent.docs == {}
