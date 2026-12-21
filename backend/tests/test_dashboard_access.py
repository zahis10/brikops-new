"""Tests of #668 — the management dashboard of a project is not handed to a contractor (contractor_ops/dashboard_access.py).

Run:  cd backend && python3 -m pytest tests/test_dashboard_access.py -q
No server, no database, no network: the rule is a function, and the hookup is read from the text of stats_router.py."""
from pathlib import Path

import pytest
from fastapi import HTTPException

from contractor_ops.dashboard_access import MANAGERS, REFUSED, is_refused, refuse_contractor

REGISTERED = ('contractor', 'user', 'project_manager', 'viewer', 'owner', None)   # what a person registered to the app as (user['role'])


def U(role, **more):
    """A user as get_current_user gives him."""
    return dict({'id': 'u1', 'role': role}, **more)


class TestWhoIsRefused:
    def test_a_contractor_by_the_membership_is_refused_whatever_he_registered_as(self):
        for registered in REGISTERED:
            assert is_refused(U(registered), 'contractor') is True, registered

    def test_registered_as_a_contractor_with_no_management_role_in_the_project_is_refused(self):
        for role in ('viewer', 'none', None, '', 'a_role_of_tomorrow'):
            assert is_refused(U('contractor'), role) is True, role

    def test_a_manager_of_the_project_is_never_refused(self):
        assert MANAGERS == ('project_manager', 'owner', 'management_team', 'admin')
        for role in MANAGERS:
            for registered in REGISTERED:
                assert is_refused(U(registered), role) is False, (registered, role)

    def test_everybody_else_who_may_read_the_project_gets_it_as_before(self):
        for registered in ('user', 'project_manager', 'viewer', 'owner', None):
            for role in ('viewer', 'none', None, 'a_role_of_tomorrow'):
                assert is_refused(U(registered), role) is False, (registered, role)

    def test_a_super_admin_is_a_manager_of_every_project(self):
        # router._get_project_role answers 'project_manager' for a super admin, whatever he registered as
        assert is_refused(U('contractor', platform_role='super_admin'), 'project_manager') is False

    def test_a_missing_user_changes_nothing_the_membership_decides(self):
        assert is_refused(None, 'viewer') is False and is_refused({}, None) is False
        assert is_refused(None, 'contractor') is True and is_refused({}, 'contractor') is True


class TestTheAnswer:
    def test_a_contractor_gets_403_in_the_words_the_app_already_shows(self):
        for user, role in ((U('contractor'), 'contractor'), (U('user'), 'contractor'), (U('contractor'), 'viewer')):
            with pytest.raises(HTTPException) as refused:
                refuse_contractor(user, role)
            assert refused.value.status_code == 403
            assert refused.value.detail == REFUSED == 'אין לך הרשאה למרכז ניהול זה'

    def test_for_everybody_else_nothing_is_raised(self):
        for registered, role in (('project_manager', 'project_manager'), ('user', 'management_team'), ('user', 'viewer'), ('contractor', 'management_team'),
                                 ('user', 'owner'), ('user', 'admin'), ('viewer', 'none')):
            assert refuse_contractor(U(registered), role) is None, (registered, role)


class TestTheHookup:
    SOURCE = (Path(__file__).resolve().parents[1] / 'contractor_ops' / 'stats_router.py').read_text(encoding='utf-8')

    def dashboard(self):
        body = self.SOURCE[self.SOURCE.index('async def get_project_dashboard('):]
        return body[:body.index('\n@router.')]

    def test_the_dashboard_refuses_right_after_the_role_is_known_and_before_anything_is_read(self):
        body = self.dashboard()
        access = body.index('await _check_project_read_access(user, project_id)')
        role = body.index('role = await _get_project_role(user, project_id)')
        refuse = body.index('refuse_contractor(user, role)')
        first_read = body.index('await db.')
        assert access < role < refuse < first_read

    def test_it_is_the_only_place_and_the_import_is_there(self):
        assert self.SOURCE.count('refuse_contractor(') == 1
        assert self.SOURCE.count('from contractor_ops.dashboard_access import refuse_contractor\n') == 1
