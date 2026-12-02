// Tests of what Viola does with a word she could not place (#635, #636): she asks what was meant, and learns from the answer.
//   the question (utils/assistantAsk.js), the answers and the teaching (utils/assistantGo.js), her notebook on the device (utils/assistantNotebook.js),
//   and the three small additions to the parser (utils/assistantParser.js): the page "מבנה", a taught name of a page heard with or without "ה", wordKind.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantAsk.test.js
import { parseCommand, wordKind } from '../assistantParser';
import { answer, teach, examples, TEXT } from '../assistantGo';
import { PAGES, learnedText, usedText } from '../assistantAsk';
import { readNotebook, keepLesson, dropLessons } from '../assistantNotebook';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
const ask = (text, learned) => answer(text, S, 'P', learned);
const url = (text, learned) => { const a = ask(text, learned); return a.kind === 'go' ? a.url : `(${a.kind})`; };
// she is asked, and the manager answers every question she asks with the next choice of the list
const lesson = (text, choices, learned = []) => {
  let a = ask(text, learned); const taught = [];
  for (const choice of choices) { expect(a.kind).toBe('ask'); const t = teach(text, S, 'P', learned, a, choice); if (t.lesson) taught.push(t.lesson); learned = t.learned; a = t.next; }
  return { taught, learned, next: a };
};
const YES = { kind: 'guess' }, NONE = { kind: 'none' }, page = (key) => ({ kind: 'page', key }), building = (id) => ({ kind: 'building', id });
const DEFECTS = '/projects/P/control?workMode=defects';

describe('a word she could not place: she asks', () => {
  test('the sentence that started it — "קח אותי לדף הליקויים הכללי": she quotes the word, and offers the page she did understand', () => {
    expect(ask('קח אותי לדף הליקויים הכללי')).toMatchObject({ kind: 'ask', said: 'הכללי', guess: { url: DEFECTS, where: 'הליקויים של הפרויקט' }, kinds: ['page', 'building'] });
    expect(ask('הליקויים הראשי')).toMatchObject({ kind: 'ask', said: 'הראשי', guess: { url: DEFECTS } });   // ("הליקויים הפתוחים" was the example here until #638 made it a filtered list)
    expect(ask('קחי אותי לבקרת ביצוע המלאה של בניין 2')).toMatchObject({ said: 'המלאה', guess: { url: '/projects/P/buildings/b2/qc' }, kinds: ['page'] });   // the building was said: the word is not a building
  });
  test('no page in the sentence: she asks what the word is — a page or a building — and offers the buildings of the project', () => {
    expect(ask('קחי אותי לחוסרים')).toMatchObject({ kind: 'ask', said: 'חוסרים', guess: null, kinds: ['page', 'building'], buildings: [{ id: 'b1', label: 'בניין 1' }, { id: 'b2', label: 'בניין 2' }, { id: 'b3', label: 'מגדל המשרדים' }] });
    expect(ask('חוסרים')).toMatchObject({ said: 'חוסרים', guess: null, kinds: ['page', 'building'] });
    expect(ask('היי ויולה, חוסרים')).toMatchObject({ said: 'חוסרים' });
    expect(ask('תראי לי את הצפוני')).toMatchObject({ said: 'הצפוני', guess: null });
  });
  test('right after a go-word the first ל is "to", not part of the name; a ל that belongs to the word stays', () => {
    expect([ask('קחי אותי לחוסרים').said, ask('לכי לצפוני').said, ask('קחי אותי ללובי').said, ask('דף לקוחות').said, ask('לקוחות').said]).toEqual(['חוסרים', 'צפוני', 'לובי', 'לקוחות', 'לקוחות']);
  });
  test('the sentence itself says what the word is: "דף …" is a page, "בניין …" is a building — and then she offers no other place', () => {
    expect(ask('דף החוסרים')).toMatchObject({ said: 'החוסרים', guess: null, kinds: ['page'] });
    expect(ask('הליקויים של הבניין הצפוני')).toMatchObject({ said: 'הצפוני', guess: null, kinds: ['building'] });
    expect(ask('קחי אותי לבניין')).toMatchObject({ said: null, guess: null, kinds: ['building'] });
  });
  test('nothing to quote: she asks where to, with the pages; a go-sentence she is not sure of she offers to open', () => {
    for (const text of ['קחי אותי', 'שלום', 'תודה', 'קחי אותי בבקשה']) expect(ask(text)).toMatchObject({ kind: 'ask', said: null, guess: null, kinds: ['page'] });   // ("קחי אותי לאינסטלטור" was here until #639 made it the list of his defects)
    expect(ask('בטיחות דחוף')).toMatchObject({ kind: 'ask', said: null, guess: { url: '/projects/P/safety' }, kinds: ['page'] });
    expect(ask('אחת שתיים שלוש ארבע חמש נסיון')).toMatchObject({ kind: 'ask', said: null });   // a whole sentence is not "a word she does not know"
  });
  test('a question, or an action on a defect that exists, is not a word to ask about: she says she does not do it yet', () => {
    for (const text of ['מה שלומך', 'כמה ליקויים פתוחים יש בבניין 2', 'תאשרי את ליקוי 12', 'ליקוי 12', 'שלחי תזכורת לקבלן של בניין 2 דירה 1']) expect(ask(text)).toEqual({ kind: 'say', text: TEXT.cannot });
    expect(ask('').kind).toBe('unknown');
  });
  test('a new defect is still her next step — but the place was said, so she offers its defects page', () => {
    expect(ask('בניין 2 דירה 1 חלון שבור')).toEqual({ kind: 'later', text: TEXT.later, guess: { url: '/projects/P/units/b2-u1/defects', where: 'הליקויים של דירה 1, בניין 2' } });
    expect(ask('פתחי ליקוי בבניין 2, חשמל, שקע לא עובד').guess).toEqual({ url: '/projects/P/buildings/b2/defects', where: 'הליקויים של בניין 2' });
    expect(ask('פתחי ליקוי בדירה 5 שקע לא עובד')).toEqual({ kind: 'later', text: TEXT.later });   // apartment 5 is in every building: no place to offer
    expect(ask('פתחי ליקוי שקע לא עובד')).toEqual({ kind: 'later', text: TEXT.later });
  });
  test('the buildings could not be loaded: she still asks about a page, and says so about a building', () => {
    expect(answer('קחי אותי לחוסרים', null, 'P', [])).toMatchObject({ kind: 'ask', said: 'חוסרים', kinds: ['page'], buildings: [] });
    expect(answer('הליקויים של הבניין הצפוני', null, 'P', [])).toEqual({ kind: 'say', text: TEXT.notLoaded });
  });
  test('more than twelve buildings: twelve buttons', () => {
    const big = { buildings: Array.from({ length: 15 }, (_, i) => mk(`x${i}`, `בית ${i + 1}`)) };
    expect(answer('קחי אותי לחוסרים', big, 'P', []).buildings.length).toBe(12);
  });
});

