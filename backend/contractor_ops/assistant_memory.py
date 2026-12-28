"""Viola's notebook of a user (her memory, step 1): what he asked her to remember.

Zahi, 28.12: "תזכור הכל ותיצור לעצמה זכרון לא עבור כל פרויקט בנפרד, אלא עבור כל משתמש בנפרד". So the notebook
belongs to a USER: one document per user (_id = the user's id) in the collection assistant_memory, and in it his
lines, the newest first. A line is the user's own words - the app sends them when he tells her to remember
("תזכרי ש…") - with a name of its own (to delete it by), the time it was written, and the project that was open
when it was said (kept only when it is a project of his: assistant_router.py asks).

The rules of this file:
  - a user's lines are his alone: every function takes a user's id, and the addresses (assistant_router.py) pass
    the id of the signed-in user and no other;
  - a line is one line of text, 1 to MAX_LEN characters, without control and direction characters;
  - a password, or a long number (a phone, an identity number, a card), is never kept: `refused`;
  - a user has at most MAX_LINES lines. The ceiling is high on purpose (Zahi: "תן לה להכיר את המשתמשים כמו
    שצריך"); it is there so that a notebook cannot be filled without end;
  - the notebook goes with its user: forget_user, called when a user is deleted (deletion_router.py).
Nothing here calls the AI model, nothing of a line is logged, and nothing is sent to anybody."""
import re
import uuid
from datetime import datetime, timezone

MAX_LINES = 200     # the lines of one user
MAX_LEN = 300       # a line is as long as a sentence to her can be (assistant_understand.clean_text)
MAX_PROJECT = 64    # the id of a project

_MARKS = re.compile(r'[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]')
_SPACES = re.compile(r'\s+')
_SECRET = re.compile(r'סיסמ[הא]|ססמ[הא]|סיסמת|ססמת|password|passcode', re.IGNORECASE)
_LONG_NUMBER = re.compile(r'\d(?:[ -]?\d){8,}')   # nine digits and more, with spaces or dashes between them - not a date or a sum
_ID = re.compile(r'^[A-Za-z0-9-]{8,64}$')


def clean(text):
    """The line as it is kept: one line, without control and direction characters, trimmed. None: not a line
    (not a string, empty, or longer than MAX_LEN)."""
    if not isinstance(text, str):
        return None
    line = _MARKS.sub('', _SPACES.sub(' ', text)).strip()
    return line if 0 < len(line) <= MAX_LEN else None


def refused(line: str) -> bool:
    """A password or a long number: she does not keep it."""
    return bool(_SECRET.search(line) or _LONG_NUMBER.search(line))


def clean_project(project_id):
    """The id of a project as it may stand next to a line, or None."""
    if not isinstance(project_id, str) or not 0 < len(project_id) <= MAX_PROJECT:
        return None
    return project_id if not _MARKS.search(project_id) and not _SPACES.search(project_id) else None


def _plain(user_id) -> bool:
    return isinstance(user_id, str) and bool(user_id)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _whole(line) -> bool:
    return (isinstance(line, dict) and isinstance(line.get('id'), str) and bool(_ID.match(line['id']))
            and isinstance(line.get('text'), str) and 0 < len(line['text']) <= MAX_LEN)


async def lines_of(db, user_id) -> list:
    """The lines of this user, the newest first. A document that is not whole is read as far as it is."""
    if not _plain(user_id):
        return []
    doc = await db.assistant_memory.find_one({'_id': user_id})
    lines = doc.get('lines') if isinstance(doc, dict) else None
    return [line for line in lines if _whole(line)][:MAX_LINES] if isinstance(lines, list) else []


def shown(lines) -> list:
    """What goes out to the app of every line: its name, its words, when it was written, and its project."""
    return [{'id': line['id'], 'text': line['text'], 'at': line.get('at'), 'project_id': line.get('project_id')} for line in lines]


async def keep(db, user_id: str, text, project_id=None):
    """Write a line in the notebook of this user. -> (status, his lines now); status = 'kept' | 'same' | 'full' |
    'refused'. 'same': the very same words are already there - nothing is written twice. A text that is not a line
    raises ValueError."""
    if not _plain(user_id):
        raise ValueError('a user id is required')
    line = clean(text)
    if line is None:
        raise ValueError('not a line')
    lines = await lines_of(db, user_id)
    if refused(line):
        return 'refused', lines
    if any(old['text'] == line for old in lines):
        return 'same', lines
    if len(lines) >= MAX_LINES:
        return 'full', lines
    new = {'id': str(uuid.uuid4()), 'text': line, 'at': _now(), 'project_id': clean_project(project_id)}
    await db.assistant_memory.update_one(
        {'_id': user_id},
        {'$push': {'lines': {'$each': [new], '$position': 0, '$slice': MAX_LINES}}, '$set': {'updated_at': new['at']}},
        upsert=True,
    )
    return 'kept', await lines_of(db, user_id)


async def forget(db, user_id: str, line_id):
    """Delete one line of this user, by its name. -> (whether it was there, his lines now). Only a name that one of
    his own lines carries is ever passed on to the database."""
    lines = await lines_of(db, user_id)
    if not any(line['id'] == line_id for line in lines):
        return False, lines
    await db.assistant_memory.update_one({'_id': user_id}, {'$pull': {'lines': {'id': line_id}}, '$set': {'updated_at': _now()}})
    return True, await lines_of(db, user_id)


async def forget_user(db, user_id) -> bool:
    """The user is deleted: his notebook goes with him. False: he had none."""
    if not _plain(user_id):
        return False
    result = await db.assistant_memory.delete_one({'_id': user_id})
    return getattr(result, 'deleted_count', 0) == 1
