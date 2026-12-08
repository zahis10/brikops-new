// Tests of "Viola knows the companies of the project" (#646): utils/taskCompany.js, and what assistantHere.js / assistantList.js / assistantGo.js do with a
// company — "הליקויים הפתוחים של אלקטרה" is the list of the project's defects, narrowed to that company (?company=<id> in its address).
// And (#647) the legal ending of a name — "בע״מ", "בעמ", 'בע"מ', "ושות׳", "Ltd" — however it is typed, and however the app has it.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantCompany.test.js
import { answer, TEXT } from '../assistantGo';
import { LIST_TEXT, withoutLegal } from '../assistantList';
import { listAddress, hereFilter, merge, isEmpty, NO_FILTER } from '../assistantHere';
import { companiesOf, findCompany, companyLabel, companyOfAddress, isLegalEnding, UNNAMED } from '../taskCompany';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const BUILDINGS = [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')];
// as GET /projects/<id>/companies gives them: with the contact's phone and e-mail, which she must not keep
const FROM_SERVER = [
  { id: 'co1', project_id: 'P', name: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי', contact_phone: '+972500000001', contact_phone_raw: '050-0000001', contact_email: 'moshe@example.com' },
  { id: 'co2', project_id: 'P', name: 'אור חשמל', trade: 'electrical', contact_name: 'דני כהן', contact_phone: '+972500000002' },
  { id: 'co3', project_id: 'P', name: 'א.ב. אינסטלציה', trade: 'plumbing', contact_name: 'אבי ברק' },
  { id: 'co4', project_id: 'P', name: 'גמר טוב בע"מ', trade: 'painting', contact_name: 'דני כהן' },
  { id: 'co5', project_id: 'P', name: 'שיש הגליל (1998) בע״מ', trade: null, contact_name: '' },
];
const COMPANIES = companiesOf(FROM_SERVER);
const S = { buildings: BUILDINGS, companies: COMPANIES };   // the structure of the project, as her window holds it: with its companies
const BARE = { buildings: BUILDINGS };                      // … and as it was before #646
const PAGE = { pathname: '/projects/P/control', search: '?workMode=structure' };
const LIST = (search) => ({ pathname: '/projects/P/tasks', search });
const hers = (text, here, structure) => answer(text, structure || S, 'P', [], here || PAGE);
const co = (id) => COMPANIES.find((c) => c.id === id);
const unnamed = (id) => ({ id, name: 'חברה', label: 'חברה', trade: null, contact_name: null });   // a company of an address that is not among the companies she has

describe('the companies of a project, as she reads them', () => {
  test('only what is needed to recognize a company and to name it — never a phone number or an e-mail address', () => {
    expect(COMPANIES).toEqual([
      { id: 'co1', name: 'אלקטרה', label: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי' },
      { id: 'co2', name: 'אור חשמל', label: 'אור חשמל', trade: 'electrical', contact_name: 'דני כהן' },
      { id: 'co3', name: 'א.ב. אינסטלציה', label: 'א.ב. אינסטלציה', trade: 'plumbing', contact_name: 'אבי ברק' },
      { id: 'co4', name: 'גמר טוב', label: 'גמר טוב בע"מ', trade: 'painting', contact_name: 'דני כהן' },
      { id: 'co5', name: 'שיש הגליל', label: 'שיש הגליל (1998) בע״מ', trade: null, contact_name: null },
    ]);
    expect(JSON.stringify(COMPANIES)).not.toMatch(/972|050|example\.com|project_id/);
  });

  test('the name as people say it: without its legal ending and without a year in brackets — and never an empty name', () => {
    const said = (name) => companiesOf([{ id: 'x', name }])[0].name;
    expect(said('אלקטרה בע"מ')).toBe('אלקטרה');
    expect(said('אלקטרה בעמ')).toBe('אלקטרה');
    expect(said('כהן ושות\' בע״מ')).toBe('כהן');
    expect(said('Tambour Ltd.')).toBe('Tambour');
    expect(said('שיש (2004)')).toBe('שיש');
    expect(said('בע"מ')).toBe('בע"מ');
    expect(said('  אור   חשמל  ')).toBe('אור חשמל');
  });

  test('anything that is not a company with an id and a name is dropped; the same id is read once; a long list is cut', () => {
    for (const list of [null, undefined, 'x', 5, {}, { 0: { id: 'a', name: 'b' } }]) expect(companiesOf(list)).toEqual([]);
    expect(companiesOf([null, 5, 'x', [], {}, { id: 'a' }, { name: 'b' }, { id: 5, name: 'b' }, { id: 'a', name: 5 }, { id: 'a', name: '   ' }, { id: '', name: 'b' }, { id: 'ok', name: 'חברה', trade: 7, contact_name: { x: 1 } }, { id: 'ok', name: 'שוב' }]))
      .toEqual([{ id: 'ok', name: 'חברה', label: 'חברה', trade: null, contact_name: null }]);
    expect(companiesOf(Array.from({ length: 400 }, (x, i) => ({ id: `co${i}`, name: `חברה ${i}` })))).toHaveLength(300);
    expect(companiesOf([{ id: 'a', name: 'א'.repeat(500), contact_name: 'ב'.repeat(500), trade: 'ג'.repeat(500) }])[0]).toMatchObject({ label: 'א'.repeat(80), contact_name: 'ב'.repeat(80), trade: 'ג'.repeat(50) });
    expect(companiesOf([{ id: 'i'.repeat(101), name: 'ארוך' }, { id: 'i'.repeat(100), name: 'בסדר' }]).map((c) => c.label)).toEqual(['בסדר']);
  });

  test('a company is found by its id only among the companies of the project; it is named as it is written in the app', () => {
    expect(findCompany(COMPANIES, 'co4')).toBe(co('co4'));
    for (const id of [null, undefined, '', 'co9', 'constructor', '__proto__', 5]) expect(findCompany(COMPANIES, id)).toBeNull();
    for (const list of [null, undefined, 'x', {}]) expect(findCompany(list, 'co1')).toBeNull();
    expect(companyLabel(co('co4'))).toBe('גמר טוב בע"מ');
    expect(companyLabel({ id: 'x', name: 'בלי תווית' })).toBe('בלי תווית');
    for (const c of [null, undefined, {}, { name: '' }]) expect(companyLabel(c)).toBeNull();
  });
});

describe('the address of the list, with a company', () => {
  test('the company comes last in the address, and after the trade in the name of the list — as the page itself writes "מסונן לפי: …"', () => {
    expect(listAddress({ ...NO_FILTER, company: co('co1') }, 'P')).toEqual({ url: '/projects/P/tasks?company=co1', where: 'רשימת הליקויים: אלקטרה', labels: 'אלקטרה' });
    const full = listAddress({ status: 'open', bucket: 'electrical', late: true, q: 'שקע', building: BUILDINGS[1], unit: BUILDINGS[1].floors[0].units[2], company: co('co4') }, 'P');
    expect(full.url).toBe(`/projects/P/tasks?statusChip=open&bucket=electrical&overdue=true&q=${encodeURIComponent('שקע')}&unit=b2-u3&company=co4`);
    expect(full.labels).toBe('פתוחים · חשמלאי · גמר טוב בע"מ · דירה 3, בניין 2 · באיחור · "שקע"');
  });

  test('a filter with no company is exactly what it was before: no new field, the same address', () => {
    expect(Object.keys(NO_FILTER)).toEqual(['status', 'bucket', 'late', 'q', 'building', 'unit']);
    expect(hereFilter(LIST('?statusChip=open&building=b2'), S, 'P')).toEqual({ status: 'open', bucket: null, late: false, q: null, building: BUILDINGS[1], unit: null });
    expect(hereFilter(LIST('?statusChip=open&building=b2'), S, 'P')).toEqual(hereFilter(LIST('?statusChip=open&building=b2'), BARE, 'P'));
    expect(listAddress({ ...NO_FILTER, status: 'open' }, 'P').url).toBe('/projects/P/tasks?statusChip=open');
  });

  test('the company of the list that is open: one of the companies of this project — or the same id named "חברה", so that the list is never widened quietly', () => {
    expect(UNNAMED).toBe('חברה');
    expect(hereFilter(LIST('?company=co2'), S, 'P')).toEqual({ ...NO_FILTER, company: co('co2') });
    expect(hereFilter(LIST('?company=co9'), S, 'P')).toEqual({ ...NO_FILTER, company: unnamed('co9') });          // not one of them (any more)
    expect(hereFilter(LIST('?company=co2'), BARE, 'P')).toEqual({ ...NO_FILTER, company: unnamed('co2') });       // her window did not get the companies
    expect(hereFilter(LIST('?company=3f2c8a10-7b1d-4e5f-9a6b-0c1d2e3f4a5b'), S, 'P').company).toEqual(unnamed('3f2c8a10-7b1d-4e5f-9a6b-0c1d2e3f4a5b'));
    // what does not look like an id is not read at all
    for (const id of ['', ' ', 'a b', 'co1&statusChip=closed', '../admin', '<img src=x>', 'javascript:1', 'א', 'i'.repeat(65), 'a\nb', '%00']) expect(hereFilter(LIST(`?company=${encodeURIComponent(id)}`), S, 'P')).toEqual(NO_FILTER);
    for (const id of [null, undefined, 5, {}, ['co1']]) expect(companyOfAddress(COMPANIES, id)).toBeNull();
    for (const id of ['__proto__', 'constructor']) expect(companyOfAddress(COMPANIES, id)).toEqual(unnamed(id));   // a word like any other: an id that names no company
    expect(companyOfAddress(COMPANIES, 'co4')).toBe(co('co4'));
    expect(hereFilter({ pathname: '/projects/P/plans', search: '?company=co2' }, S, 'P')).toBeNull();
    expect(hereFilter(LIST('?company=co2'), S, 'OTHER')).toBeNull();
  });

  test('what is said on top of a list keeps its company; another company replaces it; a list with a company alone is not an empty one', () => {
    expect(merge({ ...NO_FILTER, company: co('co1') }, { status: 'open' })).toEqual({ ...NO_FILTER, status: 'open', company: co('co1') });
    expect(merge({ ...NO_FILTER, status: 'open', company: co('co1') }, { company: co('co2') })).toEqual({ ...NO_FILTER, status: 'open', company: co('co2') });
    expect(merge({ ...NO_FILTER, status: 'open' }, {})).toEqual({ ...NO_FILTER, status: 'open' });
    expect(isEmpty({ ...NO_FILTER, company: co('co1') })).toBe(false);
    expect(isEmpty(NO_FILTER)).toBe(true);
  });
});

describe('a company in a sentence that asks for a list', () => {
  const list = (url, where) => ({ kind: 'go', url, where });

  test.each([
    ['הליקויים של אלקטרה', '/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'],
    ['תראי לי את הליקויים של אור חשמל', '/projects/P/tasks?company=co2', 'רשימת הליקויים: אור חשמל'],
    ['הליקויים הפתוחים של אלקטרה', '/projects/P/tasks?statusChip=open&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה'],
    ['מה פתוח אצל אלקטרה', '/projects/P/tasks?statusChip=open&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה'],
    ['ליקויים באיחור של א.ב. אינסטלציה', '/projects/P/tasks?overdue=true&company=co3', 'רשימת הליקויים: א.ב. אינסטלציה · באיחור'],
    ['הליקויים של חברת אלקטרה בבניין 2', '/projects/P/tasks?building=b2&company=co1', 'רשימת הליקויים: אלקטרה · בניין 2'],
    ['הליקויים הפתוחים של אלקטרה בדירה 3 בניין 2', '/projects/P/tasks?statusChip=open&unit=b2-u3&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה · דירה 3, בניין 2'],
    ['הליקויים שממתינים לאישור מנהל אצל אור חשמל', '/projects/P/tasks?statusChip=pending_manager_approval&company=co2', 'רשימת הליקויים: ממתינים לאישור מנהל · אור חשמל'],
    ['אלקטרה', '/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'],
    ['תראי לי אלקטרה', '/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'],
    ['אור חשמל פתוחים', '/projects/P/tasks?statusChip=open&company=co2', 'רשימת הליקויים: פתוחים · אור חשמל'],
  ])('"%s": the list, narrowed to the company that was named', (text, url, where) => {
    expect(hers(text)).toEqual(list(url, where));
  });

  test('the company is named by the name of its contact, with "ל" in front, as dictation wrote it, or without its legal ending', () => {
    expect(hers('הליקויים של משה לוי')).toEqual(list('/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'));
    expect(hers('הליקויים הפתוחים של אבי ברק')).toEqual(list('/projects/P/tasks?statusChip=open&company=co3', 'רשימת הליקויים: פתוחים · א.ב. אינסטלציה'));
    expect(hers('הליקויים של לאלקטרה')).toEqual(list('/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'));
    expect(hers('הליקויים של א ב אינסטלציה')).toEqual(list('/projects/P/tasks?company=co3', 'רשימת הליקויים: א.ב. אינסטלציה'));
    expect(hers('הליקויים של גמר טוב')).toEqual(list('/projects/P/tasks?company=co4', 'רשימת הליקויים: גמר טוב בע"מ'));
    expect(hers('הליקויים הפתוחים של שיש הגליל')).toEqual(list('/projects/P/tasks?statusChip=open&company=co5', 'רשימת הליקויים: פתוחים · שיש הגליל (1998) בע״מ'));
  });

  test('a word to search for goes with the company, and she says where she searched', () => {
    expect(hers('הליקויים של אלקטרה שקשורים לטיח')).toEqual({ kind: 'go', url: `/projects/P/tasks?q=${encodeURIComponent('טיח')}&company=co1`, where: 'רשימת הליקויים: אלקטרה · "טיח"' });
    expect(hers('הליקויים של אלקטרה שקשורים לקרמיקה')).toEqual({ kind: 'go', url: `/projects/P/tasks?q=${encodeURIComponent('קרמיקה')}&company=co1`, where: 'רשימת הליקויים: אלקטרה · "קרמיקה"', note: LIST_TEXT.searched });
  });

  test('a name that fits several companies: she asks which one — the same list for each, named as it is written in the app', () => {
    expect(hers('הליקויים הפתוחים של דני כהן')).toEqual({ kind: 'pick', text: 'השם מתאים לכמה חברות בפרויקט. לאיזו התכוונת?', options: [
      { label: 'אור חשמל', url: '/projects/P/tasks?statusChip=open&company=co2', where: 'רשימת הליקויים: פתוחים · אור חשמל' },
      { label: 'גמר טוב בע"מ', url: '/projects/P/tasks?statusChip=open&company=co4', where: 'רשימת הליקויים: פתוחים · גמר טוב בע"מ' }] });
  });

  test('two companies in one sentence, or a name that fits several together with an apartment that several buildings have: she says what to write', () => {
    expect(hers('הליקויים של אלקטרה ושל אור חשמל')).toEqual({ kind: 'say', text: 'אפשר לסנן לפי חברה אחת בכל פעם. כתוב שוב עם חברה אחת.' });
    expect(hers('הליקויים של אלקטרה ואצל משה לוי')).toEqual(list('/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'));   // the same company, said twice
    expect(hers('הליקויים של דני כהן בדירה 3')).toEqual({ kind: 'say', text: 'השם מתאים לכמה חברות, והדירה נמצאת בכמה בניינים. כתוב שוב עם שם הבניין.' });
    expect(hers('הליקויים הפתוחים של אלקטרה בדירה 3').kind).toBe('pick');   // one company, an apartment that two buildings have: the usual question about the building
    expect(hers('הליקויים הפתוחים של אלקטרה בדירה 3').options.map((o) => o.url)).toEqual(['/projects/P/tasks?statusChip=open&unit=b1-u3&company=co1', '/projects/P/tasks?statusChip=open&unit=b2-u3&company=co1']);
  });

  test('a trade stays a trade: "של האינסטלטור" is the bucket of the trade, as before — and the name of a company wins over the trade word inside it', () => {
    expect(hers('הליקויים של האינסטלטור')).toEqual(hers('הליקויים של האינסטלטור', PAGE, BARE));
    expect(hers('הליקויים של האינסטלטור').url).toBe('/projects/P/tasks?bucket=plumbing');
    expect(hers('הליקויים של חשמל').url).toBe('/projects/P/tasks?bucket=electrical');
    expect(hers('הליקויים של אור חשמל').url).toBe('/projects/P/tasks?company=co2');
    expect(hers('ליקויי חשמל של אלקטרה').url).toBe('/projects/P/tasks?bucket=electrical&company=co1');
  });

  test('on top of the list that is open: its company is kept, replaced, or added', () => {
    expect(hers('רק הפתוחים', LIST('?company=co1'))).toEqual(list('/projects/P/tasks?statusChip=open&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה'));
    expect(hers('בדירה 2 בניין 1', LIST('?statusChip=open&company=co1'))).toEqual(list('/projects/P/tasks?statusChip=open&unit=b1-u2&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה · דירה 2, בניין 1'));
    expect(hers('של אור חשמל', LIST('?statusChip=open&company=co1'))).toEqual(list('/projects/P/tasks?statusChip=open&company=co2', 'רשימת הליקויים: פתוחים · אור חשמל'));
    expect(hers('רק של אלקטרה', LIST('?statusChip=open&building=b2'))).toEqual(list('/projects/P/tasks?statusChip=open&building=b2&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה · בניין 2'));
    expect(hers('הליקויים הסגורים של אור חשמל', LIST('?statusChip=open&company=co1'))).toEqual(list('/projects/P/tasks?statusChip=closed&company=co2', 'רשימת הליקויים: סגורים · אור חשמל'));
  });

  test('on top of a list narrowed to a company she cannot name, the list stays narrowed to it — she calls it "חברה", as the page does', () => {
    for (const structure of [S, BARE]) {
      expect(hers('רק הפתוחים', LIST('?company=co9'), structure)).toEqual(list('/projects/P/tasks?statusChip=open&company=co9', 'רשימת הליקויים: פתוחים · חברה'));
      expect(hers('בבניין 2', LIST('?statusChip=open&company=co9'), structure)).toEqual(list('/projects/P/tasks?statusChip=open&building=b2&company=co9', 'רשימת הליקויים: פתוחים · חברה · בניין 2'));
    }
    expect(hers('של אור חשמל', LIST('?statusChip=open&company=co9'))).toEqual(list('/projects/P/tasks?statusChip=open&company=co2', 'רשימת הליקויים: פתוחים · אור חשמל'));
    expect(hers('רק הפתוחים', LIST(`?company=${encodeURIComponent('co1&bucket=electrical')}`))).toEqual(list('/projects/P/tasks?statusChip=open', 'רשימת הליקויים: פתוחים'));
  });

  test('a name she does not know is still asked about, as before; a very short name is never taken for a company', () => {
    for (const text of ['הליקויים של אבי', 'הליקויים הפתוחים של סולל בונה']) {
      const a = hers(text);
      expect(a.kind).toBe('ask');
      expect(a).toEqual(hers(text, PAGE, BARE));
    }
    const short = { buildings: BUILDINGS, companies: companiesOf([{ id: 'co7', name: 'גל', contact_name: 'דן' }]) };
    expect(hers('הליקויים של גל', PAGE, short)).toEqual(hers('הליקויים של גל', PAGE, BARE));
    expect(hers('הליקויים של דן', PAGE, short)).toEqual(hers('הליקויים של דן', PAGE, BARE));
  });
});

describe('the legal ending of a name, however it is typed (#647)', () => {
  const list = (url, where) => ({ kind: 'go', url, where });
  // every way the ending is written: with a quote mark of any kind, with two, with none, with dots, with a final letter, in English
  const ENDINGS = ['בעמ', 'בע״מ', 'בע"מ', "בע'מ", 'בע׳מ', "בע''מ", 'בע׳׳מ', 'בע.מ', 'בע.מ.', 'בע״מ.', 'בעם', 'ושות', 'ושות׳', "ושות'", 'Ltd', 'ltd', 'LTD.'];
  const project = { buildings: BUILDINGS, companies: COMPANIES, contractors: [], learned: [], habits: {} };

  test('what a legal ending is: the same word whatever marks it is written with — and nothing else', () => {
    for (const w of ENDINGS.concat(['(בע״מ)', '[Ltd]', 'בע״מ,'])) expect(isLegalEnding(w)).toBe(true);
    for (const w of ['', 'מ', 'בע', 'בעמוד', 'בעמק', 'שות', 'ושותף', 'ושותפים', 'limited', 'ltda', 'אלקטרה', 'בע״מ-1', null, undefined, 5, {}, ['בעמ']]) expect(isLegalEnding(w)).toBe(false);
  });

  test('the name as people say it is the same however the app has the ending', () => {
    const said = (name) => companiesOf([{ id: 'x', name }])[0].name;
    for (const e of ENDINGS) expect(said(`מיזוג ${e}`)).toBe('מיזוג');
    expect(said('לוינשטיין ושות׳ בע״מ')).toBe('לוינשטיין');
    expect(said('Cool Air LTD.')).toBe('Cool Air');
    expect(said('מיזוג (בע״מ)')).toBe('מיזוג');
    expect(said('שיש הגליל (1998) בע״מ')).toBe('שיש הגליל');
    for (const only of ['בע״מ', 'בעמ', 'ושות׳ בע״מ', 'Ltd.']) expect(said(only)).toBe(only);   // a name that is only an ending stays as it is: never an empty name
    expect(companiesOf([{ id: 'x', name: "מיזוג בע''מ" }])[0].label).toBe("מיזוג בע''מ");       // … and it is shown as the app has it
  });

  test.each(ENDINGS)('"אלקטרה %s" is "אלקטרה": the same list, with no question', (ending) => {
    expect(hers(`הליקויים הפתוחים של אלקטרה ${ending}`)).toEqual(list('/projects/P/tasks?statusChip=open&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה'));
    expect(hers(`הליקויים של גמר טוב ${ending}`)).toEqual(list('/projects/P/tasks?company=co4', 'רשימת הליקויים: גמר טוב בע"מ'));   // the app has it with another mark
  });

  test('the ending comes with whatever else is said: a lead word, the contact, a place, a comma, two endings — and on top of a list', () => {
    expect(hers('הליקויים של חברת אלקטרה בע״מ בבניין 2')).toEqual(hers('הליקויים של חברת אלקטרה בבניין 2'));
    expect(hers('הליקויים של אלקטרה בעמ, רק הפתוחים')).toEqual(hers('הליקויים של אלקטרה, רק הפתוחים'));
    expect(hers('הליקויים של משה לוי בע״מ')).toEqual(list('/projects/P/tasks?company=co1', 'רשימת הליקויים: אלקטרה'));
    expect(hers('הליקויים של שיש הגליל ושות׳ בע״מ')).toEqual(list('/projects/P/tasks?company=co5', 'רשימת הליקויים: שיש הגליל (1998) בע״מ'));
    expect(hers('רק של אלקטרה בע"מ', LIST('?statusChip=open&building=b2'))).toEqual(list('/projects/P/tasks?statusChip=open&building=b2&company=co1', 'רשימת הליקויים: פתוחים · אלקטרה · בניין 2'));
    expect(hers('אלקטרה בעמ')).toEqual(hers('אלקטרה'));
    expect(hers('קחי אותי לדף הבטיחות של אלקטרה בע״מ')).toEqual(hers('קחי אותי לדף הבטיחות של אלקטרה'));
    expect(hers('הליקויים של אלקטרה בע״מ ושל אור חשמל בעמ')).toEqual({ kind: 'say', text: LIST_TEXT.oneCompany });
  });

  test('only after a name she recognized: an ending after a word she does not know, or alone, stays in the sentence — and she asks as before', () => {
    for (const text of ['הליקויים של סולל בונה בע״מ', 'בע״מ', 'בעמ', 'הליקויים של בע״מ', 'הליקויים הפתוחים בעמ']) {
      expect(withoutLegal(text, project)).toBeNull();
      expect(hers(text)).toEqual(hers(text, PAGE, BARE));
    }
    expect(hers('הליקויים של סולל בונה בע״מ')).toMatchObject({ kind: 'ask', said: 'סולל בונה בע״מ' });
  });

  test('the sentence without the ending: exactly the words that were typed, and null when there is nothing to take out', () => {
    expect(withoutLegal('הליקויים הפתוחים של אלקטרה בע״מ', project)).toBe('הליקויים הפתוחים של אלקטרה');
    expect(withoutLegal('הליקויים של אור חשמל ושות׳ בע"מ בבניין 2', project)).toBe('הליקויים של אור חשמל בבניין 2');
    for (const text of ['הליקויים הפתוחים של אלקטרה', 'קחי אותי לדף הבטיחות', '', null, undefined]) expect(withoutLegal(text, project)).toBeNull();
    expect(withoutLegal('הליקויים של אלקטרה בע״מ', { ...project, companies: [] })).toBeNull();   // without the companies of the project nothing is a name: nothing is taken out
  });

  test('without the companies of the project a sentence with an ending is what it was', () => {
    for (const text of ['הליקויים של אלקטרה בע״מ', 'הליקויים הפתוחים של גמר טוב בעמ', 'קחי אותי לדף הבטיחות של אלקטרה בע״מ']) {
      const a = hers(text, PAGE, BARE);
      expect(a.kind).toBe('ask');
      expect(a.said).toMatch(/בע״מ|בעמ/);   // the ending is still a word she does not know
    }
  });
});

describe('a very short name is a name right after a word that says so (#648)', () => {
  // Zahi's project: companies called by their trade, and the contact of the finishing contractor is called "הו"
  const Z = { buildings: BUILDINGS, companies: companiesOf([{ id: 'z1', name: 'אינסטלטור', trade: 'plumbing', contact_name: 'עומאר' }, { id: 'z2', name: 'גמרים', trade: 'finishes', contact_name: 'הו' }, { id: 'z3', name: 'גל', trade: 'painting', contact_name: 'דב' }]) };
  const his = (text, here) => answer(text, Z, 'P', [], here || PAGE);
  const list = (url, where) => ({ kind: 'go', url, where });

  test('"הקבלן הו", "קבלן הו", "לקבלן הו", "חברת גל": the name is taken, with the word before it', () => {
    expect(his('תראי את כל הליקויים של הקבלן הו')).toEqual(list('/projects/P/tasks?company=z2', 'רשימת הליקויים: גמרים'));
    expect(his('הליקויים הפתוחים של קבלן הו בבניין 2')).toEqual(list('/projects/P/tasks?statusChip=open&building=b2&company=z2', 'רשימת הליקויים: פתוחים · גמרים · בניין 2'));
    expect(his('מה פתוח אצל הקבלן הו')).toEqual(list('/projects/P/tasks?statusChip=open&company=z2', 'רשימת הליקויים: פתוחים · גמרים'));
    expect(his('הליקויים של חברת גל')).toEqual(list('/projects/P/tasks?company=z3', 'רשימת הליקויים: גל'));
    expect(his('הליקויים של הקבלן דב')).toEqual(list('/projects/P/tasks?company=z3', 'רשימת הליקויים: גל'));
    expect(his('רק של הקבלן הו', LIST('?statusChip=open'))).toEqual(list('/projects/P/tasks?statusChip=open&company=z2', 'רשימת הליקויים: פתוחים · גמרים'));
  });

  test('without such a word a very short word is not a name, as before: she asks', () => {
    expect(his('הליקויים של הו')).toMatchObject({ kind: 'ask', said: 'הו' });
    expect(his('הליקויים של גל')).toMatchObject({ kind: 'ask', said: 'גל' });
    for (const text of ['הו תראי לי את הליקויים', 'הליקויים של הו', 'דב', 'גל', 'הליקויים הפתוחים, הו']) expect(his(text)).toEqual(answer(text, { buildings: BUILDINGS, companies: [] }, 'P', [], PAGE));
  });

  test('the word before must be the one that says it is a name — and a longer name needs no such word, as before', () => {
    expect(his('הליקויים של עומאר')).toEqual(list('/projects/P/tasks?company=z1', 'רשימת הליקויים: אינסטלטור'));
    expect(his('הליקויים של הבניין הו').kind).not.toBe('go');
    expect(hers('הליקויים של הקבלן הו')).toMatchObject({ kind: 'ask' });   // in a project with no such contact it is a word she does not know
  });
});

describe('everything else is as it was', () => {
  test('without the companies of the project a sentence that names one is what it was before: a word she does not know', () => {
    expect(hers('הליקויים של אלקטרה', PAGE, BARE).kind).toBe('ask');
    expect(hers('הליקויים של אלקטרה', PAGE, { buildings: BUILDINGS, companies: [] })).toEqual(hers('הליקויים של אלקטרה', PAGE, BARE));
    expect(hers('הליקויים של אלקטרה', PAGE, { buildings: BUILDINGS, companies: 'x' })).toEqual(hers('הליקויים של אלקטרה', PAGE, BARE));
    expect(answer('הליקויים של אלקטרה', null, 'P', [], PAGE).kind).toBe('ask');   // the structure of the project did not load at all
  });

  test.each(['קחי אותי לדף הבטיחות', 'הליקויים של בניין 2 דירה 1', 'הליקויים הפתוחים', 'רק חשמל', 'דירה 5', 'מה את יודעת לעשות?', 'ליקויים באיחור בבניין 1', 'קחי אותי לשרטוטים', 'כמה ליקויים פתוחים יש', 'בקרת ביצוע של בניין 2',
    'יש נזילה בדירה 3 בניין 1', 'שלום'])('"%s" — a sentence with no company in it: the same answer with the companies and without them', (text) => {
    expect(hers(text)).toEqual(hers(text, PAGE, BARE));
    expect(hers(text, LIST('?statusChip=open'))).toEqual(hers(text, LIST('?statusChip=open'), BARE));
  });

  test('a company in a sentence that goes to a page changes nothing: she goes to the page', () => {
    expect(hers('קחי אותי לבקרת ביצוע של אלקטרה')).toEqual({ kind: 'go', url: '/projects/P/qc', where: 'בקרת הביצוע של הפרויקט' });
    expect(hers('קחי אותי לדף הבטיחות של אור חשמל').url).toBe('/projects/P/safety');
  });

  test('a new defect is still her next step, also when a company is named in it; a question is still what she cannot do yet', () => {
    expect(hers('יש נזילה בדירה 3 בניין 1 לאלקטרה').kind).toBe('later');
    expect(hers('תפתחי ליקוי חשמל בדירה 2 בניין 1 לאור חשמל').kind).toBe('later');
    expect(hers('מה נשאר לאלקטרה')).toEqual({ kind: 'say', text: TEXT.cannot });
    expect(hers('מי זה משה לוי')).toEqual({ kind: 'say', text: TEXT.cannot });
  });

  test('nothing of the contact of a company is ever in what she answers: not its name, not its phone', () => {
    const all = ['הליקויים של משה לוי', 'הליקויים של דני כהן', 'הליקויים הפתוחים של אבי ברק', 'הליקויים של דני כהן בדירה 3', 'מי זה משה לוי', 'אלקטרה', 'הליקויים של אלקטרה ושל אור חשמל']
      .map((text) => JSON.stringify(hers(text))).join(' ');
    for (const w of ['משה', 'לוי', 'דני', 'כהן', 'אבי', 'ברק', '972', 'example.com']) expect(all).not.toContain(w);
  });
});
