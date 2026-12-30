"""She uses what she knows, on the server's own files: the super admins' address sends, with a sentence, the lines of the
admin's own notebook that were told in the project he is in - and the address of a regular user sends none
(contractor_ops/config_router.py, assistant_router.py).

This file loads contractor_ops.router, as tests/test_memory_addresses.py does: it needs the environment of the workspace,
and it connects to nothing - the database is made of the stand-ins of tests/test_assistant_understand.py and
tests/test_assistant_memory.py, the model is a stand-in that answers what a test tells it to, and the pace and the
model's switch are stand-ins too. No server, no real database, no network, no model."""
import asyncio
import inspect

import pytest

from contractor_ops import assistant_memory as mem
from contractor_ops import assistant_model
from contractor_ops import assistant_model_client
from contractor_ops import assistant_router as ar
from contractor_ops import assistant_understand as und
from contractor_ops import assistant_understand_known as known
from contractor_ops import config_router as cr
from contractor_ops import rate_limit
from contractor_ops import router as main_router
from contractor_ops.utils.timezone import israel_today
from test_assistant_memory import FakeMemory
from test_assistant_understand import SONNET, FakeDb, model_that_says

T = 'תראי לי את הליקויים בבניין שלי'
NAMES = ['בניין 1', 'בניין 2']
MINE = 'אני אחראי על בניין 2'
ADMIN = {'id': 'admin-1', 'platform_role': 'super_admin'}
ANSWER = '{"do":"list","buildings":["בניין 2"],"by":1}'


def run(coro):
    return asyncio.run(coro)


class Asked:
    def __init__(self, body):
        self.body = body

    async def json(self):
        return self.body


@pytest.fixture
def served(monkeypatch):
    db, seen = FakeDb(), []
    db.assistant_memory = FakeMemory()

    async def settings(_db):
        return {'mode': 'me', 'model': SONNET}

    async def within(kind, key, most, seconds):
        return True

    monkeypatch.setattr(main_router, 'get_db', lambda: db)
    monkeypatch.setattr(assistant_model, 'get_model_settings', settings)
    monkeypatch.setattr(assistant_model, 'key_configured', lambda: True)
    monkeypatch.setattr(rate_limit, 'check_reminder_rate_limit', within)

    def model(answer):
        monkeypatch.setattr(assistant_model_client, 'ask', model_that_says(answer, seen))

    run(mem.keep(db, 'admin-1', 'נאמר בפרויקט אחר', 'P2'))
    run(mem.keep(db, 'admin-1', 'נאמר מחוץ לכל פרויקט'))
    run(mem.keep(db, 'admin-1', MINE, 'P1'))
    run(mem.keep(db, 'somebody-else', 'שורה של משתמש אחר', 'P1'))
    db.assistant_memory.calls.clear()
    return db, seen, model


def ask(body):
    return run(cr.admin_assistant_understand(Asked(body), ADMIN))


def test_the_admins_address_sends_his_own_lines_of_this_project(served):
    db, seen, model = served
    model(ANSWER)
    out = ask({'text': T, 'buildings': NAMES, 'project_id': 'P1'})
    assert out == {'page': 'defects', 'reading': {'do': 'list', 'buildings': [1], 'by': MINE}, 'source': 'model'}
    (_, system, text, _), = seen
    assert system == und.SYSTEM + known.SYSTEM
    lines = [{'text': MINE, 'day': israel_today()}, {'text': 'נאמר מחוץ לכל פרויקט', 'day': israel_today()}]
    assert text == und.user_message(T, NAMES, lines, israel_today())
    assert 'נאמר בפרויקט אחר' not in text and 'שורה של משתמש אחר' not in text
    assert db.assistant_memory.calls == []                                   # her notebook is read, and nothing is written in it
    assert MINE not in repr(db.assistant_model_cache.docs)                   # and no word of a line is remembered with the answer
    in_other = ask({'text': T, 'buildings': NAMES, 'project_id': 'P2'})      # in the other project: the line of no project and its own line - the newest first
    assert in_other['reading'] == {'do': 'list', 'buildings': [1], 'by': 'נאמר מחוץ לכל פרויקט'}
    assert '2. (' + israel_today() + ') נאמר בפרויקט אחר' in seen[1][2] and MINE not in seen[1][2]


@pytest.mark.parametrize('project', ['absent', None, '', 5, 'a b', 'x' * 65, ['P1']])
def test_without_a_project_the_question_is_the_one_of_before(served, project):
    db, seen, model = served
    body = {'text': T, 'buildings': NAMES} if project == 'absent' else {'text': T, 'buildings': NAMES, 'project_id': project}
    model('{"do":"list","buildings":["בניין 2"]}')
    assert ask(body) == {'page': 'defects', 'reading': {'do': 'list', 'buildings': [1]}, 'source': 'model'}
    assert [(system, text) for _, system, text, _ in seen] == [(und.SYSTEM, und.user_message(T, NAMES))]
    model(ANSWER)                                                            # and a "by" that comes when no lines went is not a reading
    assert ask({**body, 'text': T + '?'}) == {'page': None, 'reading': None, 'source': 'failed'}


def test_an_admin_whose_notebook_has_nothing_for_this_project_asks_as_before(served):
    db, seen, model = served
    model('{"do":"list","buildings":["בניין 2"]}')
    out = run(cr.admin_assistant_understand(Asked({'text': T, 'buildings': NAMES, 'project_id': 'P1'}), {'id': 'admin-2', 'platform_role': 'super_admin'}))
    assert out['reading'] == {'do': 'list', 'buildings': [1]} and seen[0][1] == und.SYSTEM and seen[0][2] == und.user_message(T, NAMES)


def test_a_sentence_sent_only_for_her_question_costs_nothing_when_nothing_was_told(served):
    db, seen, model = served
    model(ANSWER)
    nobody = {'id': 'admin-2', 'platform_role': 'super_admin'}               # an admin who told her nothing
    body = {'text': T, 'buildings': NAMES, 'project_id': 'P1', 'only_known': True}
    assert run(cr.admin_assistant_understand(Asked(body), nobody)) == {'page': None, 'reading': None, 'source': 'unknown'}
    assert seen == [] and db.assistant_model_cache.docs == {} and db.assistant_memory.calls == []   # the model was not asked, nothing was remembered, nothing was written
    assert ask(body) == {'page': 'defects', 'reading': {'do': 'list', 'buildings': [1], 'by': MINE}, 'source': 'model'}   # lines were told here: the model is asked, as for any sentence
    assert len(seen) == 1 and seen[0][1] == und.SYSTEM + known.SYSTEM
    for not_true in (None, False, 'true', 1, 'yes', [True]):                 # only the value true means it: anything else is a sentence as any other
        out = run(cr.admin_assistant_understand(Asked({**body, 'text': T + ' ' + repr(not_true)[:3], 'only_known': not_true}), nobody))
        assert out['source'] != 'unknown'
    assert len(seen) == 7


def test_the_address_of_a_regular_user_sends_no_lines():
    regular = inspect.getsource(ar.assistant_understand)
    assert 'known' not in regular and 'project_id' not in regular and 'lines_of' not in regular
    assert 'buildings=buildings)' in regular                                 # it asks as it did
    assert 'only_known' not in regular and 'own' not in regular.replace('known', '')
    admin = inspect.getsource(cr.admin_assistant_understand)
    assert "known = known_of(await lines_of(db, user['id']), project_id, clean_text)\n" in admin   # the lines of the signed-in admin, and of nobody else
