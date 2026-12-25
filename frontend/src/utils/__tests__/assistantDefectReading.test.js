// #674b — the AI model read a new defect: her own rules make the draft of it, and the fault is the person's own words.
import { answer } from '../assistantGo';
import { draftOf, amend, DRAFT_TEXT } from '../assistantDraft';
import { parseCommand } from '../assistantParser';
import { getBucketForTrade } from '../categoryBuckets';
import { tidyReading, byReading } from '../assistantReading';
import { tidyDefect, defectSaid, draftByReading, TRADE_WORD, PRIORITY_WORD } from '../assistantDefectReading';

const mk = (id, name, first) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [0, 1, 2, 3].map((k) => ({ id: `${id}-u${first + (f - 1) * 4 + k}`, unit_no: String(first + (f - 1) * 4 + k) })) })) });
const BUILDINGS = [mk('b1', 'בניין 1', 1), mk('b2', 'בניין 2', 1), mk('b3', 'מגדל הים', 21)];   // apartments 1-8 are in two buildings; 21-28 only in the tower
const COMPANIES = [
  { id: 'c-al', name: 'אלומיניום טופ', label: 'אלומיניום טופ בע"מ', trade: 'aluminum', contact_name: null },
  { id: 'c-el', name: 'אור חשמל', label: 'אור חשמל', trade: 'electrical', contact_name: 'דני' },
  { id: 'c-pl', name: 'צנרת כהן', label: 'צנרת כהן', trade: 'plumbing', contact_name: null },
  { id: 'c-ca', name: 'נגריית האלון', label: 'נגריית האלון', trade: 'carpentry', contact_name: null },
  { id: 'c-pa', name: 'צבעי השרון', label: 'צבעי השרון', trade: 'painting', contact_name: null },
];
const PEOPLE = [{ user_id: 'u-ah', name: 'אהרון לוי', company_id: 'c-al' }, { user_id: 'u-da', name: 'דוד מזרחי', company_id: 'c-al' }, { user_id: 'u-yo', name: 'יוסי אבוטבול', company_id: 'c-el' },
  { user_id: 'u-sh', name: 'שמעון כהן', company_id: 'c-pl' }, { user_id: 'u-y2', name: 'יוסי בן דוד', company_id: 'c-pl' }, { user_id: 'u-mo', name: 'משה נגר', company_id: 'c-ca' }];
const S = { buildings: BUILDINGS, companies: COMPANIES, contractors: PEOPLE };
const NAMES = ['בניין 1', 'בניין 2', 'מגדל הים'];
const read = (sentence) => answer(sentence, S, 'P');
// what she shows for the sentence `text` when the model read it as `reading`
const by = (text, reading) => { const a = answer(text, S, 'P'); return draftByReading(a, draftOf(a, 'P', S, text), reading, text, read, S, 'P'); };
const rows = (d) => Object.fromEntries(d.rows.map((r) => [r.key, r.value]));

const A = 'תרשמי שבדירה 5 בבניין 1 הדלת של הממ"ד לא נסגרת טוב, נגר';
const B = 'בבניין 1 דירה 3 שקע חשמל שרוף בסלון, זה מסוכן, צריך לטפל היום';
const READ_A = { do: 'defect', unit: '5', trade: 'carpentry_kitchen', what: ['הדלת של הממ"ד לא נסגרת טוב'], buildings: [0] };
const READ_B = { do: 'defect', unit: '3', trade: 'electrical', priority: 'high', what: ['שקע חשמל שרוף בסלון'], buildings: [0] };

