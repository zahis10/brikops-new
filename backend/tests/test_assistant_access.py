"""#661 — the managers the super admin chose for the assistant, and their consent (contractor_ops/assistant_access.py).
#676a — the model's switch may stand on "all": who the model is open to then, and why its address refuses."""
import asyncio

import pytest

from contractor_ops import assistant_access as acc
from contractor_ops.assistant_model import MODEL_MODES
from contractor_ops.platform_flags import ASSISTANT_MODES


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
    """The calls the list makes on assistant_chosen, kept in a dict by _id."""

    def __init__(self):
        self.docs = {}

    async def find_one(self, query, projection=None):
        doc = self.docs.get(query['_id'])
        return dict(doc) if doc is not None else None

    def find(self, query):
        assert query == {}
        return Cursor(list(self.docs.values()))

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


def run(coro):
    return asyncio.run(coro)


AGREED = {'_id': 'u1', 'consent_version': acc.CONSENT_VERSION, 'consent_at': '2026-12-21T08:00:00+00:00'}
ON_THE_LIST = {'_id': 'u1', 'consent_version': None, 'consent_at': None}


def test_the_names_the_two_switches_and_this_file_share():
    assert acc.CHOSEN == 'chosen' and acc.CHOSEN in ASSISTANT_MODES and acc.CHOSEN in MODEL_MODES
    assert acc.ALL == 'all' and acc.ALL in ASSISTANT_MODES and acc.ALL in MODEL_MODES      # 676a: the model may be open to everybody
    assert acc.MAX_CHOSEN == 10 and type(acc.CONSENT_VERSION) is int and acc.CONSENT_VERSION >= 1


@pytest.mark.parametrize('doc,expected', [
    (AGREED, True), (ON_THE_LIST, False), (None, False), ({}, False), ('u1', False),
    ({'consent_version': acc.CONSENT_VERSION + 1}, False), ({'consent_version': acc.CONSENT_VERSION - 1}, False),
    ({'consent_version': str(acc.CONSENT_VERSION)}, False), ({'consent_version': True}, False),
    ({'consent_version': float(acc.CONSENT_VERSION)}, False), ({'consent_at': '2026-12-21T08:00:00+00:00'}, False),
])
def test_agreed(doc, expected):
    assert acc.agreed(doc) is expected


@pytest.mark.parametrize('assistant_mode', ['off', 'admin', 'chosen', 'all', 'nonsense', None])
@pytest.mark.parametrize('model_mode', ['off', 'admin', 'chosen', 'all', None])
@pytest.mark.parametrize('has_key', [True, False])
@pytest.mark.parametrize('doc', [AGREED, ON_THE_LIST, None])
@pytest.mark.parametrize('blocked', [False, True])
def test_the_gate_of_the_model(assistant_mode, model_mode, has_key, doc, blocked):
    chosen = doc is not None
    if model_mode == 'chosen':       # the blocked are of "all" only
        open_to_him = chosen and has_key and assistant_mode in ('chosen', 'all')
    elif model_mode == 'all':        # everybody her own switch shows her to, but the blocked
        open_to_him = has_key and not blocked and (assistant_mode == 'all' or (assistant_mode == 'chosen' and chosen))
    else:
        open_to_him = False
    assert acc.model_open(assistant_mode, model_mode, has_key, doc, blocked) is open_to_him
    assert acc.may_ask(assistant_mode, model_mode, has_key, doc, blocked) is (open_to_him and doc is AGREED)
    assert (acc.refusal(assistant_mode, model_mode, has_key, doc, blocked) is None) is (open_to_him and doc is AGREED)
    if not blocked:                  # as it was called before there were blocked users
        assert acc.model_open(assistant_mode, model_mode, has_key, doc) is open_to_him
        assert acc.may_ask(assistant_mode, model_mode, has_key, doc) is (open_to_him and doc is AGREED)


