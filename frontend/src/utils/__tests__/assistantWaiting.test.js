// "מה מחכה לי?" (#683): which sentences ask it, what her answer is made of, and that everything around it stays as it was.
import { isWaiting, isWaitingReading, waitingAnswer, WAITING } from '../assistantWaiting';
import { answer, TEXT } from '../assistantGo';
import { isHelp } from '../assistantHelp';
import { worthAsking, worthReading } from '../assistantModel';
import { draftOf } from '../assistantDraft';
import { tidy } from '../assistantBrief';

const mk = (id, name) => ({ id, name, floors: [{ id: `${id}-f1`, name: 'קומה 1', units: [1, 2, 3].map((k) => ({ id: `${id}-u${k}`, unit_no: String(k) })) }] });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')] };
const on = (search) => ({ pathname: '/projects/P/tasks', search: search ? `?${search}` : '' });
const ask = (text, here, learned) => answer(text, S, 'P', learned || [], here);

const ASKED = ['מה מחכה לי?', 'מה מחכה לי', 'מה ממתין לי', 'מה עוד מחכה לי היום', 'ויולה, מה מחכה לי היום?', 'אז מה מחכה לי עכשיו בפרויקט', 'תגידי לי מה מחכה לי', 'מה מחכה לי בבקשה',
  'איזה דברים?', 'מה הדברים שמחכים לי', 'אילו דברים ממתינים לי היום', 'מה יש לי היום', 'מה יש לי לעשות היום', 'יש לי משהו לעשות', 'מה חדש', 'מה חדש אצלי', 'יש משהו חדש?', 'יש חדש',
  'מה דחוף', 'מה הכי דחוף עכשיו', 'מה בוער', 'מה על הפרק', 'מה המצב', 'מה המצב בפרויקט', 'מה העדכונים', 'מה צריך לטפל', 'במה אני צריך לטפל היום', 'מה דורש טיפול', 'מה דורש התייחסות שלי',
  'על מה אני צריך לעבור היום', 'על מה כדאי לי לעבור', 'מה נשאר לי', 'מה נשאר לי לעשות היום'];
// near it, and not it: a list, a page, small talk, a question she cannot answer yet, her help
const NOT = ['מה מחכה לאישור', 'מה מחכה לאישור שלי', 'מה מחכה לי בבניין 1', 'מה מחכה לי אצל החשמלאי', 'מה באיחור', 'מה פתוח', 'מה פתוח אצלי', 'רק הפתוחים', 'מה קרה היום', 'מה שלומך',
  'מה שלום הפרויקט', 'כמה ליקויים פתוחים יש', 'מה את יודעת לעשות?', 'עזרה', 'מה יש', 'מה חדש בבניין 2', 'מה דחוף בדירה 3', 'תקציר', 'סיכום', 'תני לי תקציר', 'תמונת מצב', 'עדכונים', 'מה המצב של דירה 2',
  'מה נשאר פתוח', 'מה נשאר לחשמלאי', 'דברים', 'מחכה לי', 'בבניין 2 מה מחכה לי', 'הליקויים של החשמלאי ומה דחוף', 'לא ברור מה מחכה לי', '', '   ', null, undefined, 5];

describe('which sentences ask what waits for the user', () => {
  test('the plain ways to ask it — with her name, a greeting, a question mark, "today" and "here"', () => {
    for (const text of ASKED) expect([text, isWaiting(text)]).toEqual([text, true]);
  });
  test('a sentence that asks for a list, a page, her help or anything else is not it', () => {
    for (const text of NOT) expect([text, isWaiting(text)]).toEqual([text, false]);
  });
  test('a word this site taught her is the site\'s own, and the sentence stays with what she was taught', () => {
    const taught = [{ phrase: 'המצב', kind: 'page', key: 'dashboard' }];
    expect([isWaiting('מה המצב'), isWaiting('מה המצב', taught), isWaiting('מה המצב בפרויקט', taught), isWaiting('מה מחכה לי', taught)]).toEqual([true, false, false, true]);
    expect(isWaiting('מה חדש', [{ phrase: 'חד' }, { phrase: '' }, {}, null, 'חדש', { phrase: 5 }])).toBe(true);   // a part of a word is not that word, and a broken lesson is no lesson
    expect(isWaiting('מה חדש', 'חדש')).toBe(true);
  });
});

