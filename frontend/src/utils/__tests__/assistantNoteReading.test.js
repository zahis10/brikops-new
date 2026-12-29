// Viola's memory, step 2: the AI model read a sentence as a note — what her window takes of that reading (the line she writes by herself), what it
// does not take, and that such a sentence was sent to the model before this step too.
import { noteOf } from '../assistantNoteReading';
import { MAX_LEN, keptAnswer } from '../assistantMemory';
import { answer } from '../assistantGo';
import { worthReading } from '../assistantModel';
import { isWaitingReading } from '../assistantWaiting';
import { tidyReading } from '../assistantReading';

const mk = (id, name) => ({ id, name, floors: [{ id: `${id}-f1`, name: 'קומה 1', units: [1, 2, 3].map((k) => ({ id: `${id}-u${k}`, unit_no: String(k) })) }] });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')] };
const SAID = 'ויולה, שתדעי שאנחנו מתחילים טיח בשבוע הבא בבניין 2';
const PART = 'אנחנו מתחילים טיח בשבוע הבא';
const note = (keep, more) => ({ do: 'note', keep, ...(more || {}) });
const MARK = String.fromCharCode(0x200f), BREAK = String.fromCharCode(10);

describe('her memory, step 2 — what she writes by herself', () => {
  test('a note of the model is a part of the sentence itself, and that part is the line she writes', () => {
    expect(noteOf(note(PART), SAID)).toEqual({ text: PART });
    expect(noteOf(note(SAID), SAID)).toEqual({ text: SAID });                                      // the whole sentence
    expect(noteOf(note('בבניין 2'), SAID)).toEqual({ text: 'בבניין 2' });
    expect(noteOf(note(`  אנחנו  מתחילים${BREAK}טיח `), SAID)).toEqual({ text: 'אנחנו מתחילים טיח' });   // spaces and a line break are not part of a line
    // the sentence is compared as the server reads it: a direction mark of the keyboard and angle brackets are spaces to it
    expect(noteOf(note(PART), `  ${SAID.replace('טיח', `טיח${MARK}`)} `)).toEqual({ text: PART });
    expect(noteOf(note('מתחילים b טיח /b מחר'), 'אנחנו מתחילים <b>טיח</b> מחר')).toEqual({ text: 'מתחילים b טיח /b מחר' });
    expect(noteOf(note('ש'.repeat(MAX_LEN)), 'ש'.repeat(MAX_LEN))).toEqual({ text: 'ש'.repeat(MAX_LEN) });
  });
  test('anything else is not a note: she writes nothing', () => {
    for (const reading of [null, undefined, 'x', 7, [], [note(PART)], {}, { do: 'note' }, { do: 'note', text: PART }, { keep: PART, other: 1 }, { do: 'none' }, { do: 'brief' },
      { do: 'list', keep: PART }, { do: 'page', keep: PART }, { do: 'defect', keep: PART }, { do: 'Note', keep: PART }, { do: 'notes', keep: PART },
      note(PART, { status: 'open' }), note(PART, { who: null }), note(PART, { page: 'safety' }), note(PART, { extra: '' }),
      note(''), note('   '), note(null), note(7), note(2), note(true), note([PART]), note({ text: PART }),   // a number is not a part of the sentence, even when its digit is in it
      note('אנחנו מתחילים ריצוף'), note('טיח אנחנו מתחילים'), note('We start plastering next week')]) expect([reading, noteOf(reading, SAID)]).toEqual([reading, null]);
    expect(noteOf(note(PART), '')).toBeNull();
    expect(noteOf(note(PART), null)).toBeNull();
    expect(noteOf(note('ש'.repeat(MAX_LEN + 1)), 'ש'.repeat(MAX_LEN + 1))).toBeNull();           // longer than a line of her notebook
  });
  test('a password or a long number is never written this way either', () => {
    const secret = 'הסיסמה של האזעקה 4821, ואנחנו מתחילים טיח מחר', number = 'מספר ההזמנה של הטיח 123456789';
    expect(noteOf(note(secret), secret)).toBeNull();
    expect(noteOf(note('הסיסמה של האזעקה 4821'), secret)).toBeNull();
    expect(noteOf(note(number), number)).toBeNull();
    expect(noteOf(note('אנחנו מתחילים טיח מחר'), secret)).toEqual({ text: 'אנחנו מתחילים טיח מחר' });   // only the part that is kept counts
    for (const fine of ['המסירה הראשונה ב-15.03.2027', 'התקציב של הטיח 1,250,000 שקל', 'קוד התקלה במעלית 4455']) expect(noteOf(note(fine), fine)).toEqual({ text: fine });
  });
  test('such a sentence went to the model before this step too — and "תזכרי ש…" still does not', () => {
    for (const said of ['אנחנו מתחילים טיח בשבוע הבא', 'אני מנהל העבודה של בניין 2', 'הפרויקט בשלב גמרים', 'מסירה ראשונה ב-15.3', 'מחר מגיע פיקוח', SAID]) {
      expect([said, worthReading(answer(said, S, 'P', [], null))]).toEqual([said, true]);
    }
    const told = answer(`תזכרי ש${PART}`, S, 'P', [], null);
    expect([told.kind, told.note, worthReading(told)]).toEqual(['remember', { text: PART }, false]);
  });
  test('her answer is the one of "תזכרי ש…", and the other readers of her window leave a note alone', () => {
    const lines = [{ id: 'mem-0000-0001', text: PART, at: '2026-12-28T10:00:00+00:00', project_id: 'P' }];
    expect(keptAnswer(noteOf(note(PART), SAID), { status: 'kept', lines })).toEqual({ kind: 'memory', head: 'רשמתי לעצמי.', text: 'כדי למחוק שורה, לחץ על הפח שלידה.', rows: [{ id: 'mem-0000-0001', text: PART, at: Date.UTC(2026, 11, 28, 10) }] });
    expect(keptAnswer(noteOf(note(PART), SAID), { status: 'same', lines }).head).toBe('את זה אני כבר זוכרת.');
    expect(keptAnswer(noteOf(note(PART), SAID), null)).toEqual({ kind: 'say', head: 'לא הצלחתי לרשום עכשיו.', text: 'בדוק את החיבור ונסה שוב.' });
    expect(isWaitingReading(note(PART))).toBe(false);
    expect(tidyReading(note(PART), SAID, null)).toBeNull();
  });
});
