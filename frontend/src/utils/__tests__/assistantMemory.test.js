// Viola's notebook of the user (her memory, step 1): which sentences tell her to remember and what the line is, which ask what she remembers,
// what she never writes, what she keeps of the server's answer and what she says — and that every sentence near these is answered as it always was.
import { MAX_LINES, MAX_LEN, MEMORY, toRemember, isRecall, isSecret, tidyMemory, recallAnswer, keptAnswer } from '../assistantMemory';
import { answer, MAX_TEXT } from '../assistantGo';
import { isHelp } from '../assistantHelp';
import { isWaiting } from '../assistantWaiting';

const mk = (id, name) => ({ id, name, floors: [{ id: `${id}-f1`, name: 'קומה 1', units: [1, 2, 3].map((k) => ({ id: `${id}-u${k}`, unit_no: String(k) })) }] });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')] };
const on = (search) => ({ pathname: '/projects/P/tasks', search: search ? `?${search}` : '' });
const ask = (text, here, learned) => answer(text, S, 'P', learned || [], here);
const line = (id, text) => ({ id, text, at: '2026-12-28T06:00:00+00:00', project_id: 'P' });
const AT = Date.UTC(2026, 11, 28, 6);   // the moment of `line`, as tidyMemory reads it
const LINES = [line('mem-0000-0003', 'הקבלן של האלומיניום מאחר תמיד'), line('mem-0000-0002', 'אין חניה באתר'), line('mem-0000-0001', 'הפרויקט בשלב גמרים')];

// the sentence -> the line she keeps: the user's own words, without the word that tells her to remember
const KEPT = [
  ['תזכרי שהפרויקט בשלב גמרים', 'הפרויקט בשלב גמרים'],
  ['ויולה, תזכרי שהמפתח של המחסן אצל יוסי', 'המפתח של המחסן אצל יוסי'],
  ['היי ויולה, זכרי שאין חניה באתר בבקשה', 'אין חניה באתר'],
  ['תזכרי שאני בחופש עד יום חמישי', 'אני בחופש עד יום חמישי'],
  ['תזכרי שיש לי פגישה ביום שני', 'יש לי פגישה ביום שני'],
  ['תזכור שהבטיחות חשובה לי', 'הבטיחות חשובה לי'],                                  // said to her in the masculine, by habit
  ['תרשמי לך שהקבלן של האלומיניום מאחר תמיד', 'הקבלן של האלומיניום מאחר תמיד'],
  ['תרשמי לעצמך: בבניין 2 עובדים על השלד', 'בבניין 2 עובדים על השלד'],
  ['תשמרי בפנקס שהדירה לדוגמה היא דירה 4', 'הדירה לדוגמה היא דירה 4'],
  ['תכתבי בפנקס שלך, המנוף יוצא בסוף החודש', 'המנוף יוצא בסוף החודש'],
  ['תזכרי: שלום הוא החשמלאי', 'שלום הוא החשמלאי'],                                  // "ש" that is the first letter of a word stays
  ['תזכרי שרברב מגיע מחר', 'שרברב מגיע מחר'],
  ['תרשמי לך: שהמנוף יוצא בסוף החודש', 'המנוף יוצא בסוף החודש'],                    // after a colon too, the "ש" that only opens the line goes
  ['תזכרי שיש קררה הוזמן', 'שיש קררה הוזמן'],
  ['תזכרי שלד בניין 2 נגמר', 'שלד בניין 2 נגמר'],
  ['תזכרי שהתקציב 1,200,000 והמסירה ב-05/01/2027', 'התקציב 1,200,000 והמסירה ב-05/01/2027'],   // a sum and a date are not a long number
  ['  תזכרי   שהפרויקט   בשלב גמרים  ', 'הפרויקט בשלב גמרים'],
];
// near it, and not it: a new defect, a reminder for a day (its own step), pages, lists, her help, what waits
const NOT_KEEP = ['תרשמי ליקוי בדירה 2 בניין 1, נזילה בכיור', 'תכתבי ליקוי בבניין 1 דירה 3 סדק בקיר', 'רשמי ליקוי חדש', 'תזכירי לי מחר על הליקוי הזה', 'תזכירי לי ביום ראשון לבדוק את הטיח',
  'אל תזכרי את זה', 'אני רוצה שתזכרי משהו', 'מה את זוכרת', 'מה מחכה לי', 'קחי אותי לדף הבטיחות', 'הליקויים הפתוחים של החשמלאי', 'מה את יודעת לעשות?', 'זיכרון', 'תרשמי', 'תכתבי משהו', '', '   ', null, undefined];
