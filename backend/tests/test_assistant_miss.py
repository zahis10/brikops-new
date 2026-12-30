"""Where Viola did not do well - the oversight (contractor_ops/assistant_miss.py): what is counted, what is kept
and of whom nothing is, what is never kept, and that everything goes after thirty days - by the database itself:
every document carries the moment it is deleted, the two TTL indexes are made before anything is written, and what
the step before kept is carried over once.

Nothing here loads the server: the database is a stand-in in memory, and asyncio.run() is used as in the other test
files. MongoDB's own deletion at `expires_at` is not something a test of this file can run: it is seen on staging.
The two addresses are tested in tests/test_miss_addresses.py."""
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

    def sort(self, key, direction):
        assert key == 'at' and direction in (1, -1)
        self.docs = sorted(self.docs, key=lambda d: d.get('at') or '', reverse=direction == -1)
        return self

    async def to_list(self, length):
        return copy.deepcopy(self.docs[:length])


class Indexed:
    """What both collections share: the index is noted, and every call goes to the one log of the database."""

    def __init__(self, name, log):
        self.name, self.log, self.indexes, self.broken = name, log, [], False

    def did(self, what):
        self.log.append((self.name, what))

    async def create_index(self, key, **options):
        if self.broken:
            raise RuntimeError('the index could not be made')
        self.did('index')
        self.indexes.append((key, options))


class FakeDays(Indexed):
    """The collection assistant_miss_days: one document a day, exactly the calls this file makes."""

    def __init__(self, log):
        super().__init__('days', log)
        self.docs = {}

    async def update_one(self, query, update, upsert=False):
        assert set(query) == {'_id'} and set(update.get('$set', {})) == {miss.EXPIRES} and isinstance(update['$set'][miss.EXPIRES], datetime)
        if set(update) == {'$set'}:                                    # a day of before this step gets its moment
            assert upsert is False
            self.did('moment')
            if query['_id'] in self.docs:
                self.docs[query['_id']].update(update['$set'])
            return Result(matched=int(query['_id'] in self.docs))
        assert set(update) == {'$inc', '$set'} and upsert is True
        self.did('count')
        doc = self.docs.setdefault(query['_id'], {'_id': query['_id']})
        for key, n in update['$inc'].items():
            assert n == 1
            at = doc
            *path, last = key.split('.')
            for part in path:
                at = at.setdefault(part, {})
            at[last] = at.get(last, 0) + 1
        doc.update(update['$set'])
        return Result(matched=1)

    async def delete_many(self, query):
        assert set(query) == {'_id'} and set(query['_id']) == {'$lt'}
        old = [day for day in self.docs if day < query['_id']['$lt']]
        for day in old:
            del self.docs[day]
        return Result(deleted=len(old))

    def find(self, query):
        if query == {miss.EXPIRES: {'$exists': False}}:
            return Found([doc for doc in self.docs.values() if miss.EXPIRES not in doc])
        assert set(query) == {'_id'} and set(query['_id']) == {'$gte'}
        return Found([self.docs[day] for day in sorted(self.docs) if day >= query['_id']['$gte']])


class FakeKept(Indexed):
    """The collection assistant_miss_kept: one document a sentence."""

    def __init__(self, log):
        super().__init__('kept', log)
        self.docs = []

    async def insert_one(self, doc):
        assert isinstance(doc.get('_id'), str) and all(d['_id'] != doc['_id'] for d in self.docs)
        self.did('insert')
        self.docs.append(copy.deepcopy(doc))

    async def update_one(self, query, update, upsert=False):           # a sentence of the step before is carried over
        assert set(query) == {'_id'} and set(update) == {'$setOnInsert'} and upsert is True
        self.did('carry')
        if all(d['_id'] != query['_id'] for d in self.docs):
            self.docs.append({'_id': query['_id'], **copy.deepcopy(update['$setOnInsert'])})
        return Result(matched=1)

    async def count_documents(self, query):
        assert query == {}
        return len(self.docs)

    def find(self, query):
        assert query == {} or (set(query) == {'at'} and set(query['at']) == {'$gte'})
        return Found([d for d in self.docs if not query or (isinstance(d.get('at'), str) and d['at'] >= query['at']['$gte'])])

    async def delete_many(self, query):
        assert set(query) == {'_id'} and set(query['_id']) == {'$in'}
        before = len(self.docs)
        self.docs = [d for d in self.docs if d['_id'] not in query['_id']['$in']]
        return Result(deleted=before - len(self.docs))


