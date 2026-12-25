"""A new defect, as the model may read it out of a sentence (#674a) — what a reading has for a new defect only.

A sentence may tell about something that is wrong ("הברז בדירה 7 מטפטף, תעבירי לאהרון"). The model may then answer
"do":"defect": the kind of work and how urgent it is — keys of closed lists — and the fault itself, "what", as
pieces of the sentence. As everywhere in a reading nothing free comes back: assistant_understand.read_reading drops
the whole answer for one key that is not of the lists or one piece that is not text of the sentence. The pieces of
"what" are looked for one after the other, so together they are the user's own sentence with words left out — never
words in another order, never a word that was not written. Nothing is created here or anywhere on the server: her
window shows what was understood, and a defect exists only after a person approved it in the form.
Here: the lists and the limits of such a reading, what the instruction says about it, and the two checks of "what".
No database and no network."""
import unicodedata

# How urgent a new defect is: the keys of the new-defect form (frontend/src/utils/assistantDraft.js, PRIORITY_SAID)
PRIORITY_KEYS = ('low', 'medium', 'high', 'critical')
MAX_WHAT = 3      # pieces of the sentence the fault may be told in
WHAT_LONG = 160   # characters of all of them together
DEFECT_KEYS = ('priority', 'safety', 'what')                      # a reading has them for a new defect only
LIST_KEYS = ('page', 'status', 'late', 'more', 'word', 'rest')    # a new defect never has them
# What the instruction (assistant_understand.SYSTEM) says about a new defect, and its examples of an answer
ABOUT = (
    'A new defect ("do":"defect"). "what", "priority" and "safety" are given with it only — never with a list or a page; '
    'and "page", "status", "late", "more", "word", "rest" are never given with it. Give only what the sentence says:\n'
    '"what" — the fault itself, in the words of the sentence: a JSON array of one to three pieces of the sentence, in the order they stand in it, '
    'that read well one after the other and are at most 160 characters together ("הקיר בדירה 3 סדוק" -> ["הקיר","סדוק"]). '
    'A room or a part of the apartment ("בסלון", "במרפסת") belongs to the fault. '
    'Leave out the building, the floor and the apartment, how urgent it is, who it is for, a kind of work that is said by itself ("…, נגר"), '
    'and the words of asking ("תרשמי ש", "תפתחי ליקוי", "צריך לטפל")\n'
    '"trade" — a key of the kinds of work above: when the sentence says it ("נגר", "לחשמלאי"), or when the fault leaves no doubt ("שקע שרוף" is electrical). '
    'When in doubt, leave it out\n'
    '"priority" — only when the sentence says how urgent it is, one of: low ("לא דחוף"), medium ("רגיל"), high ("דחוף", "מסוכן", "לטפל היום"), '
    'critical ("קריטי", "מיידי")\n'
    '"safety": true — only when the sentence itself says that it is a matter of safety ("ליקוי בטיחות", "מפגע בטיחותי")\n'
    '"who" — the name of the company or of the person it is for ("תעבירי לאהרון" -> "אהרון"), without the words ל / אל / של / הקבלן\n'
    '"building" or "buildings", "unit", "floor" — where it is, as above. A new defect is in one building and in one apartment: for two of them, {"do":"none"}.\n'
    'A question about what is already there ("יש משהו פתוח בדירה 3?") is a list, not a new defect.\n'
)
EXAMPLES = (
    'תרשמי שבדירה 12 בבניין 4 החלון בממ"ד לא נסגר, אלומיניום -> '
    '{"do":"defect","building":"4","unit":"12","trade":"aluminum","what":["החלון בממ\\"ד לא נסגר"]}\n'
    'בבניין 9 דירה 2 אין זרם בשקעים של המטבח, דחוף (the buildings: ["9","10","11"]) -> '
    '{"do":"defect","buildings":["9"],"unit":"2","trade":"electrical","priority":"high","what":["אין זרם בשקעים של המטבח"]}\n'
    'הברז בדירה 7 מטפטף, לא דחוף, תעבירי לאהרון -> '
    '{"do":"defect","unit":"7","trade":"plumbing","priority":"low","what":["הברז","מטפטף"],"who":"אהרון"}\n'
)


def places_of(value, text, find):
    """Where the pieces of "what" are in the sentence `text`: [[start, end], …] — or None when they are not pieces of it.
    `value` is what the model gave: a list of 1 to MAX_WHAT pieces (one piece may come as plain text).
    `find(piece, text, after)` -> (start, end) | None is assistant_understand._place_of: each piece is looked for after
    the end of the one before it."""
    pieces = [value] if isinstance(value, str) else value
    if not isinstance(pieces, list) or not 1 <= len(pieces) <= MAX_WHAT:
        return None
    places, after, total = [], 0, 0
    for item in pieces:
        piece = ' '.join(unicodedata.normalize('NFC', item).split()) if isinstance(item, str) else ''
        total += len(piece)
        place = find(piece, text, after) if piece and total <= WHAT_LONG else None
        if place is None:
            return None
        places.append([place[0], place[1]])
        after = place[1]
    return places


def kept_places(value, length) -> bool:
    """Are these the places of "what" as they were remembered for a sentence of `length` characters?"""
    if not isinstance(value, list) or not 1 <= len(value) <= MAX_WHAT:
        return False
    after, total = 0, 0
    for place in value:
        if not (isinstance(place, list) and len(place) == 2 and all(isinstance(n, int) and not isinstance(n, bool) for n in place)
                and after <= place[0] < place[1] <= length):
            return False
        total += place[1] - place[0]
        after = place[1]
    return total <= WHAT_LONG
