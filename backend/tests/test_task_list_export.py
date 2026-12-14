"""Tests of #652 — the export of the list of the defects as it is filtered (contractor_ops/task_list_export.py).
Nothing here opens a server or a database: the list's function, the database and the builders of the file are stand-ins that
write down what they were asked. Run: cd backend && python3 -m pytest tests/test_task_list_export.py -q"""
import asyncio
import inspect
import io
import os
import sys
from typing import Optional

import pytest
from fastapi import Depends, HTTPException, Query
from pydantic import ValidationError

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from contractor_ops import task_list_export as tle  # noqa: E402

PM = {'id': 'u-pm', 'platform_role': 'user'}
ADMIN = {'id': 'u-sa', 'platform_role': 'super_admin'}


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    async def to_list(self, n):
        return [dict(d) for d in self.docs[:n]]


class Coll:
    def __init__(self, docs=()):
        self.docs = [dict(d) for d in docs]
        self.asked = []

    @staticmethod
    def _fits(d, q):
        for k, v in q.items():
            if isinstance(v, dict) and '$in' in v:
                if d.get(k) not in v['$in']:
                    return False
            elif isinstance(v, dict) and '$ne' in v:
                if d.get(k) == v['$ne']:
                    return False
            elif d.get(k) != v:
                return False
        return True

    async def find_one(self, q, proj=None):
        self.asked.append(q)
        return next((dict(d) for d in self.docs if self._fits(d, q)), None)

    def find(self, q, proj=None):
        self.asked.append(q)
        return Cursor([d for d in self.docs if self._fits(d, q)])


class Db:
    def __init__(self, tasks=()):
        self.projects = Coll([{'id': 'p1', 'name': 'מגרש 810'}, {'id': 'gone', 'name': 'x', 'archived': True}])
        self.tasks = Coll(tasks)
        self.units = Coll([{'id': 'u3', 'unit_no': '3', 'display_label': 'דירה 3'}])
        self.buildings = Coll([{'id': 'b9', 'name': '9'}])


class Builders:
    """A stand-in for the module export_router: its login rule and its builders, each writing down how it was called."""
    def __init__(self, role='project_manager'):
        self.role, self.calls, self.audits = role, [], []

    async def _get_project_role(self, user, project_id):
        self.calls.append(('role', user['id'], project_id))
        return self.role

    async def _build_lookup_maps(self, db, tasks):
        return {'users': len(tasks)}, {'companies': len(tasks)}

    async def _build_location_maps(self, db, tasks):
        return 'floors', 'units', 'buildings', 'tiles'

    async def _resolve_image_links(self, db, task):
        return ['link-' + task['id']]

    def _generate_excel(self, tasks, project_name, user_map, company_map, floor_map, unit_map, building_map, spare_tiles_map=None):
        self.calls.append(('excel', [t['id'] for t in tasks], project_name, user_map, company_map, floor_map, unit_map, building_map, spare_tiles_map, [t['_resolved_image_links'] for t in tasks]))
        return io.BytesIO(b'XLSX')

    def _generate_pdf(self, tasks, project_name, scope_label, scope_type, user_map, company_map, floor_map, unit_map, building_map, filters_desc=None):
        self.calls.append(('pdf', [t['id'] for t in tasks], project_name, scope_label, scope_type, filters_desc))
        return io.BytesIO(b'PDF')

    async def _audit(self, *args):
        self.audits.append(args)


def given(local_names, function):
    """What a function was called with: its own fields out of its local names."""
    return {name: local_names[name] for name in inspect.signature(function).parameters}


