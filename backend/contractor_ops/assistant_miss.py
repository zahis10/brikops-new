"""Where Viola did not do well - the oversight.

Zahi, 30.12: "אני אצטרך ואהיה חייב שיהיה לנו דרך ללמוד מהבקשות של המשתמשים … ברגע שהמשתמש מתוסכל כי ויולה לא
מתפקדת כמו שהוא רוצה הוא יפסיק להשתמש … לנו תהיה בקרה על זה". A sentence of hers that went wrong is a "miss", and
the app reports it by itself (assistant_router.py: POST /api/assistant/miss). There are three kinds:
  wrong   - a person pressed "לא נכון" on a place she opened;
  silent  - she asked the AI model, no answer came, and she went on by her own rules; `why` says what happened;
  cannot  - nobody understood: she answered that she cannot do it yet, or that she did not understand.

What is kept, and of whom:
  - of EVERY user a number: that a miss of a kind happened on a day (the collection assistant_miss_days, one
    document a day). No sentence, no user, no project;
  - the sentence itself, and what she did with it: of the platform's SUPER ADMINS, and of a user who agreed to a
    consent text that says so (assistant_access.keeps). Who that is, is the address's to decide - not this
    file's. One document a sentence (the collection assistant_miss_kept);
  - a kept sentence carries no user and no project; a password or a long number is never kept (the rule of her
    notebook: assistant_memory.refused); at most MAX_KEPT sentences are held.

EVERYTHING IS DELETED AFTER `DAYS` DAYS, AND THE DATABASE ITSELF DOES IT. Zahi, 30.12, on the consent text that
promises it: "צריך לוודא שזה קורה". Every document carries `expires_at`, and a TTL index on it makes MongoDB delete
the document at that moment by itself, whether anybody uses her or not - the way the one-time codes of the login
go. Until this step an old sentence went only when a new one was written or the admin page was read. Nothing is
written before the two indexes exist, and a read never returns what is older - also in the minute before the
database has deleted it.
What the step before kept is carried over once: its sentences lay in one document (assistant_misses); each moves
to a document of its own, with the moment it is deleted, and that one document is deleted. The days that were
counted before get their moment too.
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
KEPT = 'kept'       # the one document of assistant_misses, of the step before: carried over once, then deleted
EXPIRES = 'expires_at'   # the moment the database itself deletes a document - a TTL index on both collections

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


_done = {'indexes': False, 'carried': False}   # in this process: the two indexes exist; what the step before kept was carried over


def _moment(now=None):
    return now if isinstance(now, datetime) else datetime.now(timezone.utc)


def _first_day(now) -> str:
    """The oldest day that still counts: DAYS days, today among them."""
    return (now - timedelta(days=DAYS - 1)).strftime('%Y-%m-%d')


def _first_moment(now) -> str:
    return (now - timedelta(days=DAYS)).isoformat()


def day_ends(day):
    """The moment the document of a day is deleted: DAYS days after the day began - the day after it stops
    counting. None: not a day."""
    try:
        return datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=timezone.utc) + timedelta(days=DAYS)
    except (TypeError, ValueError):
        return None


def written(at):
    """The moment a sentence was written, from the text it is kept as - or None."""
    try:
        moment = datetime.fromisoformat(at)
    except (TypeError, ValueError):
        return None
    return moment if moment.tzinfo is not None else moment.replace(tzinfo=timezone.utc)


async def ensure(db) -> None:
    """The database deletes by itself: a TTL index on `expires_at` of both collections. Made once in a process,
    before anything is written or read; when an index cannot be made the call fails - and nothing is kept."""
    if _done['indexes']:
        return
    await db.assistant_miss_kept.create_index(EXPIRES, expireAfterSeconds=0)
    await db.assistant_miss_days.create_index(EXPIRES, expireAfterSeconds=0)
    _done['indexes'] = True


def _whole(item, first, key='_id') -> bool:
    return (isinstance(item, dict) and isinstance(item.get(key), str) and bool(item[key]) and item.get('kind') in KINDS
            and isinstance(item.get('text'), str) and 0 < len(item['text']) <= MAX_TEXT
            and isinstance(item.get('at'), str) and item['at'] >= first)


async def carry(db, now=None) -> int:
    """Once in a process: what the step before kept gets the moment it is deleted. Its sentences - one document,
    a list inside it - move each to a document of its own (the same id: two processes that do it together write
    each sentence once), and that document is deleted; a sentence that is older than DAYS days, or not whole,
    goes with it. A day that was counted before gets its moment. -> how many sentences were moved."""
    if _done['carried']:
        return 0
    first, moved = _first_moment(_moment(now)), 0
    doc = await db.assistant_misses.find_one({'_id': KEPT})
    items = doc.get('items') if isinstance(doc, dict) else None
    for item in items if isinstance(items, list) else []:
        at = written(item.get('at')) if _whole(item, first, 'id') else None
        if at is None:
            continue
        await db.assistant_miss_kept.update_one({'_id': item['id']}, {'$setOnInsert': {
            'at': item['at'], 'kind': item['kind'], 'why': clean_why(item['kind'], item.get('why')), 'text': item['text'],
            'did': item['did'] if isinstance(item.get('did'), str) else '', EXPIRES: at + timedelta(days=DAYS)}}, upsert=True)
        moved += 1
    if doc is not None:
        await db.assistant_misses.delete_one({'_id': KEPT})
    for day in await db.assistant_miss_days.find({EXPIRES: {'$exists': False}}).to_list(DAYS * 4):
        ends = day_ends(day.get('_id')) if isinstance(day, dict) else None
        if ends is not None:
            await db.assistant_miss_days.update_one({'_id': day['_id']}, {'$set': {EXPIRES: ends}})
    _done['carried'] = True
    return moved


async def count(db, kind, why=None, now=None) -> bool:
    """A miss of this kind happened today: one more in the day's document, which carries the moment it is deleted.
    False: not a kind - nothing was written."""
    if clean_kind(kind) is None:
        return False
    now = _moment(now)
    await ensure(db)
    add = {kind: 1}
    if clean_why(kind, why) is not None:
        add['why.' + why] = 1
    day = now.strftime('%Y-%m-%d')
    await db.assistant_miss_days.update_one({'_id': day}, {'$inc': add, '$set': {EXPIRES: day_ends(day)}}, upsert=True)
    await db.assistant_miss_days.delete_many({'_id': {'$lt': _first_day(now)}})   # a day of before this step that got no moment yet
    return True


async def keep(db, kind, why, text, did=None, now=None) -> bool:
    """Keep the sentence of a miss, with what she did with it and with the moment the database deletes it: DAYS
    days from now. True: kept. False: not a kind, not a sentence, or a sentence that is never kept (a password, a
    long number). When more than MAX_KEPT are held the oldest go."""
    line = clean(text, MAX_TEXT)
    if clean_kind(kind) is None or line is None or refused(line):
        return False
    now = _moment(now)
    await ensure(db)
    await carry(db, now)
    told = clean(did, MAX_DID)
    await db.assistant_miss_kept.insert_one({
        '_id': str(uuid.uuid4()), 'at': now.isoformat(), 'kind': kind, 'why': clean_why(kind, why), 'text': line,
        'did': told if told is not None and not refused(told) else '', EXPIRES: now + timedelta(days=DAYS)})
    extra = await db.assistant_miss_kept.count_documents({}) - MAX_KEPT
    if extra > 0:
        oldest = await db.assistant_miss_kept.find({}).sort('at', 1).to_list(extra)
        await db.assistant_miss_kept.delete_many({'_id': {'$in': [d['_id'] for d in oldest if isinstance(d, dict) and '_id' in d]}})
    return True


async def read(db, now=None) -> dict:
    """What the admin page shows: the numbers of the last DAYS days, of every user, and the newest kept sentences.
    Whatever is older is never returned. Of a kept sentence only its five parts go out."""
    now = _moment(now)
    first_day, first = _first_day(now), _first_moment(now)
    await ensure(db)
    await carry(db, now)
    await db.assistant_miss_days.delete_many({'_id': {'$lt': first_day}})
    days = await db.assistant_miss_days.find({'_id': {'$gte': first_day}}).to_list(DAYS + 2)
    counts = {kind: 0 for kind in KINDS}
    for day in days if isinstance(days, list) else []:
        if isinstance(day, dict) and isinstance(day.get('_id'), str) and _DAY.match(day['_id']) and day['_id'] >= first_day:
            for kind in KINDS:
                n = day.get(kind)
                counts[kind] += n if isinstance(n, int) and not isinstance(n, bool) and n > 0 else 0
    found = await db.assistant_miss_kept.find({'at': {'$gte': first}}).sort('at', -1).to_list(SHOWN)
    kept = [item for item in found if _whole(item, first)] if isinstance(found, list) else []
    return {'days': DAYS, 'counts': counts,
            'items': [{'id': item['_id'], 'at': item['at'], 'kind': item['kind'], 'text': item['text'],
                       'did': item['did'] if isinstance(item.get('did'), str) else ''} for item in kept]}
