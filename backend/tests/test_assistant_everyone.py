"""#676a — the model for everybody: the users the super admin blocked, and the consent of a user who is not on the list of the chosen (contractor_ops/assistant_everyone.py)."""
import asyncio

import pytest

from contractor_ops import assistant_access as acc
from contractor_ops import assistant_everyone as ev
from contractor_ops import assistant_model as am
from contractor_ops import assistant_model_usage as usage


class Result:
    def __init__(self, matched=0, deleted=0):
        self.matched_count, self.deleted_count = matched, deleted


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    def sort(self, key, direction):
        self.docs = sorted(self.docs, key=lambda d: d.get(key) or '', reverse=direction < 0)
        return self

    async def to_list(self, length):
        return [dict(d) for d in self.docs[:length]]


class FakeCollection:
    """The calls that are made on a list of this file, kept in a dict by _id."""

    def __init__(self):
        self.docs = {}

    async def find_one(self, query, projection=None):
        doc = self.docs.get(query['_id'])
        return dict(doc) if doc is not None else None

    def find(self, query):
        if query == {}:
            return Cursor(list(self.docs.values()))
        assert set(query) == {'_id'} and set(query['_id']) == {'$in'}
        return Cursor([d for d in self.docs.values() if d['_id'] in query['_id']['$in']])

    async def count_documents(self, query):
        assert query == {}
        return len(self.docs)

    async def update_one(self, query, update, upsert=False):
        doc = self.docs.get(query['_id'])
        if doc is None:
            if not upsert:
                return Result(matched=0)
            doc = {'_id': query['_id'], **update.get('$setOnInsert', {})}
            self.docs[query['_id']] = doc
            doc.update(update.get('$set', {}))
            return Result(matched=0)
        doc.update(update.get('$set', {}))
        return Result(matched=1)

    async def delete_one(self, query):
        return Result(deleted=1 if self.docs.pop(query['_id'], None) is not None else 0)


class FakeDb:
    def __init__(self):
        self.assistant_chosen = FakeCollection()
        self.assistant_blocked = FakeCollection()
        self.assistant_consent = FakeCollection()


def run(coro):
    return asyncio.run(coro)


def test_the_switch_of_the_model_has_all_and_the_cap_goes_up_to_a_hundred():
    assert am.MODEL_MODES == ('off', 'admin', 'chosen', 'all') and am.coerce_model_mode({'value': 'all'}) == 'all'
    assert usage.CAPS_USD == (1, 2, 5, 10, 20, 50, 100) and usage.coerce_cap({'value': 100}) == 100 and usage.DEFAULT_CAP_USD == 5
    assert ev.MAX_BLOCKED == 200 and ev.CONSENT_VERSION is acc.CONSENT_VERSION


def test_block_list_and_open_again():
    db = FakeDb()
    assert run(ev.is_blocked(db, 'u1')) is False and run(ev.list_blocked(db)) == []
    assert run(ev.add_blocked(db, 'u1', 'admin-1')) == 'added'
    assert run(ev.add_blocked(db, 'u2', 'admin-1')) == 'added'
    assert run(ev.add_blocked(db, 'u1', 'admin-2')) == 'already'
    assert run(ev.is_blocked(db, 'u1')) is True and run(ev.is_blocked(db, 'u3')) is False
    listed = run(ev.list_blocked(db))
    assert [d['_id'] for d in listed] == ['u1', 'u2'] and listed[0]['added_by'] == 'admin-1' and set(listed[0]) == {'_id', 'added_at', 'added_by'}
    assert run(ev.remove_blocked(db, 'u1')) is True and run(ev.remove_blocked(db, 'u1')) is False
    assert run(ev.is_blocked(db, 'u1')) is False and [d['_id'] for d in run(ev.list_blocked(db))] == ['u2']
    assert db.assistant_chosen.docs == {} and db.assistant_consent.docs == {}      # the blocked are a list of their own


def test_the_list_of_the_blocked_is_full_at_two_hundred():
    db = FakeDb()
    for n in range(ev.MAX_BLOCKED):
        assert run(ev.add_blocked(db, f'u{n}', 'admin-1')) == 'added'
    assert run(ev.add_blocked(db, 'one-more', 'admin-1')) == 'full' and run(ev.is_blocked(db, 'one-more')) is False
    assert run(ev.add_blocked(db, 'u5', 'admin-1')) == 'already'
    assert run(ev.remove_blocked(db, 'u5')) is True and run(ev.add_blocked(db, 'one-more', 'admin-1')) == 'added'
    assert len(run(ev.list_blocked(db))) == ev.MAX_BLOCKED


@pytest.mark.parametrize('user_id', ['', None, 5, ['u1'], True])
def test_a_user_id_that_is_not_one(user_id):
    db = FakeDb()
    with pytest.raises(ValueError):
        run(ev.add_blocked(db, user_id, 'admin-1'))
    with pytest.raises(ValueError):
        run(ev.keep_consent(db, user_id, acc.CONSENT_VERSION))
    assert run(ev.is_blocked(db, user_id)) is False and run(ev.remove_blocked(db, user_id)) is False
    assert run(ev.get_consent(db, user_id)) is None and run(ev.drop_consent(db, user_id)) is False
    assert db.assistant_blocked.docs == {} and db.assistant_consent.docs == {}


