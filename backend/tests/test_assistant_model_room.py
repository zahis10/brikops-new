import asyncio

import pytest

from contractor_ops import assistant_model as am
from contractor_ops import assistant_model_room as room
from contractor_ops import assistant_model_usage as usage
from contractor_ops import assistant_understand as und

OLD = ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-fable-5-2')
NEW = ('claude-sonnet-5-6', 'claude-opus-5-6')
BROTHERS = (('claude-sonnet-5-6', 'claude-sonnet-5-5'), ('claude-opus-5-6', 'claude-opus-5-5'))
SENTENCE = 'איפה רואים מי עוד לא עבר הדרכה'


class NothingRemembered:
    async def find_one(self, query, projection=None):
        return None

    async def update_one(self, query, update, upsert=False):
        return None


class Db:
    assistant_model_cache = NothingRemembered()


def asked(model):
    """One question to `model`, as it goes out: the limit the provider gets, and the limit that is reserved in the cap of the month."""
    seen = {}

    async def ask(model, system, user_text, max_tokens):
        seen['sent'] = max_tokens
        return {'ok': True, 'status': 200, 'error': None, 'message': '', 'text': '{"do":"page","page":"qc"}', 'stop_reason': 'end_turn',
                'input_tokens': 400, 'output_tokens': 30, 'request_id': None, 'duration_ms': 1}

    async def run_guarded(db, *, kind, actor_id, model, max_input_tokens, max_tokens, call):
        seen['reserved'] = max_tokens
        return {**(await call()), 'microcents': 0, 'cost_usd': 0.0}

    out = asyncio.run(und.understand(Db(), actor_id='user-1', model=model, text=SENTENCE, ask=ask, run_guarded=run_guarded))
    assert out['source'] == 'model' and out['page'] == 'qc'
    return seen


def worst_case(model, text=SENTENCE, buildings=None):
    """The most one question to `model` can take out of the month, in micro-cents."""
    return usage.cost_microcents(model, und.max_input_tokens(text, buildings), room.answer_limit(model, und.MAX_TOKENS))


def test_the_list_with_the_two_new_models():
    assert am.MODELS == ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-opus-5-6', 'claude-fable-5-2')
    assert am.DEFAULT_MODEL == 'claude-sonnet-5-5'   # new models on the list do not move the default
    assert room.BARE == OLD and room.THINKING_ROOM == 1024
    assert tuple(m for m in am.MODELS if m not in room.BARE) == NEW


@pytest.mark.parametrize('model', NEW)
def test_a_new_model_can_be_chosen(model):
    assert am.coerce_model_id({'value': model}) == model
    assert am.coerce_model_id({'value': model.upper()}) == am.DEFAULT_MODEL and am.coerce_model_id({'value': model + ' '}) == am.DEFAULT_MODEL


@pytest.mark.parametrize('model', OLD)
def test_the_models_that_were_on_the_list_are_asked_as_before(model):
    assert (room.answer_limit(model, 300), room.answer_limit(model, 64), room.answer_limit(model, 0)) == (300, 64, 0)
    assert asked(model) == {'sent': 300, 'reserved': 300}


@pytest.mark.parametrize('model', NEW)
def test_a_model_that_always_thinks_gets_room_for_it(model):
    assert (room.answer_limit(model, 300), room.answer_limit(model, 64), room.answer_limit(model, 0)) == (1324, 1088, 1024)
    assert asked(model) == {'sent': 1324, 'reserved': 1324}


def test_a_model_that_joins_the_list_later_gets_the_room():
    assert room.answer_limit('a-model-of-next-year', 300) == 1324


@pytest.mark.parametrize('new, old', BROTHERS)
def test_a_new_model_costs_per_token_what_its_older_brother_costs(new, old):
    assert usage.PRICES[new] == usage.PRICES[old]
    assert usage.cost_microcents(new, 1_000_000, 1_000_000) == usage.cost_microcents(old, 1_000_000, 1_000_000)


def test_the_price_list_as_it_was_read():
    assert (usage.PRICES['claude-sonnet-5-6'], usage.PRICES['claude-opus-5-6']) == ((200, 1000), (400, 2000))
    assert usage.cost_microcents('claude-sonnet-5-6', 1_000_000, 1_000_000) == 12 * usage.MICROCENTS_PER_USD
    assert usage.cost_microcents('claude-opus-5-6', 1_000_000, 1_000_000) == 24 * usage.MICROCENTS_PER_USD


@pytest.mark.parametrize('new, old', BROTHERS)
def test_the_room_is_all_that_a_new_model_adds_to_the_worst_case(new, old):
    assert worst_case(new) - worst_case(old) == room.THINKING_ROOM * usage.PRICES[new][1]


def test_the_worst_case_of_one_question_is_cents():
    longest, names = 'א' * und.MAX_TEXT, ['ב' * und.MAX_NAME] * und.MAX_BUILDINGS
    worst = {model: worst_case(model, longest, names) for model in am.MODELS}
    assert max(worst.values()) < 16 * usage.MICROCENTS_PER_USD // 100
    assert worst['claude-sonnet-5-6'] < 5 * usage.MICROCENTS_PER_USD // 100 and worst['claude-opus-5-6'] < 10 * usage.MICROCENTS_PER_USD // 100
