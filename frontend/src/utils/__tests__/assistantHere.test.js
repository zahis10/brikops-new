// Tests of where Viola stands (#639): the list of the project's defects is open, and what is said to her goes on top of the filter it shows —
// "רק הפתוחים", "בדירה 2", "בהמשך לזה …". Nothing is remembered between sentences: the address of the page that is open is all she knows.
//   the address of that list, written and read back (utils/assistantHere.js); a place in it (utils/taskPlace.js);
//   her answers with the page that is open (utils/assistantGo.js: answer, teach, examples); and the three small additions to the parser.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantHere.test.js
import { parseCommand, wordKind } from '../assistantParser';
import { answer, teach, examples, TEXT } from '../assistantGo';
import { LIST_TEXT } from '../assistantList';
import { STATUS_LABELS, SEARCHABLE, NO_FILTER, isEmpty, listAddress, hereFilter, merge } from '../assistantHere';
import { unitsOf, findPlace, placeLabel } from '../taskPlace';
import { BUCKET_LABELS } from '../categoryBuckets';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building — and one apartment that only the tower has
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
S.buildings[2].floors[1].units.push({ id: 'b3-u77', unit_no: '77' });
const [B1, B2, B3] = S.buildings;
const unit = (b, no) => unitsOf(b).find((u) => u.unit_no === String(no));
const PAGE = '/projects/P/tasks', LIST = `${PAGE}?`;
const on = (search) => ({ pathname: PAGE, search: search ? `?${search}` : '' });   // the list is open, with this filter in its address
const at = (url) => { const i = url.indexOf('?'); return { pathname: i < 0 ? url : url.slice(0, i), search: i < 0 ? '' : url.slice(i) }; };
const say = (text, search, learned) => answer(text, S, 'P', learned, on(search));
const fields = (a) => { expect(a.kind).toBe('go'); expect(a.url.startsWith(LIST)).toBe(true); return Object.fromEntries(new URLSearchParams(a.url.slice(LIST.length))); };
// a talk: every sentence is said on the page the one before it opened; '#2' presses the second button of her question
const talk = (sentences, start) => {
  let here = start || { pathname: '/projects/P/control', search: '?workMode=structure' }, last = null; const heard = [];
  for (const s of sentences) {
    const a = /^#\d$/.test(s) ? { kind: 'go', ...last.options[Number(s[1]) - 1] } : answer(s, S, 'P', [], here);
    heard.push(a.kind === 'go' ? a.where : a.kind === 'pick' ? `? ${a.options.map((o) => o.label).join(' | ')}` : `(${a.kind}) ${a.text || a.said}`);
    last = a; if (a.kind === 'go') here = at(a.url);
  }
  return heard;
};

