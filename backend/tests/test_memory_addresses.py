"""Viola's notebook of a user (her memory, step 1) on the server's own files: the three addresses serve the signed-in
user and his own lines alone, and the notebook goes with a deleted user while the deletion does all it did before
(contractor_ops/assistant_router.py, deletion_router.py).

This file loads contractor_ops.router, as tests/test_otp_delivery.py does: it needs the environment of the workspace,
and it connects to nothing - the database is the stand-in of tests/test_assistant_memory.py, and the role check and
the pace are stand-ins too. No server, no real database, no network, no model."""
import pytest
from fastapi import HTTPException

from contractor_ops import assistant_memory as mem
from contractor_ops import assistant_router as ar
from contractor_ops import deletion_router
from contractor_ops import rate_limit
from contractor_ops import router as main_router
from test_assistant_memory import FakeDb, run, texts


def test_the_notebook_goes_with_its_user_and_the_deletion_does_all_it_did():
    db = FakeDb()
    run(mem.keep(db, 'u1', 'הפרויקט בשלב גמרים'))
    run(mem.keep(db, 'u2', 'אין חניה באתר'))
    run(deletion_router._anonymize_user_db(db, 'u1'))
    assert set(db.assistant_memory.docs) == {'u2'} and texts(run(mem.lines_of(db, 'u2'))) == ['אין חניה באתר']
    done = [(name, call) for name, call, _ in db.log]
    assert done == [('users', 'update_one'), ('organization_memberships', 'delete_many'), ('project_memberships', 'delete_many'),
                    ('tasks', 'update_many'), ('task_updates', 'update_many'), ('handover_protocols', 'find')]      # every step of before, in its order
    users = [args for name, call, args in db.log if name == 'users'][0]
    assert users[0] == {'id': 'u1'} and users[1]['$set']['user_status'] == 'deleted' and users[1]['$set']['phone'] is None
    assert [args[0] for name, call, args in db.log if call == 'delete_many'] == [{'user_id': 'u1'}, {'user_id': 'u1'}]
    run(deletion_router._anonymize_user_db(db, 'u1'))                                       # again (a deletion that is resumed), and for a user with no notebook: nothing breaks
    run(deletion_router._anonymize_user_db(db, 'u3'))
    assert set(db.assistant_memory.docs) == {'u2'}
    assert run(mem.forget_user(db, 'u2')) is True and run(mem.forget_user(db, 'u2')) is False and db.assistant_memory.docs == {}


# ---- the three addresses (assistant_router.py): the signed-in user, and his own lines alone
class Asked:
    def __init__(self, body):
        self.body = body

    async def json(self):
        if isinstance(self.body, Exception):
            raise self.body
        return self.body


@pytest.fixture
def served(monkeypatch):
    db, pace = FakeDb(), {'ok': True, 'asked': []}

    async def role(user, project_id):
        return 'project_manager' if project_id in user.get('projects', ()) else 'none'

    async def within(kind, key, most, seconds):
        pace['asked'].append((kind, key, most, seconds))
        return pace['ok']

    monkeypatch.setattr(main_router, 'get_db', lambda: db)
    monkeypatch.setattr(main_router, '_get_project_role', role)
    monkeypatch.setattr(rate_limit, 'check_reminder_rate_limit', within)
    return db, pace


U1 = {'id': 'u1', 'projects': ('P1',)}
U2 = {'id': 'u2', 'projects': ('P2',)}


def test_the_addresses_take_no_user_from_the_request():
    paths = sorted((route.path, sorted(route.methods)) for route in ar.router.routes if 'memory' in route.path)
    assert paths == [('/api/assistant/memory', ['GET']), ('/api/assistant/memory', ['POST']), ('/api/assistant/memory/{line_id}', ['DELETE'])]
    assert ar.MEMORY_WRITES == 20


