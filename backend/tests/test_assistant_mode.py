import asyncio

import pytest

from contractor_ops.platform_flags import (
    ASSISTANT_MODE_KEY, ASSISTANT_MODES, DEFECT_AI_MODE_KEY,
    coerce_mode, get_assistant_mode, set_assistant_mode,
)


class FakeCollection:
    """The two calls the switch makes on app_config, kept in a dict."""

    def __init__(self):
        self.docs = {}

    async def find_one(self, query, projection=None):
        doc = self.docs.get(query['key'])
        return dict(doc) if doc is not None else None

    async def update_one(self, query, update, upsert=False):
        doc = self.docs.get(query['key'])
        if doc is None:
            if not upsert:
                return
            doc = {'key': query['key']}
            self.docs[query['key']] = doc
        doc.update(update['$set'])


class FakeDb:
    def __init__(self):
        self.app_config = FakeCollection()


@pytest.mark.parametrize('doc,expected', [
    (None, 'off'), ({}, 'off'), ('all', 'off'),
    ({'value': 'off'}, 'off'), ({'value': 'admin'}, 'admin'), ({'value': 'all'}, 'all'),
    ({'value': 'chosen'}, 'chosen'), ({'value': 'Chosen'}, 'off'), ({'value': 'chosen '}, 'off'),
    ({'value': 'ALL'}, 'off'), ({'value': ' all'}, 'off'), ({'value': 'everyone'}, 'off'),
    ({'value': True}, 'off'), ({'value': 1}, 'off'), ({'value': None}, 'off'),
    ({'value': ['all']}, 'off'), ({'value': {'mode': 'all'}}, 'off'),
])
def test_coerce_mode(doc, expected):
    assert coerce_mode(doc) == expected


def test_key_modes_and_default():
    assert ASSISTANT_MODE_KEY == 'assistant_mode'
    assert ASSISTANT_MODES == ('off', 'admin', 'chosen', 'all')
    assert ASSISTANT_MODE_KEY != DEFECT_AI_MODE_KEY
    assert coerce_mode(None, 'admin') == 'admin'
    assert coerce_mode({'value': 'nonsense'}, 'all') == 'all'


def test_nothing_stored_reads_as_off():
    assert asyncio.run(get_assistant_mode(FakeDb())) == 'off'


@pytest.mark.parametrize('mode', ['admin', 'chosen', 'all', 'off'])
def test_set_then_get(mode):
    db = FakeDb()
    stored = asyncio.run(set_assistant_mode(db, mode, 'user-1'))
    assert stored['value'] == mode
    assert stored['updated_by'] == 'user-1'
    assert stored['updated_at'].endswith('+00:00')
    assert asyncio.run(get_assistant_mode(db)) == mode
    assert db.app_config.docs[ASSISTANT_MODE_KEY]['key'] == ASSISTANT_MODE_KEY


def test_the_last_write_wins():
    db = FakeDb()
    asyncio.run(set_assistant_mode(db, 'all', 'user-1'))
    asyncio.run(set_assistant_mode(db, 'off', 'user-2'))
    assert asyncio.run(get_assistant_mode(db)) == 'off'
    assert db.app_config.docs[ASSISTANT_MODE_KEY]['updated_by'] == 'user-2'
    assert len(db.app_config.docs) == 1


@pytest.mark.parametrize('mode', ['ALL', 'on', '', None, True, 1, ['all']])
def test_an_unknown_mode_is_refused_and_nothing_is_written(mode):
    db = FakeDb()
    with pytest.raises(ValueError):
        asyncio.run(set_assistant_mode(db, mode, 'user-1'))
    assert db.app_config.docs == {}


def test_a_broken_stored_value_reads_as_off():
    db = FakeDb()
    db.app_config.docs[ASSISTANT_MODE_KEY] = {'key': ASSISTANT_MODE_KEY, 'value': True}
    assert asyncio.run(get_assistant_mode(db)) == 'off'


def test_the_two_switches_do_not_touch_each_other():
    db = FakeDb()
    db.app_config.docs[DEFECT_AI_MODE_KEY] = {'key': DEFECT_AI_MODE_KEY, 'value': True}
    asyncio.run(set_assistant_mode(db, 'admin', 'user-1'))
    assert db.app_config.docs[DEFECT_AI_MODE_KEY] == {'key': DEFECT_AI_MODE_KEY, 'value': True}
    assert asyncio.run(get_assistant_mode(db)) == 'admin'
