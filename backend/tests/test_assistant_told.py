"""Her memory: a thing that is told inside a request - "keep" next to a list or a page
(contractor_ops/assistant_understand_note.py: KEEP_WITH; read by assistant_understand.py).

"אני אחראי על בניין 2, תראי לי את הליקויים שלו" tells her a thing and asks for a list. The model answers the list, and
may point in "keep" at the piece that tells the thing; her window does the request and writes the piece in her notebook.
Nothing here loads the server or calls a model: the model is a stand-in that answers what a test tells it to, and the
database is the stand-in of tests/test_assistant_understand.py. That nothing is WRITTEN by a reading is part of what
is tested: that database has no notebook at all."""
import json

import pytest

from contractor_ops import assistant_understand as und
from contractor_ops import assistant_understand_note as note
from test_assistant_understand import SONNET, FakeDb, everything_kept, model_that_says, understand

T = 'אני אחראי על בניין 2, תראי לי את הליקויים שלו'
TOLD = 'אני אחראי על בניין 2'
P = 'הממונה מגיע מחר, קחי אותי לדף הבטיחות'
NAMES = ['בניין 1', 'בניין 2']
SECRET = 'הקוד של השער 123456789, תראי לי את הליקויים של בניין 2'


def at(piece, text=T):
    start = text.index(piece)
    return [start, start + len(piece)]


def said(do='list', keep=TOLD, **more):
    return json.dumps({'do': do, **more, **({} if keep is None else {'keep': keep})}, ensure_ascii=False)


def test_a_list_or_a_page_may_hold_the_thing_that_was_told():
    assert und.read_reading(said(building='2'), T) == {'do': 'list', 'building': at('2'), 'keep': at(TOLD)}
    assert und.read_reading(said(buildings=['בניין 2']), T, NAMES) == {'do': 'list', 'buildings': [1], 'keep': at(TOLD)}
    assert und.read_reading(said(status='open', building='2', keep='  אני אחראי\nעל בניין 2 '), T) == {'do': 'list', 'status': 'open', 'building': at('2'), 'keep': at(TOLD)}
    assert und.read_reading(said('page', 'הממונה מגיע מחר', page='safety'), P) == {'do': 'page', 'page': 'safety', 'keep': at('הממונה מגיע מחר', P)}
    assert und.read_reading(said(keep=T, building='2'), T) == {'do': 'list', 'building': at('2'), 'keep': [0, len(T)]}
    # without "keep" - and with an empty one - a request is read as it always was
    for empty in (None, '', [], False):
        answer = json.dumps({'do': 'list', 'building': '2', 'keep': empty}, ensure_ascii=False)
        assert und.read_reading(answer, T) == {'do': 'list', 'building': at('2')}, empty
    assert und.read_reading(said(keep=None, building='2'), T) == {'do': 'list', 'building': at('2')}


def test_the_thing_is_one_piece_of_the_sentence_or_the_whole_answer_is_nothing():
    for wrong in ('אני אחראי על בניין 3', 'על בניין 2 אני אחראי', 'I am in charge of building 2', ['אני אחראי'], 7, True, 2, {'a': 1}, 'ש' * 301):
        assert und.read_reading(said(keep=wrong, building='2'), T) is None, wrong
        assert und.read_reading(said('page', wrong, page='safety'), T) is None, wrong
    long_text = 'ש' * 280 + ', תראי לי ליקויים'
    assert und.read_reading(said(keep='ש' * 280), long_text) == {'do': 'list', 'keep': [0, 280]}


def test_a_piece_her_notebook_does_not_take_leaves_the_request_alone():
    # a password or a long number is never a line of her notebook (assistant_memory.refused): the request stays, and nothing of it is kept
    assert und.read_reading(said(keep='הקוד של השער 123456789', building='2'), SECRET) == {'do': 'list', 'building': at('2', SECRET)}
    assert und.read_reading(said('page', 'הסיסמה של האזעקה 4821', page='safety'), 'הסיסמה של האזעקה 4821, קחי אותי לדף הבטיחות') == {'do': 'page', 'page': 'safety'}
    assert und.kept_reading({'do': 'list', 'keep': at('הקוד של השער 123456789', SECRET)}, SECRET) is None   # and a remembered place that points at one is not believed