const ASKED = ['מה את זוכרת?', 'מה את זוכרת', 'מה את זוכרת עליי', 'מה אתה זוכר', 'ויולה, מה רשמת לעצמך?', 'מה רשמת', 'מה כתבת בפנקס', 'מה את יודעת עליי?', 'מה יש בפנקס שלך', 'מה בזיכרון שלך',
  'תראי לי את הפנקס', 'תציגי לי את הפנקס שלך', 'הפנקס שלך', 'הזיכרון', 'מה ביקשתי שתזכרי', 'מה אמרתי לך לזכור', 'אז מה את זוכרת בבקשה'];
const NOT_ASKED = ['מה את יודעת לעשות?', 'מה את יודעת', 'עזרה', 'מה מחכה לי', 'מה את זוכרת מהליקויים של בניין 2', 'מה רשמת על החשמלאי', 'פנקס', 'יומן העבודה', 'הליקויים של בניין 1',
  'מה זכור לך מהפגישה', 'תזכרי שהפרויקט בשלב גמרים', '', '   ', null, undefined];

describe('Viola\'s notebook of the user (her memory, step 1)', () => {
  test('told to remember: the line is his own words, and "ש" is taken off only where it cannot be the first letter of a word', () => {
    for (const [said, text] of KEPT) expect([said, toRemember(said)]).toEqual([said, { text }]);
    for (const [said, text] of KEPT) expect([said, ask(said)]).toEqual([said, { kind: 'remember', note: { text } }]);
    for (const [said, text] of KEPT) expect([said, ask(said, on('bucket=electrical'))]).toEqual([said, { kind: 'remember', note: { text } }]);   // on the list that is open too
    expect(answer('תזכרי שהפרויקט בשלב גמרים', null, 'P')).toEqual({ kind: 'remember', note: { text: 'הפרויקט בשלב גמרים' } });               // the buildings did not come: it does not matter
  });
  test('what is not a line of her notebook is answered as it always was', () => {
    for (const said of NOT_KEEP) expect([said, toRemember(said)]).toEqual([said, null]);
    for (const said of NOT_KEEP.concat(NOT_ASKED).filter((s) => typeof s === 'string' && !KEPT.some(([k]) => k === s) && !ASKED.includes(s))) expect([said, ['remember', 'recall'].includes(ask(said).kind)]).toEqual([said, false]);
    expect(ask('תרשמי ליקוי בדירה 2 בניין 1, נזילה בכיור').kind).toBe('later');   // a new defect stays a new defect
    expect(isHelp('מה את יודעת לעשות?')).toBe(true);
    expect(ask('מה את יודעת לעשות?').kind).toBe('help');
    expect([isWaiting('מה מחכה לי?'), ask('מה מחכה לי?')]).toEqual([true, { kind: 'waiting' }]);
  });
  test('nothing was said to remember: she asks what', () => {
    for (const said of ['תזכרי', 'תזכרי.', 'זכרי', 'תזכרי את זה', 'תזכרי זאת', 'תזכרי את הכל', 'תרשמי לך', 'ויולה, תרשמי לעצמך בבקשה']) expect([said, toRemember(said)]).toEqual([said, { refused: 'what' }]);
    expect(ask('תזכרי את זה')).toEqual({ kind: 'remember', note: { refused: 'what' } });
    expect(keptAnswer({ refused: 'what' }, null)).toEqual({ kind: 'say', head: 'מה לרשום?', text: 'אמור לי "תזכרי ש…", ואני ארשום.' });
  });
  test('a password and a long number are never written — a sum, a date and an apartment are', () => {
    for (const said of ['תזכרי שהסיסמה למחסן היא 1234', 'תזכרי שהסיסמא של הוויי פיי brik2026', 'תזכרי שה-password הוא abc', 'תזכרי שהטלפון של יוסי 050-1234567', 'תזכרי שהמשרד ב-03 123 4567',
      'תזכרי שתעודת הזהות שלי 123456782', 'תרשמי לך שהכרטיס 4580 1234 5678 9012']) expect([said, toRemember(said)]).toEqual([said, { refused: 'secret' }]);
    for (const text of ['050-1234567', '0501234567', '03-1234567', '123456782', '4580-1234-5678-9012', 'הסיסמה', 'סיסמאות', 'ססמה', 'Password']) expect([text, isSecret(text)]).toEqual([text, true]);
    for (const text of ['1,200,000', '05/01/2027', '05-01-2027', '5.1.27', '12345678', 'דירה 12 בניין 3 קומה 4', 'בשעה 10:30 ביום 12', 'קוד תקלה 4455', '']) expect([text, isSecret(text)]).toEqual([text, false]);
    expect(keptAnswer({ refused: 'secret' }, null)).toEqual({ kind: 'say', head: 'את זה אני לא רושמת.', text: 'סיסמאות ומספרים ארוכים, כמו טלפון או תעודת זהות, לא נשמרים בפנקס שלי.' });
    expect(keptAnswer({ text: 'x' }, { status: 'refused', lines: LINES })).toEqual(keptAnswer({ refused: 'secret' }, null));   // the server refused what the app let through: the same answer
  });
  test('asked what she remembers — whole sentences only, before her help, and not with a word the site taught her', () => {
    for (const said of ASKED) expect([said, isRecall(said), ask(said), ask(said, on('overdue=true'))]).toEqual([said, true, { kind: 'recall' }, { kind: 'recall' }]);
    for (const said of NOT_ASKED) expect([said, isRecall(said)]).toEqual([said, false]);
    expect(isHelp('מה את יודעת עליי?')).toBe(true);                    // her help would have taken it …
    expect(ask('מה את יודעת עליי?')).toEqual({ kind: 'recall' });      // … so her notebook is asked first
    const learned = [{ phrase: 'הפנקס', kind: 'page', value: 'diary' }];   // this site calls the work diary "הפנקס"
    expect([isRecall('הפנקס', learned), isRecall('תציגי לי את הפנקס', learned), isRecall('מה את זוכרת', learned)]).toEqual([false, false, true]);
    expect(ask('הפנקס', undefined, learned).kind).toBe('go');
  });
  test('the lines of the server that are whole are kept as they came; a line that is not whole is dropped', () => {
    expect(tidyMemory({ lines: LINES })).toEqual([{ id: 'mem-0000-0003', text: 'הקבלן של האלומיניום מאחר תמיד', at: AT }, { id: 'mem-0000-0002', text: 'אין חניה באתר', at: AT }, { id: 'mem-0000-0001', text: 'הפרויקט בשלב גמרים', at: AT }]);
    expect(tidyMemory({ status: 'kept', lines: [] })).toEqual([]);
    for (const none of [null, undefined, 'x', 5, [], {}, { lines: 'x' }, { lines: null }]) expect(tidyMemory(none)).toBeNull();   // not an answer at all
    const broken = [null, 'x', {}, { id: 'mem-0000-0009' }, line('short', 'מזהה קצר מדי'), line('mem 0000 0009', 'רווח במזהה'), line('<img src=x>', 'מזהה שאינו מזהה'), line(12345678, 'מזהה שאינו טקסט'),
      line('mem-0000-0010', ''), line('mem-0000-0011', '   '), line('mem-0000-0012', 5), line('mem-0000-0013', 'א'.repeat(MAX_LEN + 1)), line('mem-0000-0014', `שורה${String.fromCharCode(10)}שבורה`), line('mem-0000-0001', 'אותו מזהה פעם שנייה')];
    expect(tidyMemory({ lines: [LINES[2], ...broken, LINES[1]] })).toEqual([{ id: 'mem-0000-0001', text: 'הפרויקט בשלב גמרים', at: AT }, { id: 'mem-0000-0002', text: 'אין חניה באתר', at: AT }]);
    expect(tidyMemory({ lines: [line('mem-0000-0020', '  רווחים מסביב  '), line('mem-0000-0021', 'א'.repeat(MAX_LEN))] })).toEqual([{ id: 'mem-0000-0020', text: 'רווחים מסביב', at: AT }, { id: 'mem-0000-0021', text: 'א'.repeat(MAX_LEN), at: AT }]);
    const many = Array.from({ length: MAX_LINES + 25 }, (_, i) => line(`mem-1000-${String(i).padStart(4, '0')}`, `שורה ${i}`));
    expect(tidyMemory({ lines: many })).toHaveLength(MAX_LINES);       // she never shows more than the most
    expect([MAX_LINES, MAX_LEN, MAX_LEN === MAX_TEXT]).toEqual([200, 300, true]);   // a line is as long as a sentence to her can be
  });
  test('her answer to "מה את זוכרת?": her lines, that her notebook is empty, or that it could not be read', () => {
    const rows = tidyMemory({ lines: LINES });
    expect(recallAnswer(rows)).toEqual({ kind: 'memory', head: 'אני זוכרת 3 דברים', text: 'כדי למחוק שורה, לחץ על הפח שלידה.', rows });
    expect(recallAnswer(rows.slice(0, 2)).head).toBe('אני זוכרת 2 דברים');
    expect(recallAnswer(rows.slice(0, 1)).head).toBe('אני זוכרת דבר אחד');
    expect(recallAnswer([])).toEqual({ kind: 'say', head: 'הפנקס שלי ריק.', text: 'אמור לי "תזכרי ש…", ואני ארשום.' });
    for (const none of [null, undefined, 'x', {}]) expect(recallAnswer(none)).toEqual({ kind: 'say', head: 'לא הצלחתי לקרוא את הפנקס עכשיו.', text: 'בדוק את החיבור ונסה שוב.' });
  });
  test('her answer to "תזכרי ש…": she wrote it, she has it already, her notebook is full — or she could not', () => {
    const note = { text: 'הקבלן של האלומיניום מאחר תמיד' }, rows = tidyMemory({ lines: LINES });
    expect(keptAnswer(note, { status: 'kept', lines: LINES })).toEqual({ kind: 'memory', head: 'רשמתי לעצמי.', text: 'כדי למחוק שורה, לחץ על הפח שלידה.', rows });
    expect(keptAnswer(note, { status: 'same', lines: LINES })).toEqual({ kind: 'memory', head: 'את זה אני כבר זוכרת.', text: 'כדי למחוק שורה, לחץ על הפח שלידה.', rows });
    expect(keptAnswer(note, { status: 'full', lines: LINES })).toEqual({ kind: 'memory', head: 'הפנקס שלי מלא.', text: 'יש בו 200 שורות. מחק שורה כדי שאוכל לרשום עוד.', rows });
    const failed = { kind: 'say', head: 'לא הצלחתי לרשום עכשיו.', text: 'בדוק את החיבור ונסה שוב.' };
    for (const got of [null, undefined, 'x', {}, { status: 'kept' }, { status: 'kept', lines: [] }, { status: 'kept', lines: 'x' }, { status: 'done', lines: LINES }, { lines: LINES }]) expect([got, keptAnswer(note, got)]).toEqual([got, failed]);
    expect(MEMORY.fullHow).toContain(String(MAX_LINES));
  });
});
