// Tests of "לא נכון" (#645): utils/assistantFix.js — what Viola remembers when a person says that the page she opened was the wrong one,
// her question about such a sentence, and where she goes the next time. The window itself (AssistantSheet.jsx) only calls these functions.
// Run in the plain Node environment (there is no `window` there: what she keeps is held in memory, as on a device in private mode):
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantFix.test.js
import { answer, teach, TEXT as GO } from '../assistantGo';
import { PAGES } from '../assistantAsk';
import { worthAsking, byModel, pageFor } from '../assistantModel';
import { sentenceKey, readFixes, keepFix, fixOf, askPage, wrongQuestion, byFix, NONE, TEXT } from '../assistantFix';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
const HERE = { pathname: '/projects/P/dashboard', search: '' };
const hers = (text, learned) => answer(text, S, 'P', learned || [], HERE);
const KEYS = PAGES.map((p) => p[0]);
// a device that keeps what the app gives it — and one that refuses
const device = (start) => { const kept = { ...(start || {}) }; return { kept, getItem: (k) => (Object.prototype.hasOwnProperty.call(kept, k) ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); } }; };
const onDevice = (storage, run) => { global.window = { localStorage: storage }; try { return run(); } finally { delete global.window; } };
const STORE = 'brikops_viola_fixes_v1';

describe('the same sentence, however it was typed', () => {
  test('spaces, marks around the words and the size of Latin letters do not make another sentence', () => {
    const key = sentenceKey('כמה ליקויים פתוחים יש');
    for (const text of ['כמה ליקויים פתוחים יש?', '  כמה   ליקויים פתוחים יש  ', 'כמה ליקויים, פתוחים יש!', '"כמה ליקויים פתוחים יש"', 'כמה ליקויים\nפתוחים\tיש…']) expect(sentenceKey(text)).toBe(key);
    expect(sentenceKey('Where is the PLAN')).toBe('where is the plan');
    expect(sentenceKey('כמה ליקויים סגורים יש')).not.toBe(key);
    expect(sentenceKey('כמה ליקויים פתוחים')).not.toBe(key);
  });

  test('nothing, or marks alone, is no sentence; a long text is cut as her field cuts it', () => {
    for (const text of [null, undefined, '', '   ', '?!', '…', '"']) expect(sentenceKey(text)).toBe('');
    expect(sentenceKey('א'.repeat(900))).toHaveLength(300);
    expect(sentenceKey(12)).toBe('12');
  });
});

