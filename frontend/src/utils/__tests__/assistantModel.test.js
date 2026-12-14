// Tests of what Viola does with the answer of the AI model (#644): utils/assistantModel.js — when a sentence is worth a question to the model,
// and where she goes when the model named a page. The model itself is not here: its answer is a plain string, as the server gives it.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantModel.test.js
import { answer, TEXT } from '../assistantGo';
import { PAGES } from '../assistantAsk';
import { LIST_TEXT } from '../assistantList';
import { mayAsk, worthAsking, worthReading, byModel, pageFor, THINKING } from '../assistantModel';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
const hers = (text) => answer(text, S, 'P', [], { pathname: '/projects/P/dashboard', search: '' });
const go = (text, key) => byModel(hers(text), key, 'P');
const KEYS = ['dashboard', 'structure', 'qc', 'defects', 'handover', 'safety', 'diary', 'plans', 'matrix', 'accounts'];   // the list the server holds too (assistant_understand.PAGE_KEYS)

describe('who may use the model, and when it is worth asking', () => {
  test('for now only a super admin of the platform', () => {
    expect(mayAsk({ id: 'u1', platform_role: 'super_admin' })).toBe(true);
    for (const user of [null, undefined, {}, { platform_role: 'none' }, { role: 'project_manager' }, { role: 'owner', platform_role: 'none' }, { platform_role: 'SUPER_ADMIN' }, { role: 'super_admin' }]) expect(mayAsk(user)).toBe(false);
  });

  test('the pages are the ten of her own question, with the keys the server knows', () => {
    expect(PAGES.map((p) => p[0])).toEqual(KEYS);
    expect(THINKING).toBe('חושבת…');
  });

  test.each([
    ['קחי אותי לשרטוטים', 'ask'], ['תראי לי את החוסרים', 'ask'], ['הדרכות בטיחות', 'ask'], ['שלום', 'ask'], ['לוח זמנים', 'ask'],
    ['איפה רואים מי עוד לא עבר הדרכה', 'say'], ['כמה ליקויים פתוחים יש', 'say'], ['מי עבד אתמול', 'say'],
  ])('her rules did not understand "%s" (%s): worth asking', (text, kind) => {
    const a = hers(text);
    expect(a.kind).toBe(kind);
    expect(worthAsking(a)).toBe(true);
  });

  test('a sentence she understood, a question of hers about a building, a new defect, her help: never asked', () => {
    for (const text of ['קחי אותי לדף הבטיחות', 'הליקויים של בניין 2 דירה 1', 'דירה 5', 'מה את יודעת לעשות?', 'יש נזילה בדירה 3 בניין 1', 'הליקויים הפתוחים של החשמלאי']) {
      const a = hers(text);
      expect(['go', 'pick', 'help', 'later']).toContain(a.kind);
      expect(worthAsking(a)).toBe(false);
      expect(byModel(a, 'safety', 'P')).toBeNull();
    }
    const building = hers('קחי אותי לבניין הצפוני');
    expect(building.kind).toBe('ask');
    expect(building.kinds).toEqual(['building']);
    expect(worthAsking(building)).toBe(false);
    for (const a of [null, undefined, {}, { kind: 'say', text: TEXT.unknown }, { kind: 'say', text: TEXT.twoUnits }, { kind: 'say', text: TEXT.notLoaded }, { kind: 'say', text: TEXT.none }, { kind: 'ask' }, { kind: 'ask', kinds: 'page' }]) expect(worthAsking(a)).toBe(false);
    expect(worthAsking({ kind: 'unknown', text: TEXT.unknown })).toBe(true);
  });
  test('#651 — what the model reads: what she did not understand, and a building she did not find', () => {
    // a sentence she understands to the end, a choice she offers between real apartments, her help: hers alone — the model is not asked, and nothing is paid
    for (const text of ['קחי אותי לדף הבטיחות', 'הליקויים הפתוחים של החשמלאי', 'הליקויים של בניין 2 דירה 1', 'דירה 5', 'מה את יודעת לעשות?']) {
      expect(['go', 'pick', 'help']).toContain(hers(text).kind);
      expect(worthReading(hers(text))).toBe(false);
    }
    // her question about a word she does not know, a building she did not find, a new defect, a sentence she does not know at all: read by the model
    for (const text of ['קחי אותי לבניין הצפוני', 'הליקויים בבניין 12', 'קחי אותי לבניין 12', 'יש נזילה בדירה 3 בניין 1', 'בלה בלה בלה']) expect(worthReading(hers(text))).toBe(true);
    expect(hers('הליקויים בבניין 12')).toMatchObject({ kind: 'say' });
    expect(hers('הליקויים בבניין 12').text).toMatch(/^לא מצאתי בניין 12 בפרויקט\./);                       // the words worthReading knows this answer by
    // what she understood and cannot do stays her answer: a reading holds one of each, as she does
    for (const text of ['הליקויים של חשמל ואינסטלציה', 'הליקויים הפתוחים והסגורים', 'בניין 1 דירה 3 ודירה 4', 'הליקויים בדירה 99 בבניין 1']) {
      expect(hers(text).kind).toBe('say');
      expect(worthReading(hers(text))).toBe(false);
    }
    for (const a of [{ kind: 'say', text: TEXT.cannot }, { kind: 'say', text: LIST_TEXT.not }, { kind: 'ask' }, { kind: 'ask', kinds: ['building'] }, { kind: 'ask', kinds: ['page'] },
      { kind: 'unknown', text: TEXT.unknown }, { kind: 'later', text: TEXT.later }]) expect(worthReading(a)).toBe(true);
    for (const a of [null, undefined, {}, { kind: 7 }, { kind: 'go', url: '/x' }, { kind: 'pick', options: [] }, { kind: 'help' }, { kind: 'none' }, { kind: 'say' }, { kind: 'say', text: 7 },
      { kind: 'say', text: TEXT.twoUnits }, { kind: 'say', text: TEXT.notLoaded }, { kind: 'say', text: TEXT.none }, { kind: 'say', text: TEXT.unknown }, { kind: 'say', text: LIST_TEXT.oneTrade },
      { kind: 'say', text: LIST_TEXT.oneCompany }, { kind: 'say', text: LIST_TEXT.floor }, { kind: 'say', text: 'לא מצאתי דירה 99 בבניין 1.' }]) expect(worthReading(a)).toBe(false);
    // whatever is worth a question about a page is worth a reading too
    for (const text of ['בלה בלה בלה', 'איפה רואים מי לא עבר הדרכה?']) { const a = hers(text); if (worthAsking(a)) expect(worthReading(a)).toBe(true); }
  });
});