def test_a_consent_of_his_own_is_given_taken_back_and_given_again():
    db = FakeDb()
    assert run(ev.get_consent(db, 'u9')) is None and run(ev.drop_consent(db, 'u9')) is False
    run(ev.keep_consent(db, 'u9', acc.CONSENT_VERSION))
    doc = run(ev.get_consent(db, 'u9'))
    assert acc.agreed(doc) is True and doc['consent_version'] == acc.CONSENT_VERSION and doc['consent_at']
    assert acc.may_ask('all', 'all', True, None, False, doc) is True
    assert run(ev.drop_consent(db, 'u9')) is True
    taken = run(ev.get_consent(db, 'u9'))
    assert acc.agreed(taken) is False and taken['consent_version'] is None and taken['withdrawn_at']
    assert acc.may_ask('all', 'all', True, None, False, taken) is False
    run(ev.keep_consent(db, 'u9', acc.CONSENT_VERSION))
    assert acc.agreed(run(ev.get_consent(db, 'u9'))) is True
    assert db.assistant_chosen.docs == {} and db.assistant_blocked.docs == {}       # … and so is the consent


@pytest.mark.parametrize('version', [0, 2, '1', 1.0, True, None, [1]])
def test_nobody_agrees_to_another_text(version):
    db = FakeDb()
    with pytest.raises(ValueError):
        run(ev.keep_consent(db, 'u9', version))
    assert db.assistant_consent.docs == {}


def test_a_blocked_user_who_agreed_does_not_ask_and_asks_again_when_he_is_opened():
    db = FakeDb()
    run(ev.keep_consent(db, 'u9', acc.CONSENT_VERSION))
    run(ev.add_blocked(db, 'u9', 'admin-1'))
    consent = run(ev.get_consent(db, 'u9'))
    assert acc.refusal('all', 'all', True, None, run(ev.is_blocked(db, 'u9')), consent) == 'user'
    run(ev.remove_blocked(db, 'u9'))
    assert acc.refusal('all', 'all', True, None, run(ev.is_blocked(db, 'u9')), consent) is None      # his consent stayed


def test_the_consents_of_several_users_by_id():
    db = FakeDb()
    assert run(ev.consents_of(db, [])) == {} and run(ev.consents_of(db, ['u1', 'u2'])) == {} and run(ev.consents_of(db, ['', None, 5])) == {}
    for user_id in ('u1', 'u2', 'u7'):
        run(ev.keep_consent(db, user_id, acc.CONSENT_VERSION))
    run(ev.drop_consent(db, 'u2'))
    got = run(ev.consents_of(db, ['u1', 'u2', 'u3', '', None]))
    assert sorted(got) == ['u1', 'u2'] and acc.agreed(got['u1']) is True and acc.agreed(got['u2']) is False      # u7 was not asked about


def test_a_consent_is_kept_with_the_time_it_was_given_at():
    db = FakeDb()
    run(ev.keep_consent(db, 'u1', acc.CONSENT_VERSION, at='2026-12-01T10:00:00+00:00'))
    assert run(ev.get_consent(db, 'u1'))['consent_at'] == '2026-12-01T10:00:00+00:00'
    for n, at in enumerate(['', None, 5, True, ['2026']]):
        run(ev.keep_consent(db, f'v{n}', acc.CONSENT_VERSION, at=at))
        kept = run(ev.get_consent(db, f'v{n}'))['consent_at']
        assert isinstance(kept, str) and kept[:2] == '20' and 'T' in kept          # anything else: now


def test_a_chosen_user_who_leaves_the_list_keeps_the_consent_he_gave():
    db = FakeDb()
    assert run(acc.add_chosen(db, 'u1', 'admin-1')) == 'added' and run(acc.agree(db, 'u1', acc.CONSENT_VERSION)) is True
    db.assistant_chosen.docs['u1']['consent_at'] = '2026-12-20T08:00:00+00:00'
    doc = run(acc.get_chosen(db, 'u1'))
    assert run(ev.carry_consent(db, doc)) is True
    own = run(ev.get_consent(db, 'u1'))
    assert acc.agreed(own) is True and own['consent_at'] == '2026-12-20T08:00:00+00:00'      # the time he agreed at, not now
    assert run(acc.remove_chosen(db, 'u1')) is True
    assert acc.refusal('all', 'all', True, None, False, run(ev.get_consent(db, 'u1'))) is None   # he is not asked again
    db.assistant_chosen.docs['u1'] = {'_id': 'u1', 'consent_version': acc.CONSENT_VERSION, 'consent_at': '2027-01-01T00:00:00+00:00'}
    assert run(ev.carry_consent(db, run(acc.get_chosen(db, 'u1')))) is False                     # he has one of his own
    assert run(ev.get_consent(db, 'u1'))['consent_at'] == '2026-12-20T08:00:00+00:00'


def test_nothing_is_carried_for_a_chosen_user_who_did_not_agree_or_took_it_back():
    db = FakeDb()
    assert run(ev.carry_consent(db, None)) is False and run(ev.carry_consent(db, {})) is False
    run(acc.add_chosen(db, 'u2', 'admin-1'))
    assert run(ev.carry_consent(db, run(acc.get_chosen(db, 'u2')))) is False
    run(acc.add_chosen(db, 'u3', 'admin-1'))
    run(acc.agree(db, 'u3', acc.CONSENT_VERSION))
    run(acc.withdraw(db, 'u3'))
    assert run(ev.carry_consent(db, run(acc.get_chosen(db, 'u3')))) is False
    assert run(ev.carry_consent(db, {'consent_version': acc.CONSENT_VERSION, 'consent_at': 'x'})) is False     # no user in it
    assert db.assistant_consent.docs == {}
    assert run(ev.carry_consent(db, {'_id': 'u4', 'consent_version': acc.CONSENT_VERSION})) is True             # an old consent without its time: now
    assert acc.agreed(run(ev.get_consent(db, 'u4'))) is True and run(ev.get_consent(db, 'u4'))['consent_at'][:2] == '20'
