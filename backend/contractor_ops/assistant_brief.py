"""Viola's opening brief (#679): what is relevant, right now, for one user in one project.

When her window opens - and in her greeting, on entering a project - she says what waits for the user: a line for
every thing that has something in it, and nothing at all when nothing has. Zahi, 26.12: "אם יש משהו באמת רלוונטי
למשתמש היא תציג לו את זה, אם לא אז לא", and: "לא להיות מקובעים למשהו ספציפי".
So the list is OPEN: a thing she learns to look for is one more entry of KINDS below, and nothing else changes.
The app knows no kind by name - it shows whatever lines come - and every line carries its own words and the page
of the project that it opens.

A kind counts with the very filter of the page it opens, so the number she says is the number that page shows.
Nothing is written, nothing is sent to anybody, and no sentence is read: the AI model has no part in this.
A kind is for the roles that can act on it. Today all three are for the managers of the project - the roles that
may approve a defect (router.MANAGEMENT_ROLES); a user of any other role gets no lines, and her window is as it was.
"""
from datetime import datetime, timezone

from contractor_ops.safety_flagged import match_of

MANAGERS = ('project_manager', 'management_team')   # the same two as contractor_ops.router.MANAGEMENT_ROLES
WAITING = 'pending_manager_approval'
MAX_LINES = 12   # she never says more than this, whatever KINDS grows to


def today() -> str:
    """The day, as GET /api/tasks?overdue=true reads it (tasks_router.list_tasks)."""
    return datetime.now(timezone.utc).strftime('%Y-%m-%d')


def _waiting(project_id, day):
    return {'project_id': project_id, 'status': WAITING}


def _late(project_id, day):
    return {'project_id': project_id, 'due_date': {'$lt': day, '$exists': True, '$ne': None},
            'status': {'$nin': ['closed', 'approved']}}


def _safety(project_id, day):
    return match_of(project_id)


# In the order she says them, the most pressing first. Every kind:
#   key        its name (small letters, digits, "_"); the app uses it only to tell the lines apart
#   roles      who it is for
#   match      (project_id, day) -> the filter of db.tasks that is counted: the filter of the page `path` opens
#   one, many  what waits, without its number - for one, and for more; one_said is the whole line for one
#   path       the page it opens, inside the project: the app puts "/projects/<id>" before it
#   where      how she names that page when she says "פתחתי את ..."
KINDS = (
    {'key': 'approval', 'roles': MANAGERS, 'match': _waiting,
     'one': 'ליקוי מחכה לאישור שלך', 'one_said': 'ליקוי אחד מחכה לאישור שלך', 'many': 'ליקויים מחכים לאישור שלך',
     'path': '/tasks?statusChip=pending_manager_approval', 'where': 'רשימת הליקויים: ממתינים לאישור מנהל'},
    {'key': 'late', 'roles': MANAGERS, 'match': _late,
     'one': 'ליקוי באיחור', 'one_said': 'ליקוי אחד באיחור', 'many': 'ליקויים באיחור',
     'path': '/tasks?overdue=true', 'where': 'רשימת הליקויים: באיחור'},
    {'key': 'safety', 'roles': MANAGERS, 'match': _safety,
     'one': 'ליקוי שסומן "בטיחות" עוד פתוח', 'one_said': 'ליקוי אחד שסומן "בטיחות" עוד פתוח',
     'many': 'ליקויים שסומנו "בטיחות" עוד פתוחים',
     'path': '/safety?tab=documents', 'where': 'הליקויים שבדף הבטיחות'},
)


def kinds_for(role) -> list:
    """The kinds a user of this role is told about, in her order."""
    return [kind for kind in KINDS if role in kind['roles']]


def line(kind: dict, n: int) -> dict:
    """One line of the brief, as the app gets it. `say` is the whole line, as it is read aloud."""
    one = n == 1
    return {'key': kind['key'], 'n': n, 'text': kind['one'] if one else kind['many'],
            'say': kind['one_said'] if one else f"{n} {kind['many']}", 'path': kind['path'], 'where': kind['where']}


async def lines(db, project_id: str, role, day: str) -> list:
    """The lines for a user of this role in this project: only the kinds that have something in them.
    A kind that could not be counted is left out, and the others are still said."""
    out = []
    for kind in kinds_for(role):
        try:
            n = await db.tasks.count_documents(kind['match'](project_id, day))
        except Exception:
            continue
        if isinstance(n, int) and not isinstance(n, bool) and n > 0:
            out.append(line(kind, n))
    return out[:MAX_LINES]
