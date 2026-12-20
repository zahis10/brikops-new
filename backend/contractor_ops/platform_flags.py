"""Platform-wide runtime switches in app_config; missing values default to OFF."""
from datetime import datetime, timezone

DEFECT_AI_MODE_KEY = 'defect_ai_mode_enabled'
ASSISTANT_MODE_KEY = 'assistant_mode'
# The assistant (the round button with Viola): nobody / super admins only / the super admins and the managers they
# chose (assistant_access.py) / every user.
ASSISTANT_MODES = ('off', 'admin', 'chosen', 'all')


def coerce_flag(doc, default: bool = False) -> bool:
    """Accept only boolean values; missing or malformed values use default."""
    if not isinstance(doc, dict):
        return default
    value = doc.get('value')
    return value if isinstance(value, bool) else default


async def get_defect_ai_mode(db) -> bool:
    doc = await db.app_config.find_one({'key': DEFECT_AI_MODE_KEY}, {'_id': 0})
    return coerce_flag(doc, False)


async def set_defect_ai_mode(db, enabled: bool, actor_id: str) -> dict:
    """Upsert and return the stored value and update metadata."""
    now = datetime.now(timezone.utc).isoformat()
    stored = {'value': bool(enabled), 'updated_at': now, 'updated_by': actor_id}
    await db.app_config.update_one(
        {'key': DEFECT_AI_MODE_KEY}, {'$set': stored}, upsert=True,
    )
    return stored


def coerce_mode(doc, default: str = 'off') -> str:
    """Accept only the known modes; missing or malformed values use default."""
    if not isinstance(doc, dict):
        return default
    value = doc.get('value')
    return value if isinstance(value, str) and value in ASSISTANT_MODES else default


async def get_assistant_mode(db) -> str:
    doc = await db.app_config.find_one({'key': ASSISTANT_MODE_KEY}, {'_id': 0})
    return coerce_mode(doc)


async def set_assistant_mode(db, mode: str, actor_id: str) -> dict:
    """Upsert and return the stored value and update metadata. An unknown mode is refused."""
    if not isinstance(mode, str) or mode not in ASSISTANT_MODES:
        raise ValueError('unknown assistant mode')
    now = datetime.now(timezone.utc).isoformat()
    stored = {'value': mode, 'updated_at': now, 'updated_by': actor_id}
    await db.app_config.update_one(
        {'key': ASSISTANT_MODE_KEY}, {'$set': stored}, upsert=True,
    )
    return stored