class FakeOld:
    """The collection assistant_misses of the step before: its one document."""

    def __init__(self, log):
        self.docs, self.log = {}, log

    async def find_one(self, query):
        assert query == {'_id': miss.KEPT}
        self.log.append(('old', 'look'))
        return copy.deepcopy(self.docs.get(miss.KEPT))

    async def delete_one(self, query):
        assert query == {'_id': miss.KEPT}
        self.log.append(('old', 'delete'))
        return Result(deleted=int(self.docs.pop(miss.KEPT, None) is not None))


class FakeDb:
    def __init__(self):
        self.log = []
        self.assistant_miss_days, self.assistant_miss_kept, self.assistant_misses = FakeDays(self.log), FakeKept(self.log), FakeOld(self.log)

    def __getattr__(self, name):
        raise AssertionError('no other collection is touched: ' + name)


@pytest.fixture(autouse=True)
def a_new_process():
    miss._done.update(indexes=False, carried=False)
    yield
    miss._done.update(indexes=False, carried=False)


def run(coro):
    return asyncio.run(coro)


NOW = datetime(2026, 12, 30, 11, 0, 0, tzinfo=timezone.utc)
ago = lambda **k: NOW - timedelta(**k)
kept = lambda db: sorted(db.assistant_miss_kept.docs, key=lambda d: d['at'], reverse=True)   # the newest first, as the admin page gets them
TTL = (miss.EXPIRES, {'expireAfterSeconds': 0})


def test_the_kinds_the_reasons_and_the_limits():
    assert miss.KINDS == ('wrong', 'silent', 'cannot') and miss.WHYS == ('late', 'offline', 'refused', 'paused', 'busy', 'error')
    assert (miss.DAYS, miss.MAX_TEXT, miss.MAX_DID, miss.MAX_KEPT, miss.SHOWN, miss.EXPIRES) == (30, 300, 200, 500, 50, 'expires_at')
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


def test_the_moments_things_are_deleted_at():
    assert miss.day_ends('2026-12-30') == datetime(2027, 1, 29, tzinfo=timezone.utc)       # thirty days after the day began
    assert miss.day_ends('2026-12-01') == datetime(2026, 12, 31, tzinfo=timezone.utc)      # … the day after it stops counting on 30.12
    for not_a_day in (None, 5, '', '2026-13-45', '30.12.2026', ['2026-12-30']):
        assert miss.day_ends(not_a_day) is None
    assert miss.written(NOW.isoformat()) == NOW and miss.written('2026-12-30T11:00:00') == NOW   # a text with no zone is the server's own: UTC
    for not_a_moment in (None, 5, '', 'yesterday', ['x']):
        assert miss.written(not_a_moment) is None


def test_the_database_is_told_to_delete_by_itself_before_anything_is_written_and_once():
    db = FakeDb()
    run(miss.count(db, 'wrong', None, NOW))
    assert db.log[:3] == [('kept', 'index'), ('days', 'index'), ('days', 'count')]
    assert db.assistant_miss_kept.indexes == [TTL] and db.assistant_miss_days.indexes == [TTL]
    run(miss.keep(db, 'wrong', None, 'מה פתוח', None, NOW))
    run(miss.read(db, NOW))
    run(miss.count(db, 'cannot', None, NOW))
    assert [entry for entry in db.log if entry[1] == 'index'] == [('kept', 'index'), ('days', 'index')]   # once in a process
    for first in (lambda d: miss.keep(d, 'wrong', None, 'מה פתוח', None, NOW), lambda d: miss.read(d, NOW)):
        miss._done.update(indexes=False, carried=False)
        other = FakeDb()
        run(first(other))
        assert other.log[:2] == [('kept', 'index'), ('days', 'index')]                    # whatever a process does first


@pytest.mark.parametrize('broken', ['assistant_miss_kept', 'assistant_miss_days'])
def test_when_an_index_cannot_be_made_nothing_is_written(broken):
    db = FakeDb()
    getattr(db, broken).broken = True
    for call in (miss.count(db, 'wrong', None, NOW), miss.keep(db, 'wrong', None, 'מה פתוח', None, NOW), miss.read(db, NOW)):
        with pytest.raises(RuntimeError):
            run(call)
    assert db.assistant_miss_days.docs == {} and db.assistant_miss_kept.docs == [] and miss._done['indexes'] is False
    getattr(db, broken).broken = False
    assert run(miss.keep(db, 'wrong', None, 'מה פתוח', None, NOW)) is True                 # the next call tries again


