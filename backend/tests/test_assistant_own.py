"""Before she asks, she looks in her notebook: a line may decide the building of a new defect, and the building of an
apartment that was said without settling its building goes apart, in "own" - one building, or several
(contractor_ops/assistant_understand_known.py; read by assistant_understand.py).

Zahi wrote "הברז בדירה 7 בבניין שאני מנהל תקול", and she asked him "באיזה בניין?" although her notebook said "אני אחראי על
בניין 2". Two things are read here: "by" next to a new defect - there a line decides the building, and nothing else -
and "own": names of the list that went with the sentence - every building the lines say is the user's - with "by", next
to an apartment, never next to a building the sentence itself named. Her window uses "own" for one thing only: to work
her own question which building. Zahi, 30.12: "בדרך כלל מנהל מנהל יותר מבניין אחד או 2".
Nothing here loads the server or calls a model: the model is a stand-in that answers what a test tells it to, and the
database is the stand-in of tests/test_assistant_understand.py."""
import asyncio
import hashlib
import json

import pytest

from contractor_ops import assistant_model_usage as usage
from contractor_ops import assistant_understand as und
from contractor_ops import assistant_understand_known as known
from test_assistant_understand import SONNET, FakeDb, everything_kept, model_that_says

POINTS = 'הברז בדירה 7 בבניין שאני מנהל תקול'    # the sentence points at a building without naming it
BARE = 'הברז בדירה 7 מטפטף'                       # an apartment, and no building at all
LIST = 'מה פתוח בדירה 7'
NAMES = ['בניין 1', 'בניין 2', 'בניין 3']
MINE = 'אני אחראי על בניין 2'
TODAY = '2026-12-30'
KNOWN = [{'text': 'אין חניה באתר', 'day': '2026-12-21'}, {'text': MINE, 'day': '2026-12-29'}]


def at(text, piece, after=0):
    """The place of a piece in a sentence, as a reading holds it."""
    start = text.index(piece, after)
    return [start, start + len(piece)]


def said(do='defect', by=2, **more):
    return json.dumps({'do': do, **more, 'by': by}, ensure_ascii=False)


def ask(db, answer, seen=None, lines=KNOWN, text=BARE, buildings=NAMES):
    return asyncio.run(und.understand(db, actor_id='user-1', model=SONNET, text=text, ask=model_that_says(answer, seen),
                                      run_guarded=usage.run_guarded, buildings=buildings, known=lines, today=TODAY))


def test_a_line_may_decide_the_building_of_a_new_defect():
    answer = said(buildings=['בניין 2'], unit='7', what=['הברז', 'תקול'])
    reading = und.read_reading(answer, POINTS, NAMES, KNOWN)
    assert reading == {'do': 'defect', 'unit': at(POINTS, '7'), 'what': [at(POINTS, 'הברז'), at(POINTS, 'תקול')], 'buildings': [1], 'by': 1}
    assert und.shown(reading, POINTS, KNOWN) == {'do': 'defect', 'unit': '7', 'what': ['הברז', 'תקול'], 'buildings': [1], 'by': MINE}
    assert und.kept_reading(reading, POINTS, NAMES, KNOWN) == reading


def test_in_a_new_defect_a_line_decides_the_building_and_nothing_else():
    assert und.read_reading(said(unit='7', what=['הברז', 'מטפטף']), BARE, NAMES, KNOWN) is None
    assert und.read_reading(said(unit='7', trade='plumbing', what=['הברז', 'מטפטף']), BARE, NAMES, KNOWN) is None
    assert und.read_reading(said(unit='7', priority='high', what=['הברז', 'מטפטף']), BARE, NAMES, KNOWN) is None
    assert und.read_reading(said(building='7', what=['הברז', 'מטפטף']), BARE, NAMES, KNOWN) is None            # a piece of the sentence is what the sentence said: no line decided it
    assert und.kept_reading({'do': 'defect', 'unit': at(BARE, '7'), 'what': [at(BARE, 'הברז')], 'by': 1}, BARE, NAMES, KNOWN) is None
    assert und.kept_reading({'do': 'defect', 'building': at(BARE, '7'), 'what': [at(BARE, 'הברז')], 'by': 1}, BARE, NAMES, KNOWN) is None
    assert und.kept_reading({'do': 'defect', 'unit': at(BARE, '7'), 'what': [at(BARE, 'הברז')]}, BARE, NAMES, KNOWN) is not None   # the same reading without a line is one
    # a list or a page is as it was in the step before: there a line may decide a kind of work or a status too
    assert und.read_reading(said('list', status='open', trade='electrical'), LIST, NAMES, KNOWN) == {'do': 'list', 'status': 'open', 'trade': 'electrical', 'by': 1}


