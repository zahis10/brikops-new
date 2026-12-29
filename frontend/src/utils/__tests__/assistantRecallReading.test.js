// Viola's memory, step 3 — the model behind her rules: the model's reading of another wording of "מה את זוכרת על…?" or of "תשכחי…" (assistantRecallReading.js).
import { askedOf } from '../assistantRecallReading';
import { noteOf, flat } from '../assistantNoteReading';
import { hasThing, aboutAnswer, forgetAnswer, aboutOf, toForget } from '../assistantRecall';
import { answer } from '../assistantGo';

const ASKED = 'את זוכרת מה אמרתי לך על הטיח?';
const TOLD = 'מה שאמרתי על המנוף כבר לא רלוונטי';
const ROWS = [
  { id: 'm5', text: 'המנוף מגיע ביום ראשון' },
  { id: 'm4', text: 'אנחנו מתחילים טיח בשבוע הבא' },
  { id: 'm3', text: 'קבלן הטיח מתחיל מבניין 2' },
  { id: 'm2', text: 'אני מנהל העבודה של בניין 2' },
  { id: 'm1', text: 'הפרויקט בשלב הגמרים' },
];

describe('the model read a sentence about her notebook', () => {
  test('her own rules do not read these two sentences: without the model she does not understand them', () => {
    expect(aboutOf(ASKED)).toBeNull();
    expect(toForget(TOLD)).toBeNull();
    expect(['recall', 'forget', 'remember']).not.toContain(answer(ASKED, null, 'P1', [], null).kind);
    expect(['recall', 'forget', 'remember']).not.toContain(answer(TOLD, null, 'P1', [], null).kind);
  });

  test('a recall: the thing is a piece of the sentence — or the whole notebook when no thing was named', () => {
    expect(askedOf({ do: 'recall', about: 'הטיח' }, ASKED)).toEqual({ kind: 'recall', about: 'הטיח' });
    expect(askedOf({ do: 'recall' }, ASKED)).toEqual({ kind: 'recall' });
    expect(askedOf({ do: 'recall', about: 'מה' }, ASKED)).toEqual({ kind: 'recall' });   // a word that names nothing
  });

  test('a forget: the thing — or the line she has just written when no thing was named', () => {
    expect(askedOf({ do: 'forget', about: 'המנוף' }, TOLD)).toEqual({ kind: 'forget', lost: { about: 'המנוף' } });
    expect(askedOf({ do: 'forget' }, 'תמחקי את מה שרשמת עכשיו')).toEqual({ kind: 'forget', lost: { that: true } });
    expect(askedOf({ do: 'forget', about: 'את זה' }, 'תורידי את זה בבקשה')).toEqual({ kind: 'forget', lost: { that: true } });
  });

  test('the thing is looked for in the sentence as the server reads it', () => {
    expect(askedOf({ do: 'recall', about: 'הטיח בבניין 2' }, '  מה כתוב אצלך על הטיח\n בבניין  2?\u200f ')).toEqual({ kind: 'recall', about: 'הטיח בבניין 2' });
    expect(askedOf({ do: 'recall', about: ' הטיח ' }, ASKED)).toEqual({ kind: 'recall', about: 'הטיח' });
    expect(flat(' a\n b ')).toBe('a b');
  });

  test('anything else is not a reading about her notebook', () => {
    for (const reading of [null, undefined, 'recall', 7, [], [{ do: 'recall' }], {}, { do: 'none' }, { do: 'brief' }, { do: 'note', keep: 'הטיח' }, { do: 'list', word: 'טיח' },
      { do: 'Recall' }, { do: 'recalls' }, { about: 'הטיח' }]) expect(askedOf(reading, ASKED)).toBeNull();
    for (const more of [{ keep: 'הטיח' }, { word: 'טיח' }, { page: 'safety' }, { more: true }, { status: 'open' }, { other: 1 }]) {
      expect(askedOf({ do: 'recall', about: 'הטיח', ...more }, ASKED)).toBeNull();
      expect(askedOf({ do: 'forget', ...more }, ASKED)).toBeNull();
    }
    for (const about of ['הריצוף', 'the plaster', '', '   ', null, 7, ['הטיח'], { a: 1 }, true]) {
      expect(askedOf({ do: 'recall', about }, ASKED)).toBeNull();
      expect(askedOf({ do: 'forget', about }, ASKED)).toBeNull();
    }
    const long = 'ש'.repeat(61);
    expect(askedOf({ do: 'recall', about: long }, `מה את זוכרת על ${long}`)).toBeNull();
    expect(askedOf({ do: 'recall', about: long.slice(1) }, `מה את זוכרת על ${long}`)).toEqual({ kind: 'recall', about: long.slice(1) });
  });

  test('a note is not a reading about her notebook, and a reading about her notebook is not a note', () => {
    expect(noteOf({ do: 'recall', about: 'הטיח' }, ASKED)).toBeNull();
    expect(noteOf({ do: 'forget', about: 'המנוף' }, TOLD)).toBeNull();
    expect(askedOf({ do: 'note', keep: TOLD }, TOLD)).toBeNull();
  });

  test('words that name a thing, and words that do not', () => {
    for (const thing of ['הטיח', 'בניין 2', 'המנוף מגיע ביום ראשון', '2']) expect(hasThing(thing)).toBe(true);
    for (const none of ['זה', 'את זה', 'מה', '', null, 'על', '?!']) expect(hasThing(none)).toBe(false);
  });

  test('her window goes on as after her own rules: the lines are found on the device, and nothing is deleted', () => {
    const asked = askedOf({ do: 'recall', about: 'הטיח' }, ASKED);
    const shown = aboutAnswer(ROWS, asked.about);
    expect(shown.kind).toBe('memory');
    expect(shown.head).toBe('על "הטיח" אני זוכרת 2 דברים');
    expect(shown.rows.map((r) => r.id)).toEqual(['m4', 'm3']);
    const told = askedOf({ do: 'forget', about: 'המנוף' }, TOLD);
    const found = forgetAnswer(ROWS, told.lost, null);
    expect(found.rows).toEqual([ROWS[0]]);
    expect(found.ask).toBe('m5');   // the question is open on that line; only "מחק" deletes it
    expect(found.head).toBe('זה מה שמצאתי בפנקס שלי.');
    const that = askedOf({ do: 'forget' }, 'תמחקי את מה שרשמת עכשיו');
    expect(forgetAnswer(ROWS, that.lost, 'm4').ask).toBe('m4');   // the line she wrote in this opening of her window
    expect(forgetAnswer(ROWS, that.lost, null).head).toBe('מה לשכוח?');
  });
});