def test_of_every_user_only_a_number_is_counted_for_the_day():
    db = FakeDb()
    assert run(miss.count(db, 'wrong', None, NOW)) is True and run(miss.count(db, 'wrong', 'late', NOW)) is True   # a reason is not of this kind: not counted
    assert run(miss.count(db, 'silent', 'late', NOW)) is True and run(miss.count(db, 'silent', 'late', NOW)) is True
    assert run(miss.count(db, 'silent', 'busy', NOW)) is True and run(miss.count(db, 'silent', 'no such reason', NOW)) is True
    assert run(miss.count(db, 'cannot', None, ago(days=1))) is True
    assert db.assistant_miss_days.docs == {
        '2026-12-30': {'_id': '2026-12-30', 'wrong': 2, 'silent': 4, 'why': {'late': 2, 'busy': 1}, 'expires_at': datetime(2027, 1, 29, tzinfo=timezone.utc)},
        '2026-12-29': {'_id': '2026-12-29', 'cannot': 1, 'expires_at': datetime(2027, 1, 28, tzinfo=timezone.utc)}}
    for not_a_kind in (None, 'other', 5, 'why', '_id', '$set', 'expires_at'):
        assert run(miss.count(db, not_a_kind, None, NOW)) is False
    assert sorted(db.assistant_miss_days.docs) == ['2026-12-29', '2026-12-30'] and db.assistant_miss_kept.docs == []   # … and nothing else was written anywhere
    assert 'user' not in ' '.join(inspect.signature(miss.count).parameters) and 'user' not in ' '.join(inspect.signature(miss.keep).parameters)


def test_days_of_before_this_step_that_are_older_than_thirty_go_at_every_count():
    db = FakeDb()
    for days in (40, 30, 29, 1):
        db.assistant_miss_days.docs[ago(days=days).strftime('%Y-%m-%d')] = {'_id': ago(days=days).strftime('%Y-%m-%d'), 'wrong': 1}
    run(miss.count(db, 'cannot', None, NOW))
    assert sorted(db.assistant_miss_days.docs) == ['2026-12-01', '2026-12-29', '2026-12-30']   # thirty days, today among them: 1.12 to 30.12


def test_a_sentence_is_kept_with_what_she_did_with_no_user_and_with_the_moment_it_is_deleted():
    db = FakeDb()
    assert run(miss.keep(db, 'silent', 'late', '  מה פתוח באינסטלציה\nבבניין A ', ' היא פתחה לפי החוקים שלה:  רשימת הליקויים ', NOW)) is True
    assert run(miss.keep(db, 'wrong', 'late', 'ליקויים פתוחים בבניין B', None, NOW + timedelta(seconds=5))) is True
    first, second = kept(db)
    assert set(first) == set(second) == {'_id', 'at', 'kind', 'why', 'text', 'did', 'expires_at'}   # nothing of a user, of a project or of a device
    assert (first['kind'], first['why'], first['text'], first['did']) == ('wrong', None, 'ליקויים פתוחים בבניין B', '')   # a reason only for 'silent'
    assert (second['kind'], second['why'], second['text'], second['did']) == ('silent', 'late', 'מה פתוח באינסטלציה בבניין A', 'היא פתחה לפי החוקים שלה: רשימת הליקויים')
    assert second['at'] == NOW.isoformat() and first['_id'] != second['_id'] and len(first['_id']) == 36
    assert second['expires_at'] == NOW + timedelta(days=30) and first['expires_at'] == NOW + timedelta(days=30, seconds=5)   # thirty days after it was written
    assert second['expires_at'].tzinfo is not None                                              # a real moment, not a text: the index reads a date
    assert db.assistant_miss_days.docs == {}                                                    # keeping does not count: the address counts once


@pytest.mark.parametrize('text', ['הסיסמה למחסן היא 1234', 'password 1234', 'הטלפון של יוסי 050-1234567', 'תעודת זהות 123456789', '', '   ', None, 5, ['x'], 'א' * 301])
def test_what_is_not_a_sentence_and_a_secret_are_never_kept(text):
    db = FakeDb()
    assert run(miss.keep(db, 'cannot', None, text, 'היא ענתה', NOW)) is False
    assert db.assistant_miss_kept.docs == [] and db.log == []                                   # nothing was even asked of the database


