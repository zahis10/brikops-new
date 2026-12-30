// #693 — a company of the project is named exactly as a trade is said ("אינסטלציה", "חשמל"). Zahi's "מגדלי הדמו" has one, and on 30.12 that made her drop a whole
// reading of the AI model: the model had answered everything (a new defect, plumbing, apartment 7, building A, by the line of her notebook), her rules read
// their own words "…, תחום אינסטלציה" as the name of the company, and she asked "באיזה בניין?". Zahi: "גרוע מאוד שזה ככה ולא רציני, אנשים יתייאשו". Kept here:
//   1. what the model understood goes into the draft as it is — a key is put in as a person fixes a row, and is never said as a word and read back;
//   2. her own key words keep their meaning next to such a name, also in a sentence a person types;
//   3. a line of her notebook that told the building still answers her question, when her rules made no draft of the reading.
import { answer } from '../assistantGo';
import { draftOf, amend } from '../assistantDraft';
import { parseCommand } from '../assistantParser';
import { getBucketForTrade } from '../categoryBuckets';
import { draftByReading, categoryOf, TRADE_WORD, PRIORITY_WORD } from '../assistantDefectReading';
import { withKnown, pressedBy, pointedOf } from '../assistantOwnPlace';

const mk = (id, name, first) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [0, 1, 2, 3].map((k) => ({ id: `${id}-u${first + (f - 1) * 4 + k}`, unit_no: String(first + (f - 1) * 4 + k) })) })) });
const BUILDINGS = [mk('b4', 'בניין 4 a', 1), mk('bA', 'בניין A', 1), mk('bC', 'בניין C', 21)];   // as in Zahi's project: apartment 7 is in two buildings; 21-28 are in one only
const co = (id, name, trade) => ({ id, name, label: name, trade, contact_name: null });
const project = (companies, contractors) => ({ buildings: BUILDINGS, companies, contractors: contractors || [] });
const HIS = project([co('c-in', 'אינסטלציה', null)]);   // the company has no trade of its own
const LINE = 'אני אחראי על בניין A';
const SAID = 'הברז בדירה 7 בבניין שאני אחראי עליו תקול';
const READING = { do: 'defect', trade: 'plumbing', unit: '7', what: ['הברז', 'תקול'], buildings: [1], by: LINE };   // what the server gave her window on 30.12, as its own record holds it
// what her window shows for the sentence `text` when the model read it as `reading` (AssistantSheet.send, the usual way)
const shown = (S, text, reading, learned) => {
  const read = (t) => answer(t, S, 'P', learned || []);
  const a = read(text), made = draftOf(a, 'P', S, text);
  return withKnown(draftByReading(a, made, reading, text, read, S, 'P') || made || a, reading, S, text);
};
const rows = (d) => Object.fromEntries(d.rows.map((r) => [r.key, r.value]));
const ONE = 'בדירה 21 יש תקלה';   // an apartment that is in one building: her rules make a draft of it by themselves
const one = (more) => ({ do: 'defect', unit: '21', what: ['יש תקלה'], ...more });

describe('the reading of 30.12, in a project that has a company named "אינסטלציה"', () => {
  test('her own rules ask which building — and the reading gives the draft in building A, with all the model understood and the line she leaned on', () => {
    const a = answer(SAID, HIS, 'P'), made = draftOf(a, 'P', HIS, SAID);
    expect([made.kind, made.options.map((o) => o.label)]).toEqual(['pick', ['בניין 4 a', 'בניין A']]);
    const d = shown(HIS, SAID, READING);
    expect([d.kind, d.fields.buildingId, d.fields.category, d.fields.title, d.fields.companyId, d.leaned]).toEqual(['draft', 'bA', 'plumbing', 'הברז תקול', null, { text: LINE }]);
    expect(rows(d)).toEqual({ place: 'בניין A · קומה 2 · דירה 7', category: 'אינסטלציה', priority: null, title: 'הברז תקול', company: null });
  });
  test('no building in the sentence: every button of her question holds the trade and the fault, and the user\'s own building is pressed', () => {
    const text = 'הברז בדירה 7 מטפטף', reading = { do: 'defect', trade: 'plumbing', unit: '7', what: ['הברז', 'מטפטף'] };
    const q = shown(HIS, text, reading);
    expect([q.kind, q.options.map((o) => [o.label, o.fields.category, o.fields.title, o.fields.companyId])]).toEqual(['pick', [['בניין 4 a', 'plumbing', 'הברז מטפטף', null], ['בניין A', 'plumbing', 'הברז מטפטף', null]]]);
    const d = shown(HIS, text, { ...reading, own: [1], by: LINE });
    expect([d.kind, d.fields.buildingId, d.fields.category, d.fields.title, d.leaned]).toEqual(['draft', 'bA', 'plumbing', 'הברז מטפטף', { text: LINE }]);
  });
  test('when the company that is named as the trade is of that trade, it comes with the trade — as the only company of a trade always does', () => {
    const d = shown(project([co('c-in', 'אינסטלציה', 'plumbing')]), SAID, READING);
    expect([d.fields.buildingId, d.fields.category, d.fields.companyId, rows(d).company]).toEqual(['bA', 'plumbing', 'c-in', 'אינסטלציה']);
  });
});

