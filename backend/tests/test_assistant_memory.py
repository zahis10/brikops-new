"""Viola's notebook of a user (her memory, step 1): what is kept, for whom, what is refused, how a line is deleted,
and that a notebook belongs to its user alone (contractor_ops/assistant_memory.py).

Nothing here loads the server: the database is a stand-in in memory, and asyncio.run() is used as in the other test
files. The three addresses and the deletion of a user are tested in tests/test_memory_addresses.py."""
import asyncio
import copy
import re

import pytest

from contractor_ops import assistant_memory as mem
from contractor_ops import assistant_understand as und


class Result:
    def __init__(self, matched=0, deleted=0):
        self.matched_count, self.deleted_count = matched, deleted


class FakeMemory:
    """The collection assistant_memory: exactly the calls this step makes, on documents kept by _id."""

    def __init__(self):
        self.docs, self.calls = {}, []

    async def find_one(self, query):
        assert set(query) == {'_id'}
        return copy.deepcopy(self.docs.get(query['_id']))

    async def update_one(self, query, update, upsert=False):
        assert set(query) == {'_id'} and set(update) <= {'$push', '$pull', '$set'}
        self.calls.append((query['_id'], sorted(update)))
        doc = self.docs.get(query['_id'])
        if doc is None:
            if not upsert:
                return Result(matched=0)
            doc = self.docs[query['_id']] = {'_id': query['_id'], 'lines': []}
        if '$push' in update:
            push = update['$push']['lines']
            assert set(push) == {'$each', '$position', '$slice'} and push['$position'] == 0
            doc['lines'] = (copy.deepcopy(push['$each']) + doc['lines'])[:push['$slice']]
        if '$pull' in update:
            assert set(update['$pull']) == {'lines'} and set(update['$pull']['lines']) == {'id'}
            doc['lines'] = [line for line in doc['lines'] if line.get('id') != update['$pull']['lines']['id']]
        doc.update(update.get('$set', {}))
        return Result(matched=1)

    async def delete_one(self, query):
        assert set(query) == {'_id'}
        return Result(deleted=1 if self.docs.pop(query['_id'], None) is not None else 0)


class Recorder:
    """Any other collection: it only writes down what was asked of it."""

    def __init__(self, name, log):
        self.name, self.log = name, log

    def __getattr__(self, call):
        def made(*args, **kwargs):
            self.log.append((self.name, call, args))
            if call == 'find':
                return self
            return self._done()
        return made

    async def _done(self):
        return Result(matched=1)

    async def to_list(self, length):
        return []


class FakeDb:
    def __init__(self):
        self.assistant_memory, self.log = FakeMemory(), []

    def __getattr__(self, name):
        return Recorder(name, self.log)


def run(coro):
    return asyncio.run(coro)


def texts(lines):
    return [line['text'] for line in lines]


def test_the_limits_and_a_line_is_as_long_as_a_sentence_to_her():
    assert (mem.MAX_LINES, mem.MAX_LEN, mem.MAX_PROJECT) == (200, 300, 64)
    assert und.clean_text('א' * mem.MAX_LEN) is not None and und.clean_text('א' * (mem.MAX_LEN + 1)) is None


def test_a_line_is_kept_as_one_clean_line():
    assert mem.clean('  הפרויקט   בשלב גמרים  ') == 'הפרויקט בשלב גמרים'
    assert mem.clean('שורה\nשנייה\tושלישית\r\n') == 'שורה שנייה ושלישית'
    assert mem.clean(chr(0x200f) + 'אין חניה' + chr(0x200e) + chr(0x202b) + ' באתר' + chr(0x2069) + chr(0) + chr(0x7f)) == 'אין חניה באתר'
    assert mem.clean('א' * mem.MAX_LEN) == 'א' * mem.MAX_LEN and mem.clean('א' * (mem.MAX_LEN + 1)) is None
    assert mem.clean('<b>לא קוד</b> {"do":"x"}') == '<b>לא קוד</b> {"do":"x"}'          # words are kept as words: they are only ever shown as text
    for not_a_line in (None, 5, 5.5, True, ['x'], {'text': 'x'}, b'x', '', '   ', '\n\t', chr(0x200e)):
        assert mem.clean(not_a_line) is None


@pytest.mark.parametrize('line', ['הסיסמה למחסן היא 1234', 'הסיסמא של הוויי פיי brik2026', 'ססמה חדשה', 'סיסמת הכניסה', 'the Password is abc', 'passcode 77',
                                  'הטלפון של יוסי 050-1234567', 'הטלפון 0501234567', 'המשרד ב-03 123 4567', 'תעודת הזהות שלי 123456782', 'הכרטיס 4580 1234 5678 9012', 'כרטיס 4580-1234-5678-9012'])