def test_a_kind_that_is_not_one_and_what_she_did_that_holds_a_secret():
    db = FakeDb()
    for not_a_kind in (None, 'other', 5):
        assert run(miss.keep(db, not_a_kind, None, 'מה פתוח', None, NOW)) is False
    assert db.assistant_miss_kept.docs == []
    assert run(miss.keep(db, 'cannot', None, 'מה פתוח', 'היא ענתה: הסיסמה היא 1234', NOW)) is True
    assert run(miss.keep(db, 'cannot', None, 'ומה סגור', 'א' * 201, NOW + timedelta(seconds=1))) is True
    assert [(item['text'], item['did']) for item in kept(db)] == [('ומה סגור', ''), ('מה פתוח', '')]   # the sentence is kept, without what she did


def test_at_most_so_many_are_held_and_the_oldest_go(monkeypatch):
    monkeypatch.setattr(miss, 'MAX_KEPT', 3)
    db = FakeDb()
    for n in range(5):
        run(miss.keep(db, 'cannot', None, f'משפט {n}', None, ago(days=10) + timedelta(seconds=n)))
    assert [item['text'] for item in kept(db)] == ['משפט 4', 'משפט 3', 'משפט 2']
    run(miss.keep(db, 'wrong', None, 'משפט חדש', None, NOW))
    assert [item['text'] for item in kept(db)] == ['משפט חדש', 'משפט 4', 'משפט 3']


def test_what_the_admin_page_gets():
    db = FakeDb()
    assert run(miss.read(db, NOW)) == {'days': 30, 'counts': {'wrong': 0, 'silent': 0, 'cannot': 0}, 'items': []}
    assert db.assistant_miss_kept.docs == [] and db.assistant_miss_days.docs == {}             # reading an empty place writes nothing
    for days, doc in ((0, {'wrong': 2, 'silent': 1, 'why': {'late': 1}}), (29, {'wrong': 1, 'cannot': 4}), (30, {'wrong': 100}), (5, {'wrong': -3, 'silent': True, 'cannot': '7', 'other': 9})):
        day = ago(days=days).strftime('%Y-%m-%d')
        db.assistant_miss_days.docs[day] = {'_id': day, 'expires_at': miss.day_ends(day), **doc}
    run(miss.keep(db, 'silent', 'late', 'מה פתוח בבניין A', 'היא פתחה לפי החוקים שלה', ago(hours=1)))
    run(miss.keep(db, 'wrong', None, 'ליקויים בבניין B', 'היא פתחה לפי ה-AI', NOW))
    [d for d in db.assistant_miss_kept.docs if d['text'] == 'ליקויים בבניין B'][0]['kept_for_later'] = 'x'   # whatever else a document may hold one day, only its five parts go out
    db.assistant_miss_kept.docs += [
        {'_id': 'old', 'at': ago(days=30, seconds=1).isoformat(), 'kind': 'wrong', 'text': 'ישן מדי', 'did': ''},   # the database has not deleted it yet
        {'_id': 'x', 'at': NOW.isoformat(), 'kind': 'other', 'text': 'סוג אחר'}, {'_id': 'y', 'at': NOW.isoformat(), 'kind': 'wrong', 'text': ''},
        {'_id': 'z', 'at': ago(minutes=5).isoformat(), 'kind': 'cannot', 'text': 'בלי מה שעשתה', 'did': 5}, {'_id': '', 'at': NOW.isoformat(), 'kind': 'wrong', 'text': 'בלי מזהה'}]
    got = run(miss.read(db, NOW))
    assert got['days'] == 30 and got['counts'] == {'wrong': 3, 'silent': 1, 'cannot': 4}     # the thirty days, and only whole numbers above zero
    assert [(i['kind'], i['text'], i['did']) for i in got['items']] == [('wrong', 'ליקויים בבניין B', 'היא פתחה לפי ה-AI'), ('cannot', 'בלי מה שעשתה', ''), ('silent', 'מה פתוח בבניין A', 'היא פתחה לפי החוקים שלה')]
    assert all(set(i) == {'id', 'at', 'kind', 'text', 'did'} for i in got['items'])         # no moment of deletion, nothing else, goes out
    assert ago(days=30).strftime('%Y-%m-%d') not in db.assistant_miss_days.docs              # the old day of before went on the way


def test_only_the_newest_fifty_go_out():
    db = FakeDb()
    for n in range(miss.SHOWN + 5):
        run(miss.keep(db, 'cannot', None, f'משפט {n}', None, ago(minutes=100 - n)))
    got = run(miss.read(db, NOW))
    assert len(got['items']) == miss.SHOWN and got['items'][0]['text'] == f'משפט {miss.SHOWN + 4}' and got['items'][-1]['text'] == 'משפט 5'


