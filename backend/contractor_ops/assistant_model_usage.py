"""What the AI model costs: the price list, the cap of the month, and the ledger of calls.

Money is counted in whole numbers of micro-cents (a cent is 1,000,000 of them, a dollar 100,000,000): a price in
cents per million tokens times a number of tokens is exactly a number of micro-cents. Before a call goes out its
worst case is RESERVED against the cap of the month, in one atomic update; when the answer arrives the reservation
is settled to what the call really cost. So a month never goes over its cap, also when calls run side by side, and
a call whose fate is not known keeps its whole reservation: the mistake is always on the safe side.
Nothing of what was asked or answered is kept here — numbers only."""
import logging
import uuid
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

CAP_KEY = 'assistant_model_cap_usd'
CAPS_USD = (1, 2, 5, 10, 20, 50, 100)   # 50 and 100 (#676a): the model may be open to everybody
DEFAULT_CAP_USD = 5
MICROCENTS_PER_USD = 100_000_000
# cents per million tokens: (input, output) — the provider's price list as read on 6.12.2026 (the two 5.6 models: on 22.12.2026)
PRICES = {
    'claude-haiku-5-5': (10, 50),
    'claude-sonnet-5-5': (200, 1000),
    'claude-sonnet-5-6': (200, 1000),
    'claude-opus-5-5': (400, 2000),
    'claude-opus-5-6': (400, 2000),
    'claude-fable-5-2': (800, 4000),
}


def month_of(now=None) -> str:
    """The month a call belongs to: 'YYYY-MM', by UTC."""
    return (now or datetime.now(timezone.utc)).strftime('%Y-%m')


def cost_microcents(model, input_tokens, output_tokens) -> int:
    if model not in PRICES:
        raise ValueError('no price for this model')
    price_in, price_out = PRICES[model]
    return max(0, int(input_tokens)) * price_in + max(0, int(output_tokens)) * price_out


def usd(microcents) -> float:
    return round(microcents / MICROCENTS_PER_USD, 6)


def _whole(value) -> bool:
    """A whole number as the database gives it: an int — also its 64-bit kind, a subclass of int — and never a bool."""
    return isinstance(value, int) and not isinstance(value, bool)


def coerce_cap(doc) -> int:
    """Accept only a cap of the list; missing or malformed values are the default cap."""
    value = doc.get('value') if isinstance(doc, dict) else None
    return int(value) if _whole(value) and value in CAPS_USD else DEFAULT_CAP_USD


async def get_cap_usd(db) -> int:
    return coerce_cap(await db.app_config.find_one({'key': CAP_KEY}, {'_id': 0}))


async def set_cap_usd(db, cap, actor_id: str) -> int:
    """Upsert the cap of a month, in dollars. An unknown value is refused, and then nothing is written."""
    if type(cap) is not int or cap not in CAPS_USD:
        raise ValueError('unknown cap')
    now = datetime.now(timezone.utc).isoformat()
    await db.app_config.update_one(
        {'key': CAP_KEY}, {'$set': {'value': cap, 'updated_at': now, 'updated_by': actor_id}}, upsert=True,
    )
    return cap


async def reserve(db, month: str, amount: int, cap_usd: int) -> bool:
    """Take `amount` out of what is left of the month's cap, in one atomic update. False: the cap does not allow it."""
    try:
        await db.assistant_model_months.update_one(
            {'_id': month}, {'$setOnInsert': {'microcents': 0, 'calls': 0}}, upsert=True,
        )
    except Exception as exc:  # two first calls of a month at the same moment: the other one created the document
        if type(exc).__name__ != 'DuplicateKeyError':
            raise
    result = await db.assistant_model_months.update_one(
        {'_id': month, 'microcents': {'$lte': cap_usd * MICROCENTS_PER_USD - amount}}, {'$inc': {'microcents': amount}},
    )
    return getattr(result, 'modified_count', 0) == 1


async def settle(db, month: str, reserved: int, actual: int, entry: dict) -> dict:
    """The call is over: the month keeps what it really cost, and the ledger gets its line (numbers only)."""
    now = datetime.now(timezone.utc).isoformat()
    await db.assistant_model_months.update_one(
        {'_id': month}, {'$inc': {'microcents': actual - reserved, 'calls': 1}, '$set': {'updated_at': now}},
    )
    line = {'id': str(uuid.uuid4()), 'at': now, 'month': month, 'microcents': actual, **entry}
    await db.assistant_model_usage.insert_one(dict(line))
    return line


async def month_summary(db, month=None) -> dict:
    """What the admin page shows: the calls of the month, what they cost, and the cap."""
    month = month or month_of()
    doc = await db.assistant_model_months.find_one({'_id': month})
    spent = doc.get('microcents') if isinstance(doc, dict) else 0
    calls = doc.get('calls') if isinstance(doc, dict) else 0
    return {'month': month, 'calls': int(calls) if _whole(calls) and calls >= 0 else 0,
            'cost_usd': usd(int(spent) if _whole(spent) and spent >= 0 else 0),
            'cap_usd': await get_cap_usd(db), 'caps': list(CAPS_USD)}


async def run_guarded(db, *, kind: str, actor_id: str, model: str, max_input_tokens: int, max_tokens: int, call):
    """One call to the model, inside the cap of the month. `call` is an async function without arguments that returns
    the answer of assistant_model_client.ask. Returns None when the cap does not allow the call — then nothing is
    called. Otherwise returns the answer, with what the month was charged for it ('microcents', 'cost_usd').
    Charged: what the tokens cost when the provider answered; nothing when the provider refused (an HTTP error is
    not billed); the whole reservation when the fate of the call is not known (no answer, or an unreadable one)."""
    month = month_of()
    reserved = cost_microcents(model, max_input_tokens, max_tokens)
    if not await reserve(db, month, reserved, await get_cap_usd(db)):
        return None
    answer = None
    try:
        answer = await call()
    finally:
        known = answer if isinstance(answer, dict) else {}
        if known.get('ok'):
            actual = cost_microcents(model, known.get('input_tokens', 0), known.get('output_tokens', 0))
        elif type(known.get('status')) is int and known['status'] != 200:
            actual = 0
        else:
            actual = reserved
        await settle(db, month, reserved, actual, {
            'kind': kind, 'actor_id': actor_id, 'model': model, 'ok': bool(known.get('ok')),
            'status': known.get('status'), 'error': known.get('error'),
            'input_tokens': known.get('input_tokens', 0), 'output_tokens': known.get('output_tokens', 0),
            'duration_ms': known.get('duration_ms', 0), 'request_id': known.get('request_id'),
        })
        logger.info('[ASSISTANT_MODEL] kind=%s actor=%s model=%s ok=%s status=%s error=%s in=%s out=%s microcents=%s ms=%s',
                    kind, actor_id, model, bool(known.get('ok')), known.get('status'), known.get('error'),
                    known.get('input_tokens', 0), known.get('output_tokens', 0), actual, known.get('duration_ms', 0))
    return {**answer, 'microcents': actual, 'cost_usd': usd(actual)}