describe('the answer is a lesson: next time she knows', () => {
  test('"yes, open it": the page\'s word + the new word become a name of that page', () => {
    const t = lesson('קח אותי לדף הליקויים הכללי', [YES]);
    expect(t.taught).toEqual([{ phrase: 'הליקויים הכללי', kind: 'page', value: 'defects' }]);
    expect(t.next).toEqual({ kind: 'go', url: DEFECTS, where: 'הליקויים של הפרויקט', note: undefined });
    expect(ask('קח אותי לדף הליקויים הכללי', t.learned)).toEqual({ kind: 'go', url: DEFECTS, where: 'הליקויים של הפרויקט', used: ['הליקויים הכללי'] });
    expect(['תעבירי אותי לליקויים הכללי', 'הליקויים הכללי', 'ליקויים הכללי בבקשה'].map((x) => url(x, t.learned))).toEqual([DEFECTS, DEFECTS, DEFECTS]);
    expect(url('דף הליקויים הכללי של בניין 2', t.learned)).toBe('/projects/P/buildings/b2/defects');
    expect(ask('הליקויים הכלליים', t.learned)).toMatchObject({ kind: 'ask', said: 'הכלליים' });   // another word: she asks again, and does not guess
  });
  test('"no" and then another page: the same words become a name of the page that was pressed', () => {
    const t = lesson('קח אותי לדף הליקויים הכללי', [page('dashboard')]);
    expect(t.taught).toEqual([{ phrase: 'הליקויים הכללי', kind: 'page', value: 'dashboard' }]);
    expect([t.next.url, url('דף הליקויים הכללי', t.learned), url('דף הליקויים', t.learned)]).toEqual(['/projects/P/dashboard', '/projects/P/dashboard', DEFECTS]);
  });
  test('the site\'s own name for a page — taught once, understood in every sentence, with any first letter', () => {
    const t = lesson('קחי אותי לחוסרים', [page('defects')]);
    expect(t.taught).toEqual([{ phrase: 'חוסרים', kind: 'page', value: 'defects' }]);
    expect(['קחי אותי לחוסרים', 'דף החוסרים', 'חוסרים', 'תראי לי את החוסרים'].map((x) => url(x, t.learned))).toEqual([DEFECTS, DEFECTS, DEFECTS, DEFECTS]);
    expect([url('החוסרים של בניין 2', t.learned), url('חוסרים בניין 1 דירה 2', t.learned)]).toEqual(['/projects/P/buildings/b2/defects', '/projects/P/units/b1-u2/defects']);
    const withThe = lesson('דף החוסרים', [page('defects')]);   // taught with "ה": heard without it as well
    expect(withThe.taught).toEqual([{ phrase: 'החוסרים', kind: 'page', value: 'defects' }]);
    expect(['קחי אותי לחוסרים', 'חוסרים', 'דף החוסרים'].map((x) => url(x, withThe.learned))).toEqual([DEFECTS, DEFECTS, DEFECTS]);
  });
  test('the site\'s own name for a building', () => {
    const t = lesson('הליקויים של הבניין הצפוני', [building('b2')]);
    expect(t.taught).toEqual([{ phrase: 'הצפוני', kind: 'building', id: 'b2' }]);
    expect(t.next.url).toBe('/projects/P/buildings/b2/defects');
    expect(['הליקויים של הבניין הצפוני', 'קחי אותי לצפוני', 'בקרת ביצוע בצפוני', 'הצפוני דירה 3'].map((x) => url(x, t.learned))).toEqual(['/projects/P/buildings/b2/defects', '/projects/P/buildings/b2', '/projects/P/buildings/b2/qc', '/projects/P/units/b2-u3/defects']);
    const noKey = lesson('הליקויים של הצפוני', [building('b2')]);   // without the word "בניין": she offered the project's page, the manager said "no" and pressed the building
    expect([noKey.taught, noKey.next.url]).toEqual([[{ phrase: 'הצפוני', kind: 'building', id: 'b2' }], '/projects/P/buildings/b2/defects']);
    expect(lesson('קחי אותי ללובי', [building('b3')]).taught).toEqual([{ phrase: 'לובי', kind: 'building', id: 'b3' }]);
  });
  test('two words she does not know: two questions, one after the other', () => {
    const first = ask('קחי אותי לחוסרים של הבניין הצפוני'); expect(first).toMatchObject({ said: 'חוסרים', guess: null });
    const second = teach('קחי אותי לחוסרים של הבניין הצפוני', S, 'P', [], first, page('defects')); expect(second.next).toMatchObject({ kind: 'ask', said: 'הצפוני', kinds: ['building'] });
    const t = lesson('קחי אותי לחוסרים של הבניין הצפוני', [page('defects'), building('b2')]);
    expect([t.taught.map((l) => l.phrase), t.next.url]).toEqual([['חוסרים', 'הצפוני'], '/projects/P/buildings/b2/defects']);
  });
  test('after the page is taught she goes on by herself: an apartment that every building has is still a question', () => {
    const t = lesson('קחי אותי לחוסרים של דירה 5', [page('defects')]);
    expect(t.taught).toEqual([{ phrase: 'חוסרים', kind: 'page', value: 'defects' }]);
    expect([t.next.kind, t.next.options.map((o) => o.url)]).toEqual(['pick', ['/projects/P/units/b1-u5/defects', '/projects/P/units/b2-u5/defects', '/projects/P/units/b3-u5/defects']]);
  });
  test('what cannot be a lesson is not learned — she simply goes where the manager pointed, and will ask again', () => {
    for (const [text, choice, where] of [
      ['קחי אותי בבקשה מהר לדף הליקויים', YES, DEFECTS],                       // the word is not next to the page's name
      ['קחי אותי לחוסרים של בניין 2', YES, '/projects/P/buildings/b2'],         // "yes" to a place, not to a page
      ['בטיחות דחוף', YES, '/projects/P/safety'],                               // nothing she did not know
      ['קחי אותי לבניין', building('b1'), '/projects/P/buildings/b1'],          // no name was said
      ['שלום', page('safety'), '/projects/P/safety'],
      ['קחי אותי', page('structure'), '/projects/P/control?workMode=structure'],
    ]) {
      const t = lesson(text, [choice]);
      expect([text, t.taught, t.learned, t.next.kind, t.next.url]).toEqual([text, [], [], 'go', where]);
      expect(ask(text, t.learned).kind).toBe('ask');
    }
  });
  test('an answer that points to nothing is not a place to go to', () => {
    const a = ask('קחי אותי לחוסרים');
    expect(teach('קחי אותי לחוסרים', S, 'P', [], a, { kind: 'page', key: 'nope' })).toEqual({ lesson: null, learned: [], next: { kind: 'unknown', text: TEXT.unknown } });
  });
  test('"none of these" is an answer too: nothing is learned, she goes nowhere, and says which word she still does not know', () => {
    const t = lesson('קחי אותי לדף החוסרים', [NONE]);   // the sentence of the screenshot: no page of hers is called that
    expect(t).toEqual({ taught: [], learned: [], next: { kind: 'say', head: 'את "החוסרים" אני עוד לא מכירה.', text: TEXT.none } });
    expect(ask('קחי אותי לדף החוסרים', t.learned)).toMatchObject({ kind: 'ask', said: 'החוסרים', kinds: ['page'] });   // next time she asks again
    expect(lesson('קח אותי לדף הליקויים הכללי', [NONE]).next).toEqual({ kind: 'say', head: 'את "הכללי" אני עוד לא מכירה.', text: TEXT.none });   // instead of "yes, open it"
    expect(lesson('קחי אותי לחוסרים של הצפוני', [page('defects'), NONE])).toMatchObject({ taught: [{ phrase: 'חוסרים', kind: 'page', value: 'defects' }], next: { kind: 'say', head: 'את "הצפוני" אני עוד לא מכירה.' } });   // what was taught before it stays
  });
  test('"none of these" with nothing to quote, and with a notebook that already holds lessons: the notebook is returned as it was', () => {
    const known = [{ phrase: 'פרוטוקולים', kind: 'page', value: 'handover' }];
    for (const text of ['שלום', 'קחי אותי', 'בטיחות דחוף']) expect([text, teach(text, S, 'P', known, ask(text, known), NONE)]).toEqual([text, { lesson: null, learned: known, next: { kind: 'say', head: null, text: TEXT.none } }]);
    expect(teach('שלום', S, 'P', undefined, ask('שלום'), NONE).learned).toEqual([]);
    expect(TEXT.none).toMatch(/^בינתיים אני יודעת להעביר לדפים, לבניינים ולדירות של הפרויקט\. /);
  });
  test('the page the manager pressed opens in the place he said', () => {
    const t = lesson('קחי אותי לחוסרים של בניין 2', [page('defects')]);   // "no, something else" and then the page
    expect([t.taught, t.next.url]).toEqual([[{ phrase: 'חוסרים', kind: 'page', value: 'defects' }], '/projects/P/buildings/b2/defects']);
  });
  test('a lesson changes only the sentences that say its words', () => {
    const { learned } = lesson('קחי אותי לחוסרים של הבניין הצפוני', [page('defects'), building('b2')]);
    const all = lesson('קח אותי לדף הליקויים הכללי', [YES], learned).learned;
    expect(all.map((l) => l.phrase)).toEqual(['חוסרים', 'הצפוני', 'הליקויים הכללי']);
    const same = ['קחי אותי לדף הבטיחות', 'הליקויים של בניין 2 דירה 1', 'בקרת ביצוע של בניין 1', 'דירה 5', 'בניין 7', 'דף הליקויים', 'מגדל המשרדים', 'בניין 2 דירה 1 חלון שבור', 'פתחי ליקוי בבניין 2 דירה 1, חשמל, שקע לא עובד',
      'כמה ליקויים פתוחים יש בבניין 2', 'דשבורד', 'קחי אותי למסירות של דירה 3 בניין 1', 'תוכניות', 'יומן', ...examples(S)];
    for (const text of same) expect([text, ask(text, all)]).toEqual([text, ask(text, [])]);
    expect(parseCommand('בניין 2 דירה 1 חוסרים בארון', { buildings: S.buildings, companies: [], contractors: [], learned: all, habits: {} })).toMatchObject({ intent: 'new', title: 'חוסרים בארון' });   // inside the text of a defect it is just a word
  });
  test('what she says after she was taught, and when she uses it', () => {
    expect(learnedText([{ phrase: 'הליקויים הכללי', kind: 'page', value: 'defects' }], S.buildings)).toBe('למדתי ש"הליקויים הכללי" זה דף הליקויים. בפעם הבאה אקח אותך לשם ישר.');
    expect(learnedText([{ phrase: 'חוסרים', kind: 'page', value: 'defects' }, { phrase: 'הצפוני', kind: 'building', id: 'b2' }], S.buildings)).toBe('למדתי ש"חוסרים" זה דף הליקויים, וש"הצפוני" זה בניין 2. בפעם הבאה אקח אותך לשם ישר.');
    expect([learnedText([], S.buildings), learnedText([{ phrase: 'x', kind: 'building', id: 'gone' }], S.buildings), learnedText(null, null)]).toEqual([null, null, null]);
    expect([usedText(['חוסרים']), usedText(['חוסרים', 'הצפוני']), usedText([]), usedText(undefined)]).toEqual(['כמו שלימדת אותי: "חוסרים".', 'כמו שלימדת אותי: "חוסרים", "הצפוני".', null, null]);
    for (const [key, label, name] of PAGES) expect([key, learnedText([{ phrase: 'משהו', kind: 'page', value: key }], [])]).toEqual([key, `למדתי ש"משהו" זה ${name}. בפעם הבאה אקח אותך לשם ישר.`]) || expect(label).toBeTruthy();
  });
});

