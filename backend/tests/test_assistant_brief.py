"""#679 — Viola's opening brief: what is relevant now for a user in a project (contractor_ops/assistant_brief.py)."""
import asyncio
import re

from contractor_ops import assistant_brief as ab
from contractor_ops.safety_flagged import OPEN_STATUSES, match_of

DAY = '2026-12-26'


class Tasks:
    """The collection of the defects: it keeps every filter it was asked to count, and answers from a table."""

    def __init__(self, answers, broken=()):
        self.answers, self.broken, self.asked = answers, broken, []

    async def count_documents(self, query):
        self.asked.append(query)
        key = 'approval' if query.get('status') == ab.WAITING else 'late' if 'due_date' in query else 'safety'
        if key in self.broken:
            raise RuntimeError('the database did not answer')
        return self.answers.get(key, 0)


class Db:
    def __init__(self, answers, broken=()):
        self.tasks = Tasks(answers, broken)


def said(db, role='project_manager', project_id='p1'):
    return asyncio.run(ab.lines(db, project_id, role, DAY))


def test_the_kinds_are_whole_and_each_has_its_own_name():
    keys = [k['key'] for k in ab.KINDS]
    assert keys == ['approval', 'late', 'safety'] and len(set(keys)) == len(keys)
    for kind in ab.KINDS:
        assert set(kind) == {'key', 'roles', 'match', 'one', 'one_said', 'many', 'path', 'where'}
        assert re.fullmatch(r'[a-z][a-z0-9_]{0,39}', kind['key'])
        assert re.fullmatch(r'(/[a-z0-9][a-z0-9_-]{0,39}){1,6}(\?[A-Za-z0-9_=&%.,-]{1,200})?', kind['path'])
        assert callable(kind['match']) and kind['roles'] == ab.MANAGERS
        for words in (kind['one'], kind['one_said'], kind['many'], kind['where']):
            assert isinstance(words, str) and words.strip() == words and 0 < len(words) <= 120
    assert ab.MANAGERS == ('project_manager', 'management_team')
    assert 0 < len(ab.KINDS) <= ab.MAX_LINES == 12


def test_each_kind_counts_with_the_filter_of_the_page_it_opens():
    by = {k['key']: k for k in ab.KINDS}
    assert by['approval']['match']('p1', DAY) == {'project_id': 'p1', 'status': 'pending_manager_approval'}
    assert by['approval']['path'] == '/tasks?statusChip=pending_manager_approval'
    assert by['late']['match']('p1', DAY) == {'project_id': 'p1', 'due_date': {'$lt': DAY, '$exists': True, '$ne': None},
                                              'status': {'$nin': ['closed', 'approved']}}
    assert by['late']['path'] == '/tasks?overdue=true'
    assert by['safety']['match']('p1', DAY) == match_of('p1') == {'project_id': 'p1', 'is_safety': True,
                                                                  'status': {'$in': list(OPEN_STATUSES)}}
    assert by['safety']['path'] == '/safety?tab=documents'


def test_a_line_one_and_many():
    kind = ab.KINDS[0]
    assert ab.line(kind, 4) == {'key': 'approval', 'n': 4, 'text': 'ליקויים מחכים לאישור שלך',
                                'say': '4 ליקויים מחכים לאישור שלך', 'path': '/tasks?statusChip=pending_manager_approval',
                                'where': 'רשימת הליקויים: ממתינים לאישור מנהל'}
    assert ab.line(kind, 1)['text'] == 'ליקוי מחכה לאישור שלך' and ab.line(kind, 1)['say'] == 'ליקוי אחד מחכה לאישור שלך'
    assert [ab.line(k, 1)['say'] for k in ab.KINDS] == ['ליקוי אחד מחכה לאישור שלך', 'ליקוי אחד באיחור',
                                                        'ליקוי אחד שסומן "בטיחות" עוד פתוח']
    assert [ab.line(k, 2)['say'] for k in ab.KINDS] == ['2 ליקויים מחכים לאישור שלך', '2 ליקויים באיחור',
                                                        '2 ליקויים שסומנו "בטיחות" עוד פתוחים']
    assert [ab.line(k, 3)['where'] for k in ab.KINDS] == ['רשימת הליקויים: ממתינים לאישור מנהל', 'רשימת הליקויים: באיחור',
                                                          'הליקויים שבדף הבטיחות']


def test_only_what_has_something_is_said_and_in_her_order():
    db = Db({'approval': 4, 'late': 2, 'safety': 3})
    got = said(db)
    assert [(l['key'], l['n']) for l in got] == [('approval', 4), ('late', 2), ('safety', 3)]
    assert db.tasks.asked == [k['match']('p1', DAY) for k in ab.KINDS]
    assert [l['key'] for l in said(Db({'approval': 0, 'late': 5, 'safety': 0}))] == ['late']
    assert said(Db({'approval': 0, 'late': 0, 'safety': 0})) == []
    assert said(Db({})) == []


def test_the_lines_are_for_the_managers_of_the_project_only():
    for role in ('project_manager', 'management_team'):
        assert len(said(Db({'approval': 1, 'late': 1, 'safety': 1}), role)) == 3
        assert [k['key'] for k in ab.kinds_for(role)] == ['approval', 'late', 'safety']
    for role in ('contractor', 'viewer', 'owner', 'none', '', None, 'PROJECT_MANAGER'):
        db = Db({'approval': 9, 'late': 9, 'safety': 9})
        assert said(db, role) == [] and db.tasks.asked == [] and ab.kinds_for(role) == []


def test_a_kind_that_could_not_be_counted_is_left_out():
    assert [l['key'] for l in said(Db({'approval': 2, 'late': 7, 'safety': 1}, broken=('late',)))] == ['approval', 'safety']
    assert said(Db({'approval': 2, 'late': 7, 'safety': 1}, broken=('approval', 'late', 'safety'))) == []
    for bad in (None, '3', 2.0, True, -1, [1]):
        assert said(Db({'approval': bad, 'late': 0, 'safety': 0})) == []


def test_she_never_says_more_than_the_most(monkeypatch):
    many = tuple({**ab.KINDS[0], 'key': f'k{i}'} for i in range(20))
    monkeypatch.setattr(ab, 'KINDS', many)
    got = said(Db({'approval': 3}))
    assert len(got) == ab.MAX_LINES and [l['key'] for l in got] == [f'k{i}' for i in range(12)]


def test_the_day_is_the_one_the_list_of_the_late_reads():
    assert re.fullmatch(r'\d{4}-\d{2}-\d{2}', ab.today())