describe('a place in the list of all the defects (taskPlace.js)', () => {
  test('the apartments of a building', () => {
    expect(unitsOf(B1).map((u) => u.unit_no)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    expect([unitsOf(null), unitsOf({}), unitsOf({ floors: 'x' }), unitsOf({ floors: [{}, { units: [{ id: 'u' }] }] })]).toEqual([[], [], [], [{ id: 'u' }]]);
  });
  test('an id of the address -> the building and the apartment of the project; an apartment decides its building', () => {
    expect(findPlace(S, '', 'b2-u3')).toEqual({ building: B2, unit: unit(B2, 3) });
    expect(findPlace(S, 'b3', '')).toEqual({ building: B3, unit: null });
    expect(findPlace(S, 'b1', 'b2-u3')).toEqual({ building: B2, unit: unit(B2, 3) });   // both in the address: the apartment is what counts
    for (const [b, u] of [['', ''], [null, null], ['nope', ''], ['', 'nope'], ['b1', 'nope'], ['__proto__', ''], ['', 'constructor']]) expect([b, u, findPlace(S, b, u)]).toEqual([b, u, { building: b === 'b1' && !u ? B1 : null, unit: null }]);
    for (const structure of [null, undefined, {}, { buildings: 'x' }, { buildings: [] }]) expect(findPlace(structure, 'b1', 'b1-u1')).toEqual({ building: null, unit: null });
  });
  test('how a place is named — the apartment first, as everywhere in the app', () => {
    expect([placeLabel(B1, unit(B1, 2)), placeLabel(B3, null), placeLabel(null, null), placeLabel(null, unit(B1, 2))]).toEqual(['דירה 2, בניין 1', 'מגדל המשרדים', null, null]);
  });
  test('a building that is called by a number alone is said with the word "בניין" (#648); any other name is said as it is', () => {
    const named = (name) => ({ id: 'x', name, floors: [] });
    expect(['10', ' 7 ', '3א', '12B'].map((n) => placeLabel(named(n), null))).toEqual(['בניין 10', 'בניין 7', 'בניין 3א', 'בניין 12B']);
    expect(placeLabel(named('10'), { id: 'u', unit_no: '5' })).toBe('דירה 5, בניין 10');
    for (const n of ['בניין 10', 'מגדל 2', 'A', 'צפוני', '10-11', '2 מערב', '']) expect(placeLabel(named(n), null)).toBe(n);
    expect(placeLabel({ id: 'x', floors: [] }, null)).toBeUndefined();   // a building with no name at all: as before
    expect(listAddress({ ...NO_FILTER, status: 'open', building: named('10') }, 'P').where).toBe('רשימת הליקויים: פתוחים · בניין 10');
  });
});

describe('the address of the list: written, and read back (assistantHere.js)', () => {
  test('always the same fields in the same order; an apartment is written alone; her words follow the page\'s own "מסונן לפי"', () => {
    const all = { status: 'open', bucket: 'electrical', late: true, q: 'שקע', building: B1, unit: unit(B1, 2) };
    expect(listAddress(all, 'P')).toEqual({ url: `${LIST}statusChip=open&bucket=electrical&overdue=true&q=${encodeURIComponent('שקע')}&unit=b1-u2`, where: 'רשימת הליקויים: פתוחים · חשמלאי · דירה 2, בניין 1 · באיחור · "שקע"', labels: 'פתוחים · חשמלאי · דירה 2, בניין 1 · באיחור · "שקע"' });
    expect(listAddress({ ...NO_FILTER, building: B3 }, 'P')).toEqual({ url: `${LIST}building=b3`, where: 'רשימת הליקויים: מגדל המשרדים', labels: 'מגדל המשרדים' });
    expect(Object.keys(STATUS_LABELS).sort()).toEqual(['assigned', 'closed', 'in_progress', 'open', 'pending_contractor_proof', 'pending_manager_approval', 'reopened', 'returned_to_contractor']);
  });
  test('what she wrote she reads back exactly', () => {
    for (const f of [{ status: 'closed' }, { bucket: 'plumbing' }, { late: true }, { q: 'טיח' }, { q: 'O\'Brien' }, { q: 'שקע לא עובד' }, { building: B2 }, { building: B3, unit: unit(B3, 77) },
      { status: 'pending_manager_approval', bucket: 'carpentry_kitchen', late: true, q: '220V', building: B1, unit: unit(B1, 8) }]) {
      const whole = { ...NO_FILTER, ...f };
      expect(hereFilter(at(listAddress(whole, 'P').url), S, 'P')).toEqual(whole);
    }
    expect(hereFilter(on(''), S, 'P')).toEqual(NO_FILTER);   // the list with no filter is the list too
    expect([isEmpty(NO_FILTER), isEmpty(null), isEmpty({ ...NO_FILTER, late: true }), isEmpty({ ...NO_FILTER, building: B1 })]).toEqual([true, true, false, false]);
  });
  test('only that page of this project is "the list"', () => {
    for (const here of [null, undefined, {}, { pathname: '/projects/P/control', search: '?statusChip=open' }, { pathname: '/projects/OTHER/tasks', search: '?statusChip=open' }, { pathname: '/projects/P/tasks/', search: '' },
      { pathname: '/projects/P/units/b1-u1/tasks', search: '' }, { pathname: '/tasks', search: '' }]) expect([here, hereFilter(here, S, 'P')]).toEqual([here, null]);
  });
  test('a forged address: only what the page itself shows is read — anything else is simply not there', () => {
    for (const search of ['statusChip=active', 'statusChip=constructor', 'statusChip=__proto__', 'statusChip=OPEN', 'bucket=nope', 'bucket=toString', 'bucket=__proto__', 'overdue=1', 'overdue=yes', 'q=', 'q=%20%20', `q=${'א'.repeat(101)}`,
      'q=a%00b', 'q=%0Aset-cookie', 'unit=nope', 'building=nope', 'unit=%3Cimg%20src%3Dx%3E', 'building=__proto__', 'assignee=me&from=dashboard&debug=1', 'status=open&status_in=open,closed', 'project_id=OTHER&company_id=c1&unassigned=true'])
      expect([search, hereFilter(on(search), S, 'P')]).toEqual([search, NO_FILTER]);
    expect(hereFilter(on('statusChip=open&statusChip=closed&bucket=electrical&x=1'), S, 'P')).toEqual({ ...NO_FILTER, status: 'open', bucket: 'electrical' });   // the first of a field, and nothing she does not know
    expect(hereFilter(on('unit=b1-u2&building=b3'), S, 'P')).toEqual({ ...NO_FILTER, building: B1, unit: unit(B1, 2) });
    expect(hereFilter(on('unit=b1-u2'), { buildings: [B2] }, 'P')).toEqual(NO_FILTER);   // an apartment of a building that is not in this project
    // … and so nothing but those can travel into the address she builds next
    const next = say('רק הפתוחים', 'bucket=electrical&unit=nope&assignee=me&evil=%22%3E%3Cimg%3E&statusChip=constructor&project_id=OTHER');
    expect(next).toEqual({ kind: 'go', url: `${LIST}statusChip=open&bucket=electrical`, where: 'רשימת הליקויים: פתוחים · חשמלאי' });
  });
  test('the text of the page\'s own search box is kept as it is — whatever the manager typed there — and is written back encoded, as one field', () => {
    for (const q of ['שקע לא עובד', 'א', ' ברז ', 'O\'Brien & sons', '220V/50Hz', '<script>alert(1)</script>', 'a&bucket=plumbing&unit=b1-u1', '{"$ne":null}', '%00', 'x=1#top?y=2', 'א'.repeat(100)]) {
      const search = `bucket=electrical&q=${encodeURIComponent(q)}`;
      expect([q, hereFilter(on(search), S, 'P')]).toEqual([q, { ...NO_FILTER, bucket: 'electrical', q }]);
      const next = say('רק הפתוחים', search);
      expect([q, next]).toEqual([q, { kind: 'go', url: `${LIST}statusChip=open&bucket=electrical&q=${new URLSearchParams({ q }).toString().slice(2)}`, where: `רשימת הליקויים: פתוחים · חשמלאי · "${q}"` }]);
      expect([q, fields(next)]).toEqual([q, { statusChip: 'open', bucket: 'electrical', q }]);   // read back: the same three fields, the same text — nothing in it became a field of its own
      expect(next.url).toMatch(/^\/projects\/P\/tasks\?[A-Za-z0-9_=&%.*+'-]+$/);
    }
    expect(fields(say('עם המילה ברז', 'q=%D7%A9%D7%A7%D7%A2%20%D7%9C%D7%90%20%D7%A2%D7%95%D7%91%D7%93'))).toEqual({ q: 'ברז' });   // a word that is said replaces it
  });
  test('on top: every kind that was said replaces that kind, and the rest stays; a building alone replaces an apartment', () => {
    const base = { ...NO_FILTER, status: 'open', bucket: 'electrical', q: 'שקע', building: B1, unit: unit(B1, 2) };
    expect(merge(base, { status: 'closed' })).toEqual({ ...base, status: 'closed' });
    expect(merge(base, { bucket: 'plumbing', late: true })).toEqual({ ...base, bucket: 'plumbing', late: true });
    expect(merge(base, { q: 'ברז' })).toEqual({ ...base, q: 'ברז' });
    expect(merge(base, { building: B2 })).toEqual({ ...base, building: B2, unit: null });
    expect(merge(base, { building: B3, unit: unit(B3, 77) })).toEqual({ ...base, building: B3, unit: unit(B3, 77) });
    expect(merge({ ...base, late: true }, { late: false })).toEqual({ ...base, late: true });   // "late" is only ever added
    expect([merge(null, { status: 'open' }), merge(base, {})]).toEqual([{ ...NO_FILTER, status: 'open' }, base]);
    expect([SEARCHABLE.test('טיח'), SEARCHABLE.test('220V'), SEARCHABLE.test('a'), SEARCHABLE.test('<b>'), SEARCHABLE.test('a b')]).toEqual([true, true, false, false, false]);
    expect(Object.keys(BUCKET_LABELS)).toContain('electrical');
  });
});

describe('the list is open: what is said goes on top of what it shows', () => {
  test('the talk that started it: everything of the electrician — then the same in apartment 2 — then only the open ones', () => {
    expect(talk(['תראי לי כל מה שקשור לחשמל', 'בהמשך לזה תראי לי כל מה שקשור לחשמל בדירה 2', '#1', 'רק הפתוחים'])).toEqual([
      'רשימת הליקויים: חשמלאי', '? בניין 1 | בניין 2 | מגדל המשרדים', 'רשימת הליקויים: חשמלאי · דירה 2, בניין 1', 'רשימת הליקויים: פתוחים · חשמלאי · דירה 2, בניין 1']);
    expect(talk(['הליקויים הפתוחים', 'רק חשמל', 'בדירה 2', '#2', 'רק אינסטלציה', 'עם המילה נזילה', 'בניין 1', 'דירה 5', 'רק באיחור'])).toEqual([
      'רשימת הליקויים: פתוחים', 'רשימת הליקויים: פתוחים · חשמלאי', '? בניין 1 | בניין 2 | מגדל המשרדים', 'רשימת הליקויים: פתוחים · חשמלאי · דירה 2, בניין 2', 'רשימת הליקויים: פתוחים · אינסטלטור · דירה 2, בניין 2',
      'רשימת הליקויים: פתוחים · אינסטלטור · דירה 2, בניין 2 · "נזילה"', 'רשימת הליקויים: פתוחים · אינסטלטור · בניין 1 · "נזילה"', 'רשימת הליקויים: פתוחים · אינסטלטור · דירה 5, בניין 1 · "נזילה"',
      'רשימת הליקויים: פתוחים · אינסטלטור · דירה 5, בניין 1 · באיחור · "נזילה"']);
  });
  test('a word of a filter, alone or with a word of going on', () => {
    for (const text of ['רק הפתוחים', 'הפתוחים', 'פתוחים', 'תראי לי את הפתוחים', 'ועכשיו רק את הפתוחים', 'מתוכם רק הפתוחים', 'היי ויולה, רק הפתוחים', 'טוב, ועכשיו תראי לי רק את מה שפתוח', 'תסנני רק את הפתוחים', 'מה שפתוח',
      'אז מה פתוח?', 'ומה פתוח?', 'ומה שפתוח', 'וגם תראי לי את הפתוחים', 'את אלה שפתוחים', 'הליקויים האלה שפתוחים', 'מתוך הרשימה רק הפתוחים', 'תראי לי מהרשימה את הפתוחים', 'מה פתוח ברשימה הזאת?'])
      expect([text, say(text, 'bucket=electrical')]).toEqual([text, { kind: 'go', url: `${LIST}statusChip=open&bucket=electrical`, where: 'רשימת הליקויים: פתוחים · חשמלאי' }]);
    for (const [text, f] of [['רק באיחור', { bucket: 'electrical', overdue: 'true' }], ['בנוסף גם באיחור', { bucket: 'electrical', overdue: 'true' }], ['רק אינסטלציה', { bucket: 'plumbing' }], ['עם המילה שקע', { bucket: 'electrical', q: 'שקע' }],
      ['טיח', { bucket: 'electrical', q: 'טיח' }], ['ומתוכם מה שקשור לנזילה', { bucket: 'electrical', q: 'נזילה' }], ['רק הסגורים באיחור', { statusChip: 'closed', bucket: 'electrical', overdue: 'true' }]]) expect([text, fields(say(text, 'bucket=electrical'))]).toEqual([text, f]);
    expect(fields(say('רק הפתוחים', ''))).toEqual({ statusChip: 'open' });   // the list with no filter is a list to go on from too
    expect(fields(say('רק הסגורים', 'statusChip=open&q=%D7%98%D7%99%D7%97'))).toEqual({ statusChip: 'closed', q: 'טיח' });
  });
  test('a place, alone or with a word of going on: the list is narrowed to it', () => {
    for (const text of ['בדירה 77', 'דירה 77', 'רק בדירה 77', 'רק דירה 77', 'תראי לי רק את דירה 77', 'מתוכם הליקויים של דירה 77', 'בהמשך לזה תראי לי את דירה 77', 'ועכשיו בדירה 77'])
      expect([text, say(text, 'bucket=electrical')]).toEqual([text, { kind: 'go', url: `${LIST}bucket=electrical&unit=b3-u77`, where: 'רשימת הליקויים: חשמלאי · דירה 77, מגדל המשרדים' }]);
    for (const text of ['בבניין 2', 'בניין 2', 'רק בבניין 2', 'רק את בניין 2']) expect([text, fields(say(text, 'statusChip=open'))]).toEqual([text, { statusChip: 'open', building: 'b2' }]);
    expect(fields(say('תראי לי חשמל בבניין 1', 'statusChip=open'))).toEqual({ statusChip: 'open', bucket: 'electrical', building: 'b1' });   // a filter and a place: on top as well
    expect(fields(say('רק במגדל המשרדים', 'unit=b1-u2&q=%D7%98%D7%99%D7%97'))).toEqual({ q: 'טיח', building: 'b3' });                        // a building alone replaces the apartment
  });
  test('an apartment number that several buildings have: of the building the list is on — otherwise she asks, and every answer is the list', () => {
    expect(fields(say('בדירה 3', 'bucket=electrical&unit=b1-u2'))).toEqual({ bucket: 'electrical', unit: 'b1-u3' });
    expect(fields(say('רק דירה 5', 'building=b2'))).toEqual({ unit: 'b2-u5' });
    expect(say('בדירה 2', 'statusChip=open&bucket=electrical')).toEqual({ kind: 'pick', text: 'דירה 2 יש בכמה בניינים. באיזה בניין?', options: S.buildings.map((b) => (
      { label: b.name, url: `${LIST}statusChip=open&bucket=electrical&unit=${b.id}-u2`, where: `רשימת הליקויים: פתוחים · חשמלאי · דירה 2, ${b.name}` })) });
    expect(fields(say('בדירה 77', 'building=b1'))).toEqual({ unit: 'b3-u77' });   // apartment 77 is only in the tower: no question, whatever building the list was on
  });
  test('"take me to …" is still her way to a page — also from the list', () => {
    for (const [text, url] of [['קחי אותי לדירה 77', '/projects/P/units/b3-u77/defects'], ['תראי לי את דירה 77', '/projects/P/units/b3-u77/defects'], ['קחי אותי לבניין 2', '/projects/P/buildings/b2'],
      ['הליקויים של בניין 2 דירה 1', '/projects/P/units/b2-u1/defects'], ['דף הבטיחות', '/projects/P/safety'], ['בקרת ביצוע של בניין 2', '/projects/P/buildings/b2/qc'], ['קחי אותי לליקויים', '/projects/P/control?workMode=defects'],
      ['תוכניות', '/projects/P/plans'], ['יומן העבודה של היום', '/projects/P/diary']]) expect([text, say(text, 'bucket=electrical').url]).toEqual([text, url]);
    expect(say('קחי אותי לדירה 2', 'bucket=electrical&building=b1').options.map((o) => o.url)).toEqual(S.buildings.map((b) => `/projects/P/units/${b.id}-u2/defects`));
    expect(say('פתחי ליקוי חדש', 'bucket=electrical').kind).toBe('later');
    expect(say('בדירה 2 חסר שקע', 'bucket=electrical').kind).toBe('later');
    for (const text of ['כמה ליקויים פתוחים יש', 'מה שלומך', 'סגרי את כל הפתוחים']) expect([text, say(text, 'bucket=electrical')]).toEqual([text, { kind: 'say', text: TEXT.cannot }]);
  });
  test('a whole new sentence about "the defects" is a new list; with a word of going on it goes on', () => {
    expect(fields(say('הליקויים הפתוחים', 'bucket=electrical&unit=b1-u2'))).toEqual({ statusChip: 'open' });
    expect(fields(say('תראי לי את הליקויים של האינסטלטור', 'statusChip=open&bucket=electrical'))).toEqual({ bucket: 'plumbing' });
    expect(fields(say('כל מה שקשור לטיח', 'bucket=electrical'))).toEqual({ q: 'טיח' });
    expect(fields(say('מה שקשור לטיח', 'bucket=electrical'))).toEqual({ bucket: 'electrical', q: 'טיח' });   // without "כל": what is said of this list
    expect(fields(say('תראי לי מה שקשור לדירה 77', 'bucket=electrical'))).toEqual({ bucket: 'electrical', unit: 'b3-u77' });
    expect(fields(say('מתוכם הליקויים הפתוחים', 'bucket=electrical&unit=b1-u2'))).toEqual({ statusChip: 'open', bucket: 'electrical', unit: 'b1-u2' });
    expect(fields(say('בהמשך לזה תראי לי את הליקויים של האינסטלטור', 'statusChip=open&bucket=electrical'))).toEqual({ statusChip: 'open', bucket: 'plumbing' });
  });
  test('on any other page — or on the list of another project — nothing is "on top": the same sentences are read as they always were', () => {
    for (const here of [undefined, null, { pathname: '/projects/P/control', search: '?workMode=defects&statusChip=open' }, { pathname: '/projects/OTHER/tasks', search: '?bucket=electrical' }, { pathname: '/projects/P/units/b1-u2/defects', search: '' }]) {
      const ask = (text) => answer(text, S, 'P', [], here);
      expect(ask('רק הפתוחים')).toEqual({ kind: 'go', url: `${LIST}statusChip=open`, where: 'רשימת הליקויים: פתוחים' });
      expect(ask('בניין 2')).toEqual({ kind: 'go', url: '/projects/P/buildings/b2', where: 'בניין 2' });
      expect(ask('בדירה 77').url).toBe('/projects/P/units/b3-u77/defects');
      expect(ask('דירה 5').options.map((o) => o.url)).toEqual(S.buildings.map((b) => `/projects/P/units/${b.id}-u5/defects`));
      expect(ask('מתוכם הליקויים של דירה 77')).toMatchObject({ kind: 'go', url: '/projects/P/units/b3-u77/defects' });   // no list is open: the opening word is dropped, and what is left is her usual way to that page (#640; until then she asked about "מתוכם")
    }
  });
  test('a word she does not know: with a word of going on, or one that asks for a list, she asks about it and offers the list on top — otherwise her question of before', () => {
    expect(say('רק הפתוחים של אלקטרה', 'bucket=electrical')).toMatchObject({ kind: 'ask', said: 'אלקטרה', guess: { url: `${LIST}statusChip=open&bucket=electrical`, where: 'רשימת הליקויים: פתוחים · חשמלאי' } });
    expect(say('תראי לי את הפתוחים של אלקטרה', 'bucket=electrical')).toMatchObject({ kind: 'ask', said: 'אלקטרה', guess: { url: `${LIST}statusChip=open&bucket=electrical` } });
    expect(say('רק בדירה 77 של אלקטרה', 'bucket=electrical')).toMatchObject({ kind: 'ask', said: 'אלקטרה', guess: { url: `${LIST}bucket=electrical&unit=b3-u77` } });
    for (const text of ['כבל חשמל קרוע', 'לוח חשמל פתוח', 'הפתוחים של אלקטרה']) expect([text, say(text, 'bucket=plumbing')]).toMatchObject([text, { kind: 'ask', guess: null }]);
    expect(say('רק של אלקטרה', 'bucket=electrical')).toMatchObject({ kind: 'ask', said: 'אלקטרה', guess: null });
    expect(say('רק דחופים', 'bucket=electrical')).toMatchObject({ kind: 'ask', said: 'דחופים', guess: null });
    // … and what the manager answers: a building is learned, and the list is narrowed to it
    const text = 'רק הפתוחים של הצפוני', here = on('bucket=electrical'), q = answer(text, S, 'P', [], here);
    expect(teach(text, S, 'P', [], q, { kind: 'guess' }, here)).toEqual({ lesson: null, learned: [], next: { kind: 'go', url: `${LIST}statusChip=open&bucket=electrical`, where: 'רשימת הליקויים: פתוחים · חשמלאי' } });
    const t = teach(text, S, 'P', [], q, { kind: 'building', id: 'b2' }, here);
    expect([t.lesson, t.next]).toEqual([{ phrase: 'הצפוני', kind: 'building', id: 'b2' }, { kind: 'go', url: `${LIST}statusChip=open&bucket=electrical&building=b2`, where: 'רשימת הליקויים: פתוחים · חשמלאי · בניין 2' }]);
    expect(say('רק בצפוני', 'bucket=electrical', t.learned)).toEqual({ kind: 'go', url: `${LIST}bucket=electrical&building=b2`, where: 'רשימת הליקויים: חשמלאי · בניין 2', used: ['הצפוני'] });
  });
  test('what she cannot filter by she says — also on top; a place that is not in the project too', () => {
    expect(say('רק חשמל ואינסטלציה', 'statusChip=open')).toEqual({ kind: 'say', text: LIST_TEXT.oneTrade });
    expect(say('רק מה שלא סגור', 'bucket=electrical')).toEqual({ kind: 'say', text: TEXT.cannot });   // "סגור" alone is an action
    expect(say('רק מה שלא נסגר', 'bucket=electrical').kind).not.toBe('go');
    expect(say('רק את אלה שלא סגורים', 'bucket=electrical').kind).not.toBe('go');
    expect(say('רק הפתוחים שלא באיחור', 'bucket=electrical')).toEqual({ kind: 'say', text: LIST_TEXT.not });
    for (const text of ['רק בקומה 2', 'בניין 2 קומה 2', 'רק הפתוחים בקומה 1 של בניין 1']) expect([text, say(text, 'bucket=electrical')]).toEqual([text, { kind: 'say', text: LIST_TEXT.floor }]);
    expect(say('בדירה 99', 'bucket=electrical')).toEqual({ kind: 'say', text: 'לא מצאתי דירה 99 בפרויקט.' });
    expect(say('רק בבניין 9', 'bucket=electrical')).toEqual({ kind: 'say', text: 'לא מצאתי בניין 9 בפרויקט. הבניינים כאן: בניין 1, בניין 2, מגדל המשרדים.' });
    expect(say('רק בבניין 1 דירה 99', 'bucket=electrical')).toEqual({ kind: 'say', text: 'לא מצאתי דירה 99 בבניין 1.' });
    expect(say('בדירה 1 ובדירה 2', 'bucket=electrical')).toEqual({ kind: 'say', text: TEXT.twoUnits });
    for (const text of ['רק', 'ועכשיו', 'תודה', 'קחי אותי']) expect([text, say(text, 'bucket=electrical').kind]).toEqual([text, 'ask']);   // nothing was added: nothing to open
  });
  test('the three things she offers to say: on the list they are three ways to go on from it', () => {
    expect(examples(S, 'P', on('bucket=electrical'))).toEqual(['רק הפתוחים', 'רק בבניין 1', 'רק באיחור']);
    for (const text of examples(S, 'P', on('bucket=electrical'))) expect(say(text, 'bucket=electrical').kind).toBe('go');
    expect(examples({ buildings: [{ id: 'x', name: 'מגדל צפוני', floors: [{ id: 'f', name: 'קומה 1', units: [{ id: 'u', unit_no: '1' }] }] }] }, 'P', on(''))[1]).toBe('רק במגדל צפוני');
    expect(examples(null, 'P', on(''))).toEqual(['רק הפתוחים', 'רק באיחור', 'רק חשמל']);
    for (const text of examples(null, 'P', on(''))) expect(answer(text, null, 'P', [], on('')).kind).toBe('go');
    for (const here of [undefined, { pathname: '/projects/P/control', search: '' }, { pathname: '/projects/OTHER/tasks', search: '' }]) expect(examples(S, 'P', here)).toEqual(['קחי אותי לדף הבטיחות', 'הליקויים של בניין 1 דירה 1', 'בקרת ביצוע של בניין 1']);
    expect(examples(S)).toEqual(['קחי אותי לדף הבטיחות', 'הליקויים של בניין 1 דירה 1', 'בקרת ביצוע של בניין 1']);
  });
});

describe('three small additions to the parser', () => {
  const P = { buildings: S.buildings };
  test('"נושא" carries nothing: "תעבירי אותי לנושא הבטיחות"', () => {
    for (const text of ['תעבירי אותי לנושא הבטיחות', 'היי ויולה, תעבירי אותי לנושא הבטיחות', 'נושא הבטיחות', 'קחי אותי לנושא התוכניות של בניין 2 דירה 1']) expect([text, parseCommand(text, P).intent]).toEqual([text, 'page']);
    expect(answer('תעבירי אותי לנושא הבטיחות', S, 'P')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט' });
    expect(['נושא', 'הנושא', 'בנושא', 'לנושא', 'רק'].map(wordKind)).toEqual(['fill', 'fill', 'fill', 'fill', 'fill']);
    expect(parseCommand('בניין 2 דירה 1 נושא דחוף: נזילה', P).title).toBe('נושא נזילה');   // in the text of a defect it is a word like any other
  });
  test('"היום" next to the work diary carries nothing — the diary opens on today; anywhere else it is a word', () => {
    for (const text of ['היי ויולה, תעבירי אותי ליומן עבודה של היום', 'יומן העבודה של היום', 'קחי אותי ליומן של היום', 'היומן היום']) expect([text, answer(text, S, 'P')]).toEqual([text, { kind: 'go', url: '/projects/P/diary', where: 'יומן העבודה' }]);
    expect(answer('קחי אותי לבטיחות של היום', S, 'P')).toMatchObject({ kind: 'ask', said: 'היום', guess: { url: '/projects/P/safety' } });
    expect(answer('יומן העבודה של מחר', S, 'P')).toMatchObject({ kind: 'ask', said: 'מחר', guess: { url: '/projects/P/diary' } });   // ("אתמול" was the example here until #640 made it the diary of the day before — assistantHelp.test.js)
    expect(parseCommand('בניין 2 דירה 1 היום התגלתה נזילה', P).title).toBe('היום התגלתה נזילה');
  });
  test('"רק" carries nothing in a sentence that goes to a page', () => {
    expect(answer('רק בטיחות', S, 'P').url).toBe('/projects/P/safety');
    expect(answer('תראי לי רק את התוכניות של בניין 2 דירה 1', S, 'P').url).toBe('/projects/P/units/b2-u1/plans');
    expect(parseCommand('בניין 2 דירה 1 רק חצי קיר צבוע', P).title).toBe('רק חצי קיר צבוע');
  });
});