describe('the model named a page: where she goes, and what she says', () => {
  test('a word she did not know: the page the model named, and she says how she understood the word', () => {
    expect(go('קחי אותי לשרטוטים', 'plans')).toEqual({ kind: 'go', url: '/projects/P/plans', where: 'התוכניות של הפרויקט', note: 'הבנתי ש"שרטוטים" זה דף התוכניות' });
    expect(go('קחי אותי להדרכות', 'safety')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט', note: 'הבנתי ש"הדרכות" זה דף הבטיחות' });
  });

  test('a question she cannot answer yet: the page where the answer is', () => {
    expect(go('איפה רואים מי עוד לא עבר הדרכה', 'safety')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט', note: 'כך הבנתי: דף הבטיחות' });
    expect(go('כמה ליקויים פתוחים יש', 'defects')).toEqual({ kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט', note: 'כך הבנתי: דף הליקויים' });
    expect(go('מי עבד אתמול', 'diary')).toEqual({ kind: 'go', url: '/projects/P/diary', where: 'יומן העבודה', note: 'כך הבנתי: יומן העבודה' });
  });

  test('the place that was said in the sentence is kept', () => {
    const a = hers('קחי אותי לחוסרים של בניין 2');
    expect(a.kind).toBe('ask');
    expect(byModel(a, 'defects', 'P')).toEqual({ kind: 'go', url: '/projects/P/buildings/b2/defects', where: 'הליקויים של בניין 2', note: 'הבנתי ש"חוסרים" זה דף הליקויים' });
    expect(byModel(a, 'safety', 'P')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט', note: 'דף הבטיחות הוא של כל הפרויקט. הבנתי ש"חוסרים" זה דף הבטיחות' });
  });

  test('when the model names the page she had guessed herself, her own guess is where she goes', () => {
    const a = hers('הדרכות בטיחות');
    expect(a.guessPage).toBe('safety');
    expect(byModel(a, 'safety', 'P')).toEqual({ kind: 'go', url: a.guess.url, where: a.guess.where, note: 'הבנתי ש"הדרכות" זה דף הבטיחות' });
    expect(byModel(a, 'diary', 'P').url).toBe('/projects/P/diary');
  });

  test('every page of the list, from a sentence she did not understand at all', () => {
    const a = { kind: 'unknown', text: TEXT.unknown };
    expect(KEYS.map((key) => byModel(a, key, 'P').url)).toEqual(['/projects/P/dashboard', '/projects/P/control?workMode=structure', '/projects/P/qc', '/projects/P/control?workMode=defects', '/projects/P/handover',
      '/projects/P/safety', '/projects/P/diary', '/projects/P/plans', '/projects/P/execution-matrix', '/projects/P/monthly-close']);
    expect(KEYS.map((key) => byModel(a, key, 'P').note)).toEqual(PAGES.map((p) => `כך הבנתי: ${p[2]}`));
    for (const key of KEYS) { const to = byModel(a, key, 'P'); expect(Object.keys(to).sort()).toEqual(['kind', 'note', 'url', 'where']); expect(to.url.startsWith('/projects/P/')).toBe(true); }
  });

  test('anything that is not the key of one of her pages is no answer', () => {
    const a = hers('קחי אותי לשרטוטים');
    for (const key of [null, undefined, '', 'none', 'admin', 'Plans', ' plans', 'plans ', 'תוכניות', '__proto__', 'constructor', 'toString', 5, 0, true, {}, [], ['plans'], { page: 'plans' }, '/projects/P/plans', 'https://evil.example', '<img src=x onerror=alert(1)>']) expect(byModel(a, key, 'P')).toBeNull();
  });

  test('pageFor — what both the answer of the model and a correction lean on (#645): the place, what the page says about it, and the name of the page inside a sentence', () => {
    const a = hers('קחי אותי לחוסרים של בניין 2');
    expect(pageFor(a, 'defects', 'P')).toEqual({ url: '/projects/P/buildings/b2/defects', where: 'הליקויים של בניין 2', note: null, name: 'דף הליקויים' });
    expect(pageFor(a, 'safety', 'P')).toEqual({ url: '/projects/P/safety', where: 'הבטיחות של הפרויקט', note: 'דף הבטיחות הוא של כל הפרויקט', name: 'דף הבטיחות' });
    expect(pageFor({ kind: 'unknown', text: TEXT.unknown }, 'plans', 'P')).toEqual({ url: '/projects/P/plans', where: 'התוכניות של הפרויקט', note: null, name: 'דף התוכניות' });
    for (const key of [null, undefined, '', 'none', 'admin', '__proto__', 5, ['plans']]) expect(pageFor(a, key, 'P')).toBeNull();
    expect(pageFor(hers('קחי אותי לדף הבטיחות'), 'plans', 'P')).toBeNull();
  });
});
