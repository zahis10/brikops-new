"""Where Viola did not do well - the oversight, step 1 (contractor_ops/assistant_miss.py): what is counted, what is
kept and of whom nothing is, what is never kept, and that everything goes after thirty days.

Nothing here loads the server: the database is a stand-in in memory, and asyncio.run() is used as in the other test
files. The two addresses are tested in tests/test_miss_addresses.py."""
import asyncio
import copy
import inspect
from datetime import datetime, timedelta, timezone

import pytest

from contractor_ops import assistant_miss as miss
from contractor_ops import assistant_understand as und


class Result:
    def __init__(self, matched=0, deleted=0):
        self.matched_count, self.deleted_count = matched, deleted


class Found:
    def __init__(self, docs):
        self.docs = docs

    async def to_list(self, length):
        return copy.deepcopy(self.docs[:length])


class FakeDays:
    """The collection assistant_miss_days: one document a day, exactly the calls this step makes."""

    def __init__(self):
        self.docs = {}

    async def update_one(self, query, update, upsert=False):
        assert set(query) == {'_id'} and set(update) == {'$inc'} and upsert is True
        doc = self.docs.setdefault(query['_id'], {'_id': query['_id']})
        for key, n in update['$inc'].items():
            assert n == 1
            at = doc
            *path, last = key.split('.')
            for part in path:
                at = at.setdefault(part, {})
            at[last] = at.get(last, 0) + 1
        return Result(matched=1)

    async def delete_many(self, query):
        assert set(query) == {'_id'} and set(query['_id']) == {'$lt'}
        old = [day for day in self.docs if day < query['_id']['$lt']]
        for day in old:
            del self.docs[day]
        return Result(deleted=len(old))

    def find(self, query):
        assert set(query) == {'_id'} and set(query['_id']) == {'$gte'}
        return Found([self.docs[day] for day in sorted(self.docs) if day >= query['_id']['$gte']])


class FakeKept:
    """The collection assistant_misses: its one document."""

    def __init__(self):
        self.docs, self.calls = {}, []

    async def find_one(self, query):
        assert query == {'_id': miss.KEPT}
        return copy.deepcopy(self.docs.get(miss.KEPT))

    async def update_one(self, query, update, upsert=False):
        assert query == {'_id': miss.KEPT} and len(update) == 1
        self.calls.append(sorted(update)[0])
        doc = self.docs.get(miss.KEPT)
        if '$pull' in update:
            assert upsert is False and set(update['$pull']) == {'items'} and set(update['$pull']['items']) == {'at'} and set(update['$pull']['items']['at']) == {'$lt'}
            if doc is not None:
                doc['items'] = [item for item in doc['items'] if not (isinstance(item, dict) and isinstance(item.get('at'), str) and item['at'] < update['$pull']['items']['at']['$lt'])]
            return Result(matched=0 if doc is None else 1)
        push = update['$push']['items']
        assert upsert is True and set(push) == {'$each', '$position', '$slice'} and push['$position'] == 0
        if doc is None:
            doc = self.docs[miss.KEPT] = {'_id': miss.KEPT, 'items': []}
        doc['items'] = (copy.deepcopy(push['$each']) + doc['items'])[:push['$slice']]
        return Result(matched=1)


class FakeDb:
    def __init__(self):
        self.assistant_miss_days, self.assistant_misses = FakeDays(), FakeKept()

    def __getattr__(self, name):
        raise AssertionError('no other collection is touched: ' + name)


def run(coro):
    return asyncio.run(coro)


NOW = datetime(2026, 12, 30, 11, 0, 0, tzinfo=timezone.utc)
ago = lambda **k: NOW - timedelta(**k)
kept = lambda db: db.assistant_misses.docs.get(miss.KEPT, {}).get('items', [])


def test_the_kinds_the_reasons_and_the_limits():
    assert miss.KINDS == ('wrong', 'silent', 'cannot') and miss.WHYS == ('late', 'offline', 'refused', 'paused', 'busy', 'error')
    assert (miss.DAYS, miss.MAX_TEXT, miss.MAX_DID, miss.MAX_KEPT, miss.SHOWN) == (30, 300, 200, 500, 50)
    assert und.clean_text('א' * miss.MAX_TEXT) is not None and und.clean_text('א' * (miss.MAX_TEXT + 1)) is None   # a sentence to her is never longer
    assert [miss.clean_kind(k) for k in miss.KINDS] == list(miss.KINDS)
    for not_a_kind in (None, '', 'Wrong', 'wrong ', 'other', 5, True, ['wrong'], {'kind': 'wrong'}):
        assert miss.clean_kind(not_a_kind) is None
    assert [miss.clean_why('silent', w) for w in miss.WHYS] == list(miss.WHYS)
    for kind, why in (('silent', 'off'), ('silent', None), ('silent', 5), ('silent', ['late']), ('wrong', 'late'), ('cannot', 'late'), (None, 'late')):
        assert miss.clean_why(kind, why) is None                                           # a reason belongs to 'silent' alone, and only one of the closed list