describe('the words she says a reading in', () => {
  test('the trades of the server, each in a word her rules read back to the same kind of work', () => {
    expect(Object.keys(TRADE_WORD)).toEqual(['electrical', 'plumbing', 'painting', 'carpentry_kitchen', 'bathroom_cabinets', 'finishes', 'structural', 'aluminum', 'metalwork', 'flooring', 'hvac', 'glazing', 'doors']);
    for (const [key, word] of Object.entries(TRADE_WORD)) {
      const r = parseCommand(`ליקוי בבניין 1 דירה 5, תחום ${word}`, { buildings: BUILDINGS, companies: [], contractors: [], learned: [], habits: {} });
      expect([key, r.intent, getBucketForTrade(r.category), r.title]).toEqual([key, 'new', key, '']);
    }
  });

  test('how urgent, each in a word her rules read back to the same key', () => {
    expect(Object.keys(PRIORITY_WORD)).toEqual(['low', 'medium', 'high', 'critical']);
    for (const [key, word] of Object.entries(PRIORITY_WORD)) {
      const r = parseCommand(`ליקוי בבניין 1 דירה 5, דחיפות ${word}`, { buildings: BUILDINGS, companies: [], contractors: [], learned: [], habits: {} });
      expect([key, r.priority, r.title]).toEqual([key, key, '']);
    }
  });

  test('the sentence', () => {
    const r = tidyDefect({ do: 'defect', unit: '5', building: '1', trade: 'electrical', priority: 'high', safety: true, who: 'אהרון', what: ['הדלת'] }, 'הדלת בדירה 5 בבניין 1 אצל אהרון', null);
    expect(defectSaid(r, 'בבניין 1', true, true)).toBe('ליקוי בטיחות בבניין 1 דירה 5, תחום חשמל, דחיפות גבוהה, לשייך לאהרון');
    expect(defectSaid(r, 'בבניין 1', false, true)).toBe('ליקוי בטיחות בבניין 1 דירה 5, דחיפות גבוהה, לשייך לאהרון');
    expect(defectSaid(r, '', true, false)).toBe('ליקוי בטיחות בדירה 5, תחום חשמל, דחיפות גבוהה');
    expect(defectSaid({ ...r, unit: null, safety: false, priority: null }, '', true, false)).toBe('ליקוי, תחום חשמל');
    expect(defectSaid(r, 'בבניין 1', true, true)).not.toContain('הדלת');   // the fault never goes through her rules
  });
});