describe('every key of a reading, in a project with a company named exactly as she would say that key', () => {
  test('each trade: the draft holds the model\'s trade and its fault, and the company is not taken for it', () => {
    for (const [key, word] of Object.entries(TRADE_WORD)) {
      const d = shown(project([co('c', word, null)]), ONE, one({ trade: key }));
      expect([key, d.kind, d.fields.category, d.fields.title, d.fields.companyId]).toEqual([key, 'draft', categoryOf(key), 'יש תקלה', null]);
      const own = shown(project([co('c', word, key)]), ONE, one({ trade: key }));   // … and with that trade of its own, it is the company of the trade
      expect([key, getBucketForTrade(own.fields.category), own.fields.title, own.fields.companyId]).toEqual([key, getBucketForTrade(key), 'יש תקלה', 'c']);
    }
  });
  test('each urgency, and safety', () => {
    for (const [key, word] of Object.entries(PRIORITY_WORD)) {
      const d = shown(project([co('c', word, null)]), ONE, one({ priority: key }));
      expect([key, d.kind, d.fields.priority, d.fields.title, d.fields.companyId]).toEqual([key, 'draft', key, 'יש תקלה', null]);
    }
    const d = shown(project([co('c', 'בטיחות', null)]), ONE, one({ safety: true, trade: 'metalwork', priority: 'critical' }));
    expect([d.fields.is_safety, d.fields.category, d.fields.priority, d.fields.title, d.fields.companyId, rows(d).safety]).toEqual([true, 'metalwork', 'critical', 'יש תקלה', null, 'יסומן כליקוי בטיחות']);
  });
  test('a word the site taught her does not change a key of the model: the key is never said as a word', () => {
    const taught = [{ phrase: 'אינסטלציה', kind: 'category', value: 'electrical' }];   // on this device "אינסטלציה" was taught as another trade
    expect(parseCommand('ליקוי בבניין C דירה 21, תחום אינסטלציה', { buildings: BUILDINGS, companies: [], contractors: [], learned: taught, habits: {} }).category).toBe('electrical');
    expect(shown(project([]), ONE, one({ trade: 'plumbing' }), taught).fields.category).toBe('plumbing');
  });
  test('the category a trade is put in as is the one her own word for it is read as (nothing a person sees moved)', () => {
    for (const [key, word] of Object.entries(TRADE_WORD)) {
      const r = parseCommand(`ליקוי בבניין C דירה 21, תחום ${word}`, { buildings: BUILDINGS, companies: [], contractors: [], learned: [], habits: {} });
      expect([key, categoryOf(key)]).toEqual([key, r.category]);
    }
    expect(categoryOf('carpentry_kitchen')).toBe('carpentry');
  });
  test('what her rules are asked to read: the place, and nothing else — a key of the reading is never said to them', () => {
    const said = [], S = project([co('c-pl', 'צנרת כהן', 'plumbing')], [{ user_id: 'u-sh', name: 'שמעון כהן', company_id: 'c-pl' }]);
    const read = (t) => { said.push(t); return answer(t, S, 'P'); };
    const by = (text, reading) => { const a = answer(text, S, 'P'); said.length = 0; draftByReading(a, draftOf(a, 'P', S, text), reading, text, read, S, 'P'); return [...said]; };
    expect(by(SAID, { ...READING, priority: 'high', safety: true })).toEqual(['ליקוי בבניין A דירה 7']);
    expect(by('הברז בדירה 7 מטפטף', { do: 'defect', trade: 'plumbing', priority: 'low', unit: '7', what: ['הברז', 'מטפטף'] })).toEqual(['ליקוי בדירה 7']);
    // a person has to be found, and her rules choose him by the trade: it is said next to his name, and only there
    expect(by('הברז בדירה 21 מטפטף, תעבירי לשמעון', { do: 'defect', trade: 'plumbing', priority: 'low', unit: '21', what: ['הברז', 'מטפטף'], who: 'שמעון' }))
      .toEqual(['ליקוי בדירה 21', 'ליקוי בדירה 21, תחום אינסטלציה, לשייך לשמעון']);
  });
  test('a person who was named is still found by her rules, and the trade is said next to him', () => {
    const S = project([co('c-in', 'אינסטלציה', null), co('c-pl', 'צנרת כהן', 'plumbing')], [{ user_id: 'u-sh', name: 'שמעון כהן', company_id: 'c-pl' }]);
    const d = shown(S, 'הברז בדירה 21 מטפטף, תעבירי לשמעון', { do: 'defect', trade: 'plumbing', unit: '21', what: ['הברז', 'מטפטף'], who: 'שמעון' });
    expect([d.kind, d.fields.category, d.fields.title, d.fields.companyId, d.fields.assigneeId]).toEqual(['draft', 'plumbing', 'הברז מטפטף', 'c-pl', 'u-sh']);
  });
});

