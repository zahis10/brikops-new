// Viola's memory — a thing that is told inside a request: the model's reading of a list or a page that also holds "keep" (assistantToldReading.js).
import { toldOf, toldNote, TOLD } from '../assistantToldReading';
import { noteOf } from '../assistantNoteReading';
import { askedOf } from '../assistantRecallReading';
import { tidyReading } from '../assistantReading';
import { answer } from '../assistantGo';

const SAID = 'אני אחראי על בניין 2, תראי לי את הליקויים שלו';
const PIECE = 'אני אחראי על בניין 2';
const LIST = { do: 'list', building: '2', keep: PIECE };

describe('a thing that is told inside a request', () => {
  test('her own rules do not read such a sentence as a place to go: it reaches the model, as before', () => {
    expect(answer(SAID, null, 'P1', [], null).kind).not.toBe('go');
    expect(['recall', 'forget', 'remember']).not.toContain(answer(SAID, null, 'P1', [], null).kind);
  });

  test('a list or a page with "keep": the piece she writes is a part of the sentence', () => {
    expect(toldOf(LIST, SAID)).toEqual({ text: PIECE });
    expect(toldOf({ do: 'list', buildings: [1], status: 'open', keep: PIECE }, SAID)).toEqual({ text: PIECE });
    expect(toldOf({ do: 'page', page: 'safety', keep: 'הממונה מגיע מחר' }, 'הממונה מגיע מחר, קחי אותי לדף הבטיחות')).toEqual({ text: 'הממונה מגיע מחר' });
    expect(toldOf({ do: 'list', keep: ' אני אחראי  על בניין 2 ' }, '  אני אחראי על\n בניין  2,\u200f תראי לי את הליקויים שלו')).toEqual({ text: PIECE });
  });

  test('anything else gives her nothing to write', () => {
    for (const reading of [null, undefined, 'list', 7, [], {}, { do: 'list' }, { do: 'list', building: '2' }, { do: 'page', page: 'safety' }, { do: 'none', keep: PIECE },
      { do: 'note', keep: PIECE }, { do: 'defect', keep: PIECE }, { do: 'brief', keep: PIECE }, { do: 'recall', keep: PIECE }, { do: 'forget', keep: PIECE }, { do: 'List', keep: PIECE }]) {
      expect(toldOf(reading, SAID)).toBeNull();
    }
    for (const keep of ['אני אחראי על בניין 3', 'I am in charge', '', '   ', null, 7, [PIECE], { a: 1 }, true]) expect(toldOf({ do: 'list', keep }, SAID)).toBeNull();
    const long = 'ש'.repeat(301);
    expect(toldOf({ do: 'list', keep: long }, `${long}, תראי לי ליקויים`)).toBeNull();
    expect(toldOf({ do: 'list', keep: long.slice(1) }, `${long}, תראי לי ליקויים`)).toEqual({ text: long.slice(1) });
  });

  test('a password or a long number is never written', () => {
    expect(toldOf({ do: 'list', keep: 'הקוד של השער 123456789' }, 'הקוד של השער 123456789, תראי לי את הליקויים')).toBeNull();
    expect(toldOf({ do: 'list', keep: 'הסיסמה של האזעקה 4821' }, 'הסיסמה של האזעקה 4821, תראי לי את הליקויים')).toBeNull();
  });

  test('the other readers of her window leave such a reading alone, and a window of before this step does the request as it always did', () => {
    expect(noteOf(LIST, SAID)).toBeNull();
    expect(askedOf(LIST, SAID)).toBeNull();
    expect(tidyReading(LIST, SAID, null)).toEqual(tidyReading({ do: 'list', building: '2' }, SAID, null));
    expect(tidyReading(LIST, SAID, null)).not.toBeNull();
  });

  test('what she adds to her message about the place she opened', () => {
    const told = toldOf(LIST, SAID);
    expect(toldNote(told, { status: 'kept', lines: [] })).toBe('רשמתי לעצמי: "אני אחראי על בניין 2"');
    expect(toldNote(told, { status: 'same', lines: [] })).toBeNull();
    expect(toldNote(told, { status: 'full', lines: [] })).toBe(TOLD.full);
    for (const got of [null, undefined, 'kept', {}, { status: 'refused' }, { status: 'other' }]) expect(toldNote(told, got)).toBe(TOLD.failed);
    const long = { text: `${'א'.repeat(59)} ${'ב'.repeat(30)}` };
    expect(toldNote(long, { status: 'kept' })).toBe(`רשמתי לעצמי: "${'א'.repeat(59)}…"`);
    expect(toldNote({ text: 'א'.repeat(60) }, { status: 'kept' })).toBe(`רשמתי לעצמי: "${'א'.repeat(60)}"`);
  });
});
