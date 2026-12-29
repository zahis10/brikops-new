// Her memory, the second stage — she uses what she knows (assistantUsedReading.js): the line the server says she leaned on, and what her message says of it.
import { usedOf, usedNote, questionOf, USED } from '../assistantUsedReading';
import { tidyReading } from '../assistantReading';
import { toldOf } from '../assistantToldReading';
import { MAX_LEN } from '../assistantMemory';
import { understandPath } from '../assistantAccess';

const MINE = 'אני אחראי על בניין 2';
const SAID = 'תראי לי את הליקויים בבניין שלי';

describe('her memory, stage 2 — she uses what she knows', () => {
  test('a list or a page that leaned on a line of her notebook gives that line', () => {
    expect(usedOf({ do: 'list', buildings: [1], by: MINE })).toEqual({ text: MINE });
    expect(usedOf({ do: 'page', page: 'safety', by: MINE })).toEqual({ text: MINE });
    expect(usedOf({ do: 'list', by: `  אני אחראי${String.fromCharCode(10)}על   בניין 2 ` })).toEqual({ text: MINE });   // one line, as her notebook holds it
    expect(usedOf({ do: 'list', by: 'א'.repeat(MAX_LEN) })).toEqual({ text: 'א'.repeat(MAX_LEN) });
  });
  test('a reading of another kind, or one that leaned on nothing, gives nothing', () => {
    for (const reading of [null, undefined, 'x', 5, [], {}, { do: 'list' }, { do: 'list', buildings: [1] }, { do: 'list', by: '' }, { do: 'list', by: '   ' }, { do: 'list', by: 1 }, { do: 'list', by: 0 },
      { do: 'list', by: true }, { do: 'list', by: [MINE] }, { do: 'list', by: { text: MINE } }, { do: 'list', by: 'א'.repeat(MAX_LEN + 1) },
      { do: 'defect', unit: '7', by: MINE }, { do: 'brief', by: MINE }, { do: 'note', keep: MINE, by: MINE }, { do: 'recall', by: MINE }, { do: 'forget', by: MINE }, { do: 'none', by: MINE }, { by: MINE }]) {
      expect([reading, usedOf(reading)]).toEqual([reading, null]);
    }
  });
  test('what her message says: the line, in the user\'s own words — a long one is cut', () => {
    expect(usedNote({ text: MINE })).toBe('לפי מה שרשמתי: "אני אחראי על בניין 2"');
    expect(usedNote({ text: 'א'.repeat(60) })).toBe(`לפי מה שרשמתי: "${'א'.repeat(60)}"`);
    expect(usedNote({ text: `${'א'.repeat(59)} ${'ב'.repeat(30)}` })).toBe(`לפי מה שרשמתי: "${'א'.repeat(59)}…"`);
    expect(USED).toBe('לפי מה שרשמתי:');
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
  test('the other readers of her window do not know "by": the request is read as it always was', () => {
    const reading = { do: 'list', buildings: [1], by: MINE };
    const names = ['בניין 1', 'בניין 2'];
    expect(tidyReading(reading, SAID, names)).toEqual(tidyReading({ do: 'list', buildings: [1] }, SAID, names));
    expect(tidyReading(reading, SAID, names)).not.toBeNull();
    expect(toldOf(reading, SAID)).toBeNull();
  });
});