describe('a sentence a person types, in such a project', () => {
  const parse = (text, companies) => parseCommand(text, { buildings: BUILDINGS, companies, contractors: [], learned: [], habits: {} });
  test('the sentence Zahi typed on 30.12: the trade is the trade, and "תחום" is not the text of the defect', () => {
    const text = 'ליקוי בבניין A דירה 7, תחום אינסטלציה', d = draftOf(answer(text, HIS, 'P'), 'P', HIS, text);
    expect(rows(d)).toEqual({ place: 'בניין A · קומה 2 · דירה 7', category: 'אינסטלציה', priority: null, title: null, company: null });
  });
  test('right after "תחום" / "קטגוריה" a trade word is the trade; the company comes only as the company of that trade', () => {
    for (const [key, word] of Object.entries(TRADE_WORD)) for (const [said, left] of [[`ליקוי בבניין C דירה 21, תחום ${word}`, ''], [`ליקוי בבניין C דירה 21, קטגוריה ${word}`, ''],
      [`תפתחי ליקוי בבניין C דירה 21 בתחום ${word} ברז מטפטף`, 'ברז מטפטף'], [`הברז בדירה 21 מטפטף, תחום ${word}`, 'הברז מטפטף']]) {
      const bare = parse(said, [co('c', word, null)]), own = parse(said, [co('c', word, key)]);
      expect([said, bare.intent, getBucketForTrade(bare.category), bare.company, bare.title]).toEqual([said, 'new', getBucketForTrade(key), null, left]);
      expect([said, getBucketForTrade(own.category), own.company && own.company.id, own.title]).toEqual([said, getBucketForTrade(key), 'c', left]);
    }
  });
  test('right after "דחיפות" a word of urgency is the urgency, and right after "ליקוי" the word "בטיחות" marks a safety defect', () => {
    for (const [word, key] of [['גבוהה', 'high'], ['דחוף', 'high'], ['קריטי', 'critical'], ['רגיל', 'medium'], ['נמוכה', 'low']]) {
      const r = parse(`ליקוי בבניין C דירה 21, דחיפות ${word}`, [co('c', word, null)]);
      expect([word, r.priority, r.company, r.title]).toEqual([word, key, null, '']);
    }
    const r = parse('ליקוי בטיחות בבניין C דירה 21 מעקה רופף', [co('c', 'בטיחות', null)]);
    expect([r.is_safety, r.company, r.title]).toEqual([true, null, 'מעקה רופף']);
  });
  test('when the key word itself is the name of a company ("תחום"), the word after it is not held back: she asks which of the two companies', () => {
    const r = parse('ליקוי בבניין C דירה 21, תחום אינסטלציה', [co('c1', 'תחום', null), co('c2', 'אינסטלציה', null)]);
    expect([r.category, r.company, r.title, r.questions.map((q) => [q.about, q.options.map((o) => o.id)])]).toEqual([null, null, '', [['company', ['c1', 'c2']]]]);
  });
  test('said as a name, it is still the name of the company', () => {
    for (const said of ['ליקוי בבניין C דירה 21 ברז מטפטף, לשייך לאינסטלציה', 'ליקוי בבניין C דירה 21 ברז מטפטף, חברת אינסטלציה', 'ליקוי בבניין C דירה 21 ברז מטפטף, קבלן אינסטלציה', 'ליקוי בבניין C דירה 21 ברז מטפטף, אינסטלציה']) {
      const r = parse(said, HIS.companies);
      expect([said, r.company && r.company.id, r.title]).toEqual([said, 'c-in', 'ברז מטפטף']);
    }
  });
});

