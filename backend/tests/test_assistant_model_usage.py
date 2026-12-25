import asyncio
from datetime import datetime, timezone

import pytest

from contractor_ops import assistant_model_usage as usage
from contractor_ops.assistant_model import MODELS

SONNET = 'claude-sonnet-5-5'
USD = usage.MICROCENTS_PER_USD


class Result:
    def __init__(self, modified):
        self.modified_count = modified


class FakeCollection:
    """The calls the ledger makes, kept in a dict: find_one, update_one ($setOnInsert / $inc / $set, a `$lte` filter), insert_one."""

    def __init__(self, key):
        self.key = key
        self.docs = {}
        self.inserted = []

    @staticmethod
    def _matches(doc, query):
        for field, want in query.items():
            if isinstance(want, dict):
                if not (type(doc.get(field)) is int and doc[field] <= want['$lte']):
                    return False
            elif doc.get(field) != want:
                return False
        return True

    async def find_one(self, query, projection=None):
        doc = self.docs.get(query[self.key])
        return dict(doc) if doc is not None and self._matches(doc, query) else None

    async def update_one(self, query, update, upsert=False):
        doc = self.docs.get(query[self.key])
        if doc is None:
            if upsert:
                self.docs[query[self.key]] = {self.key: query[self.key], **update.get('$setOnInsert', {}), **update.get('$set', {})}
            return Result(0)
        if not self._matches(doc, query) or not (update.get('$inc') or update.get('$set')):
            return Result(0)
        for field, amount in update.get('$inc', {}).items():
            doc[field] = doc.get(field, 0) + amount
        doc.update(update.get('$set', {}))
        return Result(1)

    async def insert_one(self, doc):
        self.inserted.append(doc)


class FakeDb:
    def __init__(self):
        self.app_config = FakeCollection('key')
        self.assistant_model_months = FakeCollection('_id')
        self.assistant_model_usage = FakeCollection('id')


def run(coro):
    return asyncio.run(coro)


def month(db):
    return db.assistant_model_months.docs.get(usage.month_of(), {})


def answer(**over):
    base = {'ok': True, 'status': 200, 'error': None, 'message': '', 'text': 'OK', 'stop_reason': 'end_turn',
            'input_tokens': 12, 'output_tokens': 6, 'request_id': 'req_1', 'duration_ms': 800}
    return {**base, **over}


def guarded(db, call, model=SONNET, max_input_tokens=200, max_tokens=64):
    return run(usage.run_guarded(db, kind='test', actor_id='user-1', model=model,
                                 max_input_tokens=max_input_tokens, max_tokens=max_tokens, call=call))


def test_every_model_of_the_list_has_a_price_and_no_other():
    assert set(usage.PRICES) == set(MODELS)
    assert [usage.PRICES[m] for m in MODELS] == [(10, 50), (200, 1000), (200, 1000), (400, 2000), (400, 2000), (800, 4000)]
    assert usage.CAPS_USD == (1, 2, 5, 10, 20, 50, 100) and usage.DEFAULT_CAP_USD == 5


@pytest.mark.parametrize('model,tokens_in,tokens_out,expected', [
    (SONNET, 1_000_000, 0, 2 * USD), (SONNET, 0, 1_000_000, 10 * USD),
    ('claude-haiku-5-5', 1_000_000, 1_000_000, 60_000_000), ('claude-opus-5-5', 1_000_000, 1_000_000, 24 * USD),
    ('claude-fable-5-2', 1_000_000, 1_000_000, 48 * USD),
    ('claude-haiku-5-5', 12, 6, 420), (SONNET, 12, 6, 8_400), ('claude-fable-5-2', 200, 64, 416_000),
    (SONNET, 0, 0, 0), (SONNET, -5, -1, 0),
])
def test_what_a_call_costs(model, tokens_in, tokens_out, expected):
    assert usage.cost_microcents(model, tokens_in, tokens_out) == expected


@pytest.mark.parametrize('model', ['claude-sonnet-4', 'gpt-4', '', None])
def test_a_model_without_a_price_is_refused(model):
    with pytest.raises(ValueError):
        usage.cost_microcents(model, 1, 1)


def test_dollars_and_months():
    assert usage.usd(USD) == 1.0 and usage.usd(8_400) == 0.000084 and usage.usd(0) == 0.0
    assert usage.month_of(datetime(2026, 12, 31, 23, 59, tzinfo=timezone.utc)) == '2026-12'
    assert usage.month_of(datetime(2027, 1, 1, 0, 0, tzinfo=timezone.utc)) == '2027-01'


@pytest.mark.parametrize('doc,expected', [
    (None, 5), ({}, 5), (5, 5), ({'value': 1}, 1), ({'value': 2}, 2), ({'value': 5}, 5), ({'value': 10}, 10),
    ({'value': 20}, 20), ({'value': 3}, 5), ({'value': 50}, 50), ({'value': 100}, 100), ({'value': 200}, 5), ({'value': 0}, 5), ({'value': -1}, 5),
    ({'value': True}, 5), ({'value': '10'}, 5), ({'value': 10.0}, 5), ({'value': [10]}, 5), ({'value': None}, 5),
])
def test_a_stored_cap_is_read_strictly(doc, expected):
    assert usage.coerce_cap(doc) == expected


