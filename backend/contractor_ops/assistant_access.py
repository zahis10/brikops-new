"""Who may use the assistant (Viola) while her switch, or the switch of her AI model, stands on "chosen":
the people the super admin chose by hand — and, for the model, each of them only after he agreed.
#676a: the model's switch may also stand on "all": then the model is for everybody her own switch shows her to —
but the users the super admin blocked — and still for each of them only after he agreed (assistant_everyone.py
keeps the blocked, and the consent of a user who is not on the list of the chosen).

One small collection, assistant_chosen: a document per chosen user (_id = the user's id) with who added him and when,
and the consent he gave: which version of the consent text, and when. Taking a user off the list takes his consent
with it. Nothing here calls the model and nothing here reads a project: yes / no answers, and the list itself."""
from datetime import datetime, timezone

CHOSEN = 'chosen'       # the value of both switches (platform_flags.ASSISTANT_MODES, assistant_model.MODEL_MODES)
ALL = 'all'             # … and the one that opens to everybody
MAX_CHOSEN = 10         # a field trial with people the super admin knows by name, not a way to open her to everybody
CONSENT_VERSION = 2     # the consent text of today (AssistantConsent.jsx). 2: it also says that a sentence she failed on is kept
SENDS_SINCE = 1         # the oldest text whose consent still stands for SENDING a sentence to the model. Raise it only when
#                         a text changes what is sent to the model: only then is everybody asked again
KEEPS_SINCE = 2         # the first text that says a sentence she failed on is kept: only a consent to it lets one be kept


def known(version) -> bool:
    """Whether this is the number of a consent text whose consent stands: the text of today, or an older one that said
    the same about what is sent to the model. A bool is not a version."""
    return type(version) is int and SENDS_SINCE <= version <= CONSENT_VERSION


def agreed(doc) -> bool:
    """Whether this document carries a consent that stands for sending a sentence to the model."""
    return isinstance(doc, dict) and known(doc.get('consent_version'))


def keeps(doc) -> bool:
    """Whether this document carries a consent to a text that says a sentence she failed on is kept
    (assistant_miss.py). Somebody who agreed before that text is not asked again - and nothing of his is kept."""
    return agreed(doc) and doc['consent_version'] >= KEEPS_SINCE


def model_open(assistant_mode, model_mode, has_key, doc, blocked=False) -> bool:
    """Whether the model is open to a regular user (he still has to agree before a sentence of his is sent).
    `doc` = his document in the list of the chosen, or None; `blocked` = the super admin closed the model for him.
    The server has a key, and:
      the model's switch on "chosen" — he is on the list, and the assistant's own switch shows her to him;
      the model's switch on "all"    — the assistant's own switch shows her to him (to everybody, or to him as one
                                       of the chosen), and he is not blocked. The blocked are of "all" only.
    Either switch on "off" or on "admin" closes the model for every regular user at once."""
    if not has_key:
        return False
    chosen = isinstance(doc, dict)
    if model_mode == CHOSEN:
        return chosen and assistant_mode in (CHOSEN, ALL)
    if model_mode == ALL:
        return not blocked and (assistant_mode == ALL or (assistant_mode == CHOSEN and chosen))
    return False


def refusal(assistant_mode, model_mode, has_key, doc, blocked=False, consent=None):
    """Why the model's address refuses a regular user, in the order it is said — or None: he may ask.
      'user'    — the model is not for him: not one of the chosen; on "all" — blocked, or not one her own switch shows her to;
      'consent' — he did not agree (`consent` = his own consent document, for a user who is not on the list);
      'off'     — a switch, or no key on the server."""
    chosen = isinstance(doc, dict)
    mine = (not blocked and (chosen or assistant_mode != CHOSEN)) if model_mode == ALL else chosen
    if not mine:
        return 'user'
    if not (agreed(doc) or agreed(consent)):
        return 'consent'
    return None if model_open(assistant_mode, model_mode, has_key, doc, blocked) else 'off'


def may_ask(assistant_mode, model_mode, has_key, doc, blocked=False, consent=None) -> bool:
    """The gate of the model's address for a regular user: the model is open to him, and he agreed."""
    return refusal(assistant_mode, model_mode, has_key, doc, blocked, consent) is None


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
    """Record the consent of a chosen user to the text he was shown: its own number is what is kept. False: he is not
    on the list — nothing is written. A number that is not of a text that stands is refused."""
    if not known(version):
        raise ValueError('not a consent text that stands')
    result = await db.assistant_chosen.update_one(
        {'_id': user_id}, {'$set': {'consent_version': version, 'consent_at': _now()}},
    )
    return getattr(result, 'matched_count', 0) == 1


async def withdraw(db, user_id: str) -> bool:
    """Take the consent of a chosen user back; he stays on the list. False: he is not on the list."""
    result = await db.assistant_chosen.update_one(
        {'_id': user_id}, {'$set': {'consent_version': None, 'consent_at': None, 'withdrawn_at': _now()}},
    )
    return getattr(result, 'matched_count', 0) == 1
