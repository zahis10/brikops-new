"""Her memory, step 3 - the model behind her rules: another wording of "מה את זוכרת על…?" or of "תשכחי…" may be read by
the model as a RECALL or as a FORGET - "do", and "about": one piece of the sentence itself
(contractor_ops/assistant_understand_recall.py, read by assistant_understand.py).

Nothing here loads the server or calls a model: the model is a stand-in that answers what a test tells it to, and the
database is the stand-in of tests/test_assistant_understand.py. That a reading READS nothing of her notebook and
DELETES nothing is part of what is tested: that database has no notebook at all."""
import json

import pytest

from contractor_ops import assistant_understand as und
from contractor_ops import assistant_understand_note as note
from contractor_ops import assistant_understand_recall as rec
from test_assistant_understand import SONNET, FakeDb, everything_kept, model_that_says, understand

T = 'ויולה, את זוכרת מה אמרתי לך על הטיח בבניין 2?'
THING = 'הטיח בבניין 2'
F = 'מה שאמרתי על המנוף כבר לא רלוונטי'
KINDS = ('recall', 'forget')


def at(piece, text=T):
    start = text.index(piece)
    return [start, start + len(piece)]


def said(do, about=None, **more):
    return json.dumps({'do': do, **({} if about is None else {'about': about}), **more}, ensure_ascii=False)


@pytest.mark.parametrize('do', KINDS)
def test_the_two_kinds_hold_the_thing_as_one_piece_of_the_sentence_and_nothing_else(do):
    read = lambda answer: und.read_reading(answer, T, ['1', '2'])
    assert read(said(do, THING)) == {'do': do, 'about': at(THING)}
    assert read(said(do, 'הטיח')) == {'do': do, 'about': at('הטיח')}
    assert read('Sure: ' + said(do, THING) + ' ok') == {'do': do, 'about': at(THING)}
    assert read(said(do, '  הטיח\nבבניין ')) == {'do': do, 'about': at('הטיח בבניין')}   # spaces and a line break of the model's are not part of the piece
    assert read(said(do, THING, who=None, late=False, word='', buildings=[], keep='')) == {'do': do, 'about': at(THING)}   # an empty key says nothing
    # no thing was named: the whole notebook for a recall, the line she has just written for a forget
    for answer in (said(do), said(do, ''), json.dumps({'do': do, 'about': None}), json.dumps({'do': do, 'about': []}), json.dumps({'do': do, 'about': False})):
        assert read(answer) == {'do': do}, answer
    for wrong in ('הריצוף', 'בבניין הטיח', 'the plaster', 'טיח  של'):   # a word that is not in the sentence, its words in another order, a translation
        assert read(said(do, wrong)) is None, wrong
    for wrong in (['הטיח'], 7, True, 2, {'a': 'הטיח'}):   # a number is not a piece of the sentence, even when its digit is in it
        assert read(json.dumps({'do': do, 'about': wrong}, ensure_ascii=False)) is None, wrong
    for more in ({'status': 'open'}, {'late': True}, {'more': True}, {'page': 'safety'}, {'trade': 'painting'}, {'priority': 'high'}, {'safety': True}, {'who': 'ויולה'},
                 {'building': '2'}, {'unit': '2'}, {'floor': '2'}, {'word': 'טיח'}, {'rest': 'לך'}, {'what': ['טיח']}, {'buildings': ['2']}, {'keep': 'הטיח'}):
        assert read(said(do, THING, **more)) is None and read(said(do, **more)) is None, more
    assert read(said(do, THING).replace('"%s"' % do, '"%s"' % do.capitalize())) is None and read(said(do, THING).replace('"%s"' % do, '"%ss"' % do)) is None


def test_the_thing_is_never_longer_than_her_window_says_back():
    long_text = 'מה את זוכרת על ' + 'ש' * (rec.MAX_ABOUT + 1)
    assert und.read_reading(said('recall', 'ש' * rec.MAX_ABOUT), long_text) == {'do': 'recall', 'about': [15, 15 + rec.MAX_ABOUT]}
    assert und.read_reading(said('recall', 'ש' * (rec.MAX_ABOUT + 1)), long_text) is None
    assert rec.kept_about([0, rec.MAX_ABOUT], long_text) is True and rec.kept_about([0, rec.MAX_ABOUT + 1], long_text) is False
    assert rec.place_of_about('הטיח', T, und._place_of) == tuple(at('הטיח')) and rec.place_of_about('', T, und._place_of) is None


@pytest.mark.parametrize('answer,expected', [
    ('{"do":"list","status":"open","about":"הטיח"}', None), ('{"do":"list","status":"open","about":""}', {'do': 'list', 'status': 'open'}),
    ('{"do":"page","page":"safety","about":"הטיח"}', None), ('{"do":"page","page":"safety","about":null}', {'do': 'page', 'page': 'safety'}),
    ('{"do":"defect","what":["הטיח"],"about":"הטיח"}', None), ('{"do":"defect","what":["הטיח"],"about":false}', {'do': 'defect', 'what': [at('הטיח')]}),
    ('{"do":"brief","about":"הטיח"}', None), ('{"do":"brief","about":[]}', {'do': 'brief'}),
    ('{"do":"note","keep":"הטיח","about":"הטיח"}', None), ('{"do":"note","keep":"הטיח","about":""}', {'do': 'note', 'keep': at('הטיח')}),
    ('{"do":"none","about":"הטיח"}', {'do': 'none'}),
])
def test_about_is_given_with_the_two_kinds_only(answer, expected):
    assert und.read_reading(answer, T) == expected