describe('the parser: the page "מבנה", a taught page with or without "ה", the kind of a word', () => {
  test('every page she offers is a page she herself can open — by its name on the button', () => {
    for (const [key, label] of PAGES) { const a = ask(label); expect([label, a.kind]).toEqual([label, 'go']); expect(lesson('קחי אותי', [page(key)]).next.url).toBe(a.url); }
    expect(PAGES.length).toBe(10);
  });
  test('"מבנה": the project\'s second tab; with a building — the building itself', () => {
    expect(['קחי אותי למבנה', 'מבנה', 'דף המבנה', 'מבנה הפרויקט'].map((x) => url(x))).toEqual(Array(4).fill('/projects/P/control?workMode=structure'));
    expect(ask('המבנה של בניין 2')).toEqual({ kind: 'go', url: '/projects/P/buildings/b2', where: 'בניין 2' });
    expect(parseCommand('בניין 2 דירה 1 מבנה הארון עקום', { buildings: S.buildings, companies: [], contractors: [], learned: [], habits: {} })).toMatchObject({ intent: 'new', title: 'מבנה הארון עקום' });
  });
  test('wordKind: the key words, the fillers, and words of content', () => {
    expect(['בניין', 'הבניין', 'בבנין', 'דף', 'לדף', 'עמוד', 'מסך', 'רשימת'].map(wordKind)).toEqual(['building', 'building', 'building', 'page', 'page', 'page', 'page', 'page']);
    expect(['אותי', 'של', 'בבקשה', 'את', '', null, ',', '"'].map(wordKind)).toEqual(Array(8).fill('fill'));
    expect(['חוסרים', 'הכללי', 'ליקויים', 'קחי', '12'].map(wordKind)).toEqual([null, null, null, null, null]);
  });
  test('an action she does not do yet is marked, a sentence she did not understand is not', () => {
    expect(['כמה ליקויים פתוחים יש בבניין 2', 'תאשרי את ליקוי 12', 'ליקוי 12'].map((x) => parseCommand(x, { buildings: S.buildings }).cannot)).toEqual([true, true, true]);
    expect(['קחי אותי לחוסרים', 'קחי אותי לדף הבטיחות', 'בניין 2 דירה 1 חלון שבור', ''].map((x) => parseCommand(x, { buildings: S.buildings }).cannot)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('her notebook on the device (assistantNotebook)', () => {
  const P1 = { phrase: 'חוסרים', kind: 'page', value: 'defects' }, B1 = { phrase: 'הצפוני', kind: 'building', id: 'b2' };
  const fake = () => { const data = {}; return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } }; };
  afterEach(() => { delete global.window; });

  test('a name of a page goes with the user to every project; a name of a building stays in its project', () => {
    global.window = { localStorage: fake() };
    keepLesson('u1', 'p1', P1); keepLesson('u1', 'p1', B1);
    expect(readNotebook('u1', 'p1')).toEqual([P1, B1]);
    expect(readNotebook('u1', 'p2')).toEqual([P1]);
    expect(readNotebook('u2', 'p1')).toEqual([]);
    expect(Object.keys(global.window.localStorage.data)).toEqual(['brikops_viola_notebook_v1']);
    expect(url('קחי אותי לחוסרים של הצפוני', readNotebook('u1', 'p1'))).toBe('/projects/P/buildings/b2/defects');
  });
  test('one meaning per phrase, and "that was wrong" makes her forget', () => {
    global.window = { localStorage: fake() };
    keepLesson('u1', 'p1', P1); keepLesson('u1', 'p1', { phrase: 'חוסרים', kind: 'page', value: 'handover' });
    expect(readNotebook('u1', 'p1')).toEqual([{ phrase: 'חוסרים', kind: 'page', value: 'handover' }]);
    keepLesson('u1', 'p1', { phrase: 'חוסרים', kind: 'building', id: 'b1' });   // the same word is now a building: it is no longer a page
    expect(readNotebook('u1', 'p1')).toEqual([{ phrase: 'חוסרים', kind: 'building', id: 'b1' }]);
    keepLesson('u1', 'p1', B1); dropLessons('u1', 'p1', ['חוסרים']);
    expect(readNotebook('u1', 'p1')).toEqual([B1]);
    dropLessons('u1', 'p1', ['הצפוני', 'לא היה']); expect(readNotebook('u1', 'p1')).toEqual([]);
  });
  test('what is not a lesson is neither kept nor read; a broken or foreign value in the storage is an empty notebook', () => {
    const store = fake(); global.window = { localStorage: store };
    for (const junk of [null, undefined, {}, { phrase: 'x' }, { phrase: 5, kind: 'page', value: 'defects' }, { phrase: 'x', kind: 'company', id: 'c1' }, 'חוסרים']) keepLesson('u1', 'p1', junk);
    expect(readNotebook('u1', 'p1')).toEqual([]);
    for (const raw of ['', 'not json', '[1,2]', '"text"', 'null', '{"u1":5}', '{"u1":{"pages":"x","sites":7}}', '{"u1":{"pages":[null,{"phrase":"a"},7],"sites":{"p1":[{"kind":"building"}]}}}']) { store.data.brikops_viola_notebook_v1 = raw; expect([raw, readNotebook('u1', 'p1')]).toEqual([raw, []]); }
    store.data.brikops_viola_notebook_v1 = JSON.stringify({ u1: { pages: [P1, { phrase: 'רע' }], sites: { p1: [B1, null] } } });
    expect(readNotebook('u1', 'p1')).toEqual([P1, B1]);
    keepLesson('u1', 'p1', { phrase: 'פרוטוקולים', kind: 'page', value: 'handover' });   // keeping a lesson also cleans what was not one
    expect(JSON.parse(store.data.brikops_viola_notebook_v1).u1).toEqual({ pages: [P1, { phrase: 'פרוטוקולים', kind: 'page', value: 'handover' }], sites: { p1: [B1] } });
  });
  test('a device that keeps nothing (private mode, or no storage at all): she remembers until the app is closed, and nothing breaks', () => {
    global.window = { localStorage: { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } } };
    keepLesson('u7', 'p1', P1); keepLesson('u7', 'p1', B1);
    expect(readNotebook('u7', 'p1')).toEqual([P1, B1]);
    dropLessons('u7', 'p1', ['חוסרים']); expect(readNotebook('u7', 'p1')).toEqual([B1]);
    delete global.window;   // no window at all (this test environment)
    keepLesson('u8', 'p1', P1); expect(readNotebook('u8', 'p1')).toEqual([P1]);
    expect(readNotebook(null, 'p1')).toEqual([]); keepLesson(null, 'p1', P1); expect(readNotebook(undefined, 'p9')).toEqual([P1]);   // no user id: one shared notebook, not a crash
  });
  test('the notebook does not grow without end: two hundred lessons per list, the oldest go first', () => {
    global.window = { localStorage: fake() };
    for (let i = 1; i <= 205; i++) keepLesson('u1', 'p1', { phrase: `מילה${i}`, kind: 'page', value: 'plans' });
    const all = readNotebook('u1', 'p1');
    expect([all.length, all[0].phrase, all[199].phrase]).toEqual([200, 'מילה6', 'מילה205']);
  });
});
