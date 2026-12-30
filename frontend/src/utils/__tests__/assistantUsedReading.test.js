// Her memory, the second stage — she uses what she knows (assistantUsedReading.js): the line the server says she leaned on, and what her message says of it.
import { usedOf, ownLineOf, usedNote, questionOf, USED, USED_MANY } from '../assistantUsedReading';
import { tidyReading } from '../assistantReading';
import { toldOf } from '../assistantToldReading';
import { MAX_LEN } from '../assistantMemory';
import { understandPath } from '../assistantAccess';

const MINE = 'אני אחראי על בניין 2';
const SAID = 'תראי לי את הליקויים בבניין שלי';

describe('her memory, stage 2 — she uses what she knows', () => {
  test('a list, a page or a new defect that leaned on a line of her notebook gives that line', () => {
    expect(usedOf({ do: 'defect', buildings: [1], unit: '7', what: ['הברז', 'תקול'], by: MINE })).toEqual({ text: MINE });
    expect(usedOf({ do: 'list', buildings: [1], by: MINE })).toEqual({ text: MINE });
    expect(usedOf({ do: 'page', page: 'safety', by: MINE })).toEqual({ text: MINE });
    expect(usedOf({ do: 'list', by: `  אני אחראי${String.fromCharCode(10)}על   בניין 2 ` })).toEqual({ text: MINE });   // one line, as her notebook holds it
    expect(usedOf({ do: 'list', by: 'א'.repeat(MAX_LEN) })).toEqual({ text: 'א'.repeat(MAX_LEN) });
  });
  test('a reading of another kind, or one that leaned on nothing, gives nothing', () => {
    for (const reading of [null, undefined, 'x', 5, [], {}, { do: 'list' }, { do: 'list', buildings: [1] }, { do: 'list', by: '' }, { do: 'list', by: '   ' }, { do: 'list', by: 1 }, { do: 'list', by: 0 },
      { do: 'list', by: true }, { do: 'list', by: [MINE] }, { do: 'list', by: { text: MINE } }, { do: 'list', by: 'א'.repeat(MAX_LEN + 1) },
      { do: 'brief', by: MINE }, { do: 'note', keep: MINE, by: MINE }, { do: 'recall', by: MINE }, { do: 'forget', by: MINE }, { do: 'none', by: MINE }, { by: MINE }]) {
      expect([reading, usedOf(reading)]).toEqual([reading, null]);
    }
  });
  test('the building of an apartment that was said with no building goes apart ("own"): it is not what the sentence points at', () => {
    for (const reading of [{ do: 'list', unit: '7', own: [1], by: MINE }, { do: 'page', unit: '7', own: [0], by: MINE }, { do: 'defect', unit: '7', what: ['הברז'], own: [1], by: MINE }]) {
      expect([reading, usedOf(reading), ownLineOf(reading)]).toEqual([reading, null, { text: MINE }]);
    }
    for (const empty of [undefined, null, '', false, []]) {   // an empty "own" is no "own"
      expect(usedOf({ do: 'list', buildings: [1], own: empty, by: MINE })).toEqual({ text: MINE });
      expect(ownLineOf({ do: 'list', buildings: [1], own: empty, by: MINE })).toBeNull();
    }
    for (const reading of [null, undefined, 'x', {}, { do: 'list', unit: '7', own: [1] }, { do: 'list', unit: '7', own: [1], by: 2 }, { do: 'list', unit: '7', own: [1], by: '  ' },
      { do: 'note', own: [1], by: MINE }, { do: 'brief', own: [1], by: MINE }, { do: 'none', own: [1], by: MINE }, { own: [1], by: MINE }, { do: 'list', unit: '7', own: [1], by: 'א'.repeat(MAX_LEN + 1) }]) {
      expect([reading, ownLineOf(reading)]).toEqual([reading, null]);
    }
  });
  test('what her message says: the line, in the user\'s own words — a long one is cut', () => {
    expect(usedNote({ text: MINE })).toBe('לפי מה שרשמתי: "אני אחראי על בניין 2"');
    expect(usedNote({ text: 'א'.repeat(60) })).toBe(`לפי מה שרשמתי: "${'א'.repeat(60)}"`);
    expect(usedNote({ text: `${'א'.repeat(59)} ${'ב'.repeat(30)}` })).toBe(`לפי מה שרשמתי: "${'א'.repeat(59)}…"`);
    expect(USED).toBe('לפי מה שרשמתי:');
    // several buildings were known and one of them was the answer: her own words, and no line is quoted
    expect([usedNote({ many: true }), usedNote({ many: true, text: MINE }), USED_MANY]).toEqual(['לפי מה שרשמתי על הבניינים שלך', 'לפי מה שרשמתי על הבניינים שלך', 'לפי מה שרשמתי על הבניינים שלך']);
    expect(usedNote({ many: 1, text: MINE })).toBe('לפי מה שרשמתי: "אני אחראי על בניין 2"');
  });
  test('the id of the project goes to the super admins\' address alone; a regular user asks as before', () => {
    const names = ['בניין 1', 'בניין 2'];
    expect(questionOf(SAID, names, false, 'P1')).toEqual({ text: SAID, buildings: names, project_id: 'P1' });
    expect(questionOf(SAID, names, undefined, 'P1')).toEqual({ text: SAID, buildings: names, project_id: 'P1' });
    expect(questionOf(SAID, null, false, 'P1')).toEqual({ text: SAID, project_id: 'P1' });
    expect(questionOf(SAID, [], false, 'P1')).toEqual({ text: SAID, project_id: 'P1' });
    expect(questionOf(SAID, names, true, 'P1')).toEqual({ text: SAID, buildings: names });        // the address of a regular user: nothing is added
    expect(questionOf(SAID, null, true, 'P1')).toEqual({ text: SAID });
    for (const none of [undefined, null, '', 5, ['P1'], { id: 'P1' }]) expect(questionOf(SAID, names, false, none)).toEqual({ text: SAID, buildings: names });
    // the id goes exactly where the question goes to the super admins' address (assistantAccess.understandPath decides the address by the same value)
    for (const chosen of [true, false, undefined, null, 1, 'yes', 0]) expect([chosen, 'project_id' in questionOf(SAID, names, chosen, 'P1')]).toEqual([chosen, understandPath(chosen) === '/admin/assistant/understand']);
  });
  test('"only_known" goes with the id of the project, and only as the value true', () => {
    const names = ['בניין 1', 'בניין 2'];
    expect(questionOf(SAID, names, false, 'P1', true)).toEqual({ text: SAID, buildings: names, project_id: 'P1', only_known: true });
    expect(questionOf(SAID, null, undefined, 'P1', true)).toEqual({ text: SAID, project_id: 'P1', only_known: true });
    for (const not of [undefined, null, false, 'true', 1, 'yes', {}]) expect(questionOf(SAID, names, false, 'P1', not)).toEqual({ text: SAID, buildings: names, project_id: 'P1' });
    expect(questionOf(SAID, names, true, 'P1', true)).toEqual({ text: SAID, buildings: names });   // the address of a regular user: nothing is added
    for (const none of [undefined, null, '', 5]) expect(questionOf(SAID, names, false, none, true)).toEqual({ text: SAID, buildings: names });   // no project, no notebook to look in
  });
  test('the other readers of her window do not know "by": the request is read as it always was', () => {
    const reading = { do: 'list', buildings: [1], by: MINE };
    const names = ['בניין 1', 'בניין 2'];
    expect(tidyReading(reading, SAID, names)).toEqual(tidyReading({ do: 'list', buildings: [1] }, SAID, names));
    expect(tidyReading(reading, SAID, names)).not.toBeNull();
    expect(toldOf(reading, SAID)).toBeNull();
  });
});
