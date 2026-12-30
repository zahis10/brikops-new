"""Where Viola did not do well - the oversight, step 1.

Zahi, 30.12: "אני אצטרך ואהיה חייב שיהיה לנו דרך ללמוד מהבקשות של המשתמשים … ברגע שהמשתמש מתוסכל כי ויולה לא
מתפקדת כמו שהוא רוצה הוא יפסיק להשתמש … לנו תהיה בקרה על זה". A sentence of hers that went wrong is a "miss", and
the app reports it by itself (assistant_router.py: POST /api/assistant/miss). There are three kinds:
  wrong   - a person pressed "לא נכון" on a place she opened;
  silent  - she asked the AI model, no answer came, and she went on by her own rules; `why` says what happened;
  cannot  - nobody understood: she answered that she cannot do it yet, or that she did not understand.

What is kept, and of whom:
  - of EVERY user only a number: that a miss of a kind happened on a day (the collection assistant_miss_days, one
    document a day). No sentence, no user, no project;
  - of the platform's SUPER ADMINS also the sentence itself and what she did with it (the collection
    assistant_misses, one document, the newest first) - their own sentences, so that the screen can be built and
    used before anything of a user is kept. The sentences of users come in a later step, with their consent and
    with the privacy policy saying so;
  - a kept sentence carries no user and no project; a password or a long number is never kept (the rule of her
    notebook: assistant_memory.refused); at most MAX_KEPT sentences are held;
  - everything is deleted after DAYS days: old sentences and old days go at every write and at every read.
Nothing here calls the AI model, nothing of a sentence is logged, and nothing is sent to anybody."""
import re
import uuid
from datetime import datetime, timedelta, timezone

from contractor_ops.assistant_memory import refused

KINDS = ('wrong', 'silent', 'cannot')
WHYS = ('late', 'offline', 'refused', 'paused', 'busy', 'error')   # why no answer came from the model (kind 'silent')
DAYS = 30           # how long anything is held
MAX_TEXT = 300      # a sentence to her is never longer (assistant_understand.clean_text)
MAX_DID = 200       # what she did with it, in the app's own words
MAX_KEPT = 500      # the sentences that are held
SHOWN = 50          # … and how many of them go out to the admin page
KEPT = 'kept'       # the one document of assistant_misses

_MARKS = re.compile(r'[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]')
_SPACES = re.compile(r'\s+')
_DAY = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def clean_kind(kind):
    """The kind of a miss, or None when it is not one of the three."""
    return kind if isinstance(kind, str) and kind in KINDS else None


def clean_why(kind, why):
    """Why no answer came - only a miss of the kind 'silent' has one. None: not one of the closed list."""
    return why if kind == 'silent' and isinstance(why, str) and why in WHYS else None


def clean(text, most):
    """One line of text as it is kept: without control and direction characters, trimmed. None: not a line (not a
    string, empty, or longer than `most`)."""
    if not isinstance(text, str):
        return None
    line = _MARKS.sub('', _SPACES.sub(' ', text)).strip()
    return line if 0 < len(line) <= most else None


def _moment(now=None):
    return now if isinstance(now, datetime) else datetime.now(timezone.utc)


def _first_day(now) -> str:
    """The oldest day that still counts: DAYS days, today among them."""
    return (now - timedelta(days=DAYS - 1)).strftime('%Y-%m-%d')


def _first_moment(now) -> str:
    return (now - timedelta(days=DAYS)).isoformat()


async def count(db, kind, why=None, now=None) -> bool:
    """A miss of this kind happened today: one more in the day's document. Old days are deleted on the way.
    False: not a kind - nothing was written."""
    if clean_kind(kind) is None:
        return False
    now = _moment(now)
    add = {kind: 1}
    if clean_why(kind, why) is not None:
        add['why.' + why] = 1
    await db.assistant_miss_days.update_one({'_id': now.strftime('%Y-%m-%d')}, {'$inc': add}, upsert=True)
    await db.assistant_miss_days.delete_many({'_id': {'$lt': _first_day(now)}})
    return True


async def keep(db, kind, why, text, did=None, now=None) -> bool:
    """Keep the sentence of a miss, with what she did with it. True: kept. False: not a kind, not a sentence, or
    a sentence that is never kept (a password, a long number). Old sentences are deleted on the way."""
    line = clean(text, MAX_TEXT)
    if clean_kind(kind) is None or line is None or refused(line):
        return False
    now = _moment(now)
    told = clean(did, MAX_DID)
    new = {'id': str(uuid.uuid4()), 'at': now.isoformat(), 'kind': kind, 'why': clean_why(kind, why), 'text': line,
           'did': told if told is not None and not refused(told) else ''}
    await db.assistant_misses.update_one({'_id': KEPT}, {'$pull': {'items': {'at': {'$lt': _first_moment(now)}}}})
    await db.assistant_misses.update_one(
        {'_id': KEPT}, {'$push': {'items': {'$each': [new], '$position': 0, '$slice': MAX_KEPT}}}, upsert=True)
    return True


def _whole(item, first) -> bool:
    return (isinstance(item, dict) and isinstance(item.get('id'), str) and item.get('kind') in KINDS
            and isinstance(item.get('text'), str) and 0 < len(item['text']) <= MAX_TEXT
            and isinstance(item.get('at'), str) and item['at'] >= first)


async def read(db, now=None) -> dict:
    """What the admin page shows: the numbers of the last DAYS days, of every user, and the newest kept sentences.
    Whatever is older is deleted on the way, and is never returned. Of a kept sentence only its five parts go out."""
    now = _moment(now)
    first_day, first = _first_day(now), _first_moment(now)
    await db.assistant_miss_days.delete_many({'_id': {'$lt': first_day}})
    await db.assistant_misses.update_one({'_id': KEPT}, {'$pull': {'items': {'at': {'$lt': first}}}})
    days = await db.assistant_miss_days.find({'_id': {'$gte': first_day}}).to_list(DAYS + 2)
    counts = {kind: 0 for kind in KINDS}
    for day in days if isinstance(days, list) else []:
        if isinstance(day, dict) and isinstance(day.get('_id'), str) and _DAY.match(day['_id']) and day['_id'] >= first_day:
            for kind in KINDS:
                n = day.get(kind)
                counts[kind] += n if isinstance(n, int) and not isinstance(n, bool) and n > 0 else 0
    doc = await db.assistant_misses.find_one({'_id': KEPT})
    items = doc.get('items') if isinstance(doc, dict) else None
    kept = [item for item in items if _whole(item, first)][:SHOWN] if isinstance(items, list) else []
    return {'days': DAYS, 'counts': counts,
            'items': [{'id': item['id'], 'at': item['at'], 'kind': item['kind'], 'text': item['text'],
                       'did': item['did'] if isinstance(item.get('did'), str) else ''} for item in kept]}
