"""A thing the user tells her, as the model may read it out of a sentence (her memory, step 2) - what a reading has for a note only.

Zahi, 28.12: "זה אמור לקרות באופן אוטומטי, כמו שאתה זוכר לבד אני לא כותב לך תזכור ש". A sentence may tell her a thing
to know from now on and ask for nothing ("אנחנו מתחילים טיח בשבוע הבא"). Her own rules do not understand such a
sentence, so it is sent to the model as it was before this step; the model may now answer "do":"note" and point, in
"keep", at the part of the sentence that says the thing. As everywhere in a reading nothing free comes back: "keep" is
one piece of the sentence itself (assistant_understand.read_reading drops the answer when it is not), so the model
never puts a word of its own in her notebook - it only chooses which of the user's own words she keeps. A piece her
notebook does not take (a password, a long number: assistant_memory.refused) is read as nothing at all.
Nothing is written here, and nothing by the model's address: her window gets the reading and sends the piece to her
notebook (POST /api/assistant/memory), as it does for "תזכרי ש…" - with the same pace and the same ceiling, and only
for the signed-in user. Nothing more is sent to the model than before, and she does not use her lines yet.
A thing that is told inside a request ("אני אחראי על בניין 2, תראי לי את הליקויים שלו"): the model answers the request -
a list or a page (KEEP_WITH) - and may give "keep" next to it, the piece that tells the thing. It is checked as the
"keep" of a note is; her window does the request, and writes the piece as it writes a note.
Here: what the instruction says about a note, its examples, and the two checks of "keep". No database, no network."""
import unicodedata

from contractor_ops.assistant_memory import MAX_LEN, refused

NOTE_KEYS = ('keep',)         # a reading has it for a note - and for a request that also tells a thing:
KEEP_WITH = ('list', 'page')  # the kinds of a request "keep" may come with
# The line of a note among the kinds ("do") of the instruction (assistant_understand.SYSTEM)
DO = (
    'note — the user tells the assistant a thing about his work or about the project to know from now on, and asks for nothing: '
    'what he is in charge of, the stage of the project, who does which work, a date that is coming. '
    'Something that is wrong on site is a defect, not a note. A question, a request, a request to be reminded ("תזכירי לי מחר…"), '
    'an order of how the assistant should act, a greeting, thanks, a private matter that is not about the work, '
    'and anything with a password, an entry code, a phone number or an identity number is never a note\n'
)
# What the instruction says about the one thing a note holds, and its examples of an answer
ABOUT = (
    'A note ("do":"note") has "keep" and nothing else: the part of the sentence that says the thing, '
    'copied letter for letter, that is understood when it is read by itself — the whole sentence when no word of it can be left out. '
    'Leave out words of address and of telling ("ויולה", "שתדעי ש").\n'
    'A sentence may tell such a thing and also ask for a list or a page. Then answer what is asked — the list or the page — and add "keep": '
    'the part that tells the thing. "keep" is given with a note, a list or a page only, and never when the sentence only asks.\n'
)
EXAMPLES = (
    'אנחנו מתחילים טיח בשבוע הבא -> {"do":"note","keep":"אנחנו מתחילים טיח בשבוע הבא"}\n'
    'ויולה, שתדעי שאני מנהל העבודה של בניין 2 -> {"do":"note","keep":"אני מנהל העבודה של בניין 2"}\n'
    'אני אחראי על בניין 2, תראי לי את הליקויים שלו -> {"do":"list","building":"2","keep":"אני אחראי על בניין 2"}\n'
)


def place_of_keep(value, text, find):
    """Where the part to keep is in the sentence `text`: (start, end) - or None when it is not one part of it.
    `value` is what the model gave; `find(piece, text)` -> (start, end) | None is assistant_understand._place_of."""
    piece = ' '.join(unicodedata.normalize('NFC', value).split()) if isinstance(value, str) else ''
    return find(piece, text) if 1 <= len(piece) <= MAX_LEN else None


def taken(line: str) -> bool:
    """Her notebook takes this piece: it is not a password and not a long number."""
    return not refused(line)


def kept_keep(value, text) -> bool:
    """The place of the part to keep, as it was remembered, can be believed for the sentence `text`."""
    return (isinstance(value, list) and len(value) == 2 and all(isinstance(n, int) and not isinstance(n, bool) for n in value)
            and 0 <= value[0] < value[1] <= len(text) and value[1] - value[0] <= MAX_LEN and taken(text[value[0]:value[1]]))