@pytest.mark.parametrize('do', KINDS)
def test_the_two_kinds_as_they_are_remembered_and_as_her_window_gets_them(do):
    kept, bare = {'do': do, 'about': at(THING)}, {'do': do}
    assert und.kept_reading(kept, T) == kept and und.kept_reading(bare, T) == bare
    assert und.shown(kept, T) == {'do': do, 'about': THING} and und.shown(bare, T) == {'do': do}
    assert und.page_of(kept) is None and und.page_of(bare) is None   # a window of before this step gets no page, and goes on by itself
    start, end = at(THING)
    for broken in ({'do': do, 'about': at(THING), 'status': 'open'}, {'do': do, 'about': at(THING), 'other': 1}, {'do': do, 'keep': at(THING)}, {'do': do, 'other': 1},
                   {'do': do, 'about': [end, start]}, {'do': do, 'about': [start, start]}, {'do': do, 'about': [start, len(T) + 1]}, {'do': do, 'about': [-1, end]},
                   {'do': do, 'about': [start]}, {'do': do, 'about': [start, end, end]}, {'do': do, 'about': [float(start), end]}, {'do': do, 'about': [False, True]},
                   {'do': do, 'about': THING}, {'do': do, 'about': (start, end)}, {'do': do, 'about': None}):
        assert und.kept_reading(broken, T) is None, broken
    for other in ({'do': 'list', 'about': at(THING)}, {'do': 'page', 'page': 'safety', 'about': at(THING)}, {'do': 'brief', 'about': at(THING)},
                  {'do': 'none', 'about': at(THING)}, {'do': 'note', 'keep': at(THING), 'about': at(THING)}):
        assert und.kept_reading(other, T) is None, other


def test_the_instruction_tells_about_the_two_kinds():
    assert rec.DO in und.SYSTEM and rec.ABOUT in und.SYSTEM and rec.EXAMPLES in und.SYSTEM
    order = [und.SYSTEM.index(line) for line in ('\nbrief — ', '\nnote — ', '\nrecall — ', '\nforget — ', '\nnone — ')]
    assert order == sorted(order)   # the kinds, in their order
    assert 'about one thing, or at all' in rec.DO and 'A question about the defects themselves is a list, not a recall\n' in rec.DO
    assert 'or says that what he told it is no longer right' in rec.DO and 'Deleting, closing or changing a defect is not a forget\n' in rec.DO
    assert 'may have "about" and nothing else' in rec.ABOUT and '"about" is given with these two only' in rec.ABOUT and 'copied letter for letter' in rec.ABOUT
    assert 'Leave "about" out when no thing is named: a recall of everything, a forget of what was just written.\n' in rec.ABOUT
    assert '(her brief). And it keeps a NOTE of a thing the user tells it.\n\n' in und.SYSTEM   # the opening of the instruction is as it was
    examples = [line.split(' -> ') for line in rec.EXAMPLES.split('\n') if line]
    assert len(examples) == 3 and und.SYSTEM.count('-> {"do":"recall"') == 1 and und.SYSTEM.count('-> {"do":"forget"') == 2
    assert [json.loads(answer) for _, answer in examples] == [{'do': 'recall', 'about': 'הטיח'}, {'do': 'forget', 'about': 'המנוף'}, {'do': 'forget'}]
    for sentence, answer in examples:
        about = json.loads(answer).get('about')
        assert und.read_reading(answer, sentence) == ({'do': json.loads(answer)['do'], 'about': at(about, sentence)} if about else {'do': json.loads(answer)['do']})
    assert und.PROMPT_VERSION == 7 and rec.RECALL_KINDS == KINDS and rec.RECALL_KEYS == ('about',) and rec.MAX_ABOUT == 60
    assert 'about' not in und.WITH and 'about' not in note.NOTE_KEYS and 'keep' not in rec.RECALL_KEYS


@pytest.mark.parametrize('do,text,thing', [('recall', T, THING), ('forget', F, 'המנוף'), ('recall', T, None), ('forget', F, None)])
def test_the_model_reads_the_two_kinds_and_only_places_are_remembered(do, text, thing):
    db, seen = FakeDb(), []
    shown = {'do': do, 'about': thing} if thing else {'do': do}
    assert understand(db, model_that_says(said(do, thing), seen), text=text) == {'page': None, 'reading': shown, 'source': 'model'}
    assert seen[0][1] == und.SYSTEM and seen[0][2] == und.user_message(text)   # the model gets the instruction and the sentence — nothing of her notebook
    kept = db.assistant_model_cache.docs[und.cache_key(SONNET, text)]
    assert (kept['reading'], kept['version']) == ({'do': do, 'about': at(thing, text)} if thing else {'do': do}, 7)
    assert text not in everything_kept(db) and 'הטיח' not in everything_kept(db) and 'המנוף' not in everything_kept(db)   # no word of the sentence is stored
    assert understand(db, model_that_says('{"do":"none"}', seen), text=text) == {'page': None, 'reading': shown, 'source': 'cache'} and len(seen) == 1
    assert not hasattr(db, 'assistant_memory')   # reading reads nothing of her notebook and deletes nothing: there is none here


def test_an_answer_that_is_not_one_of_the_two_is_not_remembered_as_one():
    for answer in (said('recall', 'הריצוף'), said('forget', 'הריצוף'), said('recall', THING, status='open'), said('forget', THING, keep='הטיח'),
                   '{"do":"list","status":"open","about":"הטיח"}', '{"do":"note","keep":"הטיח","about":"הטיח"}'):
        db = FakeDb()
        assert understand(db, model_that_says(answer), text=T) == {'page': None, 'reading': None, 'source': 'failed'}, answer
        assert db.assistant_model_cache.docs == {}
