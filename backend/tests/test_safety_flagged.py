"""#678 — the open regular defects that are marked "בטיחות" count in the safety score (contractor_ops/safety_flagged.py)."""
import asyncio

from contractor_ops import safety_flagged as sf
from contractor_ops.schemas import Priority, TaskStatus


class Cursor:
    def __init__(self, rows):
        self.rows = rows

    async def to_list(self, length):
        return [dict(r) for r in self.rows[:length]]


class Tasks:
    """The collection of the regular defects: it keeps what it was asked, and answers the two stages that are asked of it."""

    def __init__(self, docs):
        self.docs, self.asked = docs, []

    def aggregate(self, pipeline):
        self.asked.append(pipeline)
        match, group = pipeline[0]['$match'], pipeline[1]['$group']
        assert group == {'_id': '$priority', 'n': {'$sum': 1}}

        def fits(doc):
            for key, want in match.items():
                have = doc.get(key)
                if isinstance(want, dict):
                    if have not in want['$in']:
                        return False
                elif have != want or type(have) is not type(want):
                    return False
            return True

        counts = {}
        for doc in self.docs:
            if fits(doc):
                counts[doc.get('priority')] = counts.get(doc.get('priority'), 0) + 1
        return Cursor([{'_id': k, 'n': v} for k, v in counts.items()])


class DB:
    def __init__(self, docs):
        self.tasks = Tasks(docs)


def task(priority='medium', status='open', is_safety=True, project_id='P1'):
    return {'project_id': project_id, 'priority': priority, 'status': status, 'is_safety': is_safety}


def test_open_is_every_status_but_the_two_closed_ones():
    assert len(sf.OPEN_STATUSES) == 8 and len(set(sf.OPEN_STATUSES)) == 8
    assert set(sf.OPEN_STATUSES) == {s.value for s in TaskStatus} - {'closed', 'approved'}


def test_every_priority_counts_as_a_severity():
    assert set(sf.COUNTS_AS) == {p.value for p in Priority}
    assert sf.COUNTS_AS == {'critical': 'sev3', 'high': 'sev2', 'medium': 'sev1', 'low': 'sev1'}
    assert sf.LOWEST == 'sev1'


def test_tally_by_priority():
    rows = [{'_id': 'critical', 'n': 2}, {'_id': 'high', 'n': 1}, {'_id': 'medium', 'n': 3}, {'_id': 'low', 'n': 4}]
    assert sf.tally(rows) == {'sev3': 2, 'sev2': 1, 'sev1': 7, 'total': 10}
    assert sf.tally(tuple(rows)) == {'sev3': 2, 'sev2': 1, 'sev1': 7, 'total': 10}
    assert sf.tally([{'_id': 'critical', 'n': 1}]) == {'sev3': 1, 'sev2': 0, 'sev1': 0, 'total': 1}
    assert sf.tally([{'_id': 'high', 'n': 3}]) == {'sev3': 0, 'sev2': 3, 'sev1': 0, 'total': 3}


def test_a_defect_without_a_known_priority_counts_as_the_lightest():
    for odd in (None, '', 'urgent', 'CRITICAL', 5, ['critical'], {'a': 1}):
        assert sf.tally([{'_id': odd, 'n': 2}]) == {'sev3': 0, 'sev2': 0, 'sev1': 2, 'total': 2}
    assert sf.tally([{'n': 1}]) == {'sev3': 0, 'sev2': 0, 'sev1': 1, 'total': 1}


def test_what_is_not_a_count_is_skipped():
    for bad in (0, -1, 1.5, '2', True, None, [1]):
        assert sf.tally([{'_id': 'critical', 'n': bad}]) == {'sev3': 0, 'sev2': 0, 'sev1': 0, 'total': 0}
    assert sf.tally([{'_id': 'critical'}, 'x', None, 7, {'_id': 'high', 'n': 1}]) == {'sev3': 0, 'sev2': 1, 'sev1': 0, 'total': 1}
    for bad in (None, 'x', 5, {}, {'_id': 'critical', 'n': 1}):
        assert sf.tally(bad) == {'sev3': 0, 'sev2': 0, 'sev1': 0, 'total': 0}


def test_the_three_conditions_of_the_list():
    assert sf.match_of('P1') == {'project_id': 'P1', 'is_safety': True, 'status': {'$in': list(sf.OPEN_STATUSES)}}


def test_only_open_marked_defects_of_this_project_are_counted():
    db = DB([
        task('critical'), task('critical', 'assigned'), task('high', 'in_progress'), task('medium', 'waiting_verify'),
        task('low', 'pending_manager_approval'), task('medium', 'returned_to_contractor'), task('high', 'pending_contractor_proof'), task('low', 'reopened'),
        task('critical', 'closed'), task('critical', 'approved'),                    # closed: not counted
        task('critical', is_safety=False), task('critical', is_safety=None), task('critical', is_safety='true'), task('critical', is_safety=1),   # not marked
        task('critical', project_id='P2'),                                           # another project
    ])
    assert asyncio.run(sf.flagged_counts(db, 'P1')) == {'sev3': 2, 'sev2': 2, 'sev1': 4, 'total': 8}
    assert db.tasks.asked == [[{'$match': sf.match_of('P1')}, {'$group': {'_id': '$priority', 'n': {'$sum': 1}}}]]
    assert asyncio.run(sf.flagged_counts(db, 'P2')) == {'sev3': 1, 'sev2': 0, 'sev1': 0, 'total': 1}
    assert asyncio.run(sf.flagged_counts(DB([]), 'P1')) == {'sev3': 0, 'sev2': 0, 'sev1': 0, 'total': 0}
