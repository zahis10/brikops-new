// Where Viola did not do well — the oversight, step 1 (utils/assistantMiss.js): what counts as a miss, what leaves the device (of a regular user:
// the kind alone, never a sentence), and what the admin card reads of the server's answer.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantMiss.test.js
import { KINDS, WHYS, MISS_WORDS, whyOf, wrongMiss, missAfter, forUser, cleanMisses, whenOf } from '../assistantMiss';
import { TEXT } from '../assistantGo';
import { worthAsking } from '../assistantModel';

const SAID = 'מה פתוח באינסטלציה בבניין A';
const PLACE = { kind: 'go', url: '/projects/P/tasks?statusChip=open&company=c-in&building=bA', where: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין A' };
const ASK = { kind: 'ask', said: 'מנוף', kinds: ['page'], buildings: [], guess: null };
const CANNOT = { kind: 'say', text: TEXT.cannot }, UNKNOWN = { kind: 'unknown', text: TEXT.unknown };
const ADMIN = { id: 'a', platform_role: 'super_admin' }, MANAGER = { id: 'u', platform_role: 'none' };
const late = { page: null, reading: null, failed: 'late', waited: 5000 };

describe('why no answer came from the model', () => {
  test('of how the request ended', () => {
    expect(WHYS).toEqual(['late', 'offline', 'refused', 'paused', 'busy', 'error']);
    expect([whyOf(0, 'ECONNABORTED'), whyOf(0, 'ETIMEDOUT'), whyOf(0, 'ERR_NETWORK'), whyOf(0, undefined), whyOf(undefined, undefined)]).toEqual(['late', 'late', 'offline', 'offline', 'offline']);
    expect([whyOf(403), whyOf(404), whyOf(429), whyOf(500), whyOf(502), whyOf(400)]).toEqual(['refused', 'refused', 'busy', 'error', 'error', 'error']);
    expect(whyOf(409)).toBe('off');                       // the model is switched off: that is no miss
    expect(WHYS).not.toContain('off');
  });
});

describe('"לא נכון" was pressed', () => {
  test('the sentence, and what she had opened and by what', () => {
    expect(wrongMiss(`  ${SAID}\n `, { ...PLACE, model: SAID, read: true })).toEqual({ kind: 'wrong', text: SAID, did: `היא פתחה לפי ה-AI: ${PLACE.where}` });
    expect(wrongMiss(SAID, { ...PLACE, fix: SAID }).did).toBe(`היא פתחה לפי תיקון קודם: ${PLACE.where}`);
    expect(wrongMiss(SAID, PLACE).did).toBe(`היא פתחה לפי החוקים שלה: ${PLACE.where}`);
    expect(wrongMiss(SAID, { ...PLACE, used: [{ phrase: 'אינסטלציה' }] }).did).toBe(`היא פתחה לפי מה שלימדו אותה: ${PLACE.where}`);
    expect(wrongMiss(SAID, { kind: 'go', model: SAID }).did).toBe('היא פתחה לפי ה-AI');
    expect(wrongMiss(SAID, { ...PLACE, model: SAID, where: 'ש'.repeat(400) }).did).toHaveLength(200);
    for (const nothing of ['', '   ', null, undefined, 5, {}]) expect(wrongMiss(nothing, PLACE)).toBeNull();
  });
});

describe('the end of a sentence', () => {
  test('nobody understood: "cannot" — whether the model was asked or not', () => {
    for (const shown of [ASK, CANNOT, UNKNOWN]) expect(worthAsking(shown)).toBe(true);
    expect(missAfter(SAID, null, CANNOT)).toEqual({ kind: 'cannot', text: SAID, did: `היא ענתה: "${TEXT.cannot}"` });
    expect(missAfter(SAID, null, UNKNOWN).did).toBe(`היא ענתה: "${TEXT.unknown}"`);
    expect(missAfter(SAID, null, ASK)).toEqual({ kind: 'cannot', text: SAID, did: 'היא לא הבינה, ושאלה לאיזה דף הכוונה' });
    expect(missAfter(SAID, late, ASK)).toEqual({ kind: 'cannot', text: SAID, did: 'ה-AI לא ענה תוך 5 שניות. היא לא הבינה, ושאלה לאיזה דף הכוונה' });
    expect(missAfter(SAID, { failed: 'off' }, CANNOT).did).toBe(`היא ענתה: "${TEXT.cannot}"`);
  });
  test('the model gave no answer and she went on by her own rules: "silent", with why', () => {
    expect(missAfter(SAID, late, PLACE)).toEqual({ kind: 'silent', why: 'late', text: SAID, did: `ה-AI לא ענה תוך 5 שניות. היא פתחה לפי החוקים שלה: ${PLACE.where}` });
    expect(missAfter(SAID, { failed: 'late' }, PLACE).did).toMatch(/^ה-AI לא ענה תוך 8 שניות\. /);      // as long as the service itself waits
    expect(missAfter(SAID, { failed: 'late', waited: 8000 }, { kind: 'draft', draft: {}, sure: true }).did).toBe('ה-AI לא ענה תוך 8 שניות. היא הציגה טיוטה של ליקוי לפי החוקים שלה');
    expect(missAfter(SAID, { failed: 'offline' }, { kind: 'pick', text: 'באיזה בניין?', options: [] }).did).toBe('לא הייתה קליטה, וה-AI לא נשאל. היא שאלה שאלה משלה');
    expect(missAfter(SAID, { failed: 'refused' }, { kind: 'say', text: 'אפשר לסנן לפי תחום אחד בכל פעם.' }).did).toBe('השרת לא נתן לשאול את ה-AI. היא ענתה לפי החוקים שלה');
    expect(missAfter(SAID, { failed: 'paused', waited: 0 }, PLACE).why).toBe('paused');
    expect(missAfter(SAID, { failed: 'busy' }, PLACE).did).toMatch(/^ה-AI לא ענה: יותר מדי שאלות, או שהתקרה החודשית נגמרה\. /);
    expect(missAfter(SAID, { failed: 'error' }, null)).toEqual({ kind: 'silent', why: 'error', text: SAID, did: 'ה-AI לא ענה: שגיאה בשרת. היא ענתה לפי החוקים שלה' });
  });
  test('nothing went wrong: no miss', () => {
    expect(missAfter(SAID, null, PLACE)).toBeNull();                                         // she went, and the model was not asked or it answered
    expect(missAfter(SAID, { page: null, reading: null }, PLACE)).toBeNull();
    expect(missAfter(SAID, { failed: 'off' }, PLACE)).toBeNull();                            // the model is switched off: her own rules are all there is
    expect(missAfter(SAID, { failed: 'something else' }, PLACE)).toBeNull();
    for (const nothing of ['', '  ', null, undefined, 5]) expect(missAfter(nothing, late, CANNOT)).toBeNull();
  });
  test('a sentence is kept as one line of at most 300 characters, and what she did of at most 200', () => {
    const got = missAfter(`  ${'א'.repeat(350)} \n שורה`, late, { ...PLACE, where: 'ש'.repeat(400) });
    expect(got.text).toBe('א'.repeat(300));
    expect(got.did).toHaveLength(200);
  });
});

describe('what leaves the device', () => {
  const silent = missAfter(SAID, late, PLACE), cannot = missAfter(SAID, null, CANNOT), wrong = wrongMiss(SAID, { ...PLACE, model: SAID });
  test('of a super admin: the whole miss', () => {
    expect(forUser(silent, ADMIN)).toBe(silent);
    expect(forUser(wrong, ADMIN)).toBe(wrong);
  });
  test('of everybody else: the kind alone, and why the model gave no answer — never a sentence', () => {
    expect(forUser(silent, MANAGER)).toEqual({ kind: 'silent', why: 'late' });
    expect(forUser(cannot, MANAGER)).toEqual({ kind: 'cannot' });
    expect(forUser(wrong, MANAGER)).toEqual({ kind: 'wrong' });
    expect(forUser({ kind: 'wrong', why: 'late', text: SAID, did: 'x' }, MANAGER)).toEqual({ kind: 'wrong' });
    for (const user of [MANAGER, null, undefined, {}, { platform_role: 'Super_Admin' }]) expect(JSON.stringify(forUser(silent, user))).not.toMatch(/אינסטלציה|text|did/);
  });
  test('what is not a miss is nothing', () => {
    for (const nothing of [null, undefined, {}, { kind: 'other', text: SAID }, 'wrong']) expect(forUser(nothing, ADMIN)).toBeNull();
  });
});

describe('what the admin card reads', () => {
  test('the numbers and the sentences of the answer, as data only', () => {
    const got = cleanMisses({ days: 30, counts: { wrong: 14, silent: 6, cannot: 9, other: 3 }, items: [
      { id: 'm2', at: '2026-12-30T10:37:22.000000+00:00', kind: 'silent', text: `  ${SAID} `, did: 'היא פתחה', more: 'x' },
      { id: 7, at: 'not a moment', kind: 'cannot', text: 'תזמיני לי מנוף' }, { id: 'x', kind: 'other', text: 'סוג אחר' }, { id: 'y', kind: 'wrong', text: '   ' }, null, 'x'] });
    expect(got.days).toBe(30);
    expect(got.counts).toEqual({ wrong: 14, silent: 6, cannot: 9 });
    expect(got.items).toEqual([{ id: 'm2', at: Date.UTC(2026, 11, 30, 10, 37, 22), kind: 'silent', text: SAID, did: 'היא פתחה' }, { id: '7', at: null, kind: 'cannot', text: 'תזמיני לי מנוף', did: '' }]);
  });
  test('a broken answer opens nothing, and broken numbers are zero', () => {
    for (const broken of [null, undefined, 'x', 5, []]) expect(cleanMisses(broken)).toBeNull();
    expect(cleanMisses({})).toEqual({ days: 30, counts: { wrong: 0, silent: 0, cannot: 0 }, items: [] });
    expect(cleanMisses({ days: 0, counts: { wrong: -1, silent: '6', cannot: 2.5 }, items: 'x' })).toEqual({ days: 30, counts: { wrong: 0, silent: 0, cannot: 0 }, items: [] });
    expect(cleanMisses({ items: Array.from({ length: 80 }, (x, i) => ({ id: i, kind: 'wrong', text: `משפט ${i}` })) }).items).toHaveLength(50);
  });
  test('when a miss happened, in a few words', () => {
    const now = new Date(2026, 11, 30, 14, 0, 0), at = (...d) => new Date(...d).getTime();
    expect(whenOf(at(2026, 11, 30, 12, 37), now)).toBe('היום, 12:37');
    expect(whenOf(at(2026, 11, 29, 16, 5), now)).toBe('אתמול, 16:05');
    expect(whenOf(at(2026, 11, 15, 9, 10), now)).toBe('יום שלישי, 15.12, 09:10');
    expect(whenOf(at(2026, 11, 31, 0, 5), now)).toBe('היום, 00:05');                         // a clock that is a little off never names a day that has not come
    for (const nothing of [null, undefined, NaN, '12:37']) expect(whenOf(nothing, now)).toBe('');
    expect(whenOf(at(2026, 11, 30, 12, 37), 'now')).toBe('');
  });
  test('the words of the card', () => {
    expect(KINDS).toEqual(['wrong', 'silent', 'cannot']);
    expect(MISS_WORDS.title).toBe('ויולה: מה לא הלך');
    expect(MISS_WORDS.kinds).toEqual({ wrong: 'לא נכון', silent: 'ה-AI לא ענה', cannot: 'לא ידעה' });
    expect(MISS_WORDS.days(30)).toBe('ב-30 הימים האחרונים');
    expect(MISS_WORDS.about).toContain('בלי משפטים ובלי שמות');
  });
});
