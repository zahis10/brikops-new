"""#668 — who gets the management dashboard of a project (GET /api/projects/{project_id}/dashboard).

The dashboard is the managers' screen: the numbers of the whole project, which contractors are stuck, how each contractor
performs. Until now every member of the project got it — a contractor too: the app never leads him there, but the address
answered. A contractor is refused, by the rule of #654 (task_visibility.is_contractor_here): a contractor by the membership in
this project, or someone who registered as a contractor and holds no management role in it. Everybody else who may read the
project gets the dashboard as before, and a manager is never refused — whatever he registered as.
The app already knows this answer: ProjectDashboardPage shows its message and goes to the person's own first page.
No database and no server are needed here: the tests run on the function alone."""
from fastapi import HTTPException

from contractor_ops.task_visibility import is_contractor_here

MANAGERS = ('project_manager', 'owner', 'management_team', 'admin')   # the roles the app shows the dashboard tab to
REFUSED = 'אין לך הרשאה למרכז ניהול זה'


def is_refused(user, role):
    """Is `user`, whose role in the project is `role` (what router._get_project_role gave), a contractor there?"""
    return role not in MANAGERS and is_contractor_here(user, {'role': role})


def refuse_contractor(user, role):
    """Raises 403 for a contractor of the project; returns None for everybody else."""
    if is_refused(user, role):
        raise HTTPException(status_code=403, detail=REFUSED)
