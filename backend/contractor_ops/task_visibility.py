"""#654 — which defects a user gets when the server hands out MANY at once: the list of an apartment, the file of an export.

One rule — the one GET /api/tasks/{task_id} applies to a single defect: a contractor gets a defect that is assigned to him, or
that belongs to his company in this project, and no other. Everybody else who may read the project gets all of them.
Who is a contractor here: whoever is a contractor by the membership in THIS project; and whoever registered as a contractor
and holds no management role in it. A manager of the project is never narrowed.
The parts of the server this needs can be handed in (the database, the function that gives the membership): the module
itself opens nothing, and its tests run without a server."""

MANAGERS = ('project_manager', 'management_team')


def is_contractor_here(user, membership):
    """Is this user a contractor in the project of `membership` (what router._get_project_membership gave)?"""
    role = (membership or {}).get('role')
    if role == 'contractor':
        return True
    return (user or {}).get('role') == 'contractor' and role not in MANAGERS


def only_visible(tasks, user_id, company_id):
    """The defects a contractor gets: the ones assigned to him, and the ones of his company."""
    return [t for t in tasks
            if (user_id and t.get('assignee_id') == user_id) or (company_id and t.get('company_id') == company_id)]


async def visible_tasks(tasks, user, project_id, *, db, membership_of=None):
    """-> the defects of `tasks` — all of ONE project — that `user` may get. Not a contractor there: the list as it came."""
    if membership_of is None:
        from contractor_ops.router import _get_project_membership as membership_of
    membership = await membership_of(user, project_id)
    if not is_contractor_here(user, membership):
        return tasks
    user_id = (user or {}).get('id')
    mine = await db.project_memberships.find_one({'project_id': project_id, 'user_id': user_id}, {'_id': 0, 'company_id': 1})
    return only_visible(tasks, user_id, (mine or {}).get('company_id'))
