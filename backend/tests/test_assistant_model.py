import asyncio

import pytest

from contractor_ops import assistant_model as am
from contractor_ops.platform_flags import ASSISTANT_MODE_KEY, DEFECT_AI_MODE_KEY


class FakeCollection:
    """The two calls the settings make on app_config, kept in a dict."""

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


def run(coro):
    return asyncio.run(coro)


def test_the_lists_are_what_the_admin_page_offers():
    assert am.MODEL_MODES == ('off', 'admin', 'chosen', 'all')
    assert am.MODELS == ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-opus-5-6', 'claude-fable-5-2')
    assert am.DEFAULT_MODEL == 'claude-sonnet-5-5' and am.DEFAULT_MODEL in am.MODELS
    assert am.KEY_ENV == 'ANTHROPIC_API_KEY'
    # its own two keys — not the assistant's switch, not the defect form's
    assert len({am.MODEL_MODE_KEY, am.MODEL_ID_KEY, ASSISTANT_MODE_KEY, DEFECT_AI_MODE_KEY}) == 4


@pytest.mark.parametrize('doc,expected', [
    (None, 'off'), ({}, 'off'), ('admin', 'off'),
    ({'value': 'off'}, 'off'), ({'value': 'admin'}, 'admin'), ({'value': 'chosen'}, 'chosen'), ({'value': 'Chosen'}, 'off'),
    ({'value': 'all'}, 'all'), ({'value': 'All'}, 'off'), ({'value': 'everybody'}, 'off'), ({'value': 'ADMIN'}, 'off'), ({'value': ' admin'}, 'off'),
    ({'value': True}, 'off'), ({'value': 1}, 'off'), ({'value': None}, 'off'), ({'value': ['admin']}, 'off'),
])
def test_coerce_model_mode(doc, expected):
    assert am.coerce_model_mode(doc) == expected


@pytest.mark.parametrize('doc,expected', [
    (None, am.DEFAULT_MODEL), ({}, am.DEFAULT_MODEL), ('claude-opus-5-5', am.DEFAULT_MODEL),
    ({'value': 'claude-haiku-5-5'}, 'claude-haiku-5-5'), ({'value': 'claude-sonnet-5-5'}, 'claude-sonnet-5-5'),
    ({'value': 'claude-opus-5-5'}, 'claude-opus-5-5'), ({'value': 'claude-fable-5-2'}, 'claude-fable-5-2'),
    ({'value': 'claude-opus-5-5 '}, am.DEFAULT_MODEL), ({'value': 'CLAUDE-OPUS-5-5'}, am.DEFAULT_MODEL),
    ({'value': 'some-other-model'}, am.DEFAULT_MODEL), ({'value': ''}, am.DEFAULT_MODEL),
    ({'value': None}, am.DEFAULT_MODEL), ({'value': 7}, am.DEFAULT_MODEL), ({'value': ['claude-opus-5-5']}, am.DEFAULT_MODEL),
])
def test_coerce_model_id(doc, expected):
    assert am.coerce_model_id(doc) == expected


@pytest.mark.parametrize('value,expected', [(None, False), ('', False), ('   ', False), ('\n', False), ('k', True), ('  k  ', True)])
def test_key_configured_says_only_yes_or_no(monkeypatch, value, expected):
    if value is None:
        monkeypatch.delenv(am.KEY_ENV, raising=False)
    else:
        monkeypatch.setenv(am.KEY_ENV, value)
    assert am.key_configured() is expected


def test_nothing_saved_reads_as_off_and_the_default_model():
    assert run(am.get_model_settings(FakeDb())) == {'mode': 'off', 'model': am.DEFAULT_MODEL, 'updated_at': None, 'updated_by': None}


def test_a_mode_a_model_or_both_are_saved():
    db = FakeDb()
    s = run(am.set_model_settings(db, 'user-1', model='claude-opus-5-5'))
    assert (s['mode'], s['model'], s['updated_by']) == ('off', 'claude-opus-5-5', 'user-1') and s['updated_at'].endswith('+00:00')
    assert set(db.app_config.docs) == {am.MODEL_ID_KEY}   # the switch was not touched
    s = run(am.set_model_settings(db, 'user-2', mode='admin'))
    assert (s['mode'], s['model'], s['updated_by']) == ('admin', 'claude-opus-5-5', 'user-2')
    assert db.app_config.docs[am.MODEL_ID_KEY]['updated_by'] == 'user-1'   # the model was not touched
    s = run(am.set_model_settings(db, 'user-2', mode='chosen'))
    assert (s['mode'], s['model']) == ('chosen', 'claude-opus-5-5')
    s = run(am.set_model_settings(db, 'user-3', mode='off', model='claude-haiku-5-5'))
    assert (s['mode'], s['model'], s['updated_by']) == ('off', 'claude-haiku-5-5', 'user-3')
    assert db.app_config.docs[am.MODEL_MODE_KEY] == {'key': am.MODEL_MODE_KEY, 'value': 'off', 'updated_at': s['updated_at'], 'updated_by': 'user-3'}
    assert run(am.get_model_settings(db)) == s


@pytest.mark.parametrize('kwargs', [
    {}, {'mode': 'everybody'}, {'mode': 'on'}, {'mode': True}, {'mode': ['admin']}, {'mode': 'ADMIN'},
    {'model': 'some-other-model'}, {'model': ''}, {'model': 5}, {'model': ['claude-opus-5-5']},
    {'mode': 'admin', 'model': 'some-other-model'}, {'mode': 'everybody', 'model': 'claude-opus-5-5'},
])
def test_an_unknown_value_is_refused_and_nothing_is_written(kwargs):
    db = FakeDb()
    run(am.set_model_settings(db, 'user-1', mode='admin', model='claude-haiku-5-5'))
    before = {k: dict(v) for k, v in db.app_config.docs.items()}
    with pytest.raises(ValueError):
        run(am.set_model_settings(db, 'user-2', **kwargs))
    assert db.app_config.docs == before


def test_a_broken_stored_value_reads_as_off_and_the_default():
    db = FakeDb()
    db.app_config.docs[am.MODEL_MODE_KEY] = {'key': am.MODEL_MODE_KEY, 'value': 'everybody', 'updated_at': '2026-12-01T10:00:00+00:00', 'updated_by': 'x'}
    db.app_config.docs[am.MODEL_ID_KEY] = {'key': am.MODEL_ID_KEY, 'value': 'some-other-model'}
    s = run(am.get_model_settings(db))
    assert (s['mode'], s['model']) == ('off', am.DEFAULT_MODEL)


def test_the_key_itself_is_never_in_what_the_module_gives(monkeypatch):
    marker = 'sk-test-THIS-MUST-NEVER-LEAVE-THE-SERVER'
    monkeypatch.setenv(am.KEY_ENV, marker)
    db = FakeDb()
    out = [am.key_configured(), run(am.get_model_settings(db)), run(am.set_model_settings(db, 'user-1', mode='admin', model='claude-fable-5-2')), db.app_config.docs]
    assert out[0] is True and marker not in repr(out)