def test_a_password_and_a_long_number_are_never_kept(line):
    assert mem.refused(line) is True
    db = FakeDb()
    assert run(mem.keep(db, 'u1', line)) == ('refused', []) and db.assistant_memory.docs == {} and db.assistant_memory.calls == []


@pytest.mark.parametrize('line', ['התקציב 1,200,000', 'המסירה ב-05/01/2027', 'המסירה ב-05-01-2027', 'הפגישה ב-5.1.27 בשעה 10:30', 'מספר 12345678', 'דירה 12 בניין 3 קומה 4', 'קוד תקלה 4455', 'הפרויקט בשלב גמרים'])
def test_a_sum_a_date_and_an_apartment_are_kept(line):
    assert mem.refused(line) is False
    assert run(mem.keep(FakeDb(), 'u1', line))[0] == 'kept'


def test_a_line_is_written_newest_first_with_a_name_a_time_and_its_project():
    db = FakeDb()
    status, lines = run(mem.keep(db, 'u1', '  הפרויקט בשלב   גמרים ', 'P1'))
    assert status == 'kept' and texts(lines) == ['הפרויקט בשלב גמרים'] and lines[0]['project_id'] == 'P1'
    assert set(lines[0]) == {'id', 'text', 'at', 'project_id'} and re.match(r'^[A-Za-z0-9-]{8,64}$', lines[0]['id']) and re.match(r'^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d', lines[0]['at'])
    assert run(mem.keep(db, 'u1', 'אין חניה באתר'))[0] == 'kept'
    status, lines = run(mem.keep(db, 'u1', 'הקבלן של האלומיניום מאחר תמיד', 'P 1'))
    assert status == 'kept' and texts(lines) == ['הקבלן של האלומיניום מאחר תמיד', 'אין חניה באתר', 'הפרויקט בשלב גמרים']
    assert [line['project_id'] for line in lines] == [None, None, 'P1']                    # an id that is not an id is not kept
    assert len({line['id'] for line in lines}) == 3
    doc = db.assistant_memory.docs['u1']
    assert set(doc) == {'_id', 'lines', 'updated_at'} and doc['updated_at'] == lines[0]['at'] and list(db.assistant_memory.docs) == ['u1']
    assert mem.shown(lines) == [{'id': line['id'], 'text': line['text'], 'at': line['at'], 'project_id': line['project_id']} for line in lines]
    assert mem.shown([{**lines[0], 'secret': 'x', '_id': 'y'}]) == [dict(lines[0])]        # nothing but the four goes out


def test_the_same_words_are_not_written_twice():
    db = FakeDb()
    assert run(mem.keep(db, 'u1', 'אין חניה באתר'))[0] == 'kept'
    writes = len(db.assistant_memory.calls)
    status, lines = run(mem.keep(db, 'u1', '  אין   חניה באתר '))
    assert status == 'same' and texts(lines) == ['אין חניה באתר'] and len(db.assistant_memory.calls) == writes
    assert run(mem.keep(db, 'u2', 'אין חניה באתר'))[0] == 'kept'                           # another user's same words are his own line


def test_a_notebook_belongs_to_its_user_alone():
    db = FakeDb()
    run(mem.keep(db, 'u1', 'הפרויקט בשלב גמרים', 'P1'))
    run(mem.keep(db, 'u2', 'אני בחופש עד יום חמישי', 'P1'))
    mine, his = run(mem.lines_of(db, 'u1')), run(mem.lines_of(db, 'u2'))
    assert texts(mine) == ['הפרויקט בשלב גמרים'] and texts(his) == ['אני בחופש עד יום חמישי']
    assert run(mem.forget(db, 'u1', his[0]['id'])) == (False, mine)                        # a line of another user cannot be deleted, even by its name
    assert texts(run(mem.lines_of(db, 'u2'))) == ['אני בחופש עד יום חמישי']
    assert run(mem.lines_of(db, 'u3')) == []
    for not_a_user in (None, '', 5, ['u1'], {'$ne': None}, {'$gt': ''}):                   # an id that is not one reads nothing, and writes nothing
        assert run(mem.lines_of(db, not_a_user)) == []
        assert run(mem.forget_user(db, not_a_user)) is False
        with pytest.raises(ValueError):
            run(mem.keep(db, not_a_user, 'שורה'))
    assert set(db.assistant_memory.docs) == {'u1', 'u2'}


