"""Who may use the assistant (Viola) while her switch, or the switch of her AI model, stands on "chosen":
the people the super admin chose by hand — and, for the model, each of them only after he agreed.

One small collection, assistant_chosen: a document per chosen user (_id = the user's id) with who added him and when,
and the consent he gave: which version of the consent text, and when. Taking a user off the list takes his consent
with it. Nothing here calls the model and nothing here reads a project: yes / no answers, and the list itself."""
from datetime import datetime, timezone

CHOSEN = 'chosen'       # the value of both switches (platform_flags.ASSISTANT_MODES, assistant_model.MODEL_MODES)
MAX_CHOSEN = 10         # a field trial with people the super admin knows by name, not a way to open her to everybody
CONSENT_VERSION = 1     # raise it when the consent text changes what is sent to the model: everybody is asked again


def agreed(doc) -> bool:
    """Whether this document of the list carries a consent to the text of today. A bool is not a version."""
    return isinstance(doc, dict) and type(doc.get('consent_version')) is int and doc['consent_version'] == CONSENT_VERSION


def model_open(assistant_mode, model_mode, has_key, doc) -> bool:
    """Whether the model is open to the chosen user of `doc` (he still has to agree before a sentence of his is sent):
    he is on the list, the model's switch is on "chosen", the server has a key — and the assistant's own switch
    shows her to him. Either switch on "off" closes the model for every chosen user at once."""
    return isinstance(doc, dict) and model_mode == CHOSEN and bool(has_key) and assistant_mode in (CHOSEN, 'all')


def may_ask(assistant_mode, model_mode, has_key, doc) -> bool:
    """The gate of the model's address for a regular user: on the list, the model open to him, and he agreed."""
    return model_open(assistant_mode, model_mode, has_key, doc) and agreed(doc)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def get_chosen(db, user_id):
    """The document of this user in the list, or None."""
    if not isinstance(user_id, str) or not user_id:
        return None
    return await db.assistant_chosen.find_one({'_id': user_id})


async def list_chosen(db) -> list:
    """The whole list, the first added first."""
    return await db.assistant_chosen.find({}).sort('added_at', 1).to_list(MAX_CHOSEN * 2)


async def add_chosen(db, user_id: str, actor_id: str) -> str:
    """-> 'added' | 'already' | 'full'. A user who is already on the list keeps his document, consent included."""
    if not isinstance(user_id, str) or not user_id:
        raise ValueError('a user id is required')
    if await db.assistant_chosen.find_one({'_id': user_id}) is not None:
        return 'already'
    if await db.assistant_chosen.count_documents({}) >= MAX_CHOSEN:
        return 'full'
    await db.assistant_chosen.update_one(
        {'_id': user_id},
        {'$setOnInsert': {'added_at': _now(), 'added_by': actor_id, 'consent_version': None, 'consent_at': None}},
        upsert=True,
    )
    return 'added'


async def remove_chosen(db, user_id: str) -> bool:
    """Take a user off the list, his consent with him. False: he was not on it."""
    if not isinstance(user_id, str) or not user_id:
        return False
    result = await db.assistant_chosen.delete_one({'_id': user_id})
    return getattr(result, 'deleted_count', 0) == 1


async def agree(db, user_id: str, version) -> bool:
    """Record the consent of a chosen user to the text of today. False: he is not on the list — nothing is written.
    A version that is not the one of today is refused: nobody agrees to a text he was not shown."""
    if type(version) is not int or version != CONSENT_VERSION:
        raise ValueError('not the consent text of today')
    result = await db.assistant_chosen.update_one(
        {'_id': user_id}, {'$set': {'consent_version': CONSENT_VERSION, 'consent_at': _now()}},
    )
    return getattr(result, 'matched_count', 0) == 1


async def withdraw(db, user_id: str) -> bool:
    """Take the consent of a chosen user back; he stays on the list. False: he is not on the list."""
    result = await db.assistant_chosen.update_one(
        {'_id': user_id}, {'$set': {'consent_version': None, 'consent_at': None, 'withdrawn_at': _now()}},
    )
    return getattr(result, 'matched_count', 0) == 1