def test_a_line_is_kept_as_one_clean_line():
    assert miss.clean('  מה פתוח   בבניין A  ', 300) == 'מה פתוח בבניין A'
    assert miss.clean('שורה\nשנייה\tושלישית\r\n', 300) == 'שורה שנייה ושלישית'
    assert miss.clean(chr(0x200f) + 'מה פתוח' + chr(0x202b) + ' שם' + chr(0) + chr(0x7f), 300) == 'מה פתוח שם'
    assert miss.clean('א' * 300, 300) == 'א' * 300 and miss.clean('א' * 301, 300) is None and miss.clean('א' * 201, 200) is None
    for not_a_line in (None, 5, True, ['x'], {'text': 'x'}, b'x', '', '   ', '\n\t', chr(0x200e)):
        assert miss.clean(not_a_line, 300) is None


def test_of_every_user_only_a_number_is_counted_for_the_day():
    db = FakeDb()
    assert run(miss.count(db, 'wrong', None, NOW)) is True and run(miss.count(db, 'wrong', 'late', NOW)) is True   # a reason is not of this kind: not counted
    assert run(miss.count(db, 'silent', 'late', NOW)) is True and run(miss.count(db, 'silent', 'late', NOW)) is True
    assert run(miss.count(db, 'silent', 'busy', NOW)) is True and run(miss.count(db, 'silent', 'no such reason', NOW)) is True
    assert run(miss.count(db, 'cannot', None, ago(days=1))) is True
    assert db.assistant_miss_days.docs == {'2026-12-30': {'_id': '2026-12-30', 'wrong': 2, 'silent': 4, 'why': {'late': 2, 'busy': 1}},
                                           '2026-12-29': {'_id': '2026-12-29', 'cannot': 1}}
    for not_a_kind in (None, 'other', 5, 'why', '_id', '$set'):
        assert run(miss.count(db, not_a_kind, None, NOW)) is False
    assert sorted(db.assistant_miss_days.docs) == ['2026-12-29', '2026-12-30'] and db.assistant_misses.docs == {}   # … and nothing else was written anywhere
    assert 'user' not in ' '.join(inspect.signature(miss.count).parameters) and 'user' not in ' '.join(inspect.signature(miss.keep).parameters)


def test_days_older_than_thirty_go_at_every_count():
    db = FakeDb()
    for days in (40, 30, 29, 1):
        db.assistant_miss_days.docs[ago(days=days).strftime('%Y-%m-%d')] = {'_id': ago(days=days).strftime('%Y-%m-%d'), 'wrong': 1}
    run(miss.count(db, 'cannot', None, NOW))
    assert sorted(db.assistant_miss_days.docs) == ['2026-12-01', '2026-12-29', '2026-12-30']   # thirty days, today among them: 1.12 to 30.12


def test_a_sentence_is_kept_with_what_she_did_and_with_no_user():
    db = FakeDb()
    assert run(miss.keep(db, 'silent', 'late', '  מה פתוח באינסטלציה\nבבניין A ', ' היא פתחה לפי החוקים שלה:  רשימת הליקויים ', NOW)) is True
    assert run(miss.keep(db, 'wrong', 'late', 'ליקויים פתוחים בבניין B', None, NOW + timedelta(seconds=5))) is True
    first, second = kept(db)
    assert set(first) == set(second) == {'id', 'at', 'kind', 'why', 'text', 'did'}             # nothing of a user, of a project or of a device
    assert (first['kind'], first['why'], first['text'], first['did']) == ('wrong', None, 'ליקויים פתוחים בבניין B', '')   # the newest first; a reason only for 'silent'
    assert (second['kind'], second['why'], second['text'], second['did']) == ('silent', 'late', 'מה פתוח באינסטלציה בבניין A', 'היא פתחה לפי החוקים שלה: רשימת הליקויים')
    assert second['at'] == NOW.isoformat() and first['id'] != second['id'] and len(first['id']) == 36
    assert db.assistant_misses.calls == ['$pull', '$push', '$pull', '$push'] and db.assistant_miss_days.docs == {}   # keeping does not count: the address counts once


@pytest.mark.parametrize('text', ['הסיסמה למחסן היא 1234', 'password 1234', 'הטלפון של יוסי 050-1234567', 'תעודת זהות 123456789', '', '   ', None, 5, ['x'], 'א' * 301])
def test_what_is_not_a_sentence_and_a_secret_are_never_kept(text):
    db = FakeDb()
    assert run(miss.keep(db, 'cannot', None, text, 'היא ענתה', NOW)) is False
    assert db.assistant_misses.docs == {} and db.assistant_misses.calls == []


def test_a_kind_that_is_not_one_and_what_she_did_that_holds_a_secret():
    db = FakeDb()
    for not_a_kind in (None, 'other', 5):
        assert run(miss.keep(db, not_a_kind, None, 'מה פתוח', None, NOW)) is False
    assert db.assistant_misses.docs == {}
    assert run(miss.keep(db, 'cannot', None, 'מה פתוח', 'היא ענתה: הסיסמה היא 1234', NOW)) is True
    assert run(miss.keep(db, 'cannot', None, 'ומה סגור', 'א' * 201, NOW)) is True
    assert [(item['text'], item['did']) for item in kept(db)] == [('ומה סגור', ''), ('מה פתוח', '')]   # the sentence is kept, without what she did


