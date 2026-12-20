"""#664 — the users of the app the super admin chooses the assistant's managers from (contractor_ops/assistant_candidates.py)."""
import asyncio
import re

import pytest

from contractor_ops import assistant_candidates as cand

NAMES = {'p1': 'מגרש 810', 'p2': 'אלון 5', 'p3': 'בית הכרם'}
KEYS = {'user_id', 'name', 'role', 'project', 'more_projects'}


def hit(q, user) -> bool:
    """Would a user be found by these words — the filter read the way the database reads it."""
    wanted = cand.search_filter(q)
    if not wanted:
        return True
    return any(re.search(part[field]['$regex'], user.get(field) or '', re.I if part[field].get('$options') == 'i' else 0)
               for part in wanted['$or'] for field in part)


# ---- the roles
def test_the_managing_roles_in_their_order():
    assert cand.MANAGING == ('owner', 'admin', 'project_manager', 'management_team')
    assert [cand.rank(role) for role in cand.MANAGING] == [0, 1, 2, 3]


@pytest.mark.parametrize('role', ['contractor', 'viewer', 'super_admin', 'something', '', None])
def test_every_other_role_comes_after_them(role):
    assert cand.rank(role) == 4


# ---- how a person is described
def test_a_person_is_known_by_his_most_senior_place():
    mine = [{'project_id': 'p2', 'role': 'contractor'}, {'project_id': 'p1', 'role': 'project_manager'}]
    assert cand.describe({'role': 'contractor'}, mine, NAMES) == {'role': 'project_manager', 'project': 'מגרש 810', 'more_projects': 1}


def test_two_places_alike_go_by_the_name_of_the_project():
    mine = [{'project_id': 'p1', 'role': 'project_manager'}, {'project_id': 'p3', 'role': 'project_manager'}, {'project_id': 'p2', 'role': 'project_manager'}]
    assert cand.describe({}, mine, NAMES) == {'role': 'project_manager', 'project': 'אלון 5', 'more_projects': 2}


def test_a_project_that_is_gone_is_not_counted():
    mine = [{'project_id': 'gone', 'role': 'owner'}, {'project_id': 'p2', 'role': 'viewer'}]
    assert cand.describe({'role': 'project_manager'}, mine, NAMES) == {'role': 'viewer', 'project': 'אלון 5', 'more_projects': 0}


def test_without_a_project_his_own_role():
    assert cand.describe({'role': 'project_manager'}, [], NAMES) == {'role': 'project_manager', 'project': '', 'more_projects': 0}


def test_a_place_without_a_role_falls_back_to_his_own():
    assert cand.describe({'role': 'contractor'}, [{'project_id': 'p1'}], NAMES) == {'role': 'contractor', 'project': 'מגרש 810', 'more_projects': 0}


def test_nothing_is_known():
    assert cand.describe(None, [], {}) == {'role': '', 'project': '', 'more_projects': 0}


# ---- the search
@pytest.mark.parametrize('q', [None, '', '   ', '\n\t '])
def test_no_words_no_filter(q):
    assert cand.search_filter(q) == {}


@pytest.mark.parametrize('q, name, found', [
    ('כהן', 'דנה כהן', True), ('דנה   כהן', 'דנה כהן', True), ('  דנ ', 'דנה כהן', True), ('לוי', 'דנה כהן', False),
    ('dana', 'Dana Cohen', True), ('COHEN', 'Dana Cohen', True), ('danna', 'Dana Cohen', False),
])
def test_a_part_of_a_name(q, name, found):
    assert hit(q, {'name': name}) is found


@pytest.mark.parametrize('q', ['.*', '^', '$', '(', ')', '[', 'a|b', '\\', '.+?', '{2}', '(?i)x'])
def test_the_signs_of_a_pattern_are_read_as_plain_signs(q):
    assert hit(q, {'name': 'דנה כהן'}) is False
    assert hit(q, {'name': 'x ' + q + ' y'}) is True