describe('what she keeps: a sentence, and the page she was told (or that the page is not known yet)', () => {
  test('a correction is kept for the user who made it, and found again however the sentence is typed', () => {
    expect(readFixes('u-1')).toEqual([]);
    keepFix('u-1', 'כמה ליקויים פתוחים יש?', 'defects');
    expect(readFixes('u-1')).toEqual([['כמה ליקויים פתוחים יש', 'defects']]);
    expect(fixOf(readFixes('u-1'), '  כמה ליקויים   פתוחים יש ')).toBe('defects');
    expect(fixOf(readFixes('u-1'), 'כמה ליקויים סגורים יש')).toBeNull();
    expect(readFixes('u-2')).toEqual([]);
    expect(fixOf(readFixes('u-2'), 'כמה ליקויים פתוחים יש?')).toBeNull();
  });

  test('one answer per sentence: a new correction replaces the one before it', () => {
    keepFix('u-3', 'מי עבד אתמול', NONE);
    keepFix('u-3', 'לוח זמנים', 'plans');
    expect(fixOf(readFixes('u-3'), 'מי עבד אתמול')).toBe('none');
    keepFix('u-3', 'מי עבד אתמול?', 'diary');
    expect(readFixes('u-3')).toEqual([['לוח זמנים', 'plans'], ['מי עבד אתמול', 'diary']]);
    keepFix('u-3', 'מי עבד אתמול', NONE);
    expect(readFixes('u-3')).toEqual([['לוח זמנים', 'plans'], ['מי עבד אתמול', 'none']]);
  });

  test('only one of her ten pages, or "not known yet", can be kept — nothing else', () => {
    for (const page of [null, undefined, '', 'admin', 'Plans', ' plans', 'תוכניות', '__proto__', 'constructor', 5, true, {}, [], ['plans'], '/projects/P/plans', 'https://evil.example', '<img src=x onerror=alert(1)>']) keepFix('u-4', 'מי עבד אתמול', page);
    for (const text of [null, undefined, '', '   ', '?!']) keepFix('u-4', text, 'plans');
    expect(readFixes('u-4')).toEqual([]);
    for (const key of KEYS) keepFix('u-4', `משפט ${key}`, key);
    expect(readFixes('u-4').map((f) => f[1])).toEqual(KEYS);
  });

  test('at most 200 corrections for a user: the oldest go first', () => {
    for (let i = 0; i < 205; i++) keepFix('u-5', `משפט מספר ${i}`, i % 2 ? 'plans' : NONE);
    const kept = readFixes('u-5');
    expect(kept).toHaveLength(200);
    expect(kept[0]).toEqual(['משפט מספר 5', 'plans']);
    expect(kept[199]).toEqual(['משפט מספר 204', 'none']);
    expect(fixOf(kept, 'משפט מספר 0')).toBeNull();
  });

  test('a user that is not known yet has a list of his own', () => {
    keepFix(null, 'מי עבד אתמול', 'diary');
    expect(fixOf(readFixes(undefined), 'מי עבד אתמול')).toBe('diary');
    expect(fixOf(readFixes('u-6'), 'מי עבד אתמול')).toBeNull();
  });

  test('on a device: it is kept there, under one name, for every user apart', () => {
    const d = device();
    onDevice(d, () => {
      keepFix('u-1', 'מי עבד אתמול', 'diary');
      keepFix('u-2', 'מי עבד אתמול', NONE);
      expect(fixOf(readFixes('u-1'), 'מי עבד אתמול')).toBe('diary');
      expect(fixOf(readFixes('u-2'), 'מי עבד אתמול')).toBe('none');
    });
    expect(Object.keys(d.kept)).toEqual([STORE]);
    expect(JSON.parse(d.kept[STORE])).toEqual({ 'u-1': [['מי עבד אתמול', 'diary']], 'u-2': [['מי עבד אתמול', 'none']] });
  });

  test('a device that refuses to keep anything (private mode): she remembers until the app is closed, and nothing breaks', () => {
    const refuses = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    onDevice(refuses, () => {
      expect(() => keepFix('u-7', 'לוח זמנים', 'plans')).not.toThrow();
      expect(fixOf(readFixes('u-7'), 'לוח זמנים')).toBe('plans');
    });
  });

  test('what is found on the device is read as data only: anything that is not a sentence and one of her pages is dropped', () => {
    const good = ['מי עבד אתמול', 'diary'];
    const bad = [null, 5, 'plans', {}, [], ['מי עבד אתמול'], ['מי עבד אתמול', 'diary', 'x'], ['', 'plans'], [5, 'plans'], ['א'.repeat(301), 'plans'], ['לוח זמנים', 'admin'], ['לוח זמנים', '/projects/P/plans'],
      ['לוח זמנים', 'https://evil.example'], ['לוח זמנים', { page: 'plans' }], ['לוח זמנים', ['plans']], ['לוח זמנים', '__proto__'], ['לוח זמנים', null], { 0: 'לוח זמנים', 1: 'plans', length: 2 }];
    onDevice(device({ [STORE]: JSON.stringify({ 'u-1': bad.concat([good]), 'u-2': 'plans', 'u-3': { 0: good }, 'u-4': null }) }), () => {
      expect(readFixes('u-1')).toEqual([good]);
      for (const user of ['u-2', 'u-3', 'u-4', 'u-5', '__proto__', 'constructor', 'toString', null]) expect(readFixes(user)).toEqual([]);
      expect(fixOf(readFixes('u-1'), 'לוח זמנים')).toBeNull();
    });
    for (const text of ['', 'not json', '[]', '5', 'null', '"plans"', '{"u-1":5}', '{"__proto__":{"u-1":[["לוח זמנים","plans"]]}}', '[["לוח זמנים","plans"]]']) {
      onDevice(device({ [STORE]: text }), () => { expect(() => readFixes('u-1')).not.toThrow(); expect(fixOf(readFixes('u-1'), 'לוח זמנים')).toBeNull(); });
    }
    expect(fixOf([['לוח זמנים', 'admin'], null, 'x', ['לוח זמנים', 'plans']], 'לוח זמנים')).toBe('plans');
    for (const list of [null, undefined, [], [null], [['לוח זמנים']]]) expect(fixOf(list, 'לוח זמנים')).toBeNull();
    expect(fixOf([['', 'plans']], '')).toBeNull();
  });
});