def test_at_most_so_many_are_held_and_the_old_ones_go_at_every_write(monkeypatch):
    monkeypatch.setattr(miss, 'MAX_KEPT', 3)
    db = FakeDb()
    for n in range(5):
        run(miss.keep(db, 'cannot', None, f'משפט {n}', None, ago(days=10) + timedelta(seconds=n)))
    assert [item['text'] for item in kept(db)] == ['משפט 4', 'משפט 3', 'משפט 2']
    db.assistant_misses.docs[miss.KEPT]['items'][2]['at'] = ago(days=30, seconds=1).isoformat()   # thirty days and a second ago
    db.assistant_misses.docs[miss.KEPT]['items'][1]['at'] = ago(days=29, hours=23).isoformat()
    run(miss.keep(db, 'wrong', None, 'משפט חדש', None, NOW))
    assert [item['text'] for item in kept(db)] == ['משפט חדש', 'משפט 4', 'משפט 3']


def test_what_the_admin_page_gets():
    db = FakeDb()
    assert run(miss.read(db, NOW)) == {'days': 30, 'counts': {'wrong': 0, 'silent': 0, 'cannot': 0}, 'items': []}
    assert db.assistant_misses.docs == {}                                                    # reading an empty place writes nothing
    for days, doc in ((0, {'wrong': 2, 'silent': 1, 'why': {'late': 1}}), (29, {'wrong': 1, 'cannot': 4}), (30, {'wrong': 100}), (5, {'wrong': -3, 'silent': True, 'cannot': '7', 'other': 9})):
        day = ago(days=days).strftime('%Y-%m-%d')
        db.assistant_miss_days.docs[day] = {'_id': day, **doc}
    run(miss.keep(db, 'silent', 'late', 'מה פתוח בבניין A', 'היא פתחה לפי החוקים שלה', ago(hours=1)))
    run(miss.keep(db, 'wrong', None, 'ליקויים בבניין B', 'היא פתחה לפי ה-AI', NOW))
    items = db.assistant_misses.docs[miss.KEPT]['items']
    items[0]['kept_for_later'] = 'x'                                                         # whatever else an item may hold one day, only its five parts go out
    items += [{'id': 'old', 'at': ago(days=31).isoformat(), 'kind': 'wrong', 'text': 'ישן מדי', 'did': ''}, 'not an item', {'id': 'x', 'at': NOW.isoformat(), 'kind': 'other', 'text': 'סוג אחר'},
              {'id': 'y', 'at': NOW.isoformat(), 'kind': 'wrong', 'text': ''}, {'id': 'z', 'at': NOW.isoformat(), 'kind': 'cannot', 'text': 'בלי מה שעשתה', 'did': 5}]
    got = run(miss.read(db, NOW))
    assert got['days'] == 30 and got['counts'] == {'wrong': 3, 'silent': 1, 'cannot': 4}     # the thirty days, and only whole numbers above zero
    assert [(i['kind'], i['text'], i['did']) for i in got['items']] == [('wrong', 'ליקויים בבניין B', 'היא פתחה לפי ה-AI'), ('silent', 'מה פתוח בבניין A', 'היא פתחה לפי החוקים שלה'), ('cannot', 'בלי מה שעשתה', '')]
    assert all(set(i) == {'id', 'at', 'kind', 'text', 'did'} for i in got['items'])
    assert ago(days=30).strftime('%Y-%m-%d') not in db.assistant_miss_days.docs               # the old day and the old sentence were deleted on the way
    assert 'ישן מדי' not in [i.get('text') for i in db.assistant_misses.docs[miss.KEPT]['items'] if isinstance(i, dict)]


def test_an_old_sentence_is_never_returned_even_where_it_was_not_deleted(monkeypatch):
    db = FakeDb()
    db.assistant_misses.docs[miss.KEPT] = {'_id': miss.KEPT, 'items': [
        {'id': 'new', 'at': ago(days=1).isoformat(), 'kind': 'wrong', 'text': 'משפט חדש', 'did': ''},
        {'id': 'old', 'at': ago(days=30, seconds=1).isoformat(), 'kind': 'wrong', 'text': 'משפט ישן', 'did': ''}]}

    async def nothing(query, update, upsert=False):
        return Result(matched=1)

    monkeypatch.setattr(db.assistant_misses, 'update_one', nothing)                          # the deletion did not happen (a database that is busy)
    assert [i['text'] for i in run(miss.read(db, NOW))['items']] == ['משפט חדש']


def test_only_the_newest_fifty_go_out(monkeypatch):
    db = FakeDb()
    for n in range(miss.SHOWN + 5):
        run(miss.keep(db, 'cannot', None, f'משפט {n}', None, ago(minutes=100 - n)))
    got = run(miss.read(db, NOW))
    assert len(got['items']) == miss.SHOWN and got['items'][0]['text'] == f'משפט {miss.SHOWN + 4}' and got['items'][-1]['text'] == 'משפט 5'