describe('amend: a matter of safety', () => {
  const d = draftOf(answer(`ליקוי ${ONE}`, project([]), 'P'), 'P', project([]), `ליקוי ${ONE}`);
  test('it is put in, and taken off, as every row is fixed', () => {
    const on = amend(d, { safety: true }, project([]), 'P');
    expect([d.fields.is_safety, on.fields.is_safety, rows(on).safety, on.draft.is_safety, on.fields.title]).toEqual([false, true, 'יסומן כליקוי בטיחות', true, d.fields.title]);
    const off = amend(on, { safety: false }, project([]), 'P');
    expect([off.fields.is_safety, 'safety' in rows(off), 'is_safety' in off.draft]).toEqual([false, false, false]);
    expect(amend(d, { safety: 'כן' }, project([]), 'P')).toBeNull();
  });
});

describe('a line of her notebook that told the one building of a new defect', () => {
  const made = draftOf(answer(SAID, HIS, 'P'), 'P', HIS, SAID);   // her own question which building
  test('pointedOf: the building and the line — of a new defect that names one building with "by", and of nothing else', () => {
    expect(pointedOf(READING, HIS)).toEqual({ buildings: [BUILDINGS[1]], used: { text: LINE } });
    for (const other of [{ ...READING, by: undefined }, { ...READING, buildings: [0, 1] }, { ...READING, buildings: [7] }, { ...READING, buildings: ['בניין A'] }, { ...READING, buildings: ['1'] }, { ...READING, building: 'A' },
      { ...READING, do: 'list' }, { ...READING, own: [1] }, { ...READING, buildings: undefined }, null]) expect(pointedOf(other, HIS)).toBeNull();
  });
  test('when her rules made no draft of the reading, it still answers her question: the button of that building is pressed', () => {
    const d = pressedBy(made, READING, HIS, SAID);
    expect([d.kind, d.fields.buildingId, d.leaned, 'label' in d]).toEqual(['draft', 'bA', { text: LINE }, false]);
    // a company named as her word for a defect itself: her rules read "ליקוי בבניין A דירה 7" as a list of that company, and make no draft
    const odd = project([co('c-x', 'ליקוי', 'plumbing')]);
    const a = answer(SAID, odd, 'P'), mine = draftOf(a, 'P', odd, SAID);
    expect(draftByReading(a, mine, READING, SAID, (t) => answer(t, odd, 'P'), odd, 'P')).toBeNull();
    const net = shown(odd, SAID, READING);
    expect([net.kind, net.fields.buildingId, net.leaned]).toEqual(['draft', 'bA', { text: LINE }]);
  });
  test('it presses nothing that is not its own: another apartment, a question about a place, a building without that apartment', () => {
    expect(pressedBy(made, { ...READING, unit: '8' }, HIS, SAID)).toBeNull();
    const place = answer('קחי אותי לדירה 7', HIS, 'P');
    expect([place.kind, pressedBy(place, READING, HIS, 'קחי אותי לדירה 7')]).toEqual(['pick', null]);
    expect(pressedBy(made, { ...READING, buildings: [2] }, HIS, SAID)).toBeNull();
  });
});