describe('her answer to the sentence', () => {
  test('her rules answer it by themselves, on every page — and the model is not asked about it', () => {
    for (const text of ASKED) for (const here of [undefined, on(''), on('overdue=true&building=b2')]) expect([text, ask(text, here)]).toEqual([text, { kind: 'waiting' }]);
    const a = ask('מה מחכה לי?');
    expect([worthAsking(a), worthReading(a), draftOf(a, 'P', S, 'מה מחכה לי?'), isHelp('מה מחכה לי?')]).toEqual([false, false, null, false]);
    expect(answer('מה מחכה לי?', null, 'P')).toEqual({ kind: 'waiting' });   // also when the buildings of the project were not loaded
  });
  test('what was not it is answered as it always was', () => {
    expect(ask('מה באיחור')).toMatchObject({ kind: 'go', url: '/projects/P/tasks?overdue=true' });
    expect(ask('רק הפתוחים', on('bucket=plumbing'))).toMatchObject({ kind: 'go', url: '/projects/P/tasks?statusChip=open&bucket=plumbing' });
    for (const text of ['מה מחכה לאישור', 'מה מחכה לי בבניין 1', 'מה קרה היום', 'מה שלומך', 'מה פתוח אצלי']) expect([text, ask(text)]).toEqual([text, { kind: 'say', text: TEXT.cannot }]);
    for (const [text, said] of [['תני לי תקציר', 'תקציר'], ['תמונת מצב', 'תמונת מצב'], ['עדכונים', 'עדכונים']]) expect([text, ask(text)]).toMatchObject([text, { kind: 'ask', said }]);   // she asks what the word is, and may be taught it
    expect(ask('מה את יודעת לעשות?').kind).toBe('help');
    expect(ask('מה המצב', undefined, [{ phrase: 'המצב', kind: 'page', key: 'dashboard' }]).kind).not.toBe('waiting');
  });
});

describe('the model read the sentence as that question', () => {
  test('"do":"brief" alone, and nothing else', () => {
    expect(isWaitingReading({ do: 'brief' })).toBe(true);
    for (const r of [null, undefined, 'brief', ['brief'], {}, { do: 'list' }, { do: 'page', page: 'safety' }, { do: 'Brief' }, { do: 'brief', status: 'open' }, { do: 'brief', late: true },
      { do: 'brief', page: null }, { do: ['brief'] }, { brief: true }]) expect([r, isWaitingReading(r)]).toEqual([r, false]);
  });
});

describe('what she answers with', () => {
  const LINES = { lines: [
    { key: 'approval', n: 2, text: 'ליקויים מחכים לאישור שלך', say: '2 ליקויים מחכים לאישור שלך', path: '/tasks?statusChip=pending_manager_approval', where: 'רשימת הליקויים: ממתינים לאישור מנהל' },
    { key: 'late', n: 1, text: 'ליקוי באיחור', say: 'ליקוי אחד באיחור', path: '/tasks?overdue=true', where: 'רשימת הליקויים: באיחור' },
  ] };
  test('the lines that were read now: the head says how many, and every line keeps the page it opens', () => {
    const rows = tidy(LINES, 'P');
    expect(waitingAnswer(rows)).toEqual({ kind: 'brief', head: 'יש לך 2 דברים', text: 'לחיצה על שורה פותחת אותה.', rows });
    expect(waitingAnswer(rows).rows.map((r) => [r.n, r.text, r.url])).toEqual([[2, 'ליקויים מחכים לאישור שלך', '/projects/P/tasks?statusChip=pending_manager_approval'], [1, 'ליקוי באיחור', '/projects/P/tasks?overdue=true']]);
    expect(waitingAnswer(rows.slice(0, 1))).toMatchObject({ kind: 'brief', head: 'יש לך דבר אחד' });
  });
  test('nothing waits, and "it could not be checked", are said in words — never an empty box', () => {
    expect(waitingAnswer([])).toEqual({ kind: 'say', head: 'כרגע שום דבר לא מחכה לך.', text: 'כשמשהו יחכה לך בפרויקט הזה, אגיד לך כשתפתח אותי.' });
    expect(waitingAnswer(tidy({ lines: [] }, 'P'))).toEqual({ kind: 'say', head: WAITING.none, text: WAITING.later });
    for (const none of [null, undefined, 'x', {}, 3]) expect(waitingAnswer(none)).toEqual({ kind: 'say', head: 'לא הצלחתי לבדוק עכשיו.', text: 'בדוק את החיבור ונסה שוב.' });
    expect(Object.keys(WAITING).sort()).toEqual(['again', 'failed', 'how', 'later', 'none']);
  });
});