@pytest.mark.parametrize('q, found', [
    ('0500001234', True), ('050-000-1234', True), ('050 0001234', True), ('+972500001234', True), ('972500001234', True), ('1234', True), ('(050) 0001234', True),
    ('0500001230', False), ('12', False), ('1234x', False), ('אלון 500', False),
])
def test_digits_are_also_a_part_of_a_phone_number(q, found):
    assert hit(q, {'name': 'דנה כהן', 'phone_e164': '+972500001234'}) is found


def test_words_with_letters_search_names_only():
    assert cand.search_filter('אלון 5') == {'$or': [{'name': {'$regex': re.escape('אלון 5'), '$options': 'i'}}]}
    assert [sorted(part) for part in cand.search_filter('0500001234')['$or']] == [['name'], ['phone_e164'], ['phone_e164']]
    assert [sorted(part) for part in cand.search_filter('1234')['$or']] == [['name'], ['phone_e164']]


def test_a_long_search_is_cut():
    assert cand.MAX_WORDS == 60
    assert cand.search_filter('א' * 500)['$or'][0]['name']['$regex'] == 'א' * 60


@pytest.mark.parametrize('q', [12345, 0.5, ['a'], {'$ne': None}, True])
def test_anything_that_is_not_text_is_read_as_its_text(q):
    wanted = cand.search_filter(q)
    assert set(wanted) == {'$or'} and all(isinstance(part[field]['$regex'], str) for part in wanted['$or'] for field in part)


# ---- the answer
def people(n, role='contractor'):
    return [{'id': 'u%03d' % i, 'name': 'שם %03d' % i, 'role': role} for i in range(n)]


def test_managers_first_then_everybody_else_each_group_by_name():
    users = [{'id': 'a', 'name': 'תמר', 'role': 'contractor'}, {'id': 'b', 'name': 'אבי', 'role': 'viewer'}, {'id': 'c', 'name': 'רונית', 'role': 'owner'},
             {'id': 'd', 'name': 'בני', 'role': 'project_manager'}, {'id': 'e', 'name': 'גלית', 'role': 'management_team'}, {'id': 'f', 'name': 'אורי', 'role': 'admin'}]
    assert [p['name'] for p in cand.build(users, [], {})['people']] == ['אורי', 'בני', 'גלית', 'רונית', 'אבי', 'תמר']


def test_the_place_in_a_project_decides_who_is_a_manager():
    users = [{'id': 'a', 'name': 'אבי', 'role': 'contractor'}, {'id': 'b', 'name': 'בני', 'role': 'project_manager'}]
    members = [{'user_id': 'a', 'project_id': 'p1', 'role': 'project_manager'}, {'user_id': 'b', 'project_id': 'p2', 'role': 'contractor'}]
    got = cand.build(users, members, NAMES)['people']
    assert [(p['name'], p['role'], p['project']) for p in got] == [('אבי', 'project_manager', 'מגרש 810'), ('בני', 'contractor', 'אלון 5')]


def test_a_user_without_a_name_is_last_in_his_group_and_one_without_an_id_is_left_out():
    users = [{'id': 'n', 'name': '', 'role': 'owner'}, {'id': 'z', 'name': 'תמר', 'role': 'owner'}, {'name': 'בלי מזהה', 'role': 'owner'}, {'id': 'k', 'role': 'viewer'}]
    assert [p['user_id'] for p in cand.build(users, [], {})['people']] == ['z', 'n', 'k']


def test_names_are_ordered_without_regard_to_capital_letters():
    users = [{'id': '1', 'name': 'dana', 'role': 'viewer'}, {'id': '2', 'name': 'Avi', 'role': 'viewer'}, {'id': '3', 'name': 'Ben', 'role': 'viewer'}]
    assert [p['name'] for p in cand.build(users, [], {})['people']] == ['Avi', 'Ben', 'dana']


@pytest.mark.parametrize('n, shown, more', [(0, 0, False), (1, 1, False), (50, 50, False), (51, 50, True), (300, 50, True)])
def test_one_answer_carries_fifty_and_says_when_there_are_more(n, shown, more):
    got = cand.build(people(n), [], {})
    assert cand.MAX_SHOWN == 50 and len(got['people']) == shown and got['more'] is more


