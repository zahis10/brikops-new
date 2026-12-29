"""Her memory, step 2: a sentence that tells her a thing may be read by the model as a NOTE - "do":"note" and "keep",
one piece of the sentence itself (contractor_ops/assistant_understand_note.py, read by assistant_understand.py).

Nothing here loads the server or calls a model: the model is a stand-in that answers what a test tells it to, and the
database is the stand-in of tests/test_assistant_understand.py. That nothing is WRITTEN by a reading is part of what
is tested: that database has no notebook at all."""
import json

import pytest

from contractor_ops import assistant_memory as memory
from contractor_ops import assistant_understand as und
from contractor_ops import assistant_understand_note as note
from test_assistant_understand import SONNET, FakeDb, everything_kept, model_that_says, understand

T = 'ויולה, שתדעי שאנחנו מתחילים טיח בשבוע הבא בבניין 2'
PART = 'אנחנו מתחילים טיח בשבוע הבא'
SECRET = 'הסיסמה של האזעקה 4821, ואנחנו מתחילים טיח מחר'
NUMBER = 'מספר ההזמנה של הטיח 123456789'


def at(piece, text=T):
    start = text.index(piece)
    return [start, start + len(piece)]


def said(keep, **more):
    return json.dumps({'do': 'note', 'keep': keep, **more}, ensure_ascii=False)


@pytest.mark.parametrize('answer,expected', [
    (said(PART), {'do': 'note', 'keep': at(PART)}),
    (said(T), {'do': 'note', 'keep': [0, len(T)]}),                                  # the whole sentence
    ('Sure: ' + said(PART) + ' ok', {'do': 'note', 'keep': at(PART)}),
    (said('  אנחנו  מתחילים\nטיח '), {'do': 'note', 'keep': at('אנחנו מתחילים טיח')}),   # spaces and a line break of the model's are not part of the piece
    (said(PART, who=None, late=False, word='', buildings=[]), {'do': 'note', 'keep': at(PART)}),   # an empty key says nothing
    (said('בבניין 2'), {'do': 'note', 'keep': at('בבניין 2')}),
    (said('אנחנו מתחילים ריצוף'), None),                 # a word that is not in the sentence
    (said('טיח אנחנו מתחילים'), None),                   # the words of the sentence in another order
    (said('We start plastering next week'), None),      # a translation
    (said(''), None), (said(None), None), (said(['אנחנו']), None), (said(7), None), (said(True), None), ('{"do":"note"}', None),
    (said(2), None),                                    # a number is not a piece of the sentence, even when its digit is in it
    (said(PART, status='open'), None), (said(PART, late=True), None), (said(PART, more=True), None), (said(PART, page='safety'), None),
    (said(PART, trade='painting'), None), (said(PART, priority='high'), None), (said(PART, safety=True), None), (said(PART, who='ויולה'), None),
    (said(PART, building='2'), None), (said(PART, word='טיח'), None), (said(PART, rest='בשבוע הבא'), None), (said(PART, what=['טיח']), None),
    (said(PART, buildings=['2']), None),
    (said(PART).replace('"note"', '"Note"'), None), (said(PART).replace('"note"', '"notes"'), None),
])
def test_a_note_is_one_piece_of_the_sentence_and_nothing_else(answer, expected):
    assert und.read_reading(answer, T, ['1', '2']) == expected


@pytest.mark.parametrize('answer,expected', [
    ('{"do":"list","status":"open","keep":"טיח"}', {'do': 'list', 'status': 'open', 'keep': at('טיח')}), ('{"do":"list","status":"open","keep":""}', {'do': 'list', 'status': 'open'}),
    ('{"do":"page","page":"safety","keep":"טיח"}', {'do': 'page', 'page': 'safety', 'keep': at('טיח')}), ('{"do":"page","page":"safety","keep":null}', {'do': 'page', 'page': 'safety'}),
    ('{"do":"defect","what":["טיח"],"keep":"טיח"}', None), ('{"do":"defect","what":["טיח"],"keep":false}', {'do': 'defect', 'what': [at('טיח')]}),
    ('{"do":"brief","keep":"טיח"}', None), ('{"do":"brief","keep":[]}', {'do': 'brief'}),
    ('{"do":"none","keep":"טיח"}', {'do': 'none'}),
])
def test_keep_is_given_with_a_note_a_list_or_a_page_only(answer, expected):
    assert und.read_reading(answer, T) == expected


def test_a_piece_her_notebook_does_not_take_is_read_as_nothing_at_all():
    # a password or a long number is never a line of her notebook (assistant_memory.refused): the sentence is then simply not understood
    assert und.read_reading(said(SECRET), SECRET) == {'do': 'none'}
    assert und.read_reading(said('הסיסמה של האזעקה 4821'), SECRET) == {'do': 'none'}
    assert und.read_reading(said(NUMBER), NUMBER) == {'do': 'none'}
    # only the piece counts: the rest of the sentence is not kept, so it does not matter
    assert und.read_reading(said('אנחנו מתחילים טיח מחר'), SECRET) == {'do': 'note', 'keep': at('אנחנו מתחילים טיח מחר', SECRET)}
    for fine in ('המסירה הראשונה ב-15.03.2027', 'התקציב של הטיח 1,250,000 שקל', 'קוד התקלה במעלית 4455'):
        assert und.read_reading(said(fine), fine) == {'do': 'note', 'keep': [0, len(fine)]}
    assert note.taken(PART) and not note.taken(NUMBER) and not note.taken('Password: x')
    assert [memory.refused(text) for text in (PART, NUMBER, SECRET)] == [False, True, True]