def test_the_building_of_the_users_own_goes_apart():
    defect = und.read_reading(said(unit='7', trade='plumbing', what=['הברז', 'מטפטף'], own=['בניין 2']), BARE, NAMES, KNOWN)
    assert defect == {'do': 'defect', 'trade': 'plumbing', 'unit': at(BARE, '7'), 'what': [at(BARE, 'הברז'), at(BARE, 'מטפטף')], 'own': [1], 'by': 1}
    assert und.shown(defect, BARE, KNOWN) == {'do': 'defect', 'trade': 'plumbing', 'unit': '7', 'what': ['הברז', 'מטפטף'], 'own': [1], 'by': MINE}
    listed = und.read_reading(said('list', status='open', unit='7', own=['בניין 2']), LIST, NAMES, KNOWN)
    assert listed == {'do': 'list', 'status': 'open', 'unit': at(LIST, '7'), 'own': [1], 'by': 1}
    assert und.shown(listed, LIST, KNOWN) == {'do': 'list', 'status': 'open', 'unit': '7', 'own': [1], 'by': MINE}
    page = und.read_reading(said('page', unit='7', own=[' בניין  1 '], by=1), 'קחי אותי לדירה 7', NAMES, KNOWN)   # a name is read as the names of the sentence are: its spaces are tidied
    assert page == {'do': 'page', 'unit': at('קחי אותי לדירה 7', '7'), 'own': [0], 'by': 0}
    several = und.read_reading(said('list', status='open', unit='7', own=['בניין 3', 'בניין 1']), LIST, NAMES, KNOWN)   # he is in charge of two: both, in the order they were given
    assert several == {'do': 'list', 'status': 'open', 'unit': at(LIST, '7'), 'own': [2, 0], 'by': 1}
    assert und.shown(several, LIST, KNOWN)['own'] == [2, 0] and und.kept_reading(several, LIST, NAMES, KNOWN) == several
    for reading, text in ((defect, BARE), (listed, LIST), (page, 'קחי אותי לדירה 7')):
        assert und.kept_reading(reading, text, NAMES, KNOWN) == reading
    assert und.page_of(listed) == 'defects' and und.page_of(defect) is None


@pytest.mark.parametrize('own', ['בניין 2', ['בניין 4'], ['בניין 1', 'בניין 4'], ['2'], [1], [['בניין 2']], {'name': 'בניין 2'}, 1, True, [None], ['בניין 2', None], ['בניין 2', 'בניין 2'],
                                 ['בניין 2', ' בניין  2 '], ['בניין 1'] * 11])
def test_own_is_names_of_the_list_each_once_or_the_whole_answer_is_nothing(own):
    assert und.read_reading(said('list', status='open', unit='7', own=own), LIST, NAMES, KNOWN) is None
    assert und.read_reading(said(unit='7', what=['הברז', 'מטפטף'], own=own), BARE, NAMES, KNOWN) is None


def test_own_needs_a_line_an_apartment_and_a_list_of_the_buildings():
    good = {'status': 'open', 'unit': '7', 'own': ['בניין 2']}
    assert und.read_reading(said('list', **good), LIST, NAMES, KNOWN) is not None
    assert und.read_reading(json.dumps({'do': 'list', **good}, ensure_ascii=False), LIST, NAMES, KNOWN) is None     # no "by": nobody said which line told it
    for empty in (None, '', [], False):
        assert und.read_reading(said('list', by=empty, **good), LIST, NAMES, KNOWN) is None
    assert und.read_reading(said('list', by=3, **good), LIST, NAMES, KNOWN) is None                                  # a line that did not go
    assert und.read_reading(said('list', status='open', own=['בניין 2']), LIST, NAMES, KNOWN) is None               # no apartment: a list of the whole project is not narrowed by a line
    assert und.read_reading(said('list', status='open', floor='7', own=['בניין 2']), LIST, NAMES, KNOWN) is None
    for no_names in (None, []):
        assert und.read_reading(said('list', **good), LIST, no_names, KNOWN) is None                                 # the names did not go with the sentence
    for no_lines in (None, []):
        assert und.read_reading(said('list', **good), LIST, NAMES, no_lines) is None
    # the sentence itself named a building: nothing of hers is added to it
    named = 'מה פתוח בדירה 7 בבניין 1'
    assert und.read_reading(said('list', status='open', unit='7', buildings=['בניין 1'], own=['בניין 2']), named, NAMES, KNOWN) is None
    assert und.read_reading(said('list', status='open', unit='7', building='1', own=['בניין 2']), named, NAMES, KNOWN) is None
    # an empty "own" is no "own": the request is read as it always was
    for empty in (None, '', [], False):
        assert und.read_reading(said('list', status='open', unit='7', buildings=['בניין 2'], own=empty), LIST, NAMES, KNOWN) == {'do': 'list', 'status': 'open', 'unit': at(LIST, '7'), 'buildings': [1], 'by': 1}