describe('her question about a sentence she was corrected on', () => {
  test('a sentence with a word she does not know: her own question — the word, the pages — and with no guess of hers', () => {
    const a = hers('הדרכות בטיחות');
    expect(a.kind).toBe('ask');
    expect(a.guessPage).toBe('safety');
    const q = askPage(a);
    expect(q).toEqual({ ...a, guess: null, guessPage: null, fixing: true });
    expect(q.said).toBe('הדרכות');
    expect(q.kinds).toContain('page');
    expect(wrongQuestion(a)).toEqual({ ...q, wrong: true });
    expect(a.guess).not.toBeNull();   // her own answer is not touched
  });

  test('a sentence she did not understand at all, or a question she cannot answer yet: the ten pages alone', () => {
    const pages = { kind: 'ask', said: null, guess: null, guessPage: null, kinds: ['page'], buildings: [], hasPage: false, span: null, place: { building: null, unit: null }, fixing: true };
    for (const a of [{ kind: 'unknown', text: GO.unknown }, hers('כמה ליקויים פתוחים יש'), hers('קחי אותי לדף הבטיחות'), hers('קחי אותי לבניין הצפוני'), null, undefined, {}, { kind: 'ask' }, { kind: 'ask', kinds: 'page' }]) {
      expect(askPage(a)).toEqual(pages);
      expect(wrongQuestion(a)).toEqual({ ...pages, wrong: true });
    }
  });

  test('the page that is pointed at: a word she did not know becomes a lesson of her notebook, as in every question of hers', () => {
    const text = 'קחי אותי לשרטוטים';
    const t = teach(text, S, 'P', [], wrongQuestion(hers(text)), { kind: 'page', key: 'plans' }, HERE);
    expect(t.lesson).toMatchObject({ phrase: 'שרטוטים', kind: 'page', value: 'plans' });
    expect(t.next).toEqual({ kind: 'go', url: '/projects/P/plans', where: 'התוכניות של הפרויקט', note: undefined });
    expect(hers(text, t.learned).kind).toBe('go');   // … and the next time her own rules understand the sentence
  });

  test('the page that is pointed at, when there is no word to learn: she goes there, and nothing enters her notebook', () => {
    const text = 'כמה ליקויים פתוחים יש';
    const t = teach(text, S, 'P', [], wrongQuestion(hers(text)), { kind: 'page', key: 'defects' }, HERE);
    expect(t.lesson).toBeNull();
    expect(t.learned).toEqual([]);
    expect(t.next).toEqual({ kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט' });
    for (const key of KEYS) expect(teach(text, S, 'P', [], askPage(hers(text)), { kind: 'page', key }, HERE).next.url).toBe(pageFor(hers(text), key, 'P').url);
  });

  test('"אף אחד מאלה": she learns nothing, goes nowhere, and says what she can do', () => {
    const text = 'כמה ליקויים פתוחים יש';
    expect(teach(text, S, 'P', [], wrongQuestion(hers(text)), { kind: 'none' }, HERE)).toEqual({ lesson: null, learned: [], next: { kind: 'say', head: null, text: GO.none } });
    const word = 'קחי אותי לשרטוטים';
    expect(teach(word, S, 'P', [], wrongQuestion(hers(word)), { kind: 'none' }, HERE).next).toEqual({ kind: 'say', head: 'את "שרטוטים" אני עוד לא מכירה.', text: GO.none });
  });
});

describe('she goes by a correction', () => {
  test('to the page she was told — the same place the model\'s answer would have led to — and she says why', () => {
    const a = hers('כמה ליקויים פתוחים יש');
    expect(byFix(a, 'defects', 'P')).toEqual({ kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט', note: 'כמו שתיקנת אותי.' });
    for (const key of KEYS) {
      const to = byFix(a, key, 'P'), model = byModel(a, key, 'P');
      expect(Object.keys(to).sort()).toEqual(['kind', 'note', 'url', 'where']);
      expect([to.kind, to.url, to.where]).toEqual(['go', model.url, model.where]);
      expect(to.note).toBe(TEXT.used);
    }
  });

  test('the place that was said in the sentence is kept, and what the page says about it', () => {
    const a = hers('קחי אותי לחוסרים של בניין 2');
    expect(byFix(a, 'defects', 'P')).toEqual({ kind: 'go', url: '/projects/P/buildings/b2/defects', where: 'הליקויים של בניין 2', note: 'כמו שתיקנת אותי.' });
    expect(byFix(a, 'safety', 'P')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט', note: 'דף הבטיחות הוא של כל הפרויקט. כמו שתיקנת אותי.' });
  });

  test('"not known yet", anything that is not one of her pages, and a sentence her own rules understand: nowhere', () => {
    const a = hers('כמה ליקויים פתוחים יש');
    for (const page of [NONE, null, undefined, '', 'admin', 'Plans', '__proto__', 'constructor', 5, {}, ['plans'], '/projects/P/plans', 'https://evil.example']) expect(byFix(a, page, 'P')).toBeNull();
    for (const understood of [hers('קחי אותי לדף הבטיחות'), hers('דירה 5'), hers('מה את יודעת לעשות?'), null, undefined, {}]) { expect(worthAsking(understood)).toBe(false); expect(byFix(understood, 'plans', 'P')).toBeNull(); }
  });
});

describe('the whole of it, as her window does it', () => {
  // what her window does with a sentence: by a correction when there is one (the model is not asked), otherwise the model — when it is on for the user
  const said = (user, text, model) => {
    const a = hers(text);
    const fix = worthAsking(a) ? fixOf(readFixes(user), text) : null;
    if (fix) { const to = byFix(a, fix, 'P'); return to ? { by: 'fix', ...to } : { by: 'fix', ...askPage(a) }; }
    if (model && worthAsking(a)) { const to = byModel(a, model, 'P'); if (to) return { by: 'model', ...to }; }
    return { by: 'hers', ...a };
  };

  test('"לא נכון" -> she asks -> she is told a page -> the next time she goes there by herself; "ביטול" -> she asks again', () => {
    const text = 'כמה ליקויים פתוחים יש';
    expect(said('win-1', text, 'dashboard')).toMatchObject({ by: 'model', url: '/projects/P/dashboard', note: 'כך הבנתי: הדשבורד' });
    keepFix('win-1', text, NONE);                                           // "לא נכון" was pressed
    expect(said('win-1', text, 'dashboard')).toMatchObject({ by: 'fix', kind: 'ask', fixing: true, kinds: ['page'] });   // the model is not asked: she asks the person
    keepFix('win-1', text, 'defects');                                      // the person pointed at a page
    expect(said('win-1', text + '?', 'dashboard')).toEqual({ by: 'fix', kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט', note: 'כמו שתיקנת אותי.' });
    expect(said('win-1', 'כמה ליקויים סגורים יש', 'dashboard')).toMatchObject({ by: 'model' });   // another sentence: not touched
    expect(said('win-2', text, 'dashboard')).toMatchObject({ by: 'model' });                      // another user: not touched
    keepFix('win-1', text, NONE);                                           // "ביטול", or "לא נכון" again
    expect(said('win-1', text, 'dashboard')).toMatchObject({ by: 'fix', kind: 'ask', fixing: true });
  });

  test('her own rules come first: a correction never changes a sentence she understands', () => {
    keepFix('win-3', 'קחי אותי לדף הבטיחות', 'plans');
    keepFix('win-3', 'דירה 5', NONE);
    expect(said('win-3', 'קחי אותי לדף הבטיחות', 'plans')).toMatchObject({ by: 'hers', kind: 'go', url: '/projects/P/safety' });
    expect(said('win-3', 'דירה 5', 'plans')).toMatchObject({ by: 'hers', kind: 'pick' });
  });

  test('with the model off nothing changes for a sentence she was never corrected on; a correction that was made still counts', () => {
    const text = 'מי עבד אתמול';
    expect(said('win-4', text, null)).toEqual({ by: 'hers', ...hers(text) });
    keepFix('win-4', text, 'diary');
    expect(said('win-4', text, null)).toMatchObject({ by: 'fix', kind: 'go', url: '/projects/P/diary' });
  });
});