describe('the reading as she may use it', () => {
  const T = 'הדלת בדירה 5 בבניין 1 בקומה 2 לא נסגרת טוב, נגר, דחוף, תעבירי למשה';
  const tidy = (reading, names = NAMES) => tidyDefect(reading, T, names);

  test('what is read', () => {
    expect(tidy({ do: 'defect' })).toEqual({ trade: null, priority: null, safety: false, at: null, what: null, who: null, building: null, unit: null, floor: null });
    expect(tidy({ do: 'defect', unit: '5', building: '1', floor: '2', trade: 'carpentry_kitchen', priority: 'high', safety: true, who: 'משה', what: ['הדלת', 'לא נסגרת טוב'] }))
      .toEqual({ trade: 'carpentry_kitchen', priority: 'high', safety: true, at: null, what: 'הדלת לא נסגרת טוב', who: 'משה', building: '1', unit: '5', floor: '2' });
    expect(tidy({ do: 'defect', unit: 'בדירה 5', building: 'בניין 1', buildings: [] })).toMatchObject({ unit: '5', building: '1', at: null });   // the word itself is hers to say
    expect(tidy({ do: 'defect', buildings: [1], unit: '5' })).toMatchObject({ at: 1, building: null, unit: '5' });
    expect(tidy({ do: 'defect', what: 'לא נסגרת טוב' }).what).toBe('לא נסגרת טוב');                       // one piece may come as plain text
    expect(tidy({ do: 'defect', what: ['  לא   נסגרת טוב, '] }).what).toBe('לא נסגרת טוב');                // the marks at its two ends are not part of the text
    expect(tidy({ do: 'defect', what: ['הדלת', 'לא נסגרת', 'טוב'] }).what).toBe('הדלת לא נסגרת טוב');
    expect(tidy({ do: 'defect', what: [], status: null, late: false, word: '', rest: null, safety: 'true', priority: null })).toMatchObject({ what: null, safety: false, priority: null });
    expect(tidy({ do: 'defect', what: [', '] }).what).toBe(null);
  });

  test.each([
    [null], ['defect'], [['defect']], [{}], [{ do: 'list' }], [{ do: 'page', page: 'safety' }], [{ do: 'none' }], [{ do: 'Defect' }],
    // a key that is not hers
    [{ do: 'defect', trade: 'general' }], [{ do: 'defect', trade: 'נגר' }], [{ do: 'defect', trade: 5 }], [{ do: 'defect', priority: 'urgent' }], [{ do: 'defect', priority: 'דחוף' }], [{ do: 'defect', priority: ['high'] }],
    // two requests mixed into one
    [{ do: 'defect', status: 'open' }], [{ do: 'defect', late: true }], [{ do: 'defect', more: true }], [{ do: 'defect', word: 'הדלת' }], [{ do: 'defect', rest: 'דחוף' }], [{ do: 'defect', page: 'defects' }],
    // a piece that is not text of the sentence, or is too long
    [{ do: 'defect', unit: '6' }], [{ do: 'defect', who: 'אהרון' }], [{ do: 'defect', building: '3' }], [{ do: 'defect', floor: '9' }], [{ do: 'defect', unit: 5 }], [{ do: 'defect', who: ['משה'] }],
    [{ do: 'defect', unit: 'דירה 5 בבניין 1' }], [{ do: 'defect', who: 'הדלת בדירה 5 בבניין 1 בקומה 2 לא נסגרת טוב' }],
    // what she would say inside her own sentence is a name or a number only
    [{ do: 'defect', unit: '5 בבניין' }], [{ do: 'defect', who: 'דירה 5' }], [{ do: 'defect', who: 'בבניין 1' }], [{ do: 'defect', who: 'טוב, נגר' }], [{ do: 'defect', building: '1 בקומה 2' }],
    // the fault: pieces of the sentence, in its order, one to three, 160 characters together
    [{ do: 'defect', what: ['הדלת נשברה'] }], [{ do: 'defect', what: ['הדלת לא נסגרת טוב'] }], [{ do: 'defect', what: ['לא נסגרת טוב', 'הדלת'] }], [{ do: 'defect', what: ['הדלת', 'הדלת'] }],
    [{ do: 'defect', what: ['לא נסגרת', 'נסגרת טוב'] }], [{ do: 'defect', what: ['הדלת', 'לא', 'נסגרת', 'טוב'] }], [{ do: 'defect', what: [5] }], [{ do: 'defect', what: ['הדלת', ''] }],
    [{ do: 'defect', what: 5 }], [{ do: 'defect', what: true }], [{ do: 'defect', what: { 0: 'הדלת' } }], [{ do: 'defect', what: ['<b>הדלת'] }],
    // one building, by its place in the list that was sent — and in one way only
    [{ do: 'defect', buildings: [0, 1] }], [{ do: 'defect', buildings: [3] }], [{ do: 'defect', buildings: [-1] }], [{ do: 'defect', buildings: ['בניין 1'] }], [{ do: 'defect', buildings: [0.5] }],
    [{ do: 'defect', buildings: 0 }], [{ do: 'defect', buildings: [0], building: '1' }],
  ])('what is not such a reading is dropped whole: %j', (reading) => {
    expect(tidy(reading)).toBe(null);
  });

  test('a building of the list only when a list went with the sentence; and the length of the fault', () => {
    expect(tidy({ do: 'defect', buildings: [0] }, null)).toBe(null);
    const long = `${'א'.repeat(100)} ${'ב'.repeat(60)} ${'ג'.repeat(30)}`;
    expect(tidyDefect({ do: 'defect', what: ['א'.repeat(100), 'ב'.repeat(60)] }, long, null).what).toHaveLength(161);   // 160 characters of the sentence, and the space between the two
    expect(tidyDefect({ do: 'defect', what: ['א'.repeat(100), 'ב'.repeat(60), 'ג'] }, long, null)).toBe(null);
    expect(tidyDefect({ do: 'defect', what: ['AC', 'broken'] }, 'the ac in unit 5 is Broken', null).what).toBe('AC broken');
  });

  test('how long a piece may be', () => {
    const name = `${'אב '.repeat(13)}אבג`;   // 42 characters
    expect(tidyDefect({ do: 'defect', who: name }, `ליקוי אצל ${name}`, null)).toBe(null);
    expect(tidyDefect({ do: 'defect', who: name.slice(0, 38) }, `ליקוי אצל ${name}`, null).who).toHaveLength(38);
    expect(tidyDefect({ do: 'defect', unit: '1234567890123' }, 'ליקוי בדירה 1234567890123', null)).toBe(null);
    expect(tidyDefect({ do: 'defect', unit: '123456789012' }, 'ליקוי בדירה 1234567890123', null).unit).toBe('123456789012');
    expect(tidyDefect({ do: 'defect', building: 'ב'.repeat(21) }, `ליקוי בבניין ${'ב'.repeat(21)}`, null)).toBe(null);
    expect(tidyDefect({ do: 'defect', building: 'ב'.repeat(20) }, `ליקוי בבניין ${'ב'.repeat(21)}`, null).building).toHaveLength(20);
  });

  test('the window of before this step drops such a reading, so the two never answer the same sentence', () => {
    expect(tidyReading(READ_A, A, NAMES)).toBe(null);
    expect(byReading(answer(A, S, 'P'), READ_A, A, read, S)).toBe(null);
    expect(by(A, { do: 'list', status: 'open', buildings: [0] })).toBe(null);
    expect(by(A, { do: 'page', page: 'safety' })).toBe(null);
    expect(by(A, null)).toBe(null);
  });
});

