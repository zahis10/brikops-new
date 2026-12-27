import { MAX_LINES, FIRST_SHOWN, tidy, shownOf, moreOf, headOf, helloOf, lineOf } from '../assistantBrief';

// the three lines the server says today, as it sends them (contractor_ops/assistant_brief.py)
const LINES = [
  { key: 'approval', n: 4, text: 'ליקויים מחכים לאישור שלך', say: '4 ליקויים מחכים לאישור שלך', path: '/tasks?statusChip=pending_manager_approval', where: 'רשימת הליקויים: ממתינים לאישור מנהל' },
  { key: 'late', n: 2, text: 'ליקויים באיחור', say: '2 ליקויים באיחור', path: '/tasks?overdue=true', where: 'רשימת הליקויים: באיחור' },
  { key: 'safety', n: 1, text: 'ליקוי שסומן "בטיחות" עוד פתוח', say: 'ליקוי אחד שסומן "בטיחות" עוד פתוח', path: '/safety?tab=documents', where: 'הליקויים שבדף הבטיחות' },
];
const line = (more) => ({ ...LINES[0], ...more });
const keys = (rows) => rows.map((r) => r.key);

describe('Viola\'s opening brief (#679)', () => {
  test('the lines of the server are kept as they came, each with its page inside the project', () => {
    const rows = tidy({ lines: LINES }, 'P1');
    expect(keys(rows)).toEqual(['approval', 'late', 'safety']);
    expect(rows.map((r) => r.n)).toEqual([4, 2, 1]);
    expect(rows.map((r) => r.text)).toEqual(LINES.map((l) => l.text));
    expect(rows.map((r) => r.say)).toEqual(LINES.map((l) => l.say));
    expect(rows.map((r) => r.where)).toEqual(LINES.map((l) => l.where));
    expect(rows.map((r) => r.url)).toEqual(['/projects/P1/tasks?statusChip=pending_manager_approval', '/projects/P1/tasks?overdue=true', '/projects/P1/safety?tab=documents']);
    expect(Object.keys(rows[0])).toEqual(['key', 'n', 'text', 'say', 'url', 'where']);
    expect(tidy({ lines: LINES }, 'P7')[2].url).toBe('/projects/P7/safety?tab=documents');
  });
  test('the list is open: a kind the app has never heard of is shown like any other', () => {
    const rows = tidy({ lines: [...LINES, { key: 'qc_waiting', n: 3, text: 'שלבי בקרת ביצוע מחכים לאישור', say: '3 שלבי בקרת ביצוע מחכים לאישור', path: '/qc', where: 'בקרת הביצוע' }] }, 'P1');
    expect(keys(rows)).toEqual(['approval', 'late', 'safety', 'qc_waiting']);
    expect(rows[3]).toEqual({ key: 'qc_waiting', n: 3, text: 'שלבי בקרת ביצוע מחכים לאישור', say: '3 שלבי בקרת ביצוע מחכים לאישור', url: '/projects/P1/qc', where: 'בקרת הביצוע' });
  });
  test('a line may have no number (a reminder), and no words of its own to read aloud', () => {
    const rows = tidy({ lines: [{ key: 'reminder_1', text: 'ביקשת שאזכיר: ליקוי 22', path: '/tasks', where: 'רשימת הליקויים' }, line({ key: 'b', n: null }), line({ key: 'c', say: '' })] }, 'P1');
    expect(rows.map((r) => r.n)).toEqual([null, null, 4]);
    expect(rows[0].say).toBe('ביקשת שאזכיר: ליקוי 22');
    expect(rows[2].say).toBe(LINES[0].text);
  });
  test('no answer, or an answer with no lines: nothing', () => {
    [null, undefined, 'x', 7, [], {}, { lines: null }, { lines: 'x' }, { lines: {} }, { lines: [] }].forEach((none) => expect(tidy(none, 'P1')).toEqual([]));
  });
  test('a line that is not whole is dropped, and the rest are kept', () => {
    const bad = [null, 'x', 7, [], {},
      line({ key: undefined }), line({ key: '' }), line({ key: 'Approval' }), line({ key: 'a b' }), line({ key: '1a' }), line({ key: 'a'.repeat(41) }), line({ key: 5 }),
      line({ text: '' }), line({ text: '   ' }), line({ text: 5 }), line({ text: 'x'.repeat(121) }), line({ text: 'שורה\nשנייה' }),
      line({ where: '' }), line({ where: null }), line({ where: 'x'.repeat(121) }),
      line({ n: 0 }), line({ n: -1 }), line({ n: 1.5 }), line({ n: '4' }), line({ n: NaN }), line({ n: true })];
    bad.forEach((l) => expect(tidy({ lines: [l] }, 'P1')).toEqual([]));
    expect(keys(tidy({ lines: [bad[5], LINES[1], bad[12], LINES[2]] }, 'P1'))).toEqual(['late', 'safety']);
  });
  test('a line can only open a plain page inside this project', () => {
    const ok = ['/tasks', '/safety?tab=documents', '/tasks?statusChip=pending_manager_approval&overdue=true', '/qc/floors', '/handover-list', '/a/b/c/d/e/f', '/tasks?q=%D7%98%D7%99%D7%97'];
    ok.forEach((path) => expect(tidy({ lines: [line({ path })] }, 'P1')[0].url).toBe('/projects/P1' + path));
    const bad = ['', '/', '?tab=documents', '?', 'tasks', '//evil.example', '/tasks//x', '/../admin', '/tasks/..', '/tasks/../../admin', 'https://evil.example/x', 'javascript:alert(1)', '/tasks#x', '/tasks?', '/tasks?a=b#c',
      '/Tasks', '/tasks x', '/tasks?q=a b', '/tasks?next=/admin', '/tasks?u=http://x', '/tasks\\x', '/a/b/c/d/e/f/g', '/' + 'a'.repeat(41), '/tasks?' + 'a'.repeat(201), null, undefined, 5, {}];
    bad.forEach((path) => expect(tidy({ lines: [line({ path })] }, 'P1')).toEqual([]));
  });
  test('a name that came twice is said once, and she never says more than the most', () => {
    expect(keys(tidy({ lines: [LINES[0], line({ text: 'שוב' }), LINES[1]] }, 'P1'))).toEqual(['approval', 'late']);
    expect(tidy({ lines: [LINES[0], line({ text: 'שוב' })] }, 'P1')[0].text).toBe(LINES[0].text);
    const many = Array.from({ length: 30 }, (_, i) => line({ key: `k${i}` }));
    expect(MAX_LINES).toBe(12);
    expect(keys(tidy({ lines: many }, 'P1'))).toEqual(many.slice(0, 12).map((l) => l.key));
  });
  test('her window opens with the first few; "הצג את כל" opens the rest', () => {
    const rows = tidy({ lines: Array.from({ length: 6 }, (_, i) => line({ key: `k${i}` })) }, 'P1');
    expect(FIRST_SHOWN).toBe(4);
    expect(keys(shownOf(rows, false))).toEqual(['k0', 'k1', 'k2', 'k3']);
    expect(shownOf(rows, true)).toBe(rows);
    expect(moreOf(rows, false)).toBe('הצג את כל 6');
    expect(moreOf(rows, true)).toBe('הצג פחות');
    [0, 1, 3, 4].forEach((n) => { const few = rows.slice(0, n); expect(shownOf(few, false)).toEqual(few); expect(moreOf(few, false)).toBeNull(); expect(moreOf(few, true)).toBeNull(); });
    expect(moreOf(rows.slice(0, 5), false)).toBe('הצג את כל 5');
  });
  test('her words: the head of the brief, and the last line of her greeting', () => {
    const rows = tidy({ lines: LINES }, 'P1');
    expect(headOf(rows)).toBe('יש לך 3 דברים');
    expect(headOf(rows.slice(0, 2))).toBe('יש לך 2 דברים');
    expect(headOf(rows.slice(0, 1))).toBe('יש לך דבר אחד');
    expect(helloOf(rows)).toBe('3 דברים מחכים לך.');
    expect(helloOf(rows.slice(0, 2))).toBe('2 דברים מחכים לך.');
    expect(helloOf(rows.slice(0, 1))).toBe('דבר אחד מחכה לך.');
    [[], null, undefined, 'x'].forEach((none) => expect(helloOf(none)).toBeNull());
  });
  test('the one line her window opens with (#684): the words of her greeting, without the full stop — and no line when nothing waits', () => {
    const rows = tidy({ lines: LINES }, 'P1');
    expect(lineOf(rows)).toBe('3 דברים מחכים לך');
    expect(lineOf(rows.slice(0, 2))).toBe('2 דברים מחכים לך');
    expect(lineOf(rows.slice(0, 1))).toBe('דבר אחד מחכה לך');
    for (const n of [1, 2, 3]) expect(`${lineOf(rows.slice(0, n))}.`).toBe(helloOf(rows.slice(0, n)));   // her button and her line never say two different numbers
    [[], null, undefined, 'x'].forEach((none) => expect(lineOf(none)).toBeNull());
  });
});