def test_with_more_than_fifty_the_managers_are_the_ones_that_stay():
    got = cand.build(people(60) + [{'id': 'm', 'name': 'תמר', 'role': 'project_manager'}], [], {})
    assert got['people'][0]['user_id'] == 'm' and got['more'] is True


def test_a_person_is_a_name_a_role_and_a_project_and_nothing_else():
    users = [{'id': 'a', 'name': 'אבי', 'role': 'owner', 'phone_e164': '+972500000000', 'email': 'someone', 'password_hash': 'x', 'id_number': '1'}]
    got = cand.build(users, [{'user_id': 'a', 'project_id': 'p1', 'role': 'owner'}], NAMES)['people']
    assert got == [{'user_id': 'a', 'name': 'אבי', 'role': 'owner', 'project': 'מגרש 810', 'more_projects': 0}] and set(got[0]) == KEYS


# ---- the reading itself
class Cursor:
    def __init__(self, docs):
        self.docs = docs

    async def to_list(self, length):
        return [dict(d) for d in self.docs[:length]]


class Collection:
    def __init__(self, docs):
        self.docs, self.asked = docs, []

    def find(self, query, projection=None):
        self.asked.append((query, projection))
        return Cursor(self.docs)


class Db:
    def __init__(self, users, members=(), projects=()):
        self.users, self.project_memberships, self.projects = Collection(list(users)), Collection(list(members)), Collection(list(projects))


def run(coro):
    return asyncio.run(coro)


def test_super_admins_and_users_being_deleted_are_never_asked_for():
    db = Db([{'id': 'a', 'name': 'אבי', 'role': 'owner'}])
    run(cand.list_candidates(db))
    assert db.users.asked == [({'platform_role': {'$ne': 'super_admin'}, 'user_status': {'$ne': 'pending_deletion'}}, {'_id': 0, 'id': 1, 'name': 1, 'role': 1})]


def test_the_words_of_a_search_are_added_to_the_same_question():
    db = Db([])
    run(cand.list_candidates(db, 'דנה'))
    query, projection = db.users.asked[0]
    assert query == {'platform_role': {'$ne': 'super_admin'}, 'user_status': {'$ne': 'pending_deletion'}, **cand.search_filter('דנה')}
    assert projection == {'_id': 0, 'id': 1, 'name': 1, 'role': 1}


def test_no_user_no_further_reading():
    db = Db([])
    assert run(cand.list_candidates(db, 'אין כזה')) == {'people': [], 'more': False}
    assert db.project_memberships.asked == [] and db.projects.asked == []


def test_the_places_and_the_projects_are_read_for_the_users_that_were_found():
    db = Db([{'id': 'a', 'name': 'אבי', 'role': 'contractor'}, {'id': 'b', 'name': 'בני', 'role': 'viewer'}],
            [{'user_id': 'a', 'project_id': 'p1', 'role': 'project_manager'}], [{'id': 'p1', 'name': 'מגרש 810'}])
    got = run(cand.list_candidates(db))
    assert db.project_memberships.asked == [({'user_id': {'$in': ['a', 'b']}}, {'_id': 0, 'user_id': 1, 'project_id': 1, 'role': 1})]
    assert db.projects.asked == [({'id': {'$in': ['p1']}}, {'_id': 0, 'id': 1, 'name': 1})]
    assert got == {'people': [{'user_id': 'a', 'name': 'אבי', 'role': 'project_manager', 'project': 'מגרש 810', 'more_projects': 0},
                              {'user_id': 'b', 'name': 'בני', 'role': 'viewer', 'project': '', 'more_projects': 0}], 'more': False}


def test_nothing_is_written():
    assert not any(hasattr(Collection, name) for name in ('insert_one', 'update_one', 'delete_one'))   # the stand-in has no way to write: a write would fail the reading
    source = open(cand.__file__, encoding='utf-8').read()
    assert not re.search(r'\.(insert|update|delete|replace)_(one|many)\(|\.drop\(|\.bulk_write\(', source)
