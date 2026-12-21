// Tests of #673: who a new defect goes to (utils/assistantPeople.js), and the row "קבלן" of Viola's draft (utils/assistantDraft.js).
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantPeople.test.js
import { contractorsOf, registeredOf, personSaid, whoFor, PEOPLE_TEXT, UNNAMED } from '../assistantPeople';
import { parseCommand } from '../assistantParser';
import { answer } from '../assistantGo';
import { draftOf, amend, choicesOf, ROWS } from '../assistantDraft';
import { tCategory } from '../../i18n';

const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const BUILDINGS = [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')];
// the companies as her window keeps them (taskCompany.companiesOf)
const ALU = { id: 'c-al', name: 'אלומיניום טופ', label: 'אלומיניום טופ בע"מ', trade: 'aluminum', contact_name: null };
const ALU_FIRST = { ...ALU, contact_name: 'אהרון' }, ALU_FULL = { ...ALU, contact_name: 'אהרון לוי' };   // the same company, with a contact: written by a first name alone, and in full
const EL = { id: 'c-el', name: 'אור חשמל', label: 'אור חשמל', trade: 'electrical', contact_name: 'דני' };
const PL = { id: 'c-pl', name: 'צנרת כהן', label: 'צנרת כהן', trade: 'plumbing', contact_name: null };
const AHARON = { user_id: 'u-ah', name: 'אהרון לוי', company_id: 'c-al' }, DAVID = { user_id: 'u-da', name: 'דוד מזרחי', company_id: 'c-al' }, AHARON_2 = { user_id: 'u-a2', name: 'אהרון כהן', company_id: 'c-al' };
const YOSSI = { user_id: 'u-yo', name: 'יוסי חשמלאי', company_id: 'c-el' }, OR = { user_id: 'u-or', name: 'אור שמש', company_id: 'c-el' }, MOSHE = { user_id: 'u-mo', name: 'משה ביטון', company_id: 'c-al' };
const RON = { user_id: 'u-ro', name: 'רון כהן', company_id: 'c-al' }, MOSHE_A = { user_id: 'u-ma', name: 'משה אהרון', company_id: 'c-pl' }, DAVID_PL = { user_id: 'u-d2', name: 'דוד כהן', company_id: 'c-pl' };
const project = (contractors, alu = ALU) => ({ buildings: BUILDINGS, companies: [alu, EL, PL], contractors });
const SAID = 'ליקוי בבניין 2 דירה 4 קבלן אלומיניום אהרון חלון לא נסגר';
const read = (text, alu = ALU) => parseCommand(text, { buildings: BUILDINGS, companies: [alu, EL, PL], contractors: [], learned: [], habits: {} });
const hers = (text, contractors, alu = ALU) => { const s = project(contractors, alu); return draftOf(answer(text, s, 'P'), 'P', s, text); };
const shown = (d) => Object.fromEntries(d.rows.map((r) => [r.label, r.value]));
const row = (d) => d.rows.find((r) => r.key === 'person');

describe('the registered contractors of the project, as she keeps them', () => {
  test('only contractors, with an id, a name and the company — nothing else of a membership is kept', () => {
    const list = [
      { user_id: 'u1', user_name: ' אהרון  לוי ', role: 'contractor', company_id: 'c-al', phone: '000', email: 'x', contractor_trade_key: 'aluminum' },
      { user_id: 'u2', user_name: 'מנהל', role: 'project_manager', company_id: 'c-al' },
      { user_id: 'u3', name: 'דוד', role: 'contractor', user_company_id: 'c-el' },
      { id: 'm4', role: 'contractor', company_id: 'c-pl' },
      { user_id: 'u5', user_name: 'בלי חברה', role: 'contractor' },
      null, 'x', { role: 'contractor', company_id: 'c-al' },
    ];
    expect(contractorsOf(list)).toEqual([{ user_id: 'u1', name: 'אהרון לוי', company_id: 'c-al' }, { user_id: 'u3', name: 'דוד', company_id: 'c-el' }, { user_id: 'm4', name: UNNAMED, company_id: 'c-pl' }]);
  });
  test('a contractor who belongs to two companies is in both; the same pair is kept once', () => {
    const list = [{ user_id: 'u1', user_name: 'א', role: 'contractor', company_id: 'c1', user_company_id: 'c2' }, { user_id: 'u1', user_name: 'א', role: 'contractor', company_id: 'c1', user_company_id: 'c1' }];
    expect(contractorsOf(list)).toEqual([{ user_id: 'u1', name: 'א', company_id: 'c1' }, { user_id: 'u1', name: 'א', company_id: 'c2' }]);
  });
  test('a list that did not come is not an empty list', () => {
    for (const bad of [null, undefined, 'x', {}, 7]) expect(contractorsOf(bad)).toBeNull();
    expect(contractorsOf([])).toEqual([]);
  });
  test('the contractors of one company, each once', () => {
    expect(registeredOf('c-al', [AHARON, DAVID, YOSSI, AHARON])).toEqual([AHARON, DAVID]);
    expect(registeredOf('c-pl', [AHARON, YOSSI])).toEqual([]);
    expect(registeredOf(null, [AHARON])).toEqual([]);
    expect(registeredOf('c-al', null)).toEqual([]);
  });
});

describe('the person a sentence named', () => {
  const HEAD = 'ליקוי בבניין 2 דירה 4';
  const TEAM = [AHARON, DAVID, YOSSI, OR];
  const named = (text, contractors = TEAM, alu = ALU) => personSaid(read(text, alu), contractors, [alu, EL, PL], tCategory);
  const IS_AHARON = { who: { kind: 'member', user_id: 'u-ah', name: 'אהרון לוי' }, companyId: 'c-al', title: 'חלון לא נסגר' };
  const IS_DAVID = { who: { kind: 'member', user_id: 'u-da', name: 'דוד מזרחי' }, companyId: 'c-al', title: 'חלון לא נסגר' };

  test('her rules alone leave a first name in the text of the defect — this is what the batch changes', () => {
    expect(read(SAID)).toMatchObject({ intent: 'new', title: 'אהרון חלון לא נסגר', assignee: null });
    expect(read(SAID).company.id).toBe('c-al');
    expect(read(`אהרון ${HEAD} חלון לא נסגר`)).toMatchObject({ intent: 'new', company: null, title: 'אהרון חלון לא נסגר' });
  });
  test('right after the trade, or after the name of the company', () => {
    expect(named(SAID)).toEqual(IS_AHARON);
    expect(named(`${HEAD} אלומיניום טופ אהרון חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} קבלן אלומיניום אהרון לוי חלון לא נסגר`)).toEqual(IS_AHARON);
  });
  test('at the beginning of the sentence — with no company said, his company comes with him', () => {
    expect(named(`אהרון ${HEAD} חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`אהרון, ${HEAD}, חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`לאהרון ${HEAD} חלון לא נסגר`)).toEqual(IS_AHARON);
  });
  test('in the middle of the sentence', () => {
    expect(named(`${HEAD} אהרון חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} לאהרון חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`ליקוי לאהרון בבניין 2 דירה 4 חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} קבלן אהרון חלון לא נסגר`)).toEqual(IS_AHARON);
  });
  test('at the end of the sentence — and the words that point at him go with his name', () => {
    expect(named(`${HEAD} חלון לא נסגר אהרון`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון לא נסגר, לאהרון`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון לא נסגר לשייך לאהרון`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון לא נסגר של אהרון`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון לא נסגר, לשייך לקבלן אהרון`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון של הסלון לא נסגר, עבור אהרון`)).toEqual({ ...IS_AHARON, title: 'חלון של הסלון לא נסגר' });   // only the pointing word next to the name goes
  });
  test('his company, said next to his name, is not part of the text of the defect either', () => {
    expect(named(`תפתחי ליקוי לאהרון של האלומיניום בבניין 2 דירה 4 חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`ליקוי לאהרון מאלומיניום בבניין 2 דירה 4 חלון לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} לאהרון חלון אלומיניום לא נסגר`).who).toEqual(IS_AHARON.who);   // "אלומיניום" there belongs to the window, whatever her rules make of it
  });
  test('his company right after his name points at him — also for an everyday name, and between two people with one first name', () => {
    expect(named(`${HEAD} חלון לא נסגר, דוד של האלומיניום`)).toEqual(IS_DAVID);
    expect(named(`${HEAD} חלון לא נסגר דוד מהאלומיניום`)).toEqual(IS_DAVID);
    expect(named(`${HEAD} חלון לא נסגר, דוד של האלומיניום`, [DAVID, DAVID_PL])).toEqual(IS_DAVID);
    expect(named(`${HEAD} צינור דולף, דוד של האינסטלציה`, [DAVID, DAVID_PL])).toEqual({ who: { kind: 'member', user_id: 'u-d2', name: 'דוד כהן' }, companyId: 'c-pl', title: 'צינור דולף' });
    expect(named(`${HEAD} צינור דולף, דוד מהאינסטלציה`, [DAVID, DAVID_PL])).toEqual({ who: { kind: 'member', user_id: 'u-d2', name: 'דוד כהן' }, companyId: 'c-pl', title: 'צינור דולף' });
    expect(named(`${HEAD} שקע שרוף, אור מאור חשמל`)).toEqual({ who: { kind: 'member', user_id: 'u-or', name: 'אור שמש' }, companyId: 'c-el', title: 'שקע שרוף' });   // her rules read the company themselves
    expect(named(`${HEAD} חלון לא נסגר, לשייך לדוד`, [DAVID, DAVID_PL])).toBeNull();   // without the company: two people, nobody
  });
  test('a full name is a name wherever it stands', () => {
    expect(named(`${HEAD} חלון לא נסגר לאהרון לוי`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון אהרון לוי לא נסגר`)).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון דוד מזרחי לא נסגר`)).toEqual(IS_DAVID);   // even when his first name is an everyday word
  });
  test('a first name inside the text, with nothing that points at a person, is left where it is', () => {
    expect(named(`${HEAD} חלון אהרון לא נסגר`)).toBeNull();
    expect(named(`${HEAD} קבלן אלומיניום חלון לא נסגר`)).toBeNull();
  });
  test('a first name that is an everyday word is a person only when the sentence points at one', () => {
    for (const text of ['בניין 2 דירה 4 אור לא דולק במטבח', `${HEAD} קבלן חשמל אור לא דולק`, `${HEAD} נורה חשופה לאור`, `${HEAD} דוד שמש לא מחמם`, `${HEAD} נזילה מהצינור לדוד`, `דוד ${HEAD} לא מחמם`]) expect(named(text)).toBeNull();
    expect(named(`${HEAD} חלון לא נסגר לשייך לדוד`)).toEqual(IS_DAVID);
    expect(named(`${HEAD} חלון לא נסגר של דוד`)).toEqual(IS_DAVID);
    expect(named(`${HEAD} קבלן דוד חלון לא נסגר`)).toEqual(IS_DAVID);
    // right after a company that the word "קבלן" opened an everyday name is a person too — but not one of the few words that often open the text of a defect
    expect(named(`${HEAD} קבלן אלומיניום רון חלון לא נסגר`, [AHARON, RON])).toEqual({ who: { kind: 'member', user_id: 'u-ro', name: 'רון כהן' }, companyId: 'c-al', title: 'חלון לא נסגר' });
    expect(named(`${HEAD} אלומיניום רון חלון לא נסגר`, [AHARON, RON])).toBeNull();   // without the word "קבלן" it is left for the person
    expect(named(`${HEAD} קבלן אלומיניום דוד חלון לא נסגר`)).toBeNull();            // "דוד" often opens the text of a defect
    expect(named(`${HEAD} שקע שרוף, עבור אור`)).toEqual({ who: { kind: 'member', user_id: 'u-or', name: 'אור שמש' }, companyId: 'c-el', title: 'שקע שרוף' });
  });
  test('a name alone between commas, which her rules set aside as a name they do not know', () => {
    const r = read(`${HEAD}, קבלן אלומיניום, משה, חלון לא נסגר`);
    expect(r.title).toBe('חלון לא נסגר');
    expect(personSaid(r, [AHARON, MOSHE], [ALU, EL, PL], tCategory)).toEqual({ who: { kind: 'member', user_id: 'u-mo', name: 'משה ביטון' }, companyId: 'c-al', title: 'חלון לא נסגר' });
  });
  test('the contact of the company, when he is not a registered contractor: a contact, by his name', () => {
    const IS_CONTACT = { who: { kind: 'contact', name: 'אהרון' }, companyId: 'c-al', title: 'חלון לא נסגר' };
    expect(read(SAID, ALU_FIRST).title).toBe('חלון לא נסגר');   // a contact of one word: her rules take the word themselves, as the company
    expect(named(SAID, [], ALU_FIRST)).toEqual(IS_CONTACT);
    expect(named(SAID, [MOSHE], ALU_FIRST)).toEqual(IS_CONTACT);
    expect(read(SAID, ALU_FULL).title).toBe('אהרון חלון לא נסגר');   // a contact written in full, said by his first name: her rules leave the word in the text
    expect(named(SAID, [MOSHE], ALU_FULL)).toEqual({ ...IS_CONTACT, who: { kind: 'contact', name: 'אהרון לוי' } });
    expect(named(`${HEAD} חלון לא נסגר, לשייך לאהרון`, [MOSHE], ALU_FULL)).toEqual({ ...IS_CONTACT, who: { kind: 'contact', name: 'אהרון לוי' } });
  });
  test('a contact written by a first name that one registered contractor has is that contractor', () => {
    expect(named(SAID, [AHARON, MOSHE], ALU_FIRST)).toEqual(IS_AHARON);
    expect(named(SAID, [AHARON, MOSHE], ALU_FULL)).toEqual(IS_AHARON);
  });
  test('two people with one first name: nobody is taken — and the full name decides', () => {
    expect(named(SAID, [AHARON, AHARON_2])).toBeNull();
    expect(named(SAID, [AHARON, AHARON_2], ALU_FIRST)).toBeNull();
    expect(named(SAID, [AHARON], { ...ALU, contact_name: 'אהרון כהן' })).toBeNull();   // a contact and a contractor who are two people
    expect(named(`${HEAD} חלון לא נסגר לשייך לאהרון כהן`, [AHARON, AHARON_2])).toEqual({ who: { kind: 'member', user_id: 'u-a2', name: 'אהרון כהן' }, companyId: 'c-al', title: 'חלון לא נסגר' });
  });
  test('the first name of one is the family name of another: the full name decides', () => {
    expect(named(`${HEAD} צינור דולף לשייך למשה אהרון`, [AHARON, MOSHE_A])).toEqual({ who: { kind: 'member', user_id: 'u-ma', name: 'משה אהרון' }, companyId: 'c-pl', title: 'צינור דולף' });
  });
  test('two people who were both named: nobody is taken', () => {
    expect(named(`${HEAD} חלון לא נסגר, לשייך לאהרון או ליוסי`)).toBeNull();
  });
  test('one first name in two companies: without the company nobody is taken, with its trade — the one of that company', () => {
    const other = { user_id: 'u-a3', name: 'אהרון דיין', company_id: 'c-el' };
    expect(named(`${HEAD} חלון לא נסגר לשייך לאהרון`, [AHARON, other])).toBeNull();
    expect(named(SAID, [AHARON, other])).toEqual(IS_AHARON);
    expect(named(`${HEAD} חלון לא נסגר, אהרון של האלומיניום`, [AHARON, other])).toEqual(IS_AHARON);   // his company right after his name tells them apart
    expect(named(`${HEAD} קבלן חשמל אהרון שקע שרוף`, [AHARON, other])).toEqual({ who: { kind: 'member', user_id: 'u-a3', name: 'אהרון דיין' }, companyId: 'c-el', title: 'שקע שרוף' });
  });
  test('the sentence chose a company: somebody of another company is not looked for', () => {
    expect(named(`${HEAD} קבלן אלומיניום יוסי חלון לא נסגר`)).toBeNull();
  });
  test('without contractors that are known, or with a reading that is not one: nothing', () => {
    expect(personSaid(read(SAID), null, [ALU, EL, PL], tCategory)).toBeNull();
    expect(personSaid(read(`${HEAD} חלון לא נסגר`), TEAM, [ALU, EL, PL], tCategory)).toBeNull();
    for (const bad of [null, undefined, {}, { company: ALU }, 'x']) expect(personSaid(bad, TEAM, [ALU, EL, PL], tCategory)).toBeNull();
    expect(personSaid(read(`אהרון ${HEAD} חלון לא נסגר`), TEAM, null, null)).toBeNull();   // no company in the sentence, and no companies to look in
  });
  test('when nobody is named the text is exactly the text of her rules, for many sentences', () => {
    for (const text of [`${HEAD} קבלן אלומיניום חלון לא נסגר`, 'ליקוי בבניין 1 דירה 2, קבלן חשמל, דחוף, כבל קרוע.', 'ליקוי בבניין 2 דירה 1 נזילה מתחת לכיור', 'ליקוי בטיחות בבניין 2 דירה 3 קבלן אלומיניום מעקה רופף!']) {
      const r = read(text);
      expect(r.tokens.filter((t) => t.k === 'text').map((t) => t.w).join(' ').replace(/^[\s,.!?…]+|[\s,.!?…]+$/g, '')).toBe(r.title);
      expect(named(text)).toBeNull();
    }
  });
});

describe('who the form will assign the defect to', () => {
  test('the only registered contractor of a company is the one, named or not', () => {
    expect(whoFor(EL, [YOSSI, AHARON], null, null)).toEqual({ registered: [YOSSI], assignee: YOSSI, note: null });
    expect(whoFor(EL, [YOSSI], 'somebody-else', 'דני')).toEqual({ registered: [YOSSI], assignee: YOSSI, note: null });
  });
  test('several registered contractors: the one who was named or chosen, otherwise nobody yet', () => {
    expect(whoFor(ALU, [AHARON, DAVID], 'u-da', null)).toMatchObject({ assignee: DAVID, note: null });
    expect(whoFor(ALU, [AHARON, DAVID], null, null)).toEqual({ registered: [AHARON, DAVID], assignee: null, note: null });
    expect(whoFor(ALU, [AHARON, DAVID], 'u-yo', null).assignee).toBeNull();   // a contractor of another company is not one of them
  });
  test('nobody of the company is registered: she says that no message will be sent', () => {
    expect(whoFor(PL, [AHARON, YOSSI], null, null)).toEqual({ registered: [], assignee: null, note: PEOPLE_TEXT.nobody });
    expect(whoFor(ALU_FIRST, [], null, 'אהרון')).toEqual({ registered: [], assignee: null, note: 'אהרון הוא איש קשר ולא משתמש רשום. לא תישלח לו הודעה.' });
  });
});

describe('the row "קבלן" of her draft', () => {
  test('the contractors are not known: her draft is exactly what it was — no row, nothing kept, and the name stays in the text', () => {
    for (const unknown of [undefined, null]) {
      const d = hers(SAID, unknown);
      expect(row(d)).toBeUndefined();
      expect(shown(d)).toEqual({ [ROWS.place]: 'בניין 2 · קומה 1 · דירה 4', [ROWS.category]: 'אלומיניום', [ROWS.priority]: null, [ROWS.title]: 'אהרון חלון לא נסגר', [ROWS.company]: 'אלומיניום טופ בע"מ' });
      expect(d.draft).toEqual({ projectId: 'P', unitId: 'b2-u4', viola: true, category: 'aluminum', title: 'אהרון חלון לא נסגר', companyId: 'c-al' });
      expect(d.fields).toEqual({ buildingId: 'b2', unitId: 'b2-u4', category: 'aluminum', priority: null, title: 'אהרון חלון לא נסגר', companyId: 'c-al', is_safety: false });
    }
  });
  test('one registered contractor: he is in the draft without being asked for, and the form gets him', () => {
    const d = hers('ליקוי בבניין 2 דירה 4 קבלן אלומיניום חלון לא נסגר', [AHARON, YOSSI]);
    expect(row(d)).toEqual({ key: 'person', label: 'קבלן', value: 'אהרון לוי', fixed: true, quiet: false });
    expect(d.draft).toEqual({ projectId: 'P', unitId: 'b2-u4', viola: true, category: 'aluminum', title: 'חלון לא נסגר', companyId: 'c-al', assigneeId: 'u-ah' });
    expect(d.fields.assigneeId).toBe('u-ah');
    expect(d.rows.map((r) => r.key)).toEqual(['place', 'category', 'priority', 'title', 'company', 'person']);
  });
  test('he was named by his first name: the same, and his name is not in the text of the defect', () => {
    const d = hers(SAID, [AHARON, DAVID]);
    expect(shown(d)).toMatchObject({ [ROWS.title]: 'חלון לא נסגר', [ROWS.company]: 'אלומיניום טופ בע"מ', קבלן: 'אהרון לוי' });
    expect(row(d)).toMatchObject({ fixed: false, quiet: false });
    expect(d.draft).toMatchObject({ title: 'חלון לא נסגר', companyId: 'c-al', assigneeId: 'u-ah' });
  });
  test('he was named by his full name, with no trade and no company: his company comes with him', () => {
    const d = hers('ליקוי בבניין 2 דירה 4 דוד מזרחי חלון לא נסגר', [AHARON, DAVID, YOSSI]);
    expect(shown(d)).toMatchObject({ [ROWS.category]: 'אלומיניום', [ROWS.title]: 'חלון לא נסגר', [ROWS.company]: 'אלומיניום טופ בע"מ', קבלן: 'דוד מזרחי' });
    expect(d.draft).toMatchObject({ companyId: 'c-al', assigneeId: 'u-da', category: 'aluminum' });
  });
  test('several registered contractors and nobody named: the row is empty and can be pressed — she does not guess', () => {
    const d = hers('ליקוי בבניין 2 דירה 4 קבלן אלומיניום חלון לא נסגר', [AHARON, DAVID]);
    expect(row(d)).toEqual({ key: 'person', label: 'קבלן', value: null, fixed: false, quiet: false });
    expect('assigneeId' in d.draft).toBe(false);
    expect(choicesOf(d, project([AHARON, DAVID])).person).toEqual([{ id: 'u-ah', label: 'אהרון לוי' }, { id: 'u-da', label: 'דוד מזרחי' }, { id: null, label: 'בלי קבלן' }]);
  });
  test('nobody of the company is registered: a line that says so, and the form gets no assignee', () => {
    const d = hers('ליקוי בבניין 2 דירה 4 קבלן אינסטלציה נזילה מתחת לכיור', [AHARON, YOSSI]);
    expect(row(d)).toEqual({ key: 'person', label: 'קבלן', value: 'אין קבלן רשום לחברה הזאת. לא תישלח הודעה.', fixed: true, quiet: true });
    expect('assigneeId' in d.draft).toBe(false);
    expect(d.draft.companyId).toBe('c-pl');
  });
  test('a contact who is not registered was named: she says who he is, takes his name out of the text, and assigns nobody', () => {
    const d = hers(SAID, [], ALU_FIRST);
    expect(row(d)).toEqual({ key: 'person', label: 'קבלן', value: 'אהרון הוא איש קשר ולא משתמש רשום. לא תישלח לו הודעה.', fixed: true, quiet: true });
    expect(d.draft).toEqual({ projectId: 'P', unitId: 'b2-u4', viola: true, category: 'aluminum', title: 'חלון לא נסגר', companyId: 'c-al' });
    expect(d.fields.contactSaid).toBe('אהרון');
  });
  test('no company in the draft: no row about a person', () => {
    expect(row(hers('ליקוי בבניין 2 דירה 4 חלון לא נסגר', [AHARON, DAVID]))).toBeUndefined();
  });
  test('a list or a page is read as before: the contractors change nothing there', () => {
    const s = project([AHARON, DAVID, YOSSI]), plain = project(undefined);
    for (const text of ['הליקויים הפתוחים של אלומיניום טופ', 'קחי אותי לדף הבטיחות', 'בניין 2 דירה 4', 'הליקויים של דוד מזרחי']) expect(answer(text, s, 'P')).toEqual(answer(text, plain, 'P'));
  });
});

describe('fixing the row, and the rows around it', () => {
  const S = project([AHARON, DAVID, YOSSI]);
  const start = () => hers('ליקוי בבניין 2 דירה 4 קבלן אלומיניום חלון לא נסגר', [AHARON, DAVID, YOSSI]);
  test('one of the registered contractors of the company is chosen, and taken off again', () => {
    const d = amend(start(), { assigneeId: 'u-da' }, S, 'P');
    expect(row(d).value).toBe('דוד מזרחי');
    expect(d.draft.assigneeId).toBe('u-da');
    const none = amend(d, { assigneeId: null }, S, 'P');
    expect(row(none).value).toBeNull();
    expect('assigneeId' in none.draft).toBe(false);
  });
  test('somebody who is not a registered contractor of that company cannot be chosen', () => {
    expect(amend(start(), { assigneeId: 'u-yo' }, S, 'P')).toBeNull();
    expect(amend(start(), { assigneeId: 'nobody' }, S, 'P')).toBeNull();
  });
  test('another company is chosen: the person of the company before is gone, and the only contractor of the new one comes in', () => {
    const d = amend(amend(start(), { assigneeId: 'u-da' }, S, 'P'), { companyId: 'c-el' }, S, 'P');
    expect(shown(d)).toMatchObject({ [ROWS.company]: 'אור חשמל', קבלן: 'יוסי חשמלאי' });
    expect(d.draft).toMatchObject({ companyId: 'c-el', assigneeId: 'u-yo' });
    const off = amend(d, { companyId: null }, S, 'P');
    expect(row(off)).toBeUndefined();
    expect('assigneeId' in off.draft).toBe(false);
  });
  test('another trade is chosen: the company changes with it, and so does the person', () => {
    const d = amend(amend(start(), { assigneeId: 'u-da' }, S, 'P'), { category: 'plumbing' }, S, 'P');
    expect(shown(d)).toMatchObject({ [ROWS.company]: 'צנרת כהן', קבלן: PEOPLE_TEXT.nobody });
    expect('assigneeId' in d.draft).toBe(false);
  });
  test('another company is chosen after a contact was named: her note about him goes with his company', () => {
    const one = project([DAVID, MOSHE, YOSSI], ALU_FIRST), c = draftOf(answer(SAID, one, 'P'), 'P', one, SAID);
    expect(row(c).value).toBe(PEOPLE_TEXT.contact('אהרון'));
    const d = amend(c, { companyId: 'c-pl' }, one, 'P');
    expect(row(d).value).toBe(PEOPLE_TEXT.nobody);
    expect('contactSaid' in d.fields).toBe(false);
  });
  test('the other rows do not move the person', () => {
    const d = amend(start(), { assigneeId: 'u-da' }, S, 'P');
    for (const change of [{ priority: 'high' }, { title: 'תריס תקוע' }, { buildingId: 'b1', unitNo: '3' }]) expect(amend(d, change, S, 'P').draft.assigneeId).toBe('u-da');
  });
  test('a contact that was named stays in her note while other rows are fixed, and goes when a contractor is chosen', () => {
    const two = project([DAVID, AHARON_2]);
    const d = draftOf(answer('ליקוי בבניין 2 דירה 4, קבלן אלומיניום, דני, חלון לא נסגר', two, 'P'), 'P', two, 'x');
    expect(row(d).value).toBeNull();   // "דני" is nobody of this company: nothing is said about him
    const one = project([DAVID, MOSHE], ALU_FIRST), c = draftOf(answer(SAID, one, 'P'), 'P', one, SAID);   // the contact was named, and the company has registered contractors too
    expect(row(c)).toEqual({ key: 'person', label: 'קבלן', value: 'אהרון הוא איש קשר ולא משתמש רשום. לא תישלח לו הודעה.', fixed: false, quiet: true });
    expect(row(amend(c, { priority: 'high' }, one, 'P')).value).toBe('אהרון הוא איש קשר ולא משתמש רשום. לא תישלח לו הודעה.');
    const chosen = amend(c, { assigneeId: 'u-da' }, one, 'P');
    expect(row(chosen)).toEqual({ key: 'person', label: 'קבלן', value: 'דוד מזרחי', fixed: false, quiet: false });
    expect('contactSaid' in chosen.fields).toBe(false);
  });
});
