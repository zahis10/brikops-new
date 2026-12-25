"""The AI model behind the assistant (Viola): its own switch, and which model is used.

Kept apart from the assistant's own switch (platform_flags.ASSISTANT_MODE_KEY): the model can be turned off
while Viola keeps working with her fixed rules. Missing or malformed stored values read as: switch off,
default model. The key of the provider is read from the environment of the server only, and nothing in this
module ever returns it — only whether there is one."""
import os
from datetime import datetime, timezone

MODEL_MODE_KEY = 'assistant_model_mode'
MODEL_ID_KEY = 'assistant_model_id'
# off = nobody; admin = super admins only; chosen = the super admins, and the managers they chose — each of them
# only after he agreed (assistant_access.py, assistant_router.py); all (#676a) = the super admins, and everybody the
# assistant's own switch shows her to, but the users the super admin blocked (assistant_everyone.py) — each of them,
# too, only after he agreed. What bounds the cost on "all": the cap of the month, and the pace of each user.
MODEL_MODES = ('off', 'admin', 'chosen', 'all')
# The models that may be chosen, cheapest first. The id is what is sent to the provider.
MODELS = ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5-6', 'claude-opus-5-5', 'claude-opus-5-6', 'claude-fable-5-2')
DEFAULT_MODEL = 'claude-sonnet-5-5'
KEY_ENV = 'ANTHROPIC_API_KEY'


def coerce_model_mode(doc) -> str:
    """Accept only the known modes; missing or malformed values are 'off'."""
    value = doc.get('value') if isinstance(doc, dict) else None
    return value if isinstance(value, str) and value in MODEL_MODES else 'off'


def coerce_model_id(doc) -> str:
    """Accept only a model of the list; missing or malformed values are the default model."""
    value = doc.get('value') if isinstance(doc, dict) else None
    return value if isinstance(value, str) and value in MODELS else DEFAULT_MODEL


def key_configured() -> bool:
    """Whether the server has a key for the provider. Only yes / no ever leaves this module."""
    value = os.environ.get(KEY_ENV)
    return isinstance(value, str) and bool(value.strip())


async def get_model_settings(db) -> dict:
    mode_doc = await db.app_config.find_one({'key': MODEL_MODE_KEY}, {'_id': 0})
    id_doc = await db.app_config.find_one({'key': MODEL_ID_KEY}, {'_id': 0})
    stamped = [d for d in (mode_doc, id_doc) if isinstance(d, dict) and isinstance(d.get('updated_at'), str)]
    last = max(stamped, key=lambda d: d['updated_at']) if stamped else {}
    return {'mode': coerce_model_mode(mode_doc), 'model': coerce_model_id(id_doc),
            'updated_at': last.get('updated_at'), 'updated_by': last.get('updated_by')}


async def set_model_settings(db, actor_id: str, mode=None, model=None) -> dict:
    """Upsert what was given — a mode, a model, or both — and return the settings as they are now.
    An unknown value is refused, and then nothing is written."""
    if mode is None and model is None:
        raise ValueError('nothing to set')
    if mode is not None and (not isinstance(mode, str) or mode not in MODEL_MODES):
        raise ValueError('unknown model mode')
    if model is not None and (not isinstance(model, str) or model not in MODELS):
        raise ValueError('unknown model')
    now = datetime.now(timezone.utc).isoformat()
    for key, value in ((MODEL_MODE_KEY, mode), (MODEL_ID_KEY, model)):
        if value is not None:
            await db.app_config.update_one(
                {'key': key}, {'$set': {'value': value, 'updated_at': now, 'updated_by': actor_id}}, upsert=True,
            )
    return await get_model_settings(db)