def the_list(ids, total=None, seen=None):
    """A stand-in for tasks_router.list_tasks, declared the way the real one is: the web framework's descriptions of the fields
    as defaults. It gives the defects `ids`, `limit` at a time; what it was asked is written to `seen`."""
    async def list_tasks(project_id: Optional[str] = Query(None), building_id: Optional[str] = Query(None), floor_id: Optional[str] = Query(None),
                         unit_id: Optional[str] = Query(None), status: Optional[str] = Query(None), status_in: Optional[str] = Query(None),
                         assignee_id: Optional[str] = Query(None), company_id: Optional[str] = Query(None), unassigned: Optional[bool] = Query(None),
                         bucket_key: Optional[str] = Query(None), overdue: Optional[bool] = Query(None),
                         is_safety: Optional[bool] = Query(None, description='a field with a description'), q: Optional[str] = Query(None),
                         limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0), user: dict = Depends(lambda: None)):
        asked = given(locals(), list_tasks)
        if seen is not None:
            seen.append(asked)
        part = ids[offset:offset + limit]
        return {'items': [{'id': i, 'title': 'from the list'} for i in part], 'total': len(ids) if total is None else total, 'limit': limit, 'offset': offset}
    return list_tasks


def req(**fields):
    return tle.TaskListExportRequest(project_id='p1', **fields)


def run(coro):
    return asyncio.run(coro)


def export(r, user=PM, db=None, ids=('t1', 't2'), ex=None, seen=None):
    db = db or Db([{'id': i, 'project_id': 'p1', 'title': 'raw ' + i} for i in ('t1', 't2', 't3')])
    ex = ex or Builders()
    return run(tle.export_list(r, user, db=db, list_tasks=the_list(list(ids), seen=seen), ex=ex)), db, ex


# ---- the list is asked exactly as the page asks it, page after page

def test_the_list_is_asked_with_the_fields_that_came_and_with_the_same_user():
    seen = []
    r = req(status='open', bucket_key='plumbing', q='טיח', building_id='b9', company_id='c2', overdue=True, assignee_id='me')
    assert run(tle.list_ids(r, PM, the_list(['t1', 't2'], seen=seen))) == (['t1', 't2'], 2)
    assert seen == [dict(project_id='p1', building_id='b9', floor_id=None, unit_id=None, status='open', status_in=None, assignee_id='me', company_id='c2',
                         unassigned=None, bucket_key='plumbing', overdue=True, is_safety=None, q='טיח', limit=200, offset=0, user=PM)]
    assert seen[0]['user'] is PM


def test_a_field_that_says_nothing_is_not_a_filter():
    seen = []
    run(tle.list_ids(req(status='', q='', building_id='', overdue=False), PM, the_list([], seen=seen)))
    assert {k: seen[0][k] for k in ('status', 'q', 'building_id', 'overdue', 'unit_id', 'company_id', 'bucket_key', 'status_in', 'assignee_id')} == dict.fromkeys(
        ('status', 'q', 'building_id', 'overdue', 'unit_id', 'company_id', 'bucket_key', 'status_in', 'assignee_id'))


def test_every_page_of_the_list_is_read_not_only_the_first():
    ids, seen = ['t%d' % n for n in range(437)], []
    assert run(tle.list_ids(req(), PM, the_list(ids, seen=seen))) == (ids, 437)
    assert [(s['offset'], s['limit']) for s in seen] == [(0, 200), (200, 200), (400, 200)]
    seen = []
    assert run(tle.list_ids(req(), PM, the_list(['t%d' % n for n in range(400)], seen=seen)))[0] == ['t%d' % n for n in range(400)]
    assert len(seen) == 2                                    # the total says there is no third page


def test_a_page_with_nothing_new_ends_the_reading_and_a_defect_is_taken_once():
    calls = []
    async def moving(**asked):                               # a list that says there is more than it gives, and repeats itself
        calls.append(asked['offset'])
        return {'items': [{'id': 'a'}, {'id': 'b'}, {'id': 'a'}, {'no': 'id'}, 'x'], 'total': 5000}
    assert run(tle.list_ids(req(), PM, moving)) == (['a', 'b'], 5000) and calls == [0, 5]
    async def nothing(**asked):
        return None
    assert run(tle.list_ids(req(), PM, nothing)) == ([], 0)