@pytest.mark.parametrize('answer', [
    '{"do":"defect","what":["הליקויים"],"keep":"אני אחראי על בניין 2"}', '{"do":"brief","keep":"אני אחראי על בניין 2"}',
    '{"do":"recall","keep":"אני אחראי על בניין 2"}', '{"do":"forget","about":"בניין 2","keep":"אני אחראי על בניין 2"}',
    '{"do":"note","keep":"אני אחראי על בניין 2","building":"2"}', '{"do":"note","keep":"אני אחראי על בניין 2","page":"safety"}',
])
def test_keep_does_not_go_with_any_other_kind_and_a_note_holds_nothing_else(answer):
    assert und.read_reading(answer, T) is None


def test_a_request_with_the_thing_as_it_is_remembered_and_as_her_window_gets_it():
    kept = {'do': 'list', 'building': at('2'), 'keep': at(TOLD)}
    assert und.kept_reading(kept, T) == kept
    assert und.shown(kept, T) == {'do': 'list', 'building': '2', 'keep': TOLD}
    assert und.page_of(kept) == 'defects'   # a window of before this step gets the page of the list, and does the request as it always did
    page = {'do': 'page', 'page': 'safety', 'keep': at('הממונה מגיע מחר', P)}
    assert und.kept_reading(page, P) == page and und.shown(page, P) == {'do': 'page', 'page': 'safety', 'keep': 'הממונה מגיע מחר'} and und.page_of(page) == 'safety'
    start, end = at(TOLD)
    for broken in ([end, start], [start, start], [start, len(T) + 1], [-1, end], [start], [start, end, end], [float(start), end], [False, True], TOLD, (start, end), None):
        assert und.kept_reading({'do': 'list', 'building': at('2'), 'keep': broken}, T) is None, broken
    for other in ({'do': 'defect', 'what': [at('הליקויים')], 'keep': at(TOLD)}, {'do': 'brief', 'keep': at(TOLD)}, {'do': 'recall', 'keep': at(TOLD)},
                  {'do': 'forget', 'about': at('בניין 2'), 'keep': at(TOLD)}, {'do': 'none', 'keep': at(TOLD)}):
        assert und.kept_reading(other, T) is None, other


def test_the_instruction_tells_about_a_thing_inside_a_request():
    assert note.KEEP_WITH == ('list', 'page') and note.NOTE_KEYS == ('keep',) and und.PROMPT_VERSION == 8
    assert 'A note ("do":"note") has "keep" and nothing else: the part of the sentence that says the thing' in note.ABOUT
    assert 'A sentence may tell such a thing and also ask for a list or a page. Then answer what is asked — the list or the page — and add "keep": the part that tells the thing.' in note.ABOUT
    assert '"keep" is given with a note, a list or a page only, and never when the sentence only asks.\n' in note.ABOUT
    assert note.ABOUT in und.SYSTEM and note.EXAMPLES in und.SYSTEM and und.SYSTEM.count('"keep":"') == 3
    sentence, answer = [line.split(' -> ') for line in note.EXAMPLES.split('\n') if line][2]
    assert (sentence, json.loads(answer)) == (T, {'do': 'list', 'building': '2', 'keep': TOLD})
    assert und.read_reading(answer, sentence) == {'do': 'list', 'building': at('2'), 'keep': at(TOLD)}
    assert '(her brief). And it keeps a NOTE of a thing the user tells it.\n\n' in und.SYSTEM   # the opening of the instruction is as it was


def test_the_model_reads_a_request_with_a_thing_and_only_places_are_remembered():
    db, seen = FakeDb(), []
    shown = {'do': 'list', 'buildings': [1], 'keep': TOLD}
    assert understand(db, model_that_says(said(buildings=['בניין 2']), seen), text=T, buildings=NAMES) == {'page': 'defects', 'reading': shown, 'source': 'model'}
    assert seen[0][1] == und.SYSTEM and seen[0][2] == und.user_message(T, NAMES)   # the model gets the instruction, the sentence and the names — nothing of her notebook
    kept = db.assistant_model_cache.docs[und.cache_key(SONNET, T, NAMES)]
    assert (kept['reading'], kept['version']) == ({'do': 'list', 'buildings': [1], 'keep': at(TOLD)}, 8)
    assert T not in everything_kept(db) and TOLD not in everything_kept(db) and 'אחראי' not in everything_kept(db)   # no word of the sentence is stored
    assert understand(db, model_that_says('{"do":"none"}', seen), text=T, buildings=NAMES) == {'page': 'defects', 'reading': shown, 'source': 'cache'} and len(seen) == 1
    assert not hasattr(db, 'assistant_memory')   # reading writes nothing in her notebook: there is none here to write in
    failed = FakeDb()
    assert understand(failed, model_that_says(said(keep='אני אחראי על בניין 3', building='2')), text=T) == {'page': None, 'reading': None, 'source': 'failed'}
    assert failed.assistant_model_cache.docs == {}