def test_a_user_writes_reads_and_deletes_his_own_lines(served):
    db, pace = served
    assert run(ar.assistant_memory(user=U1)) == {'lines': []}
    got = run(ar.assistant_remember(Asked({'text': ' הפרויקט בשלב גמרים ', 'project_id': 'P1', 'user_id': 'u2', '_id': 'u2'}), user=U1))
    assert got['status'] == 'kept' and texts(got['lines']) == ['הפרויקט בשלב גמרים'] and got['lines'][0]['project_id'] == 'P1'
    assert set(db.assistant_memory.docs) == {'u1'}                                          # the user named in the request is nobody: the line is the signed-in user's
    db.assistant_memory.docs['u1']['lines'][0]['kept_for_later'] = 'x'                      # whatever else a line may hold one day, only its four parts go out
    four = {'id', 'text', 'at', 'project_id'}
    assert [set(line) for line in run(ar.assistant_memory(user=U1))['lines']] == [four]
    assert [set(line) for line in run(ar.assistant_remember(Asked({'text': 'הפרויקט בשלב גמרים'}), user=U1))['lines']] == [four]
    assert run(ar.assistant_remember(Asked({'text': 'אין חניה באתר', 'project_id': 'P2'}), user=U1))['lines'][0]['project_id'] is None   # not a project of his: kept without it
    assert run(ar.assistant_remember(Asked({'text': 'אין חניה באתר'}), user=U1))['status'] == 'same'
    assert run(ar.assistant_remember(Asked({'text': 'הסיסמה היא 1234'}), user=U1))['status'] == 'refused'
    assert texts(run(ar.assistant_memory(user=U1))['lines']) == ['אין חניה באתר', 'הפרויקט בשלב גמרים']
    assert run(ar.assistant_memory(user=U2)) == {'lines': []}                               # another user sees nothing of it
    mine = run(ar.assistant_memory(user=U1))['lines']
    assert run(ar.assistant_forget(mine[0]['id'], user=U2)) == {'status': 'missing', 'lines': []}   # … and cannot delete a line of it
    assert texts(run(ar.assistant_memory(user=U1))['lines']) == ['אין חניה באתר', 'הפרויקט בשלב גמרים']
    got = run(ar.assistant_forget(mine[0]['id'], user=U1))
    assert got['status'] == 'forgotten' and texts(got['lines']) == ['הפרויקט בשלב גמרים']
    assert run(ar.assistant_forget(mine[0]['id'], user=U1))['status'] == 'missing'
    assert all(set(line) == {'id', 'text', 'at', 'project_id'} for line in got['lines'])
    assert {asked[:2] for asked in pace['asked']} == {('assistant_memory_minute', 'u1'), ('assistant_memory_minute', 'u2')} and {asked[2:] for asked in pace['asked']} == {(20, 60)}


@pytest.mark.parametrize('body', [{}, {'text': ''}, {'text': '   '}, {'text': None}, {'text': 5}, {'text': ['x']}, {'text': 'א' * 301}, 'x', ['x'], None, ValueError('not json')])
def test_what_is_not_a_line_is_refused_before_anything_is_counted_or_written(served, body):
    db, pace = served
    with pytest.raises(HTTPException) as refused:
        run(ar.assistant_remember(Asked(body), user=U1))
    assert refused.value.status_code == 400 and pace['asked'] == [] and db.assistant_memory.docs == {}


def test_a_user_who_writes_too_fast_is_stopped(served):
    db, pace = served
    line = run(ar.assistant_remember(Asked({'text': 'שורה ראשונה'}), user=U1))['lines'][0]
    pace['ok'] = False
    for call in (ar.assistant_remember(Asked({'text': 'שורה שנייה'}), user=U1), ar.assistant_forget(line['id'], user=U1)):
        with pytest.raises(HTTPException) as stopped:
            run(call)
        assert stopped.value.status_code == 429
    assert texts(run(ar.assistant_memory(user=U1))['lines']) == ['שורה ראשונה']             # reading is not held back, and nothing was written or deleted