def test_a_list_that_gives_fewer_at_a_time_than_asked_is_still_read_to_its_end():
    ids, calls = ['t%d' % n for n in range(130)], []
    async def small(**asked):                                # gives 50 at a time, whatever is asked
        calls.append(asked['offset'])
        return {'items': [{'id': i} for i in ids[asked['offset']:asked['offset'] + 50]], 'total': len(ids)}
    assert run(tle.list_ids(req(), PM, small)) == (ids, 130) and calls == [0, 50, 100]


def test_a_field_the_list_gets_one_day_is_not_sent_and_never_a_filter_by_mistake():
    seen = []
    async def tomorrow(project_id: Optional[str] = Query(None), q: Optional[str] = Query(None), priority: Optional[str] = Query(None),
                       sort: str = Query('newest'), plain: int = 7, limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0),
                       user: dict = Depends(lambda: None)):
        seen.append(given(locals(), tomorrow))
        return {'items': [], 'total': 0}
    run(tle.list_ids(req(q='טיח'), PM, tomorrow))
    assert seen == [dict(project_id='p1', q='טיח', priority=None, sort='newest', plain=7, limit=200, offset=0, user=PM)]
    assert tle.plain_defaults(tomorrow) == dict(project_id=None, q=None, priority=None, sort='newest', plain=7, limit=50, offset=0, user=None)
    async def must(project_id: str = Query(...), limit: int = 5, offset: int = 0, user: dict = None, **more):
        return {'items': [], 'total': 0}
    assert tle.plain_defaults(must) == dict(limit=5, offset=0, user=None)          # a field that must be sent has no value to stand for it


# ---- who may, and what is refused before anything is read

@pytest.mark.parametrize('user, role, ok', [(PM, 'project_manager', True), (ADMIN, None, True), (ADMIN, 'viewer', True),
                                             (PM, 'management_team', False), (PM, 'contractor', False), (PM, 'viewer', False), (PM, None, False), (PM, 'owner', False)])
def test_only_the_project_manager_and_a_super_admin_may_export(user, role, ok):
    ex, seen = Builders(role), []
    if ok:
        res, db, ex = export(req(), user=user, ex=ex, seen=seen)
        assert res.status_code == 200 and len(seen) == 1
    else:
        with pytest.raises(HTTPException) as e:
            export(req(), user=user, ex=ex, seen=seen)
        assert e.value.status_code == 403 and e.value.detail == 'אין הרשאה לייצוא נתונים'
        assert seen == [] and ex.audits == [] and not [c for c in ex.calls if c[0] in ('excel', 'pdf')]      # nothing was read and nothing was built


def test_a_project_that_is_not_there_and_a_kind_of_file_that_is_not_known():
    with pytest.raises(HTTPException) as e:
        run(tle.export_list(tle.TaskListExportRequest(project_id='gone'), PM, db=Db(), list_tasks=the_list([]), ex=Builders()))
    assert e.value.status_code == 404
    with pytest.raises(HTTPException) as e:
        run(tle.export_list(tle.TaskListExportRequest(project_id='nope'), PM, db=Db(), list_tasks=the_list([]), ex=Builders()))
    assert e.value.status_code == 404
    ex, seen = Builders(), []
    with pytest.raises(HTTPException) as e:
        export(req(format='csv'), ex=ex, seen=seen)
    assert e.value.status_code == 400 and seen == [] and ex.calls == []        # refused before the login rule is even asked


def test_the_request_takes_only_short_fields():
    for bad in (dict(q='x' * 201), dict(label='x' * 301), dict(building_id='b' * 65), dict(status_in='s' * 301)):
        with pytest.raises(ValidationError):
            req(**bad)
    with pytest.raises(ValidationError):
        tle.TaskListExportRequest(project_id='')
    assert req(q='x' * 200, label='y' * 300).q == 'x' * 200