describe('her draft of a reading', () => {
  test('a sentence her rules stopped at: the draft, with the fault in the words of the person', () => {
    expect(answer(A, S, 'P').kind).toBe('ask');   // 'לא הכרתי את "תרשמי"'
    const d = by(A, READ_A);
    expect(d.kind).toBe('draft');
    expect(rows(d)).toEqual({ place: 'בניין 1 · קומה 2 · דירה 5', category: 'נגרות', priority: null, title: 'הדלת של הממ"ד לא נסגרת טוב', company: 'נגריית האלון', person: 'משה נגר' });
    expect(d.said).toBe(A);                         // "ביטול" puts the person's own sentence back into her field
    expect(d.draft).toEqual({ projectId: 'P', unitId: 'b1-u5', viola: true, category: 'carpentry', title: 'הדלת של הממ"ד לא נסגרת טוב', companyId: 'c-ca', assigneeId: 'u-mo' });
    expect(d.url).toBe('/projects/P/units/b1-u5/defects?reopenDefect=1');
  });

  test('a sentence her rules made a poor draft of: the draft of the reading takes its place', () => {
    const a = answer(B, S, 'P'), own = draftOf(a, 'P', S, B);
    expect([own.kind, own.sure, rows(own).category, rows(own).priority, rows(own).company]).toEqual(['draft', false, null, null, null]);
    const d = by(B, READ_B);
    expect(rows(d)).toEqual({ place: 'בניין 1 · קומה 1 · דירה 3', category: 'חשמל', priority: 'גבוה', title: 'שקע חשמל שרוף בסלון', company: 'אור חשמל', person: 'יוסי אבוטבול' });
    // without the fault itself the reading adds nothing to her own draft: hers stays
    expect(by(B, { ...READ_B, what: undefined })).toBe(null);
    expect(by(B, { do: 'defect', buildings: [0], what: ['שקע חשמל שרוף בסלון'] })).toBe(null);   // no apartment in the reading, and her own draft has one
  });

  test('a fault that is told in two pieces, not urgent, and somebody who was named', () => {
    const text = 'הברז בדירה 7 בבניין 2 מטפטף, לא דחוף, תעבירי לשמעון';
    const d = by(text, { do: 'defect', unit: '7', buildings: [1], trade: 'plumbing', priority: 'low', what: ['הברז', 'מטפטף'], who: 'שמעון' });
    expect(rows(d)).toEqual({ place: 'בניין 2 · קומה 2 · דירה 7', category: 'אינסטלציה', priority: 'נמוך', title: 'הברז מטפטף', company: 'צנרת כהן', person: 'שמעון כהן' });
  });

  test('who it is for', () => {
    const text = 'בבניין 1 דירה 5 הברז מטפטף, תעבירי לאהרון או ליוסי או לפלוני או לאור חשמל או לדני';
    const base = { do: 'defect', unit: '5', buildings: [0], what: ['הברז מטפטף'] };
    const who = (reading) => { const d = by(text, { ...base, ...reading }), v = rows(d); return [v.category, v.company, v.person, v.title]; };
    expect(who({ trade: 'plumbing' })).toEqual(['אינסטלציה', 'צנרת כהן', null, 'הברז מטפטף']);                          // two registered contractors: the person chooses
    expect(who({ trade: 'plumbing', who: 'יוסי' })).toEqual(['אינסטלציה', 'צנרת כהן', 'יוסי בן דוד', 'הברז מטפטף']);      // the Yossi of that trade
    expect(who({ trade: 'electrical', who: 'יוסי' })).toEqual(['חשמל', 'אור חשמל', 'יוסי אבוטבול', 'הברז מטפטף']);
    expect(who({ who: 'יוסי' })).toEqual([null, null, undefined, 'הברז מטפטף']);                                          // two people have that name: nobody is guessed
    expect(who({ who: 'אהרון' })).toEqual(['אלומיניום', 'אלומיניום טופ בע"מ', 'אהרון לוי', 'הברז מטפטף']);
    expect(who({ trade: 'plumbing', who: 'אהרון' })).toEqual(['אלומיניום', 'אלומיניום טופ בע"מ', 'אהרון לוי', 'הברז מטפטף']);   // he was named in so many words: he, and not the trade
    expect(who({ who: 'אור חשמל' })).toEqual(['חשמל', 'אור חשמל', 'יוסי אבוטבול', 'הברז מטפטף']);                        // a company by its name
    expect(who({ who: 'דני' })).toEqual(['חשמל', 'אור חשמל', 'יוסי אבוטבול', 'הברז מטפטף']);                             // … and by its contact
    expect(who({ trade: 'plumbing', who: 'פלוני' })).toEqual(['אינסטלציה', 'צנרת כהן', null, 'הברז מטפטף']);              // a name nobody has: it is left out, never glued to the text
    expect(who({ who: 'פלוני' })).toEqual([null, null, undefined, 'הברז מטפטף']);
  });

  test('where it is', () => {
    const d = by('תרשמי שבמגדל הים בדירה 22 יש סדק בתקרה', { do: 'defect', unit: '22', buildings: [2], what: ['סדק בתקרה'] });       // a building that is called by a name
    expect([d.kind, rows(d).place, rows(d).title]).toEqual(['draft', 'מגדל הים · קומה 1 · דירה 22', 'סדק בתקרה']);
    const n = by('תרשמי משהו במגדל הים בדירה 22', { do: 'defect', unit: '22', buildings: [2] });                                       // no fault was told: no word of her own sentence is left as the text
    expect([n.kind, rows(n).place, rows(n).title]).toEqual(['draft', 'מגדל הים · קומה 1 · דירה 22', null]);
    const p = by('תרשמי שבבניין 2 בדירה 7 יש סדק בתקרה', { do: 'defect', unit: '7', building: '2', what: ['סדק בתקרה'] });           // the building as a piece of the sentence
    expect([p.kind, rows(p).place]).toEqual(['draft', 'בניין 2 · קומה 2 · דירה 7']);
    const u = by('תרשמי שבדירה 22 יש סדק בתקרה', { do: 'defect', unit: '22', what: ['סדק בתקרה'] });                                  // an apartment only one building has
    expect([u.kind, rows(u).place]).toEqual(['draft', 'מגדל הים · קומה 1 · דירה 22']);
    // an apartment number two buildings have: which building? Each button is the draft for that building, with the fault in it
    const q = by('תרשמי שבדירה 5 הדלת לא נסגרת', { do: 'defect', unit: '5', trade: 'carpentry_kitchen', what: ['הדלת לא נסגרת'] });
    expect([q.kind, q.text, q.options.map((o) => [o.label, o.kind, rows(o).place, rows(o).title, rows(o).company])]).toEqual(['pick', 'דירה 5 יש בכמה בניינים. באיזה בניין?',
      [['בניין 1', 'draft', 'בניין 1 · קומה 2 · דירה 5', 'הדלת לא נסגרת', 'נגריית האלון'], ['בניין 2', 'draft', 'בניין 2 · קומה 2 · דירה 5', 'הדלת לא נסגרת', 'נגריית האלון']]]);
    // nothing to prepare a defect for: she says what is missing, or what she did not find — in her own words
    expect(by('תרשמי שיש נזילה בתקרה של החניון', { do: 'defect', trade: 'plumbing', what: ['נזילה בתקרה של החניון'] })).toMatchObject({ kind: 'later', text: DRAFT_TEXT.noUnit });
    expect(by('תרשמי שבבניין 1 בדירה 55 יש סדק', { do: 'defect', unit: '55', buildings: [0], what: ['סדק'] })).toMatchObject({ kind: 'say', text: 'לא מצאתי דירה 55 בבניין 1.' });
    expect(by('תרשמי שבבניין 9 בדירה 5 יש סדק', { do: 'defect', unit: '5', building: '9', what: ['סדק'] }).text).toMatch(/^לא מצאתי בניין 9 בפרויקט\./);
  });

  test('a word inside the fault is never an order to her', () => {
    const text = 'בבניין 1 בדירה 3 יש סדק ליד דירה 6, דחוף לבדוק עם החשמלאי של אור חשמל';
    const a = answer(text, S, 'P');
    expect(draftOf(a, 'P', S, text)).toMatchObject({ kind: 'say', text: DRAFT_TEXT.twoUnits });   // her own rules: two apartments in one sentence
    const d = by(text, { do: 'defect', unit: '3', buildings: [0], what: ['סדק ליד דירה 6', 'דחוף לבדוק עם החשמלאי של אור חשמל'] });
    expect(rows(d)).toEqual({ place: 'בניין 1 · קומה 1 · דירה 3', category: null, priority: null, title: 'סדק ליד דירה 6 דחוף לבדוק עם החשמלאי של אור חשמל', company: null });
  });

  test('safety, and a row that is fixed afterwards', () => {
    const d = by(B, { ...READ_B, safety: true });
    expect(rows(d).safety).toBe('יסומן כליקוי בטיחות');
    expect(d.draft.is_safety).toBe(true);
    const fixed = amend(d, { priority: 'low' }, S, 'P');
    expect([rows(fixed).priority, rows(fixed).title, rows(fixed).company, fixed.said]).toEqual(['נמוך', 'שקע חשמל שרוף בסלון', 'אור חשמל', B]);
  });

  test('a project that was not loaded, or a reading that is not of this project: nothing', () => {
    const a = answer(A, null, 'P');
    expect(draftByReading(a, draftOf(a, 'P', null, A), READ_A, A, (s) => answer(s, null, 'P'), null, 'P')).toBe(null);
    expect(by(A, { ...READ_A, buildings: [7] })).toBe(null);
  });
});

