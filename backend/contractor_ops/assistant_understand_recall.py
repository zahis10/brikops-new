"""Her notebook of the user, as the model may read a sentence about it (her memory, step 3 - the model behind her rules).

Zahi, 21.12: "הAI תמיד צריך להיות שם מאחורי הקלעים למקרה שמשהו לא ברור או לא הובן". Her own rules read
"מה את זוכרת על הטיח?" and "תשכחי את זה" (the app: utils/assistantRecall.js). Another wording of the two -
"את זוכרת מה אמרתי לך על הטיח?", "מה שאמרתי על המנוף כבר לא רלוונטי" - her rules do not understand, so it is sent to
the model as it was before this step; the model may now answer "do":"recall" or "do":"forget", and point, in "about",
at the words of the sentence that name the thing. As everywhere in a reading nothing free comes back: "about" is one
piece of the sentence itself (assistant_understand.read_reading drops the answer when it is not).
Nothing of her notebook is read here, and nothing of it is sent to the model: her window gets the reading, reads the
notebook of the signed-in user (GET /api/assistant/memory) and finds the lines on the device. A reading deletes
nothing: her window shows the line, and only its button deletes it.
Here: what the instruction says about the two kinds, their examples, and the two checks of "about". No database, no network."""
import unicodedata

RECALL_KINDS = ('recall', 'forget')   # the two kinds ("do") of a reading that are about her notebook
RECALL_KEYS = ('about',)              # a reading has it for these two kinds only
MAX_ABOUT = 60                        # characters of the thing: what her window says back (the app: assistantRecallReading.MAX_ABOUT)
# The lines of the two kinds among the kinds ("do") of the instruction (assistant_understand.SYSTEM)
DO = (
    'recall — the user asks what the assistant remembers, has written down or was told by him: about one thing, or at all. '
    'A question about the defects themselves is a list, not a recall\n'
    'forget — the user tells the assistant to forget, delete or drop a thing he told it, or says that what he told it is no longer right. '
    'Deleting, closing or changing a defect is not a forget\n'
)
# What the instruction says about the one thing these two kinds may hold, and its examples of an answer
ABOUT = (
    'A recall and a forget ("do":"recall", "do":"forget") may have "about" and nothing else, and "about" is given with these two only: '
    'the words of the sentence that name the thing, copied letter for letter, without the words of asking or of telling. '
    'Leave "about" out when no thing is named: a recall of everything, a forget of what was just written.\n'
)
EXAMPLES = (
    'את זוכרת מה אמרתי לך על הטיח? -> {"do":"recall","about":"הטיח"}\n'
    'מה שאמרתי על המנוף כבר לא רלוונטי -> {"do":"forget","about":"המנוף"}\n'
    'תמחקי את מה שרשמת עכשיו -> {"do":"forget"}\n'
)


def place_of_about(value, text, find):
    """Where the thing is in the sentence `text`: (start, end) - or None when it is not one piece of it.
    `value` is what the model gave; `find(piece, text)` -> (start, end) | None is assistant_understand._place_of."""
    piece = ' '.join(unicodedata.normalize('NFC', value).split()) if isinstance(value, str) else ''
    return find(piece, text) if 1 <= len(piece) <= MAX_ABOUT else None


def kept_about(value, text) -> bool:
    """The place of the thing, as it was remembered, can be believed for the sentence `text`."""
    return (isinstance(value, list) and len(value) == 2 and all(isinstance(n, int) and not isinstance(n, bool) for n in value)
            and 0 <= value[0] < value[1] <= len(text) and value[1] - value[0] <= MAX_ABOUT)
