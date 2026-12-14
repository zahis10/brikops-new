// Tests of "the model reads the whole sentence" (#648): utils/assistantReading.js — the model's reading becomes a sentence in Viola's own words, and her own
// rules read it. Nothing here calls a model: a reading is given as the server would give it.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantReading.test.js
import { answer, TEXT } from '../assistantGo';
import { LIST_TEXT } from '../assistantList';
import { STATUS_LABELS } from '../assistantHere';
import { BUCKET_LABELS } from '../categoryBuckets';
import { companiesOf } from '../taskCompany';
import { worthAsking, worthReading } from '../assistantModel';
import { tidyReading, sentenceOf, byReading, namesOf, rejectReading, wasRejected, STATUS_SAID, TRADE_SAID, UNDERSTOOD, AGAIN, ONE_BUILDING } from '../assistantReading';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')], companies: companiesOf([
  { id: 'co1', name: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי' }, { id: 'co3', name: 'א.ב. אינסטלציה', trade: 'plumbing', contact_name: 'אבי ברק' }, { id: 'co6', name: 'קירור הצפון בע״מ', trade: 'hvac', contact_name: 'דני כהן' }]) };
const PAGE = { pathname: '/projects/P/control', search: '?workMode=structure' };
const LIST = (search) => ({ pathname: '/projects/P/tasks', search });
const hers = (text, here) => answer(text, S, 'P', [], here || PAGE);
const R = (fields) => ({ do: 'list', page: null, status: null, trade: null, late: false, more: false, who: null, building: null, unit: null, floor: null, word: null, rest: null, buildings: [], ...fields });
// she was asked `text`, the model read it as `reading`: what she does
const led = (text, reading, here) => byReading(hers(text, here), reading, text, (s) => hers(s, here));
const went = (text, reading, here) => { const x = led(text, reading, here); return x && x.go ? x.go.url.replace('/projects/P', '') : x; };

describe('her own words for every key of a reading', () => {
  test('the keys are exactly the statuses and the trades of the list page ("כללי" is not asked for by name)', () => {
    expect(Object.keys(STATUS_SAID).sort()).toEqual(Object.keys(STATUS_LABELS).sort());
    expect(Object.keys(TRADE_SAID).sort()).toEqual(Object.keys(BUCKET_LABELS).filter((k) => k !== 'general').sort());
  });
  test.each(Object.keys(STATUS_SAID))('status %s: her rules read her own word back to the same key', (status) => {
    expect(hers(sentenceOf(R({ status })))).toMatchObject({ kind: 'go', url: `/projects/P/tasks?statusChip=${status}` });
  });
  test.each(Object.keys(TRADE_SAID))('trade %s: her rules read her own word back to the same key — alone, and with every status', (trade) => {
    expect(hers(sentenceOf(R({ trade })))).toMatchObject({ kind: 'go', url: `/projects/P/tasks?bucket=${trade}` });
    for (const status of Object.keys(STATUS_SAID)) expect(hers(sentenceOf(R({ status, trade, building: '2' })))).toMatchObject({ kind: 'go', url: `/projects/P/tasks?statusChip=${status}&bucket=${trade}&building=b2` });
  });
});

describe('a reading as one sentence in her words', () => {
  test('a list: status, trade, whose, place, late, a word — in her order', () => {
    expect(sentenceOf(R({ status: 'open', trade: 'plumbing', building: '2' }))).toBe('הליקויים הפתוחים של אינסטלטור בבניין 2');
    expect(sentenceOf(R({ status: 'open', who: 'אלקטרה' }))).toBe('הליקויים הפתוחים של אלקטרה');
    expect(sentenceOf(R({ status: 'open', who: 'הו' }))).toBe('הליקויים הפתוחים של הקבלן הו');   // a one-word, very short name: with the word that says it is a name
    expect(sentenceOf(R({ who: 'גל רם' }))).toBe('הליקויים של גל רם');
    expect(sentenceOf(R({ who: 'אלקטרה', unit: '3', building: '1', late: true }))).toBe('הליקויים של אלקטרה בדירה 3 בבניין 1 באיחור');
    expect(sentenceOf(R({ status: 'closed', word: 'רטיבות', floor: '2', rest: 'השבוע' }))).toBe('הליקויים הסגורים בקומה 2 עם המילה רטיבות השבוע');
    expect(sentenceOf(R({}))).toBe('הליקויים');
  });
  test('on top of the list that is open: "רק …" — and with nothing to add it is simply the defects', () => {
    expect(sentenceOf(R({ more: true, building: '2' }))).toBe('רק בבניין 2');
    expect(sentenceOf(R({ more: true, status: 'open', who: 'אלקטרה' }))).toBe('רק הפתוחים של אלקטרה');
    expect(sentenceOf(R({ more: true }))).toBe('הליקויים');
  });
  test('a page with a place, a place alone; a page with no place is not a sentence (she goes there by its key)', () => {
    expect(sentenceOf(R({ do: 'page', page: 'handover', unit: '3', building: '1' }))).toBe('קחי אותי למסירות של דירה 3 בבניין 1');
    expect(sentenceOf(R({ do: 'page', page: 'qc', building: '2' }))).toBe('קחי אותי לבקרת ביצוע בבניין 2');
    expect(sentenceOf(R({ do: 'page', unit: '5', building: '1' }))).toBe('קחי אותי לדירה 5 בבניין 1');
    expect(sentenceOf(R({ do: 'page', building: '2' }))).toBe('קחי אותי לבניין 2');
    expect(sentenceOf(R({ do: 'page', page: 'safety' }))).toBeNull();
    expect(sentenceOf(null)).toBeNull();
  });
});

describe('a reading is used only when every part of it can be trusted', () => {
  const text = 'מה נשאר פתוח אצל אלקטרה בבניין 2';
  test('a good one: the keys are hers, the pieces are text of the sentence; "בניין 2" is "2"', () => {
    expect(tidyReading({ do: 'list', status: 'open', who: 'אלקטרה', building: 'בבניין 2', extra: 'x' }, text)).toEqual(R({ status: 'open', who: 'אלקטרה', building: '2' }));
    expect(tidyReading({ do: 'list', who: '  אלקטרה  ', late: true, more: true }, text)).toEqual(R({ who: 'אלקטרה', late: true, more: true }));
    expect(tidyReading({ do: 'list', late: 'true', more: 1 }, text)).toEqual(R({}));   // only a real `true` is true
  });
  test.each([
    ['not a reading', null], ['not a reading', 'list'], ['not a reading', ['list']], ['not a reading', 7], ['no "do"', { status: 'open' }], ['another "do"', { do: 'delete', status: 'open' }], ['"none"', { do: 'none' }],
    ['a status that is not hers', { do: 'list', status: 'deleted' }], ['a status that is not a word', { do: 'list', status: { $ne: null } }], ['a key of every object', { do: 'list', status: 'constructor' }],
    ['a trade that is not hers', { do: 'list', trade: 'general' }], ['a trade that is not hers', { do: 'list', trade: 'חשמל' }], ['a page that is not hers', { do: 'page', page: 'admin', unit: '3' }],
    ['a name that is not in the sentence', { do: 'list', who: 'סולל בונה' }], ['a name the model "corrected"', { do: 'list', who: 'אלקטרא' }], ['a building that is not in the sentence', { do: 'list', building: '7' }],
    ['a piece that is not text', { do: 'list', who: ['אלקטרה'] }], ['a piece that is not text', { do: 'list', who: { name: 'אלקטרה' } }], ['a piece that is too long', { do: 'list', rest: text + ' ' + text }],
  ])('dropped whole — %s', (why, given) => { expect(tidyReading(given, text)).toBeNull(); expect(byReading(hers(text), given, text, hers)).toBeNull(); });
  test('markup and addresses are never a piece — not even when the person typed them', () => {
    const typed = 'הליקויים של אלקטרה <img src=x onerror=alert(1)> {a} https://evil.example/?company=co3';
    for (const who of ['<img src=x onerror=alert(1)>', '{a}', 'אלקטרה <img', 'x\u0000', 'אלקטרה\\']) expect(tidyReading({ do: 'list', who }, typed + ' x\u0000 אלקטרה\\')).toBeNull();
    // an address that was typed is text of the sentence: her rules get it as words, and it names no company — she asks, and goes nowhere
    const x = led(typed, { do: 'list', who: 'https://evil.example/?company=co3' });
    expect(x === null || (x.show && !x.go)).toBe(true);
  });
  test('a place she is told is found in the project by her own rules — a reading never carries an id', () => {
    expect(went('מה פתוח בבניין השני', { do: 'list', status: 'open', building: 'b2' })).toBeNull();   // "b2" is not in the sentence
    const x = led('מה נשאר לנו לסגור בבניין 7', { do: 'list', status: 'open', building: '7' });
    expect(x.show).toMatchObject({ kind: 'say' }); expect(x.show.text).toMatch(/^לא מצאתי בניין 7 בפרויקט/);
  });
});

describe('sentences in everyday words: her own answer of today, and what she does with the reading', () => {
  test('her rules do not know these sentences today', () => {
    for (const s of ['מה נשאר פתוח אצל האינסטלטור בבניין 2', 'אני רוצה לראות מה אלקטרה עוד לא תיקנו', 'מה ממתין לאישור שלי בבניין 1', 'איפה עומדים עם התיקונים של קירור הצפון']) expect(worthAsking(hers(s))).toBe(true);
    expect(hers('יש משהו פתוח בדירה 3 בבניין 1')).toMatchObject({ kind: 'later', text: TEXT.later });      // she takes "פתוח" for "open a defect"
    expect(hers('ליקויים של אלקטרה שלא נסגרו')).toEqual({ kind: 'say', text: LIST_TEXT.not });
    for (const s of ['יש משהו פתוח בדירה 3 בבניין 1', 'ליקויים של אלקטרה שלא נסגרו']) { expect(worthAsking(hers(s))).toBe(false); expect(worthReading(hers(s))).toBe(true); }
    for (const s of ['הליקויים הפתוחים של אלקטרה', 'קחי אותי לדף הבטיחות', 'מה את יודעת לעשות?']) expect(worthReading(hers(s))).toBe(false);   // what her rules understand never reaches the model
  });
  test.each([
    ['מה נשאר פתוח אצל האינסטלטור בבניין 2', { do: 'list', status: 'open', trade: 'plumbing', building: '2' }, '/tasks?statusChip=open&bucket=plumbing&building=b2', 'הליקויים הפתוחים של אינסטלטור בבניין 2'],
    ['אני רוצה לראות מה אלקטרה עוד לא תיקנו', { do: 'list', status: 'open', who: 'אלקטרה' }, '/tasks?statusChip=open&company=co1', 'הליקויים הפתוחים של אלקטרה'],
    ['יש משהו פתוח בדירה 3 בבניין 1', { do: 'list', status: 'open', unit: '3', building: '1' }, '/tasks?statusChip=open&unit=b1-u3', 'הליקויים הפתוחים בדירה 3 בבניין 1'],
    ['ליקויים של אלקטרה שלא נסגרו', { do: 'list', status: 'open', who: 'אלקטרה' }, '/tasks?statusChip=open&company=co1', 'הליקויים הפתוחים של אלקטרה'],
    ['מה ממתין לאישור שלי בבניין 1', { do: 'list', status: 'pending_manager_approval', building: 'בניין 1' }, '/tasks?statusChip=pending_manager_approval&building=b1', 'הליקויים שממתינים לאישור מנהל בבניין 1'],
    ['איפה עומדים עם התיקונים של קירור הצפון', { do: 'list', who: 'קירור הצפון' }, '/tasks?company=co6', 'הליקויים של קירור הצפון'],
    ['מה משה לוי עוד חייב לי', { do: 'list', status: 'open', who: 'משה לוי' }, '/tasks?statusChip=open&company=co1', 'הליקויים הפתוחים של משה לוי'],
    ['תראי לי איפה כתוב רטיבות אצל האינסטלטור', { do: 'list', trade: 'plumbing', word: 'רטיבות' }, '/tasks?bucket=plumbing&q=%D7%A8%D7%98%D7%99%D7%91%D7%95%D7%AA', 'הליקויים של אינסטלטור עם המילה רטיבות'],
    ['מה מתעכב אצל החשמלאי', { do: 'list', trade: 'electrical', late: true }, '/tasks?bucket=electrical&overdue=true', 'הליקויים של חשמלאי באיחור'],
    ['איך נראית המסירה של דירה 3 בבניין 1', { do: 'page', page: 'handover', unit: 'דירה 3', building: 'בניין 1' }, '/units/b1-u3/handover', 'קחי אותי למסירות של דירה 3 בבניין 1'],
  ])('"%s"', (text, reading, url, said) => {
    const x = led(text, reading);
    expect(x.said).toBe(said);
    expect(x.go).toMatchObject({ kind: 'go', url: '/projects/P' + url });
    expect(x.go.note).toMatch(new RegExp(`${UNDERSTOOD}$`));              // she says that this is how she understood (the name of the place she opened says what)
    expect(x.go.url).toBe(hers(said).url);                               // … and it is exactly where typing that sentence takes
  });
  test('Zahi, 7.12 — companies named by their trade, a contact with a two-letter name, a word of praise at the start', () => {
    const Z = { buildings: [mk('b9', '9'), mk('b10', '10')], companies: companiesOf([{ id: 'cP', name: 'אינסטלטור', trade: 'plumbing', contact_name: 'עומאר' }, { id: 'cF', name: 'גמרים', trade: 'finishes', contact_name: 'הו' }]) };
    const his = (s) => answer(s, Z, 'P', [], PAGE);
    const text = 'אליפות, עכשיו תראי לי את הליקויים של האינסטלטור בבניין 10 בלבד';
    expect(his(text)).toMatchObject({ kind: 'ask', said: 'אליפות' });                         // today she stops at the word of praise
    const x = byReading(his(text), { do: 'list', trade: 'plumbing', building: '10' }, text, his);
    expect(x.said).toBe('הליקויים של אינסטלטור בבניין 10');
    expect(x.go.where).toBe('רשימת הליקויים: אינסטלטור · בניין 10');                        // a building that is called "10" is said "בניין 10"
    expect(x.go.url).toBe('/projects/P/tasks?building=b10&company=cP');                     // the company that is called "אינסטלטור": exactly as when he types it without the praise
    expect(x.go.url).toBe(his('עכשיו תראי לי את הליקויים של האינסטלטור בבניין 10 בלבד').url);
    expect(hers(sentenceOf(R({ trade: 'plumbing', building: '2' }))).url).toBe('/projects/P/tasks?bucket=plumbing&building=b2');   // … and in a project with no such company it is the trade
    const t2 = 'תראי לי מה הו עוד לא סגר'; const y = byReading(his(t2), { do: 'list', status: 'open', who: 'הו' }, t2, his);
    expect(y.said).toBe('הליקויים הפתוחים של הקבלן הו'); expect(y.go.url).toBe('/projects/P/tasks?statusChip=open&company=cF');
  });
  test('on top of the list that is open', () => {
    const open = LIST('?statusChip=open&company=co1');
    expect(went('ומה מזה בבניין 2', { do: 'list', more: true, building: '2' }, open)).toBe('/tasks?statusChip=open&building=b2&company=co1');
    expect(went('תצמצמי לי את זה לאינסטלציה', { do: 'list', more: true, trade: 'plumbing' }, open)).toBe('/tasks?statusChip=open&bucket=plumbing&company=co1');
    expect(went('עכשיו אותו דבר של קירור הצפון', { do: 'list', more: true, who: 'קירור הצפון' }, open)).toBe('/tasks?statusChip=open&company=co6');
    expect(went('תראי לי מה פתוח אצל האינסטלטור', { do: 'list', status: 'open', trade: 'plumbing' }, open)).toBe('/tasks?statusChip=open&bucket=plumbing');   // a whole new question: a new list
  });
  test('what her rules have to ask, she asks — about the sentence in her words', () => {
    const which = led('יש משהו פתוח בדירה 3', { do: 'list', status: 'open', unit: '3' });   // her own answer was "אלמד בקרוב": only a place to go replaces it
    expect(which).toBeNull();
    const pick = led('מה עוד לא סגרו בדירה 3', { do: 'list', status: 'open', unit: '3' });
    expect(pick.said).toBe('הליקויים הפתוחים בדירה 3'); expect(pick.show).toMatchObject({ kind: 'pick' }); expect(pick.show.text).toMatch(/^דירה 3 יש בכמה בניינים/);
    const name = led('מה נשאר פתוח אצל סולל בונה', { do: 'list', status: 'open', who: 'סולל בונה' });
    expect(name.show).toMatchObject({ kind: 'ask', said: 'סולל בונה' });
    const rest = led('מה אלקטרה סגרו השבוע', { do: 'list', status: 'closed', who: 'אלקטרה', rest: 'השבוע' });     // what the model could not place is not dropped: she asks about it
    expect(rest.said).toBe('הליקויים הסגורים של אלקטרה השבוע'); expect(rest.show).toMatchObject({ kind: 'ask', said: 'השבוע' });
    const floor = led('מה אלקטרה עוד לא תיקנו בקומה 2', { do: 'list', status: 'open', who: 'אלקטרה', floor: '2' });   // a filter she does not have yet: she says so, and opens nothing wider
    expect(floor.said).toBe('הליקויים הפתוחים של אלקטרה בקומה 2'); expect(floor.show).toEqual({ kind: 'say', text: LIST_TEXT.floor });
    for (const text of ['מה עוד לא סגרו בדירה 3', 'מה נשאר פתוח אצל סולל בונה', 'מה אלקטרה סגרו השבוע', 'מה אלקטרה עוד לא תיקנו בקומה 2', 'מה נשאר לנו לסגור בבניין 7']) expect(worthAsking(hers(text))).toBe(true);
  });
  test('a reading that says nothing new, or nothing at all, changes nothing', () => {
    expect(led('הליקויים של סולל בונה', { do: 'list', who: 'סולל בונה' })).toBeNull();   // the same sentence: her own question stays
    expect(led('מה נשאר פתוח אצל האינסטלטור', null)).toBeNull();
    expect(led('מה נשאר פתוח אצל האינסטלטור', { do: 'none' })).toBeNull();
    expect(led('איפה רואים מי לא עבר הדרכה', { do: 'page', page: 'safety' })).toBeNull();   // a page with no place: she goes there by its key (assistantModel.byModel)
  });
});

describe('"לא נכון" on what she read', () => {
  test('the sentence is remembered for one question only, and only that sentence', () => {
    expect(wasRejected('משפט')).toBe(false);
    rejectReading('משפט'); expect(wasRejected('משפט אחר')).toBe(false); expect(wasRejected('משפט')).toBe(false);   // asking about another sentence forgets it too
    rejectReading('משפט'); expect(wasRejected('משפט')).toBe(true); expect(wasRejected('משפט')).toBe(false);
    for (const odd of [null, undefined, 5, {}, ['משפט']]) { rejectReading(odd); expect(wasRejected(odd)).toBe(false); }
    expect(AGAIN).toBe('נסה לכתוב את זה במילים אחרות.');
  });
});

// #651 — with the sentence the window sends the NAMES of the project's buildings, and the model may say which of them the sentence names.
// The server answers with their places in the list that was sent: { buildings: [0, 2] } = the first and the third name.
describe('the buildings of the project go with the sentence, and a reading names them by their places in that list', () => {
  // a project like Zahi's: the buildings are called by a number alone; and one that is called by a name
  const Z = { buildings: [mk('b1', '9'), mk('b2', '10'), mk('b3', '11'), mk('b4', 'מגדל הים')], companies: S.companies };
  const NAMES = ['9', '10', '11', 'מגדל הים'];
  const zhers = (text, here, project = Z) => answer(text, project, 'P', [], here || PAGE);
  const zled = (text, reading, here, project = Z) => byReading(zhers(text, here, project), reading, text, (s) => zhers(s, here, project), project);
  const PLASTER = 'תראי לי בעיות בטיח רק עבור בניין 9', TWO = 'רק בבניין 9 ו-11';
  const numbered = (n) => ({ buildings: Array.from({ length: n }, (_, i) => mk(`b${i}`, String(i))), companies: S.companies });

  test('what goes with a sentence: the names of the buildings, in the order of the project — or nothing', () => {
    expect(namesOf(Z)).toEqual(NAMES);
    expect(JSON.stringify(namesOf(Z))).toBe('["9","10","11","מגדל הים"]');   // names only: no id, no floor, no apartment, no company
    expect(namesOf(S)).toEqual(['בניין 1', 'בניין 2']);
    expect(namesOf(numbered(60))).toHaveLength(60);
    expect(namesOf({ buildings: [mk('b1', 'א'.repeat(40))] })).toEqual(['א'.repeat(40)]);
    for (const none of [null, undefined, {}, { buildings: [] }, { buildings: 'x' }, { buildings: [mk('b1', '9'), { id: 'b2' }] }, { buildings: [mk('b1', '9'), null] },
      { buildings: [mk('b1', '9'), mk('b2', '  ')] }, { buildings: [mk('b1', 'א'.repeat(41))] }, numbered(61)]) expect(namesOf(none)).toBeNull();
  });
  test('Zahi, 11.12 — "בעיות בטיח רק עבור בניין 9": the word is searched for in all the defects of the building', () => {
    expect(worthReading(zhers(PLASTER))).toBe(true);
    expect(tidyReading({ do: 'list', buildings: [0], word: 'טיח' }, PLASTER, NAMES)).toEqual(R({ building: '9', word: 'טיח', buildings: [0] }));
    const x = zled(PLASTER, { do: 'list', buildings: [0], word: 'טיח' });
    expect(x.said).toBe('הליקויים בבניין 9 עם המילה טיח');
    expect(x.go).toMatchObject({ kind: 'go', url: '/projects/P/tasks?q=%D7%98%D7%99%D7%97&building=b1' });
    expect(x.go.note).toMatch(new RegExp(`${UNDERSTOOD}$`));
    expect(x.go.url).toBe(zhers(x.said).url);
  });
  test('a building that is called by a name, and a building that is called "בניין 1"', () => {
    const tower = zled('מה פתוח במגדל של הים', { do: 'list', status: 'open', buildings: [3] });
    expect(tower.go).toMatchObject({ url: '/projects/P/tasks?statusChip=open&building=b4' });
    expect(tower.said).toBe('הליקויים הפתוחים במגדל הים');                                  // her rules find a building that has a name by the name alone
    expect(zled('תראי לי את בקרת הביצוע של המגדל', { do: 'page', page: 'qc', buildings: [3] }).go.url).toBe('/projects/P/buildings/b4/qc');
    expect(tidyReading({ do: 'list', buildings: [1] }, 'מה יש בשני', namesOf(S))).toEqual(R({ building: '2', buildings: [1] }));
    expect(byReading(hers('מה יש בבניין השני'), { do: 'list', status: 'open', buildings: [1] }, 'מה יש בבניין השני', hers, S).go).toMatchObject({ url: '/projects/P/tasks?statusChip=open&building=b2' });
  });
  test('a name with a space too many is still that building: no name comes back, so nothing is compared as text', () => {
    const W = { buildings: [mk('b1', '9 '), mk('b2', ' מגדל  הים'), mk('b3', '11')], companies: S.companies };
    expect(namesOf(W)).toEqual(['9 ', ' מגדל  הים', '11']);
    expect(zled(PLASTER, { do: 'list', buildings: [0], word: 'טיח' }, null, W).go.url).toBe('/projects/P/tasks?q=%D7%98%D7%99%D7%97&building=b1');
    expect(zled('מה פתוח במגדל', { do: 'list', status: 'open', buildings: [1] }, null, W).go.url).toBe('/projects/P/tasks?statusChip=open&building=b2');
    expect(zled(TWO, { do: 'list', more: true, buildings: [0, 2] }, LIST('?statusChip=open'), W).show.options.map((o) => [o.label, o.url])).toEqual([
      ['בניין 9', '/projects/P/tasks?statusChip=open&building=b1'], ['בניין 11', '/projects/P/tasks?statusChip=open&building=b3']]);
  });
  test('Zahi, 11.12 — "רק בבניין 9 ו-11": she understands both, and asks which one to show — the same list for each', () => {
    const here = LIST('?statusChip=open');
    expect(zhers(TWO, here).kind).not.toBe('go');
    expect(worthReading(zhers(TWO, here))).toBe(true);
    const x = zled(TWO, { do: 'list', more: true, buildings: [0, 2] }, here);
    expect(x.said).toBe(TWO);                               // the field keeps what the person wrote
    expect(x.show).toMatchObject({ kind: 'pick', text: ONE_BUILDING, options: [
      { label: 'בניין 9', url: '/projects/P/tasks?statusChip=open&building=b1', note: UNDERSTOOD },
      { label: 'בניין 11', url: '/projects/P/tasks?statusChip=open&building=b3', note: UNDERSTOOD }] });
    for (const option of x.show.options) expect(typeof option.where === 'string' && option.where.length > 0).toBe(true);
    for (const option of x.show.options) expect(option).toMatchObject({ model: TWO, read: true });   // the place a button opens comes with "לא נכון", as every place she opens by a reading
    expect(x.go).toBeUndefined();
    // a building that is called by a name keeps its name on the button; the order is the order of the reading
    expect(zled('הפתוחים במגדל הים ובבניין 10', { do: 'list', status: 'open', buildings: [3, 1] }).show.options.map((o) => [o.label, o.url])).toEqual([
      ['מגדל הים', '/projects/P/tasks?statusChip=open&building=b4'], ['בניין 10', '/projects/P/tasks?statusChip=open&building=b2']]);
  });
  test('several buildings of a page: the same page of each', () => {
    const x = zled('תראי לי את בקרת הביצוע של 9 ושל 10', { do: 'page', page: 'qc', buildings: [0, 1] });
    expect(x.show.options.map((o) => [o.label, o.url])).toEqual([['בניין 9', '/projects/P/buildings/b1/qc'], ['בניין 10', '/projects/P/buildings/b2/qc']]);
  });
  test('several buildings of a page the whole project has one of: one place for all of them, and she goes there', () => {
    const x = zled('תראי לי את המסירות של 9 ושל 10', { do: 'page', page: 'handover', buildings: [0, 1] });
    expect(x.go.url).toBe('/projects/P/handover');
    expect(x.go.url).toBe(zhers('קחי אותי למסירות בבניין 9').url);
    expect(x.go.note).toMatch(new RegExp(`${UNDERSTOOD}$`));
    expect(x.show).toBeUndefined();
  });
  test.each([
    ['not a list', { do: 'list', buildings: 0 }], ['not a list', { do: 'list', buildings: { 0: 0 } }], ['an empty list', { do: 'list', buildings: [] }],
    ['a place outside the list', { do: 'list', buildings: [4] }], ['a place before the list', { do: 'list', buildings: [-1] }], ['a place twice', { do: 'list', buildings: [0, 0] }],
    ['a name instead of a place', { do: 'list', buildings: ['9'] }], ['a number written as text', { do: 'list', buildings: ['0'] }], ['half a place', { do: 'list', buildings: [0.5] }],
    ['a list instead of a place', { do: 'list', buildings: [[0]] }], ['true instead of a place', { do: 'list', buildings: [true] }],
    ['one bad place among good ones', { do: 'list', buildings: [0, 1, 'constructor'] }], ['a building named in both ways', { do: 'list', buildings: [0], building: '9' }],
    ['more than ten', { do: 'list', buildings: Array.from({ length: 11 }, (_, i) => i) }],
  ])('dropped whole — %s', (why, given) => {
    const project = why === 'more than ten' ? numbered(20) : Z;
    expect(tidyReading(given, PLASTER, namesOf(project))).toBeNull();
    expect(byReading(zhers(PLASTER, null, project), given, PLASTER, (s) => zhers(s, null, project), project)).toBeNull();
  });
  test('ten buildings may be named, and a window that sent no names believes no places', () => {
    expect(tidyReading({ do: 'list', buildings: Array.from({ length: 10 }, (_, i) => i) }, PLASTER, namesOf(numbered(20))).buildings).toHaveLength(10);
    for (const names of [undefined, null, [], 'x', { 0: '9' }]) expect(tidyReading({ do: 'list', buildings: [0] }, PLASTER, names)).toBeNull();
    const many = numbered(61);                                                       // a project that sends no names
    expect(byReading(zhers(PLASTER, null, many), { do: 'list', buildings: [9] }, PLASTER, (s) => zhers(s, null, many), many)).toBeNull();
    expect(tidyReading({ do: 'list', building: '9', word: 'טיח' }, PLASTER, NAMES)).toEqual(R({ building: '9', word: 'טיח' }));   // a piece of the sentence is still a way to name a building
    expect(tidyReading({ do: 'list', building: '9' }, PLASTER)).toEqual(R({ building: '9' }));                                   // … also from a server of before
    expect(zled(PLASTER, { do: 'list', building: '9', word: 'טיח' }).go.url).toBe('/projects/P/tasks?q=%D7%98%D7%99%D7%97&building=b1');
  });
  test('a button leads to its own building — never to another one her rules find under the same words', () => {
    // "9" and "בניין 9": both are said "בבניין 9", and her rules can go to one of them at most
    const twins = { buildings: [mk('b1', '9'), mk('b2', 'בניין 9'), mk('b3', '11')], companies: S.companies };
    let reached = 0;
    for (const at of [0, 1]) {
      const x = zled('מה פתוח בתשע', { do: 'list', status: 'open', buildings: [at] }, null, twins);
      if (x && x.go) { reached += 1; expect(x.go.url).toBe(`/projects/P/tasks?statusChip=open&building=${twins.buildings[at].id}`); }
    }
    expect(reached).toBeLessThan(2);
    expect(zled('מה פתוח בשני התשע', { do: 'list', status: 'open', buildings: [0, 1] }, null, twins)).toBeNull();
    expect(zled('תראי לי את בקרת הביצוע של שניהם', { do: 'page', page: 'qc', buildings: [1, 0] }, null, twins)).toBeNull();
    expect(zled('מה פתוח ב-11', { do: 'list', status: 'open', buildings: [2] }, null, twins).go.url).toBe('/projects/P/tasks?statusChip=open&building=b3');
  });
  test('a building her rules cannot reach by its name gives no button — never a button to nowhere', () => {
    const hard = { buildings: [...Z.buildings, mk('b5', 'B-2')], companies: S.companies };
    expect(zled(TWO, { do: 'list', more: true, buildings: [0, 4] }, LIST('?statusChip=open'), hard)).toBeNull();
    const one = zled('מה פתוח בבי שתיים', { do: 'list', status: 'open', buildings: [4] }, null, hard);   // one such building: her own question about it, or nothing — never a place
    expect(one === null || (one.go === undefined && ['ask', 'say', 'pick'].includes(one.show.kind))).toBe(true);
  });
  test('the names on the buttons are text, whatever a building is called', () => {
    const odd = { buildings: [mk('b1', '<img src=x onerror=alert(1)>'), mk('b2', '10')], companies: S.companies };
    const x = zled('הכל ב-10 ובשני', { do: 'list', buildings: [1, 0] }, null, odd);
    if (x) for (const o of x.show.options) { expect(typeof o.label).toBe('string'); expect(o.url.startsWith('/projects/P/')).toBe(true); }
  });
});