describe('her own rules: "לא דחוף" is not urgent (#674b)', () => {
  const project = { buildings: BUILDINGS, companies: COMPANIES, contractors: [], learned: [], habits: {} };
  const parsed = (text) => { const r = parseCommand(text, project); return [r.intent, r.priority, r.title]; };

  test('with "לא" right before it', () => {
    expect(parsed('ליקוי בבניין 1 דירה 5, הצבע מתקלף בחדר ילדים, לא דחוף')).toEqual(['new', 'low', 'הצבע מתקלף בחדר ילדים']);
    expect(parsed('בניין 2 דירה 2 הצבע מתקלף בחדר ילדים, לא דחוף')).toEqual(['new', 'low', 'הצבע מתקלף בחדר ילדים']);
    expect(parsed('ליקוי בבניין 1 דירה 5, סדק בקיר, לא קריטי')).toEqual(['new', 'low', 'סדק בקיר']);
    expect(parsed('ליקוי בבניין 1 דירה 5, לא דחופה, נזילה בכיור')).toEqual(['new', 'low', 'נזילה בכיור']);
  });

  test('and as it always was without it', () => {
    expect(parsed('ליקוי בבניין 1 דירה 5, הצבע מתקלף בחדר ילדים, דחוף')).toEqual(['new', 'high', 'הצבע מתקלף בחדר ילדים']);
    expect(parsed('ליקוי בבניין 1 דירה 5, סדק בקיר, קריטי')).toEqual(['new', 'critical', 'סדק בקיר']);
    expect(parsed('ליקוי בבניין 1 דירה 5, החלון לא נסגר, דחוף')).toEqual(['new', 'high', 'החלון לא נסגר']);   // the "לא" of the fault is not next to it
    expect(parsed('ליקוי בבניין 1 דירה 5, החלון לא נסגר')).toEqual(['new', null, 'החלון לא נסגר']);
  });
});
