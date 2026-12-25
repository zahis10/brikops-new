"""The AI model for everybody (#676a): what is kept when the model's switch stands on "all".

Two small collections, a document per user (_id = the user's id):
  assistant_blocked — the users the super admin closed the model for: "like the chosen, the other way round". A
                      blocked user keeps the assistant itself; her sentences of his simply never go to the model.
                      He is not told that he is blocked: the model is just not open to him.
  assistant_consent — the consent of a user to the text he was shown (which version, and when). On "all" a user
                      need not be on the list of the chosen, so his consent cannot live in that list. A consent is
                      asked for once: a chosen user who leaves the list takes the one he gave there with him.
Nothing here calls the model and nothing here reads a project: yes / no answers, and the list itself."""
from datetime import datetime, timezone

from contractor_ops.assistant_access import CONSENT_VERSION, agreed

MAX_BLOCKED = 200       # far above what one super admin closes by hand; a ceiling for the list and for its page


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _plain(user_id) -> bool:
    return isinstance(user_id, str) and bool(user_id)


async def is_blocked(db, user_id) -> bool:
    """Whether the super admin closed the model for this user."""
    return _plain(user_id) and await db.assistant_blocked.find_one({'_id': user_id}) is not None


async def list_blocked(db) -> list:
    """The whole list, the first blocked first."""
    return await db.assistant_blocked.find({}).sort('added_at', 1).to_list(MAX_BLOCKED * 2)


async def add_blocked(db, user_id: str, actor_id: str) -> str:
    """-> 'added' | 'already' | 'full'."""
    if not _plain(user_id):
        raise ValueError('a user id is required')
    if await db.assistant_blocked.find_one({'_id': user_id}) is not None:
        return 'already'
    if await db.assistant_blocked.count_documents({}) >= MAX_BLOCKED:
        return 'full'
    await db.assistant_blocked.update_one(
        {'_id': user_id}, {'$setOnInsert': {'added_at': _now(), 'added_by': actor_id}}, upsert=True,
    )
    return 'added'


async def remove_blocked(db, user_id: str) -> bool:
    """Open the model for a user again. False: he was not blocked."""
    if not _plain(user_id):
        return False
    result = await db.assistant_blocked.delete_one({'_id': user_id})
    return getattr(result, 'deleted_count', 0) == 1


async def get_consent(db, user_id):
    """The consent document of this user, or None."""
    if not _plain(user_id):
        return None
    return await db.assistant_consent.find_one({'_id': user_id})


async def consents_of(db, user_ids) -> dict:
    """The consent documents of these users, by user id — of those who have one."""
    ids = [u for u in user_ids if _plain(u)]
    if not ids:
        return {}
    return {d['_id']: d for d in await db.assistant_consent.find({'_id': {'$in': ids}}).to_list(len(ids))}


async def keep_consent(db, user_id: str, version, at=None) -> None:
    """Record the consent of a user to the text of today — now, or at the time it was given (`at`) when it is carried
    from the list of the chosen. A version that is not the one of today is refused: nobody agrees to a text he was
    not shown."""
    if not _plain(user_id):
        raise ValueError('a user id is required')
    if type(version) is not int or version != CONSENT_VERSION:
        raise ValueError('not the consent text of today')
    await db.assistant_consent.update_one(
        {'_id': user_id}, {'$set': {'consent_version': CONSENT_VERSION, 'consent_at': at if isinstance(at, str) and at else _now()}},
        upsert=True,
    )


async def carry_consent(db, doc) -> bool:
    """A chosen user leaves the list (`doc` = his document there, or None): the consent he gave there is his own and
    it stays, with its time — he is not asked again. False: nothing to carry, or he has a consent of his own."""
    if not agreed(doc) or not _plain(doc.get('_id')) or agreed(await get_consent(db, doc['_id'])):
        return False
    await keep_consent(db, doc['_id'], doc['consent_version'], at=doc.get('consent_at'))
    return True


async def drop_consent(db, user_id: str) -> bool:
    """Take the consent of a user back. False: there was no document of his."""
    if not _plain(user_id):
        return False
    result = await db.assistant_consent.update_one(
        {'_id': user_id}, {'$set': {'consent_version': None, 'consent_at': None, 'withdrawn_at': _now()}},
    )
    return getattr(result, 'matched_count', 0) == 1