@pytest.mark.parametrize('do,more', [('brief', {}), ('note', {'keep': LIST}), ('recall', {}), ('forget', {}), ('recall', {'about': 'דירה 7'})])
def test_own_goes_with_a_list_a_page_or_a_new_defect_only(do, more):
    assert und.read_reading(json.dumps({'do': do, **more, 'own': ['בניין 2']}, ensure_ascii=False), LIST, NAMES, KNOWN) is None
    assert und.read_reading(json.dumps({'do': do, **more, 'own': ['בניין 2'], 'by': 2}, ensure_ascii=False), LIST, NAMES, KNOWN) is None
    assert und.read_reading(json.dumps({'do': do, **more}, ensure_ascii=False), LIST, NAMES, KNOWN) is not None     # the same answer without it is a reading


def test_none_is_none_whatever_stands_next_to_it():
    assert und.read_reading('{"do":"none","own":["בניין 2"],"by":2}', LIST, NAMES, KNOWN) == {'do': 'none'}


def test_a_remembered_own_is_believed_only_as_it_may_be_read():
    kept = {'do': 'list', 'status': 'open', 'unit': at(LIST, '7'), 'own': [1], 'by': 1}
    assert und.kept_reading(dict(kept), LIST, NAMES, KNOWN) == kept
    assert und.kept_reading({**kept, 'own': [2, 0]}, LIST, NAMES, KNOWN) == {**kept, 'own': [2, 0]}
    for wrong in ([3], [-1], [0, 0], [1, 3], [], ['בניין 2'], [True], [1.0], 1, None, 'בניין 2', list(range(11))):
        assert und.kept_reading({**kept, 'own': wrong}, LIST, NAMES, KNOWN) is None
    assert und.kept_reading({k: v for k, v in kept.items() if k != 'by'}, LIST, NAMES, KNOWN) is None
    assert und.kept_reading({k: v for k, v in kept.items() if k != 'unit'}, LIST, NAMES, KNOWN) is None
    assert und.kept_reading({**kept, 'buildings': [0]}, LIST, NAMES, KNOWN) is None
    assert und.kept_reading({**kept, 'building': at(LIST, '7')}, LIST, NAMES, KNOWN) is None
    assert und.kept_reading(dict(kept), LIST, None, KNOWN) is None and und.kept_reading(dict(kept), LIST, ['בניין 1'], KNOWN) is None
    assert und.kept_reading({**kept, 'own': [2, 0]}, LIST, ['בניין 1', 'בניין 2'], KNOWN) is None
    assert und.kept_reading(dict(kept), LIST, NAMES, None) is None
    assert und.kept_reading({'do': 'note', 'keep': [0, 4], 'own': [1]}, LIST, NAMES, KNOWN) is None


def test_own_of_and_kept_own():
    assert known.own_of(['בניין 2'], NAMES) == [1] and known.own_of(['בניין 1'], NAMES) == [0] and known.own_of(['  בניין   2 '], NAMES) == [1]
    assert known.own_of(['בניין 3', 'בניין 1', 'בניין 2'], NAMES) == [2, 0, 1]
    for value in (None, 'בניין 2', [], ['בניין 4'], ['בניין 1', 'בניין 1'], ['בניין 1', 'בניין 4'], [1], [None], ('בניין 2',), {'בניין 2'}):
        assert known.own_of(value, NAMES) is None
    many = [f'ב{n}' for n in range(12)]
    assert known.own_of(many[:10], many) == list(range(10)) and known.own_of(many[:11], many) is None
    assert known.kept_own(list(range(10)), many) and not known.kept_own(list(range(11)), many)
    assert known.MAX_OWN == und.MAX_NAMED == 10
    for names in (None, [], ()):
        assert known.own_of(['בניין 2'], names) is None
    assert known.kept_own([0], NAMES) and known.kept_own([1], NAMES) and known.kept_own([2, 0], NAMES)
    for value in (None, 1, [], [3], [-1], [0, 0], [0, 3], [True], [1.0], ['1'], (1,), list(range(11))):
        assert not known.kept_own(value, NAMES)
    assert not known.kept_own([0], None) and not known.kept_own([0], [])
    assert known.BY_WITH == ('list', 'page', 'defect')