# ---- the file: the defects of the list, as the database has them

def test_the_excel_file_is_built_from_the_defects_of_the_list():
    res, db, ex = export(req(format='excel', q='טיח'), ids=('t2', 't1'))
    call = [c for c in ex.calls if c[0] == 'excel']
    assert call == [('excel', ['t2', 't1'], 'מגרש 810', {'users': 2}, {'companies': 2}, 'floors', 'units', 'buildings', 'tiles', [['link-t2'], ['link-t1']])]
    assert db.tasks.asked == [{'id': {'$in': ['t2', 't1']}, 'project_id': 'p1'}]
    assert res.media_type == 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    cd = res.headers['content-disposition']
    assert cd.startswith('attachment; filename="defects_list_20') and cd.split('"')[1].endswith('.xlsx') and "filename*=UTF-8''defects_list_" in cd and cd.endswith('.xlsx')
    assert all(ord(ch) < 128 for ch in cd)                                      # a header is plain letters: the Hebrew name is percent-written
    assert ex.audits == [('project', 'p1', 'data_export', 'u-pm', {'format': 'excel', 'task_count': 2, 'list_total': 2, 'list': True})]


def test_a_defect_that_is_gone_or_of_another_project_is_not_in_the_file():
    db = Db([{'id': 't1', 'project_id': 'p1'}, {'id': 't2', 'project_id': 'other'}])
    res, db, ex = export(req(), db=db, ids=('t1', 't2', 't9'))
    assert [c[1] for c in ex.calls if c[0] == 'excel'] == [['t1']] and ex.audits[0][4]['task_count'] == 1 and ex.audits[0][4]['list_total'] == 3


def test_an_empty_list_gives_an_empty_file_and_the_database_is_not_asked_for_defects():
    res, db, ex = export(req(), ids=())
    assert [c[1] for c in ex.calls if c[0] == 'excel'] == [[]] and db.tasks.asked == [] and ex.audits[0][4]['task_count'] == 0


@pytest.mark.parametrize('fields, where, scope', [(dict(building_id='b9'), '9', 'building'), (dict(unit_id='u3'), 'דירה 3', 'unit'),
                                                  (dict(unit_id='u3', building_id='b9'), 'דירה 3', 'unit'), ({}, 'כל הבניינים', 'building'), (dict(building_id='b-none'), '', 'building')])
def test_the_head_of_the_pdf_names_the_place_the_list_is_narrowed_to(fields, where, scope):
    res, db, ex = export(req(format='pdf', label='בניין 9 · "טיח"', **fields))
    assert [c for c in ex.calls if c[0] == 'pdf'] == [('pdf', ['t1', 't2'], 'מגרש 810', where, scope, 'בניין 9 · "טיח"')]
    assert res.media_type == 'application/pdf' and res.headers['content-disposition'].endswith('.pdf')
    assert ex.audits[0][4] == {'format': 'pdf', 'task_count': 2, 'list_total': 2, 'list': True}


@pytest.mark.parametrize('given, printed', [
    ('בניין 9 · "טיח"', 'בניין 9 · "טיח"'), ('  a \n b\t c  ', 'a b c'), ('<b>x</b> & <font size=90>y', 'b x /b font size=90 y'), ('טיח & צבע', 'טיח צבע'), ('&amp;&lt;', 'amp; lt;'), ('<>&', None),
    ('x' + chr(0x202e) + 'y' + chr(0x200b) + 'z' + chr(0), 'x y z'), ('', None), ('   ', None), (None, None), (7, None), (['x'], None)])
def test_the_words_of_the_page_are_printed_as_text_only(given, printed):
    assert tle.clean_label(given) == printed


def test_without_words_of_the_page_the_pdf_has_no_filter_line():
    res, db, ex = export(req(format='PDF'))
    assert [c[5] for c in ex.calls if c[0] == 'pdf'] == [None]
