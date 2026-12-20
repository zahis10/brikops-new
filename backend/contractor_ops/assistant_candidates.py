"""The users of the app, as the super admin sees them when he chooses the assistant's managers (#664).

A reading only: nothing here changes anything. A person is described by a name, a role and a project — the same
few words the list of the chosen shows — and never by a phone number or an e-mail address. Managers come first
(an owner, an admin, a project manager, the management team), then everybody else; inside each group by name.
The words of a search are a part of a name; when they are digits, also a part of a phone number."""
import re

MAX_SHOWN = 50          # how many users one answer carries; the others are found by a search
MAX_READ = 2000         # how many users are read in order to sort them: a ceiling, far above what the app has
MAX_WORDS = 60          # the longest search that is read
MANAGING = ('owner', 'admin', 'project_manager', 'management_team')
_RANK = {role: place for place, role in enumerate(MANAGING)}


def rank(role) -> int:
    """A managing role by its place in MANAGING; every other role after them."""
    return _RANK.get(role, len(MANAGING))


def describe(user, memberships, project_names) -> dict:
    """The role and the project a person is known by: his most senior place among the projects that still exist
    (by the project's name when two are alike), and how many more projects he has. Without a project: his own role."""
    mine = sorted((m for m in memberships if project_names.get(m.get('project_id'))),
                  key=lambda m: (rank(m.get('role')), project_names[m['project_id']]))
    return {
        'role': (mine[0].get('role') if mine else None) or (user or {}).get('role') or '',
        'project': project_names[mine[0]['project_id']] if mine else '',
        'more_projects': max(0, len(mine) - 1),
    }


def search_filter(q) -> dict:
    """What the users are asked for the words that were typed; {} when there are none."""
    words = ' '.join(str(q or '').split())[:MAX_WORDS]
    if not words:
        return {}
    by = [{'name': {'$regex': re.escape(words), '$options': 'i'}}]
    digits = re.sub(r'[^0-9]', '', words)
    if len(digits) >= 3 and re.fullmatch(r'[0-9+() -]+', words):
        by.append({'phone_e164': {'$regex': re.escape(digits)}})
        if digits.startswith('0'):
            by.append({'phone_e164': {'$regex': re.escape('+972' + digits[1:])}})
    return {'$or': by}


def build(users, memberships, project_names) -> dict:
    """The answer: up to MAX_SHOWN people in their order, and whether there are more of them."""
    by_user = {}
    for m in memberships:
        by_user.setdefault(m.get('user_id'), []).append(m)
    people = []
    for u in users:
        if not u.get('id'):
            continue
        people.append({'user_id': u['id'], 'name': u.get('name') or '', **describe(u, by_user.get(u['id'], []), project_names)})
    people.sort(key=lambda p: (0 if p['role'] in MANAGING else 1, not p['name'], p['name'].casefold(), p['user_id']))
    return {'people': people[:MAX_SHOWN], 'more': len(people) > MAX_SHOWN}


async def list_candidates(db, q=None) -> dict:
    """Every user who is not a super admin and is not being deleted, or those of them the search finds."""
    query = {'platform_role': {'$ne': 'super_admin'}, 'user_status': {'$ne': 'pending_deletion'}, **search_filter(q)}
    users = await db.users.find(query, {'_id': 0, 'id': 1, 'name': 1, 'role': 1}).to_list(MAX_READ)
    ids = [u['id'] for u in users if u.get('id')]
    if not ids:
        return {'people': [], 'more': False}
    members = await db.project_memberships.find(
        {'user_id': {'$in': ids}}, {'_id': 0, 'user_id': 1, 'project_id': 1, 'role': 1},
    ).to_list(MAX_READ * 10)
    project_ids = list({m['project_id'] for m in members if m.get('project_id')})
    projects = await db.projects.find({'id': {'$in': project_ids}}, {'_id': 0, 'id': 1, 'name': 1}).to_list(len(project_ids)) if project_ids else []
    return build(users, members, {p['id']: p.get('name') or '' for p in projects})