def old_document(db):
    db.assistant_misses.docs[miss.KEPT] = {'_id': miss.KEPT, 'items': [
        {'id': 'new', 'at': ago(days=1).isoformat(), 'kind': 'wrong', 'why': None, 'text': 'משפט מאתמול', 'did': 'היא פתחה לפי ה-AI: יומן העבודה'},
        {'id': 'slow', 'at': ago(days=29, hours=23).isoformat(), 'kind': 'silent', 'why': 'late', 'text': 'משפט מלפני חודש כמעט'},
        {'id': 'old', 'at': ago(days=30, seconds=1).isoformat(), 'kind': 'wrong', 'text': 'משפט ישן', 'did': ''},
        'not an item', {'id': 'x', 'at': NOW.isoformat(), 'kind': 'other', 'text': 'סוג אחר'}, {'id': 'y', 'at': 'yesterday', 'kind': 'wrong', 'text': 'בלי זמן'},
        {'at': NOW.isoformat(), 'kind': 'wrong', 'text': 'בלי מזהה'}]}
    for day in ('2026-12-29', '2026-12-30'):
        db.assistant_miss_days.docs[day] = {'_id': day, 'wrong': 1}
    db.assistant_miss_days.docs['not a day'] = {'_id': 'not a day', 'wrong': 1}


def test_what_the_step_before_kept_is_carried_over_once_and_gets_the_moment_it_is_deleted():
    db = FakeDb()
    old_document(db)
    got = run(miss.read(db, NOW))
    assert [(i['id'], i['text'], i['did']) for i in got['items']] == [('new', 'משפט מאתמול', 'היא פתחה לפי ה-AI: יומן העבודה'), ('slow', 'משפט מלפני חודש כמעט', '')]
    by_id = {d['_id']: d for d in db.assistant_miss_kept.docs}
    assert sorted(by_id) == ['new', 'slow']                                                  # the old one, and what is not a whole sentence, went with the document
    assert by_id['new']['expires_at'] == ago(days=1) + timedelta(days=30) and by_id['slow']['expires_at'] == ago(days=29, hours=23) + timedelta(days=30)
    assert (by_id['slow']['why'], by_id['new']['why']) == ('late', None) and set(by_id['new']) == {'_id', 'at', 'kind', 'why', 'text', 'did', 'expires_at'}
    assert db.assistant_misses.docs == {} and ('old', 'delete') in db.log                    # the one document of before is gone
    assert db.assistant_miss_days.docs['2026-12-29']['expires_at'] == datetime(2027, 1, 28, tzinfo=timezone.utc)   # the days of before got their moment
    assert db.assistant_miss_days.docs['2026-12-30']['expires_at'] == datetime(2027, 1, 29, tzinfo=timezone.utc)
    assert 'expires_at' not in db.assistant_miss_days.docs['not a day']
    log = len(db.log)
    run(miss.read(db, NOW))
    run(miss.keep(db, 'wrong', None, 'משפט חדש', None, NOW))
    assert [entry for entry in db.log[log:] if entry[1] in ('look', 'carry', 'delete', 'moment')] == []   # once in a process: the document of before is not even looked for again


def test_two_processes_that_carry_over_together_write_each_sentence_once():
    db = FakeDb()
    old_document(db)
    doc = copy.deepcopy(db.assistant_misses.docs[miss.KEPT])
    assert run(miss.carry(db, NOW)) == 2
    miss._done.update(indexes=False, carried=False)                                          # the other process, which read the document before it was deleted
    db.assistant_misses.docs[miss.KEPT] = doc
    assert run(miss.carry(db, NOW)) == 2
    assert sorted(d['_id'] for d in db.assistant_miss_kept.docs) == ['new', 'slow'] and db.assistant_misses.docs == {}
    miss._done.update(indexes=False, carried=False)
    assert run(miss.carry(db, NOW)) == 0 and len(db.assistant_miss_kept.docs) == 2           # a process that starts later finds nothing to carry


def test_a_new_sentence_is_written_next_to_the_ones_that_were_carried_over():
    db = FakeDb()
    old_document(db)
    assert run(miss.keep(db, 'cannot', None, 'משפט חדש', 'היא ענתה', NOW)) is True
    assert [i['text'] for i in run(miss.read(db, NOW))['items']] == ['משפט חדש', 'משפט מאתמול', 'משפט מלפני חודש כמעט']
    assert db.log.index(('old', 'delete')) < db.log.index(('kept', 'insert'))                # carried over before the first sentence of this step