def test_a_note_as_it_is_remembered_and_as_her_window_gets_it():
    kept = {'do': 'note', 'keep': at(PART)}
    assert und.kept_reading(kept, T) == kept
    assert und.shown(kept, T) == {'do': 'note', 'keep': PART} and und.page_of(kept) is None   # a window of before this step gets no page, and goes on by itself
    start, end = at(PART)
    for broken in ({'do': 'note'}, {'do': 'note', 'keep': at(PART), 'status': 'open'}, {'do': 'note', 'keep': at(PART), 'other': 1},
                   {'do': 'note', 'keep': [end, start]}, {'do': 'note', 'keep': [start, start]}, {'do': 'note', 'keep': [start, len(T) + 1]},
                   {'do': 'note', 'keep': [-1, end]}, {'do': 'note', 'keep': [start]}, {'do': 'note', 'keep': [start, end, end]},
                   {'do': 'note', 'keep': [float(start), end]}, {'do': 'note', 'keep': [False, True]}, {'do': 'note', 'keep': PART},
                   {'do': 'note', 'keep': (start, end)}, {'do': 'note', 'keep': None}):
        assert und.kept_reading(broken, T) is None, broken
    assert und.kept_reading({'do': 'note', 'keep': [0, len(NUMBER)]}, NUMBER) is None      # a place that points at what her notebook does not take
    assert und.kept_reading({'do': 'note', 'keep': at('ההזמנה של הטיח', NUMBER)}, NUMBER) == {'do': 'note', 'keep': at('ההזמנה של הטיח', NUMBER)}
    for other in ({'do': 'defect', 'keep': at(PART)}, {'do': 'brief', 'keep': at(PART)}, {'do': 'none', 'keep': at(PART)}):
        assert und.kept_reading(other, T) is None, other
    long_text = 'ש' * und.MAX_TEXT
    assert und.kept_reading({'do': 'note', 'keep': [0, und.MAX_TEXT]}, long_text) == {'do': 'note', 'keep': [0, und.MAX_TEXT]}
    assert note.kept_keep([0, note.MAX_LEN + 1], 'ש' * (note.MAX_LEN + 1)) is False and note.kept_keep([0, note.MAX_LEN], 'ש' * (note.MAX_LEN + 1)) is True


def test_the_instruction_tells_about_a_note():
    assert note.DO in und.SYSTEM and note.ABOUT in und.SYSTEM and note.EXAMPLES in und.SYSTEM
    assert und.SYSTEM.index('\nbrief — ') < und.SYSTEM.index('\nnote — ') < und.SYSTEM.index('\nnone — ')   # the kinds, in their order
    assert 'and asks for nothing' in note.DO and 'Something that is wrong on site is a defect, not a note.' in note.DO and 'is never a note\n' in note.DO
    for never in ('A question', 'a request', 'a request to be reminded', 'an order of how the assistant should act', 'a private matter that is not about the work',
                  'a password', 'an entry code', 'a phone number or an identity number'):
        assert never in note.DO, never
    assert 'has "keep" and nothing else' in note.ABOUT and 'copied letter for letter' in note.ABOUT and '"keep" is given with a note, a list or a page only' in note.ABOUT
    assert '(her brief). And it keeps a NOTE of a thing the user tells it.\n\n' in und.SYSTEM
    examples = [line.split(' -> ') for line in note.EXAMPLES.split('\n') if line]
    assert len(examples) == 3 and und.SYSTEM.count('-> {"do":"note"') == 2
    for sentence, answer in examples[:2]:
        reading = und.read_reading(answer, sentence)
        assert reading == {'do': 'note', 'keep': at(json.loads(answer)['keep'], sentence)}
    assert json.loads(examples[0][1])['keep'] == examples[0][0] and json.loads(examples[1][1])['keep'] != examples[1][0]   # the whole sentence, and a part of one
    assert und.PROMPT_VERSION == 8 and note.NOTE_KEYS == ('keep',) and 'keep' not in und.WITH
    assert note.MAX_LEN == memory.MAX_LEN == und.MAX_TEXT == 300   # a piece is never longer than a line of her notebook


def test_the_model_reads_a_note_and_only_places_are_remembered():
    db, seen = FakeDb(), []
    assert understand(db, model_that_says(said(PART), seen), text=T) == {'page': None, 'reading': {'do': 'note', 'keep': PART}, 'source': 'model'}
    assert seen[0][1] == und.SYSTEM and seen[0][2] == und.user_message(T)   # the model gets the instruction and the sentence — nothing of her notebook
    kept = db.assistant_model_cache.docs[und.cache_key(SONNET, T)]
    assert (kept['reading'], kept['version']) == ({'do': 'note', 'keep': at(PART)}, 8)
    assert T not in everything_kept(db) and PART not in everything_kept(db) and 'טיח' not in everything_kept(db)   # no word of the sentence is stored
    assert understand(db, model_that_says('{"do":"none"}', seen), text=T) == {'page': None, 'reading': {'do': 'note', 'keep': PART}, 'source': 'cache'} and len(seen) == 1
    assert not hasattr(db, 'assistant_memory')   # reading writes nothing in her notebook: there is none here to write in


def test_a_note_that_is_not_one_is_not_remembered_as_one():
    refused = FakeDb()
    assert understand(refused, model_that_says(said(NUMBER)), text=NUMBER) == {'page': None, 'reading': None, 'source': 'model'}
    assert refused.assistant_model_cache.docs[und.cache_key(SONNET, NUMBER)]['reading'] == {'do': 'none'}   # the next time the model is not asked again
    for answer in (said('אנחנו מתחילים ריצוף'), said(PART, status='open'), '{"do":"brief","keep":"טיח"}'):
        db = FakeDb()
        assert understand(db, model_that_says(answer), text=T) == {'page': None, 'reading': None, 'source': 'failed'}
        assert db.assistant_model_cache.docs == {}