def test_a_line_is_deleted_by_its_name():
    db = FakeDb()
    for text in ('שורה א', 'שורה ב', 'שורה ג'):
        run(mem.keep(db, 'u1', text))
    lines = run(mem.lines_of(db, 'u1'))
    done, left = run(mem.forget(db, 'u1', lines[1]['id']))
    assert done is True and texts(left) == ['שורה ג', 'שורה א']
    assert run(mem.forget(db, 'u1', lines[1]['id'])) == (False, left)                      # twice: the second time it is not there
    for not_a_name in (None, 5, '', 'short', 'x' * 65, 'not a name', '<img src=x>', {'$ne': None}, ['a'], '../u2'):
        assert run(mem.forget(db, 'u1', not_a_name)) == (False, left)
    assert run(mem.forget(db, 'u9', lines[0]['id'])) == (False, [])                        # a user who has no notebook


def test_the_notebook_is_full_at_the_most_and_opens_again_when_a_line_is_deleted():
    db = FakeDb()
    for n in range(mem.MAX_LINES):
        assert run(mem.keep(db, 'u1', f'שורה {n}'))[0] == 'kept'
    writes = len(db.assistant_memory.calls)
    status, lines = run(mem.keep(db, 'u1', 'עוד אחת'))
    assert status == 'full' and len(lines) == mem.MAX_LINES and lines[0]['text'] == f'שורה {mem.MAX_LINES - 1}' and len(db.assistant_memory.calls) == writes
    assert run(mem.keep(db, 'u1', 'שורה 5'))[0] == 'same'                                  # what is there is still known to be there
    assert run(mem.keep(db, 'u2', 'עוד אחת'))[0] == 'kept'                                  # the ceiling is each user's own
    assert run(mem.forget(db, 'u1', lines[-1]['id']))[0] is True
    status, lines = run(mem.keep(db, 'u1', 'עוד אחת'))
    assert status == 'kept' and len(lines) == mem.MAX_LINES and lines[0]['text'] == 'עוד אחת'


@pytest.mark.parametrize('text', [None, 5, '', '   ', 'א' * 301, ['x'], {'text': 'x'}])
def test_what_is_not_a_line_is_not_written(text):
    db = FakeDb()
    with pytest.raises(ValueError):
        run(mem.keep(db, 'u1', text))
    assert db.assistant_memory.docs == {}


def test_a_document_that_is_not_whole_is_read_as_far_as_it_is():
    db = FakeDb()
    good = {'id': 'mem-0000-0001', 'text': 'שורה טובה', 'at': '2026-12-28T06:00:00+00:00', 'project_id': 'P1'}
    db.assistant_memory.docs['u1'] = {'_id': 'u1', 'lines': [good, None, 'x', {}, {'id': 'mem-0000-0002'}, {'id': 'short', 'text': 'x'}, {'id': 'mem-0000-0003', 'text': ''},
                                                             {'id': 'mem-0000-0004', 'text': 5}, {'id': 'mem-0000-0005', 'text': 'א' * 301}, {'id': 5, 'text': 'x'}]}
    assert run(mem.lines_of(db, 'u1')) == [good]
    for broken in ({'_id': 'u2'}, {'_id': 'u2', 'lines': None}, {'_id': 'u2', 'lines': 'x'}, {'_id': 'u2', 'lines': {'0': good}}):
        db.assistant_memory.docs['u2'] = broken
        assert run(mem.lines_of(db, 'u2')) == []
    db.assistant_memory.docs['u3'] = {'_id': 'u3', 'lines': [{**good, 'id': f'mem-1000-{n:04d}'} for n in range(mem.MAX_LINES + 30)]}
    assert len(run(mem.lines_of(db, 'u3'))) == mem.MAX_LINES


def test_the_notebook_of_a_deleted_user_goes_whole_and_only_his():
    db = FakeDb()
    run(mem.keep(db, 'u1', 'הפרויקט בשלב גמרים'))
    run(mem.keep(db, 'u2', 'אין חניה באתר'))
    assert run(mem.forget_user(db, 'u1')) is True and set(db.assistant_memory.docs) == {'u2'}
    assert run(mem.forget_user(db, 'u1')) is False and run(mem.forget_user(db, 'u3')) is False       # again, and a user who had none: nothing breaks
    assert texts(run(mem.lines_of(db, 'u2'))) == ['אין חניה באתר']
