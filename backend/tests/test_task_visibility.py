"""Tests of #654 — which defects a user gets in a list or in a file (contractor_ops/task_visibility.py).
Nothing here opens a server or a database: the database and the membership function are stand-ins that write down what they
were asked. Run: cd backend && python3 -m pytest tests/test_task_visibility.py -q"""
import asyncio
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from contractor_ops import task_visibility as tv  # noqa: E402

TASKS = [
    {'id': 'mine', 'assignee_id': 'u-con', 'company_id': 'c-other'},        # assigned to him, whatever the company
    {'id': 'ours', 'assignee_id': 'u-else', 'company_id': 'c-mine'},        # of his company, assigned to a colleague
    {'id': 'ours-free', 'assignee_id': None, 'company_id': 'c-mine'},       # of his company, not assigned yet
    {'id': 'theirs', 'assignee_id': 'u-else', 'company_id': 'c-other'},     # another company's
    {'id': 'nobody', 'assignee_id': None, 'company_id': None},              # not assigned, no company
    {'id': 'bare'},                                                         # a defect with neither field
]
ids = lambda tasks: [t['id'] for t in tasks]


class Memberships:
    def __init__(self, company_id='c-mine', found=True):
        self.company_id, self.found, self.asked = company_id, found, []

    async def find_one(self, query, projection=None):
        self.asked.append((query, projection))
        return {'company_id': self.company_id} if self.found else None


class Db:
    def __init__(self, **kw):
        self.project_memberships = Memberships(**kw)


def membership_is(role, seen=None):
    async def membership_of(user, project_id):
        if seen is not None:
            seen.append((user, project_id))
        return {'role': role, 'sub_role': None}
    return membership_of


def run(coro):
    return asyncio.run(coro)


# ---- who is a contractor in a project

@pytest.mark.parametrize('own_role, role_here, contractor', [
    ('contractor', 'contractor', True), ('user', 'contractor', True), ('project_manager', 'contractor', True),      # by the membership in this project
    ('contractor', 'viewer', True), ('contractor', 'none', True), ('contractor', None, True),                       # registered as one, no management role here
    ('contractor', 'project_manager', False), ('contractor', 'management_team', False),                             # a manager of the project is never narrowed
    ('project_manager', 'project_manager', False), ('user', 'management_team', False), ('user', 'viewer', False),
    ('user', 'none', False), (None, None, False), ('owner', 'owner', False)])
def test_who_is_a_contractor_in_the_project(own_role, role_here, contractor):
    assert tv.is_contractor_here({'id': 'u', 'role': own_role}, {'role': role_here}) is contractor


def test_missing_user_or_membership_is_not_an_error():
    assert tv.is_contractor_here(None, None) is False and tv.is_contractor_here({}, {}) is False
    assert tv.is_contractor_here(None, {'role': 'contractor'}) is True


# ---- what a contractor gets

def test_a_contractor_gets_what_is_assigned_to_him_and_what_is_of_his_company():
    assert ids(tv.only_visible(TASKS, 'u-con', 'c-mine')) == ['mine', 'ours', 'ours-free']


def test_a_contractor_without_a_company_gets_only_what_is_assigned_to_him():
    assert ids(tv.only_visible(TASKS, 'u-con', None)) == ['mine'] and ids(tv.only_visible(TASKS, 'u-con', '')) == ['mine']


def test_nothing_matches_an_empty_user_or_an_empty_company():
    assert tv.only_visible(TASKS, None, None) == [] and tv.only_visible(TASKS, '', '') == []       # "no assignee" is not "assigned to nobody in particular"
    assert tv.only_visible([], 'u-con', 'c-mine') == []


# ---- the whole rule, as the server calls it

def test_a_contractor_of_the_project_gets_only_his_own_and_the_company_is_read_from_his_membership_there():
    db, seen, user = Db(), [], {'id': 'u-con', 'role': 'user'}
    out = run(tv.visible_tasks(TASKS, user, 'p1', db=db, membership_of=membership_is('contractor', seen)))
    assert ids(out) == ['mine', 'ours', 'ours-free']
    assert seen == [(user, 'p1')] and seen[0][0] is user
    assert db.project_memberships.asked == [({'project_id': 'p1', 'user_id': 'u-con'}, {'_id': 0, 'company_id': 1})]


@pytest.mark.parametrize('own_role, role_here', [('project_manager', 'project_manager'), ('user', 'management_team'), ('user', 'viewer'),
                                                 ('contractor', 'project_manager'), ('contractor', 'management_team')])
def test_everybody_else_gets_the_list_as_it_came_and_the_database_is_not_asked(own_role, role_here):
    db = Db()
    out = run(tv.visible_tasks(TASKS, {'id': 'u1', 'role': own_role}, 'p1', db=db, membership_of=membership_is(role_here)))
    assert out is TASKS and db.project_memberships.asked == []


