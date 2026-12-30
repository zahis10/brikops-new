// What the AI model understood of a LIST or of a PAGE goes in as it is — utils/assistantDirectReading.js (directOf), and assistantReading.byReading with it.
// Until now every such reading was said to her own rules as a sentence in her words, and in a project with a company that is named exactly as she says a
// trade ("אלומיניום", "ריצוף") they took her own word for the name of that company. Kept here:
//   1. the keys of a reading are put straight into the address of the list or of the page — the address her own rules build in a plain project;
//   2. a building the reading names by its place in the list is taken as it is, whatever it is called;
//   3. whatever has to be FOUND in the project stays hers: a company or a person, a floor, an apartment several buildings have, words that were not placed.
// Nothing here calls a model: a reading is given as the server would give it.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantDirectReading.test.js
import { answer } from '../assistantGo';
import { companiesOf } from '../taskCompany';
import { tidyReading, sentenceOf, byReading, namesOf, UNDERSTOOD } from '../assistantReading';
import { directOf } from '../assistantDirectReading';

// apartments 1-8 are in both of the first two buildings; 21-28 are in the third alone
const mk = (id, name, first) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [0, 1, 2, 3].map((k) => ({ id: `${id}-u${first + (f - 1) * 4 + k}`, unit_no: String(first + (f - 1) * 4 + k) })) })) });
const BUILDINGS = [mk('b1', 'בניין 1', 1), mk('b2', 'בניין 2', 1), mk('b3', 'מגדל הים', 21)];
const project = (companies) => ({ buildings: BUILDINGS, contractors: [], companies: companiesOf(companies) });
const PLAIN = project([{ id: 'co1', name: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי' }, { id: 'co2', name: 'אלומיניום טופ', trade: 'aluminum', contact_name: null }]);
const NAMED = project([{ id: 'co1', name: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי' }, { id: 'co2', name: 'אלומיניום', trade: 'aluminum', contact_name: null }, { id: 'co3', name: 'ריצוף', trade: null, contact_name: null }]);
const DASH = { pathname: '/projects/P/dashboard', search: '' };
const L = '/projects/P/tasks?';
const TEXT = 'משפט על אלקטרה בקומה השנייה, על דירה 7, על דירה 21 ועל דירה 99, עם טיח ועוד מילים';   // every piece a reading points at here is found in it
const tidy = (given, S = PLAIN) => tidyReading(given, TEXT, namesOf(S));
const direct = (given, S = PLAIN, here = DASH) => directOf(tidy(given, S), S, 'P', here);
const url = (given, S, here) => { const x = direct(given, S, here); return x && x.url; };

describe('a list: the keys go straight into its address', () => {
  test('each key, and all of them together', () => {
    expect(direct({ do: 'list', status: 'open' })).toEqual({ kind: 'go', url: `${L}statusChip=open`, where: 'רשימת הליקויים: פתוחים' });
    expect(url({ do: 'list', trade: 'aluminum' })).toBe(`${L}bucket=aluminum`);
    expect(url({ do: 'list', late: true })).toBe(`${L}overdue=true`);
    expect(url({ do: 'list', word: 'טיח' })).toBe(`${L}q=${encodeURIComponent('טיח')}`);
    expect(direct({ do: 'list', status: 'pending_manager_approval', trade: 'electrical', late: true, word: 'טיח', buildings: [1] })).toEqual({
      kind: 'go', url: `${L}statusChip=pending_manager_approval&bucket=electrical&overdue=true&q=${encodeURIComponent('טיח')}&building=b2`,
      where: 'רשימת הליקויים: ממתינים לאישור מנהל · חשמלאי · בניין 2 · באיחור · "טיח"' });
  });
  test('a building is taken by its place in the list — also one her rules reach only by its name', () => {
    expect(url({ do: 'list', status: 'open', buildings: [0] })).toBe(`${L}statusChip=open&building=b1`);
    expect(direct({ do: 'list', status: 'open', buildings: [2] })).toEqual({ kind: 'go', url: `${L}statusChip=open&building=b3`, where: 'רשימת הליקויים: פתוחים · מגדל הים' });
  });
  test('an apartment: in the building that was named, or the only one of its number in the project', () => {
    expect(direct({ do: 'list', status: 'open', unit: '7', buildings: [1] })).toEqual({ kind: 'go', url: `${L}statusChip=open&unit=b2-u7`, where: 'רשימת הליקויים: פתוחים · דירה 7, בניין 2' });
    expect(url({ do: 'list', trade: 'aluminum', unit: '21' })).toBe(`${L}bucket=aluminum&unit=b3-u21`);
    expect(direct({ do: 'list', status: 'open', unit: '7' })).toBeNull();                    // in two buildings: her question which building stays hers
    expect(direct({ do: 'list', status: 'open', unit: '99' })).toBeNull();                   // no such apartment: she says so, in her words
    expect(direct({ do: 'list', status: 'open', unit: '21', buildings: [0] })).toBeNull();   // not in the building that was named
  });
  test('the company that is named as a trade: the trade the model understood stays a trade', () => {
    const reading = { do: 'list', status: 'open', trade: 'aluminum', buildings: [1] };
    const said = sentenceOf(tidy(reading, NAMED));
    expect(said).toBe('הליקויים הפתוחים של אלומיניום בבניין 2');
    expect(answer(said, NAMED, 'P', [], DASH).url).toBe(`${L}statusChip=open&building=b2&company=co2`);   // her rules, of her own sentence: the company
    expect(url(reading, NAMED)).toBe(`${L}statusChip=open&bucket=aluminum&building=b2`);
    expect(url({ do: 'list', trade: 'flooring' }, NAMED)).toBe(`${L}bucket=flooring`);
    expect(answer(sentenceOf(tidy({ do: 'list', trade: 'flooring' }, NAMED)), NAMED, 'P', [], DASH).url).toBe(`${L}company=co3`);
  });
  test('on top of the list that is open ("more"): what it already shows stays, and each kind that was read replaces that kind', () => {
    const open = { pathname: '/projects/P/tasks', search: '?statusChip=open&bucket=electrical&building=b1&company=co1' };
    expect(url({ do: 'list', status: 'closed', more: true }, PLAIN, open)).toBe(`${L}statusChip=closed&bucket=electrical&building=b1&company=co1`);
    expect(url({ do: 'list', late: true, more: true, buildings: [1] }, PLAIN, open)).toBe(`${L}statusChip=open&bucket=electrical&overdue=true&building=b2&company=co1`);
    expect(url({ do: 'list', status: 'closed' }, PLAIN, open)).toBe(`${L}statusChip=closed`);                  // not "more": a list of its own
    expect(url({ do: 'list', status: 'closed', more: true }, PLAIN, DASH)).toBe(`${L}statusChip=closed`);      // no list is open
    expect(url({ do: 'list', status: 'closed', more: true }, PLAIN, { pathname: '/projects/OTHER/tasks', search: '?bucket=electrical' })).toBe(`${L}statusChip=closed`);
  });
  test('what a list gives nothing for here', () => {
    expect(direct({ do: 'list' })).toBeNull();                                 // no filter at all
    expect(direct({ do: 'list', buildings: [0] })).toBeNull();                 // a place alone is a page of that place — hers to choose
    expect(direct({ do: 'list', unit: '21' })).toBeNull();
    expect(direct({ do: 'list', more: true })).toBeNull();
    expect(direct({ do: 'list', status: 'open', word: 'ט' })).toBeNull();      // one letter is not a word she searches for
  });
});

describe('a page of a place', () => {
  test('a building, an apartment, and a page of one of them — the address her own rules build', () => {
    for (const [given, said] of [
      [{ do: 'page', buildings: [1] }, 'קחי אותי לבניין 2'], [{ do: 'page', buildings: [2] }, 'קחי אותי למגדל הים'], [{ do: 'page', unit: '21' }, 'קחי אותי לדירה 21'],
      [{ do: 'page', unit: '7', buildings: [0] }, 'קחי אותי לדירה 7 בבניין 1'], [{ do: 'page', page: 'plans', unit: '21' }, 'קחי אותי לתוכניות של דירה 21'],
      [{ do: 'page', page: 'handover', unit: '7', buildings: [1] }, 'קחי אותי למסירות של דירה 7 בבניין 2'], [{ do: 'page', page: 'qc', buildings: [0] }, 'קחי אותי לבקרת ביצוע בבניין 1'],
      [{ do: 'page', page: 'defects', buildings: [2] }, 'קחי אותי לליקויים במגדל הים'], [{ do: 'page', page: 'safety', buildings: [0] }, 'קחי אותי לבטיחות בבניין 1'],
    ]) {
      const hers = answer(said, PLAIN, 'P', [], DASH), x = direct(given);
      expect(hers.kind).toBe('go');
      expect({ said, url: x && x.url, where: x && x.where }).toEqual({ said, url: hers.url, where: hers.where });
    }
    expect(url({ do: 'page', unit: '21' })).toBe('/projects/P/units/b3-u21/defects');
    expect(url({ do: 'page', page: 'plans', unit: '21' })).toBe('/projects/P/units/b3-u21/plans');
  });
  test('what a page gives nothing for here', () => {
    expect(direct({ do: 'page', page: 'safety' })).toBeNull();                               // a page with no place goes by its key already (assistantModel.byModel)
    expect(direct({ do: 'page' })).toBeNull();
    expect(direct({ do: 'page', unit: '7' })).toBeNull();                                    // in two buildings
    expect(direct({ do: 'page', buildings: [0], status: 'open' })).toBeNull();               // a filter is of a list
    expect(direct({ do: 'page', buildings: [0], more: true })).toBeNull();
  });
});

describe('what has to be found in the project stays hers', () => {
  test('a company or a person, a floor, words that were not placed, several buildings, a building that is not of the list', () => {
    expect(direct({ do: 'list', status: 'open', who: 'אלקטרה' })).toBeNull();
    expect(direct({ do: 'list', status: 'open', floor: 'השנייה' })).toBeNull();
    expect(direct({ do: 'list', status: 'open', rest: 'ועוד מילים' })).toBeNull();
    expect(direct({ do: 'list', status: 'open', buildings: [0, 1] })).toBeNull();
    expect(tidyReading({ do: 'list', status: 'open', building: 'הים' }, 'מה פתוח במגדל הים', [])).toMatchObject({ building: 'הים', buildings: [] });
    expect(directOf(tidyReading({ do: 'list', status: 'open', building: 'הים' }, 'מה פתוח במגדל הים', []), PLAIN, 'P', DASH)).toBeNull();
  });
  test('nothing to read, and a project that is not there', () => {
    for (const r of [null, undefined]) expect(directOf(r, PLAIN, 'P', DASH)).toBeNull();
    const r = tidy({ do: 'list', status: 'open', buildings: [0] });
    for (const S of [null, undefined, {}, { buildings: [] }, { buildings: 'x' }, { buildings: [{ name: 'בניין 1' }] }]) expect(directOf(r, S, 'P', DASH)).toBeNull();   // a building with no id is no place
    expect(directOf(tidy({ do: 'list', status: 'open' }), null, 'P', DASH)).toEqual({ kind: 'go', url: `${L}statusChip=open`, where: 'רשימת הליקויים: פתוחים' });   // no place was read: the list of the project
  });
});

describe('byReading with it', () => {
  const hers = (S, here) => (t) => answer(t, S, 'P', [], here || DASH);
  const ledIn = (projectId, given, S, here) => byReading({ kind: 'unknown' }, given, TEXT, hers(S, here), S, projectId, here);
  const led = (given, S = PLAIN, here = DASH) => ledIn('P', given, S, here);
  test('she goes by the address the keys give, and says how she understood', () => {
    const given = { do: 'list', status: 'open', trade: 'aluminum', buildings: [1] };
    expect(led(given, NAMED)).toEqual({ go: { kind: 'go', url: `${L}statusChip=open&bucket=aluminum&building=b2`, where: 'רשימת הליקויים: פתוחים · אלומיניום · בניין 2', note: UNDERSTOOD }, said: 'הליקויים הפתוחים של אלומיניום בבניין 2' });
  });
  test('a caller that does not say which project it is gets the way of before', () => {
    const given = { do: 'list', status: 'open', trade: 'aluminum', buildings: [1] };
    for (const id of [undefined, null, '', 5]) expect(ledIn(id, given, NAMED, DASH).go.url).toBe(`${L}statusChip=open&building=b2&company=co2`);
  });
  test('in a plain project nothing changes: the same place, the same name and the same note as when her rules read her own sentence', () => {
    const statuses = [null, 'open', 'closed', 'pending_manager_approval'], trades = [null, 'electrical', 'aluminum', 'plumbing'], places = [{}, { buildings: [0] }, { buildings: [2] }, { unit: '21' }, { unit: '7', buildings: [1] }, { unit: '7' }];
    const heres = [DASH, { pathname: '/projects/P/tasks', search: '?bucket=electrical&building=b1' }];
    let same = 0;
    for (const status of statuses) for (const trade of trades) for (const late of [false, true]) for (const word of [null, 'טיח']) for (const place of places) for (const more of [false, true]) for (const here of heres) {
      const given = { do: 'list', status, trade, late, word, more, ...place };
      const before = byReading({ kind: 'unknown' }, given, TEXT, hers(PLAIN, here), PLAIN), now = led(given, PLAIN, here);
      const flat = (x) => (x && x.go ? { url: x.go.url, where: x.go.where, note: x.go.note } : x && x.show ? { show: x.show.kind, text: x.show.text } : null);
      expect({ given, here: here.search, does: flat(now) }).toEqual({ given, here: here.search, does: flat(before) });
      same += 1;
    }
    expect(same).toBe(4 * 4 * 2 * 2 * 6 * 2 * 2);
  });
  test('what stays hers goes the way of before: her question which building, a company she finds, a word she does not know', () => {
    expect(led({ do: 'list', status: 'open', unit: '7' }).show).toMatchObject({ kind: 'pick' });
    expect(led({ do: 'list', status: 'open', who: 'אלקטרה' }).go.url).toBe(`${L}statusChip=open&company=co1`);
    expect(led({ do: 'list', status: 'open', buildings: [0, 1] }).show).toMatchObject({ kind: 'pick' });
  });
});