OWN = {'_id': 'u9', 'consent_version': acc.CONSENT_VERSION, 'consent_at': '2026-12-25T08:00:00+00:00'}   # the consent of a user who is not on the list
TAKEN_BACK = {'_id': 'u9', 'consent_version': None, 'consent_at': None, 'withdrawn_at': '2026-12-25T09:00:00+00:00'}


def test_on_all_everybody_her_switch_shows_her_to_asks_after_he_agreed():
    assert acc.may_ask('all', 'all', True, None, False, OWN) is True
    assert acc.may_ask('all', 'all', True, None, False, None) is False and acc.may_ask('all', 'all', True, None, False, TAKEN_BACK) is False
    assert acc.may_ask('all', 'all', True, None, True, OWN) is False                 # blocked
    assert acc.may_ask('all', 'all', False, None, False, OWN) is False               # no key on the server
    assert acc.may_ask('chosen', 'all', True, None, False, OWN) is False             # her own switch does not show her to him
    assert acc.may_ask('chosen', 'all', True, ON_THE_LIST, False, OWN) is True       # one of the chosen, with a consent of his own
    assert acc.may_ask('chosen', 'all', True, AGREED) is True and acc.may_ask('chosen', 'all', True, AGREED, True) is False
    for assistant_mode in ('off', 'admin', 'nonsense', None):
        assert acc.may_ask(assistant_mode, 'all', True, AGREED, False, OWN) is False
    # on "chosen" nothing changed: a consent alone is not enough, and the blocked are not asked about
    assert acc.may_ask('all', 'chosen', True, None, False, OWN) is False
    assert acc.may_ask('all', 'chosen', True, AGREED, True) is True
    assert acc.may_ask('all', 'chosen', True, ON_THE_LIST, False, OWN) is True


def test_why_the_address_refuses_in_the_order_it_is_said():
    why = acc.refusal
    # on "chosen" (and with the model off): the user, then his consent, then the switches and the key — as before
    assert why('all', 'chosen', True, None) == 'user' and why('off', 'off', False, None) == 'user' and why('all', 'admin', True, None, False, OWN) == 'user'
    assert why('all', 'chosen', True, ON_THE_LIST) == 'consent' and why('off', 'off', False, ON_THE_LIST) == 'consent'
    assert why('admin', 'chosen', True, AGREED) == 'off' and why('all', 'chosen', False, AGREED) == 'off' and why('all', 'admin', True, AGREED) == 'off'
    assert why('all', 'chosen', True, AGREED) is None
    # on "all"
    assert why('all', 'all', True, None, True, OWN) == 'user' and why('all', 'all', True, AGREED, True) == 'user'      # blocked — a chosen one too
    assert why('chosen', 'all', True, None, False, OWN) == 'user'                                                       # not one her own switch shows her to
    assert why('all', 'all', True, None) == 'consent' and why('all', 'all', True, None, False, TAKEN_BACK) == 'consent'
    assert why('off', 'all', True, None, False, OWN) == 'off' and why('admin', 'all', True, None, False, OWN) == 'off' and why('all', 'all', False, None, False, OWN) == 'off'
    assert why('all', 'all', True, None, False, OWN) is None and why('chosen', 'all', True, AGREED) is None


def test_nobody_asks_without_all_five():
    yes = ('chosen', 'chosen', True, AGREED)
    assert acc.may_ask(*yes) is True
    for i, other in enumerate(('off', 'admin', False, ON_THE_LIST)):
        assert acc.may_ask(*(yes[:i] + (other,) + yes[i + 1:])) is False
    assert acc.may_ask('chosen', 'chosen', True, None) is False
    assert acc.may_ask('admin', 'chosen', True, AGREED) is False      # "רק אני" on her own switch closes the model too