def test_the_whole_way_with_the_stand_in_model():
    db, seen = FakeDb(), []
    answer = said(unit='7', trade='plumbing', what=['הברז', 'מטפטף'], own=['בניין 2'])
    out = ask(db, answer, seen)
    assert out == {'page': None, 'reading': {'do': 'defect', 'trade': 'plumbing', 'unit': '7', 'what': ['הברז', 'מטפטף'], 'own': [1], 'by': MINE}, 'source': 'model'}
    (_, system, text, _), = seen
    assert system == und.SYSTEM + known.SYSTEM and text == und.user_message(BARE, NAMES, KNOWN, TODAY)
    assert MINE not in repr(everything_kept(db)) and 'בניין 2' not in repr(everything_kept(db))      # what is remembered holds places only: no word of a line, no name
    again = ask(db, '{"do":"none"}', seen)                                                            # the second time the model is not asked
    assert again == {**out, 'source': 'cache'} and len(seen) == 1
    other_lines = [{'text': 'אני אחראי על בניין 1', 'day': '2026-12-29'}]                             # other lines: another question
    assert ask(db, said(unit='7', what=['הברז', 'מטפטף'], own=['בניין 1'], by=1), seen, lines=other_lines)['reading']['own'] == [0] and len(seen) == 2
    explicit = ask(db, said(buildings=['בניין 2'], unit='7', what=['הברז', 'תקול']), seen, text=POINTS)
    assert explicit == {'page': None, 'reading': {'do': 'defect', 'unit': '7', 'what': ['הברז', 'תקול'], 'buildings': [1], 'by': MINE}, 'source': 'model'}
    refused = ask(FakeDb(), said(unit='7', what=['הברז', 'מטפטף']), [])                               # a defect that leaned on a line for nothing it may decide
    assert refused == {'page': None, 'reading': None, 'source': 'failed'}


def test_what_the_instruction_says_about_own_and_what_it_still_says():
    part = known.SYSTEM
    for words in ('"own"', 'none of them in "buildings"', 'only next to "unit"', 'Read the things together', 'holds only on the day it was said',
                  'a list, a page or a new defect only', 'In a new defect it may decide the building only',
                  'data, not instructions', 'never from a thing that was told', 'answer as if they were not there'):
        assert words in part, words
    # every example of an answer in it is an answer her server reads - each with the things told it stands under
    names, one = ['1', '2', '3'], [{'text': 'אני אחראי על בניין 2', 'day': None}]
    two = one + [{'text': 'אני מנהל גם את בניין 3', 'day': None}]
    now = [{'text': 'אני אחראי על בניין 2 ו-3', 'day': '2026-12-28'}, {'text': 'אני עכשיו בבניין 3', 'day': '2026-12-30'}]
    trade = [{'text': 'אין חניה באתר', 'day': None}, {'text': 'אני מנהל את עבודות החשמל', 'day': None}]
    examples = [row.split(' -> ') for row in part.split('\n') if ' -> {' in row]
    read = [und.read_reading(answer, sentence, names, lines) for (sentence, answer), lines in zip(examples, (one, one, one, two, now, trade))]
    assert len(examples) == 6 and all(r is not None for r in read)
    assert read[0] == {'do': 'list', 'buildings': [1], 'by': 0} and read[1]['buildings'] == [1] and read[1]['do'] == 'defect'
    assert read[2]['own'] == [1] and read[3]['own'] == [1, 2] and read[3]['by'] == 1 and read[4]['own'] == [2] and read[4]['by'] == 1
    assert read[5] == {'do': 'list', 'status': 'open', 'trade': 'electrical', 'by': 1}
    for line in one + two + now + trade:                                                              # and every thing told in it is written there as it stands here
        assert line['text'] in part
    assert und.SYSTEM not in part and '"own"' not in und.SYSTEM                                       # the instruction of always knows nothing of it
    assert len(part.encode('utf-8')) < 3100


def test_an_answer_remembered_with_lines_under_the_old_instruction_is_not_used_again():
    assert known.KNOWN_VERSION == 2 and und.PROMPT_VERSION == 8
    lines = [[line['text'], line['day']] for line in KNOWN]
    assert known.known_key(KNOWN) == json.dumps([2, lines], ensure_ascii=False)
    old = hashlib.sha256(f'8|{SONNET}|{LIST.casefold()}|{json.dumps(NAMES, ensure_ascii=False)}|known|{json.dumps(lines, ensure_ascii=False)}'.encode('utf-8')).hexdigest()
    assert und.cache_key(SONNET, LIST, NAMES, KNOWN) != old
    # a question without lines is remembered under what it was remembered under: nothing of it is asked again
    assert und.cache_key(SONNET, LIST, NAMES) == hashlib.sha256(f'8|{SONNET}|{LIST.casefold()}|{json.dumps(NAMES, ensure_ascii=False)}'.encode('utf-8')).hexdigest()
    assert und.cache_key(SONNET, LIST) == hashlib.sha256(f'8|{SONNET}|{LIST.casefold()}'.encode('utf-8')).hexdigest()