def test_a_contractor_whose_membership_has_no_company_or_is_not_found_gets_only_what_is_assigned_to_him():
    for db in (Db(company_id=None), Db(found=False)):
        out = run(tv.visible_tasks(TASKS, {'id': 'u-con', 'role': 'contractor'}, 'p1', db=db, membership_of=membership_is('contractor')))
        assert ids(out) == ['mine']


def test_a_registered_contractor_with_no_management_role_here_is_narrowed_too():
    out = run(tv.visible_tasks(TASKS, {'id': 'u-con', 'role': 'contractor'}, 'p1', db=Db(), membership_of=membership_is('viewer')))
    assert ids(out) == ['mine', 'ours', 'ours-free']


def test_the_list_that_came_is_not_changed():
    before = [dict(t) for t in TASKS]
    run(tv.visible_tasks(TASKS, {'id': 'u-con', 'role': 'contractor'}, 'p1', db=Db(), membership_of=membership_is('contractor')))
    assert TASKS == before and len(TASKS) == 6


# ---- the two places of the server that hand out many defects at once really ask the rule
# (the routers are loaded inside the tests: they need the settings of the server, the rule itself does not)

class Cursor:
    def __init__(self, rows):
        self.rows = rows

    def sort(self, field, direction):
        return self

    async def to_list(self, _limit):
        return list(self.rows)

    def __aiter__(self):
        async def entries():
            for row in self.rows:
                yield row
        return entries()


def test_the_list_of_an_apartment_is_narrowed_by_the_rule():
    from unittest.mock import AsyncMock, MagicMock, patch
    from contractor_ops import projects_router
    rows = [{'id': 'a', 'project_id': 'p', 'unit_id': 'u', 'title': 'x', 'created_at': '2026-09-02'},
            {'id': 'b', 'project_id': 'p', 'unit_id': 'u', 'title': 'y', 'created_at': '2026-09-01'}]
    db, user = MagicMock(), {'id': 'u-con', 'role': 'contractor'}
    db.units.find_one = AsyncMock(return_value={'id': 'u', 'project_id': 'p'})
    db.tasks.find.return_value = Cursor(rows)
    for coll in (db.project_companies, db.companies, db.project_memberships, db.users, db.task_updates):
        coll.find.return_value = Cursor([])
    rule = AsyncMock(side_effect=lambda tasks, *args, **kwargs: [t for t in tasks if t['id'] == 'b'])
    with patch.object(projects_router, 'get_db', return_value=db), patch.object(projects_router, '_check_project_read_access', new=AsyncMock()), \
            patch.object(projects_router, 'visible_tasks', new=rule):
        result = run(projects_router.list_unit_tasks('u', None, None, user))
    assert [item['id'] for item in result] == ['b']
    (tasks, asked_user, project_id), kwargs = rule.await_args
    assert ids(tasks) == ['a', 'b'] and asked_user is user and project_id == 'p' and kwargs == {'db': db}


@pytest.mark.parametrize('scope', ['unit', 'building'])
def test_the_file_of_an_apartment_and_of_a_building_is_narrowed_by_the_rule(scope):
    import io
    from unittest.mock import AsyncMock, MagicMock, patch
    from contractor_ops import export_router
    rows = [{'id': 'a', 'project_id': 'p', 'title': 'x', 'status': 'open', 'created_at': '2026-09-02'},
            {'id': 'b', 'project_id': 'p', 'title': 'y', 'status': 'open', 'created_at': '2026-09-01'}]
    db, user, built = MagicMock(), {'id': 'u-con', 'role': 'contractor'}, []
    db.units.find_one = AsyncMock(return_value={'id': 'u', 'project_id': 'p', 'unit_no': '3'})
    db.buildings.find_one = AsyncMock(return_value={'id': 'b1', 'project_id': 'p', 'name': 'A'})
    db.projects.find_one = AsyncMock(return_value={'id': 'p', 'name': 'P'})
    db.tasks.find.return_value = Cursor(rows)
    rule = AsyncMock(side_effect=lambda tasks, *args, **kwargs: [t for t in tasks if t['id'] == 'b'])

    def excel(tasks, *args, **kwargs):
        built.append(ids(tasks))
        return io.BytesIO(b'file')
    req = export_router.ExportRequest(scope=scope, unit_id='u', building_id='b1', format='excel')
    with patch.object(export_router, 'get_db', return_value=db), patch.object(export_router, '_check_project_read_access', new=AsyncMock()), \
            patch.object(export_router, 'visible_tasks', new=rule), patch.object(export_router, '_build_lookup_maps', new=AsyncMock(return_value=({}, {}))), \
            patch.object(export_router, '_build_location_maps', new=AsyncMock(return_value=({}, {}, {}, {}))), \
            patch.object(export_router, '_resolve_image_links', new=AsyncMock(return_value=[])), patch.object(export_router, '_generate_excel', new=excel):
        response = run(export_router.export_defects(req, user))
    assert response.status_code == 200 and built == [['b']]                    # the file is built from what the rule gave, and from nothing else
    (tasks, asked_user, project_id), kwargs = rule.await_args
    assert ids(tasks) == ['a', 'b'] and asked_user is user and project_id == 'p' and kwargs == {'db': db}