def test_add_list_and_remove():
    db = FakeDb()
    assert run(acc.list_chosen(db)) == [] and run(acc.get_chosen(db, 'u1')) is None
    assert run(acc.add_chosen(db, 'u1', 'admin-1')) == 'added'
    doc = run(acc.get_chosen(db, 'u1'))
    assert doc['_id'] == 'u1' and doc['added_by'] == 'admin-1' and doc['added_at'].endswith('+00:00')
    assert doc['consent_version'] is None and doc['consent_at'] is None and acc.agreed(doc) is False
    assert run(acc.add_chosen(db, 'u1', 'admin-2')) == 'already' and run(acc.get_chosen(db, 'u1')) == doc
    assert run(acc.add_chosen(db, 'u2', 'admin-1')) == 'added'
    assert [d['_id'] for d in run(acc.list_chosen(db))] == ['u1', 'u2']
    assert run(acc.remove_chosen(db, 'u1')) is True and run(acc.remove_chosen(db, 'u1')) is False
    assert [d['_id'] for d in run(acc.list_chosen(db))] == ['u2']


def test_the_list_is_full_at_ten():
    db = FakeDb()
    for i in range(acc.MAX_CHOSEN):
        assert run(acc.add_chosen(db, f'u{i}', 'admin-1')) == 'added'
    assert run(acc.add_chosen(db, 'one-more', 'admin-1')) == 'full' and run(acc.get_chosen(db, 'one-more')) is None
    assert run(acc.add_chosen(db, 'u3', 'admin-1')) == 'already'      # a full list still knows who is on it
    assert run(acc.remove_chosen(db, 'u3')) is True and run(acc.add_chosen(db, 'one-more', 'admin-1')) == 'added'
    assert len(run(acc.list_chosen(db))) == acc.MAX_CHOSEN


@pytest.mark.parametrize('user_id', ['', None, 5, ['u1']])
def test_a_user_id_that_is_not_one(user_id):
    db = FakeDb()
    with pytest.raises(ValueError):
        run(acc.add_chosen(db, user_id, 'admin-1'))
    assert run(acc.get_chosen(db, user_id)) is None and run(acc.remove_chosen(db, user_id)) is False
    assert db.assistant_chosen.docs == {}


def test_consent_is_given_taken_back_and_given_again():
    db = FakeDb()
    run(acc.add_chosen(db, 'u1', 'admin-1'))
    assert run(acc.agree(db, 'u1', acc.CONSENT_VERSION)) is True
    doc = run(acc.get_chosen(db, 'u1'))
    assert acc.agreed(doc) and doc['consent_at'].endswith('+00:00') and doc['added_by'] == 'admin-1'
    assert run(acc.withdraw(db, 'u1')) is True
    doc = run(acc.get_chosen(db, 'u1'))
    assert not acc.agreed(doc) and doc['consent_at'] is None and doc['withdrawn_at'].endswith('+00:00')
    assert run(acc.agree(db, 'u1', acc.CONSENT_VERSION)) is True and acc.agreed(run(acc.get_chosen(db, 'u1')))


def test_only_a_user_of_the_list_can_agree():
    db = FakeDb()
    assert run(acc.agree(db, 'stranger', acc.CONSENT_VERSION)) is False and run(acc.withdraw(db, 'stranger')) is False
    assert db.assistant_chosen.docs == {}                              # an agreement does not put anybody on the list


@pytest.mark.parametrize('version', [0, 2, '1', 1.0, True, None, [1]])
def test_nobody_agrees_to_another_text(version):
    if version == acc.CONSENT_VERSION and type(version) is int:
        pytest.skip('the version of today')
    db = FakeDb()
    run(acc.add_chosen(db, 'u1', 'admin-1'))
    with pytest.raises(ValueError):
        run(acc.agree(db, 'u1', version))
    assert not acc.agreed(run(acc.get_chosen(db, 'u1')))


def test_off_the_list_the_consent_goes_too():
    db = FakeDb()
    run(acc.add_chosen(db, 'u1', 'admin-1'))
    run(acc.agree(db, 'u1', acc.CONSENT_VERSION))
    run(acc.remove_chosen(db, 'u1'))
    assert run(acc.add_chosen(db, 'u1', 'admin-1')) == 'added'
    assert not acc.agreed(run(acc.get_chosen(db, 'u1')))               # back on the list: he is asked again