def test_the_cap_is_saved_and_read():
    db = FakeDb()
    assert run(usage.get_cap_usd(db)) == 5
    assert run(usage.set_cap_usd(db, 10, 'user-1')) == 10
    stored = db.app_config.docs[usage.CAP_KEY]
    assert stored['value'] == 10 and stored['updated_by'] == 'user-1' and stored['updated_at'].endswith('+00:00')
    assert run(usage.get_cap_usd(db)) == 10


@pytest.mark.parametrize('cap', [0, 3, 30, 200, -1, '5', 5.0, True, None, [5], {'usd': 5}])
def test_an_unknown_cap_is_refused_and_nothing_is_written(cap):
    db = FakeDb()
    with pytest.raises(ValueError):
        run(usage.set_cap_usd(db, cap, 'user-1'))
    assert db.app_config.docs == {}


def test_a_reservation_takes_from_what_is_left_of_the_month():
    db = FakeDb()
    assert run(usage.reserve(db, '2026-12', 40 * USD // 100, 1)) is True
    assert db.assistant_model_months.docs['2026-12'] == {'_id': '2026-12', 'microcents': 40_000_000, 'calls': 0}
    assert run(usage.reserve(db, '2026-12', 60_000_000, 1)) is True      # exactly up to the cap
    assert run(usage.reserve(db, '2026-12', 1, 1)) is False               # not one micro-cent more
    assert db.assistant_model_months.docs['2026-12']['microcents'] == USD
    assert run(usage.reserve(db, '2027-01', 1, 1)) is True                # another month starts from nothing
    assert run(usage.reserve(db, '2027-02', USD + 1, 1)) is False         # bigger than the whole cap
    assert db.assistant_model_months.docs['2027-02']['microcents'] == 0


def test_the_month_never_goes_over_the_cap():
    db = FakeDb()

    async def many():
        return sum([await usage.reserve(db, '2026-12', 104_000, 1) for _ in range(1500)])

    assert run(many()) == USD // 104_000 == 961
    assert db.assistant_model_months.docs['2026-12']['microcents'] == 961 * 104_000 <= USD
    assert run(usage.reserve(db, '2026-12', 104_000, 2)) is True          # a higher cap opens it again
    assert run(usage.reserve(db, '2026-12', 1, 1)) is False               # and a lower one closes it


def test_two_first_calls_of_a_month_at_the_same_moment():
    class DuplicateKeyError(Exception):
        pass

    class Racing(FakeCollection):
        async def update_one(self, query, update, upsert=False):
            if upsert and '$setOnInsert' in update:
                self.docs.setdefault(query[self.key], {self.key: query[self.key], 'microcents': 0, 'calls': 0})
                raise DuplicateKeyError()
            return await super().update_one(query, update, upsert)

    db = FakeDb()
    db.assistant_model_months = Racing('_id')
    assert run(usage.reserve(db, '2026-12', 5, 1)) is True
    assert db.assistant_model_months.docs['2026-12']['microcents'] == 5

    class Broken(FakeCollection):
        async def update_one(self, query, update, upsert=False):
            raise RuntimeError('the database is down')

    db.assistant_model_months = Broken('_id')
    with pytest.raises(RuntimeError):
        run(usage.reserve(db, '2026-12', 5, 1))


def test_a_call_that_worked_is_charged_what_its_tokens_cost():
    db = FakeDb()
    seen = []

    async def call():
        seen.append(dict(month(db)))
        return answer()

    out = guarded(db, call)
    assert seen == [{'_id': usage.month_of(), 'microcents': 104_000, 'calls': 0}]   # the worst case was reserved before the call
    assert out['ok'] is True and out['microcents'] == 8_400 and out['cost_usd'] == 0.000084 and out['text'] == 'OK'
    assert month(db)['microcents'] == 8_400 and month(db)['calls'] == 1
    line = db.assistant_model_usage.inserted[0]
    assert set(line) == {'id', 'at', 'month', 'microcents', 'kind', 'actor_id', 'model', 'ok', 'status', 'error',
                         'input_tokens', 'output_tokens', 'duration_ms', 'request_id'}
    assert (line['kind'], line['actor_id'], line['model'], line['ok'], line['status'], line['error']) == ('test', 'user-1', SONNET, True, 200, None)
    assert (line['input_tokens'], line['output_tokens'], line['microcents'], line['duration_ms'], line['request_id']) == (12, 6, 8_400, 800, 'req_1')
    assert line['month'] == usage.month_of() and line['at'].endswith('+00:00') and len(line['id']) == 36


@pytest.mark.parametrize('status,error', [(401, 'authentication_error'), (402, 'billing_error'), (400, 'invalid_request_error'),
                                          (404, 'not_found_error'), (429, 'rate_limit_error'), (500, 'api_error'),
                                          (529, 'overloaded_error'), (302, 'http_error')])
def test_a_call_the_provider_refused_costs_nothing(status, error):
    db = FakeDb()

    async def call():
        return answer(ok=False, status=status, error=error, text='', input_tokens=0, output_tokens=0)

    out = guarded(db, call)
    assert out['ok'] is False and out['microcents'] == 0 and out['cost_usd'] == 0.0
    assert month(db)['microcents'] == 0 and month(db)['calls'] == 1
    assert db.assistant_model_usage.inserted[0]['error'] == error and db.assistant_model_usage.inserted[0]['microcents'] == 0


@pytest.mark.parametrize('over', [{'status': None, 'error': 'timeout'}, {'status': None, 'error': 'network'},
                                  {'status': 200, 'error': 'bad_answer'}])
def test_a_call_whose_fate_is_not_known_keeps_its_whole_reservation(over):
    db = FakeDb()

    async def call():
        return answer(ok=False, text='', input_tokens=0, output_tokens=0, **over)

    out = guarded(db, call)
    assert out['microcents'] == 104_000 and month(db)['microcents'] == 104_000 and month(db)['calls'] == 1


def test_a_call_that_blows_up_keeps_its_reservation_and_is_written_down():
    db = FakeDb()

    async def call():
        raise RuntimeError('boom')

    with pytest.raises(RuntimeError):
        guarded(db, call)
    assert month(db)['microcents'] == 104_000 and month(db)['calls'] == 1
    line = db.assistant_model_usage.inserted[0]
    assert line['ok'] is False and line['status'] is None and line['microcents'] == 104_000


def test_at_the_cap_nothing_is_called():
    db = FakeDb()
    run(usage.set_cap_usd(db, 1, 'user-1'))
    assert run(usage.reserve(db, usage.month_of(), USD - 104_000 + 1, 1)) is True     # one micro-cent too little is left
    called = []

    async def call():
        called.append(1)
        return answer()

    assert guarded(db, call) is None
    assert called == [] and db.assistant_model_usage.inserted == [] and month(db)['calls'] == 0
    assert month(db)['microcents'] == USD - 104_000 + 1
    run(usage.set_cap_usd(db, 2, 'user-1'))                                            # a higher cap: the call goes out
    assert guarded(db, call)['ok'] is True and called == [1]


def test_the_reservation_follows_the_model_and_the_limits():
    db = FakeDb()
    seen = []

    async def call():
        seen.append(month(db)['microcents'])
        return answer(input_tokens=0, output_tokens=0)

    guarded(db, call, model='claude-fable-5-2', max_input_tokens=200, max_tokens=64)
    guarded(db, call, model='claude-haiku-5-5', max_input_tokens=1000, max_tokens=300)
    assert seen == [416_000, 1000 * 10 + 300 * 50]


def test_what_the_admin_page_is_told_about_the_month():
    db = FakeDb()
    assert run(usage.month_summary(db)) == {'month': usage.month_of(), 'calls': 0, 'cost_usd': 0.0, 'cap_usd': 5, 'caps': [1, 2, 5, 10, 20, 50, 100]}

    async def call():
        return answer()

    guarded(db, call)
    guarded(db, call)
    run(usage.set_cap_usd(db, 20, 'user-1'))
    assert run(usage.month_summary(db)) == {'month': usage.month_of(), 'calls': 2, 'cost_usd': 0.000168, 'cap_usd': 20, 'caps': [1, 2, 5, 10, 20, 50, 100]}
    assert run(usage.month_summary(db, '2020-01'))['calls'] == 0
    db.assistant_model_months.docs[usage.month_of()] = {'_id': usage.month_of(), 'microcents': 'a lot', 'calls': -3}
    assert run(usage.month_summary(db))['cost_usd'] == 0.0 and run(usage.month_summary(db))['calls'] == 0


def test_the_64_bit_numbers_of_the_database_are_read_as_numbers():
    class Int64(int):
        """What the database driver gives for a 64-bit integer: a subclass of int."""

    db = FakeDb()
    db.assistant_model_months.docs[usage.month_of()] = {'_id': usage.month_of(), 'microcents': Int64(30 * USD), 'calls': Int64(7)}
    db.app_config.docs[usage.CAP_KEY] = {'key': usage.CAP_KEY, 'value': Int64(20)}
    summary = run(usage.month_summary(db))
    assert (summary['calls'], summary['cost_usd'], summary['cap_usd']) == (7, 30.0, 20)
    assert all(type(summary[k]) in (int, float) for k in ('calls', 'cost_usd', 'cap_usd'))
    assert usage.coerce_cap({'value': Int64(10)}) == 10 and type(usage.coerce_cap({'value': Int64(10)})) is int


def test_the_ledger_keeps_numbers_and_never_a_text():
    db = FakeDb()

    async def call():
        return answer(text='THE-ANSWER-TEXT', message='THE-PROVIDER-MESSAGE', stop_reason='end_turn')

    guarded(db, call)
    kept = repr(db.assistant_model_usage.inserted) + repr(db.assistant_model_months.docs) + repr(db.app_config.docs)
    assert 'THE-ANSWER-TEXT' not in kept and 'THE-PROVIDER-MESSAGE' not in kept
    assert not {'text', 'message', 'system', 'prompt', 'stop_reason'} & set(db.assistant_model_usage.inserted[0])
