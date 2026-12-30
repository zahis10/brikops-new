// "The AI reads first", said from a list that is open — the flaw Zahi met on staging on 30.12, a few minutes after #694 went up there. The list of the
// plumbers of building A was open (his first check), he wrote "מה פתוח באינסטלציה בבניין B", and she opened an empty list — "פתוחים · אינסטלטור ·
// אינסטלציה · בניין B" — with no "לא נכון" ("לא היה בכלל אפשרות לסמן לא נכון"). The model had read it right. Her own rules read a sentence on top of the list
// that is open (assistantList.js), so her place held "אינסטלטור" of that list next to the company she took the word for, and the reading looked like less.
// Kept here: the reading is measured against what her rules read in the sentence itself (her answer with no page open) —
//   1. his sentence, from that list, opens the trade in building B, with "לא נכון"; after "לא נכון" she offers what her rules read in the sentence;
//   2. whatever the list that is open adds stays hers: the same place is her own place, and a reading that says less than the sentence is no correction.
// Nothing here calls a model: a reading is given as the server would give it.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantFirstOnList.test.js
import { answer } from '../assistantGo';
import { draftOf } from '../assistantDraft';
import { byModel } from '../assistantModel';
import { byReading, UNDERSTOOD } from '../assistantReading';
import { draftByReading } from '../assistantDefectReading';
import { withKnown, pressedByReading } from '../assistantOwnPlace';
import { TEXT as FIX } from '../assistantFix';
import { companiesOf } from '../taskCompany';
import { asksFirst, placeToGo, replaces, ownAfterWrong, OFFER } from '../assistantFirst';

// a project like Zahi's "מגדלי הדמו": a company that is named exactly as a trade is said, with no trade of its own
const mk = (id, name, first) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [0, 1, 2, 3].map((k) => ({ id: `${id}-u${first + (f - 1) * 4 + k}`, unit_no: String(first + (f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('bA', 'בניין A', 1), mk('bB', 'בניין B', 1), mk('bC', 'בניין C', 21)], contractors: [], companies: companiesOf([
  { id: 'c-in', name: 'אינסטלציה', trade: null, contact_name: null }, { id: 'c-el', name: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי' }]) };
const L = '/projects/P/tasks?';
const list = (search) => ({ pathname: '/projects/P/tasks', search: `?${search}` });
const PLUMBERS_A = list('statusChip=open&bucket=plumbing&building=bA');   // the list his first check had opened
const DASH = { pathname: '/projects/P/dashboard', search: '' };
const hers = (text, here) => answer(text, S, 'P', [], here);

// What her window does with the sentence `text`, said on the page `here`, when the model read it as `reading` — AssistantSheet.send, for a user the model
// is open to, line for line.   -> what she shows, or where she goes
const walk = (text, reading, here) => {
  const read = (t) => answer(t, S, 'P', [], here);
  const a = read(text), made = draftOf(a, 'P', S, text);
  if (!asksFirst(a)) return made || a;
  const drafted = draftByReading(a, made, reading, text, read, S, 'P');
  if (replaces(a, drafted)) return withKnown(drafted, reading, S, text);
  const mine = pressedByReading(reading, text, read, S);
  if (mine) return mine;
  const r = byReading(a, reading, text, read, S, 'P', here);
  if (r && r.show) return r.show;
  const p = r ? r.go : byModel(a, null, 'P');
  const to = placeToGo(a, p && { ...p, model: text, read: !!r }, answer(text, S, 'P', [], null));
  return to || (a.kind === 'go' ? a : withKnown(made || a, reading, S, text));
};
const SAID = 'מה פתוח באינסטלציה בבניין B';
const READ = { do: 'list', status: 'open', trade: 'plumbing', buildings: [1] };   // what the model answers: the trade, and building B by its place in the list
const TRADE_B = `${L}statusChip=open&bucket=plumbing&building=bB`, COMPANY_B = `${L}statusChip=open&building=bB&company=c-in`;

describe('his sentence, said from the list of the plumbers of building A', () => {
  test('her own rules: on top of the list that is open — the trade of that list next to the company she takes the word for', () => {
    expect(hers(SAID, PLUMBERS_A)).toEqual({ kind: 'go', url: `${L}statusChip=open&bucket=plumbing&building=bB&company=c-in`, where: 'רשימת הליקויים: פתוחים · אינסטלטור · אינסטלציה · בניין B' });
    expect(hers(SAID, null)).toEqual({ kind: 'go', url: COMPANY_B, where: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין B' });   // the sentence itself: the company, and no trade
  });
  test('she goes by the reading — the trade in building B — with "לא נכון"', () => {
    expect(walk(SAID, READ, PLUMBERS_A)).toEqual({ kind: 'go', url: TRADE_B, where: 'רשימת הליקויים: פתוחים · אינסטלטור · בניין B', note: UNDERSTOOD, model: SAID, read: true });
    for (const here of [list('statusChip=open&bucket=electrical&building=bA'), list('bucket=plumbing'), list('statusChip=open&bucket=plumbing&building=bB'), list(''), DASH]) {
      expect(walk(SAID, READ, here)).toMatchObject({ url: TRADE_B, model: SAID, read: true });
    }
  });
  test('after "לא נכון" she offers what her rules read in the sentence itself — not the place the open list made of it', () => {
    const plain = hers(SAID, null);
    expect(ownAfterWrong(plain, plain)).toEqual({ kind: 'pick', head: FIX.sorry, text: OFFER, options: [{ label: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין B', url: COMPANY_B, where: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין B', note: null }] });
  });
  test('no reading: exactly what her rules do from that list, as before', () => {
    for (const reading of [null, undefined, { do: 'none' }, {}]) expect(walk(SAID, reading, PLUMBERS_A)).toEqual(hers(SAID, PLUMBERS_A));
  });
});

describe('what the list that is open adds stays hers', () => {
  test('"רק הסגורים": with "more" the reading leads to her very place; without it, it says no more than the sentence — her own place, no "לא נכון"', () => {
    const own = hers('רק הסגורים', PLUMBERS_A);
    expect(own.url).toBe(`${L}statusChip=closed&bucket=plumbing&building=bA`);
    for (const reading of [{ do: 'list', status: 'closed', more: true }, { do: 'list', status: 'closed' }]) {
      const x = walk('רק הסגורים', reading, PLUMBERS_A);
      expect(x).toEqual(own); expect(x.model).toBeUndefined();
    }
  });
  test('a sentence the reading and her rules read alike: her own place, with what the list adds', () => {
    const FRESH = 'מה פתוח בבניין B', own = hers(FRESH, PLUMBERS_A);
    expect(own.url).toBe(TRADE_B);                                                     // on top of the list: its trade stays
    expect(walk(FRESH, { do: 'list', status: 'open', buildings: [1] }, PLUMBERS_A)).toEqual(own);
    const OTHER = 'מה פתוח בחשמל בבניין B';
    expect(walk(OTHER, { do: 'list', status: 'open', trade: 'electrical', buildings: [1] }, PLUMBERS_A)).toEqual(hers(OTHER, PLUMBERS_A));
    expect(hers(OTHER, PLUMBERS_A).url).toBe(`${L}statusChip=open&bucket=electrical&building=bB`);
  });
  test('a word the model dropped is no correction, on the list too', () => {
    const NAMED = 'פתוחים של אלקטרה בבניין B', own = hers(NAMED, PLUMBERS_A);
    expect(own.url).toBe(`${L}statusChip=open&bucket=plumbing&building=bB&company=c-el`);
    expect(walk(NAMED, { do: 'list', status: 'open', buildings: [1] }, PLUMBERS_A)).toEqual(own);
  });
  test('a sentence that has a place of its own only on the list ("ומה בבניין B"): measured against her place, as before', () => {
    const AND = 'ומה בבניין B', own = hers(AND, PLUMBERS_A);
    expect(own).toMatchObject({ kind: 'go', url: TRADE_B });
    expect(hers(AND, null).kind).not.toBe('go');
    expect(walk(AND, { do: 'list', more: true, buildings: [1] }, PLUMBERS_A)).toEqual(own);
    expect(walk(AND, { do: 'list', status: 'closed', more: true, buildings: [1] }, PLUMBERS_A)).toMatchObject({ url: `${L}statusChip=closed&bucket=plumbing&building=bB`, model: AND });
  });
});

describe('placeToGo with her answer to the sentence when no page is open', () => {
  const a = hers(SAID, PLUMBERS_A), plain = hers(SAID, null), its = { kind: 'go', url: TRADE_B, where: 'w', note: UNDERSTOOD, model: SAID, read: true };
  test('the reading is measured against the sentence itself', () => {
    expect(placeToGo(a, its, plain)).toBe(its);
    expect(placeToGo(a, its)).toEqual(a);                                          // without it (a caller of before): against her place, as it was
    const less = placeToGo(a, { ...its, url: `${L}statusChip=open&building=bB` }, plain);
    expect(less).toEqual(a); expect(less).not.toBe(a);                              // less than the sentence: no correction — her own place, as a copy
    expect(placeToGo(a, { ...its, url: COMPANY_B }, plain)).toEqual(a);                           // the sentence, and no more
  });
  test('the very same place is her own place — a copy of it, with nothing of the reading', () => {
    const same = placeToGo(a, { ...its, url: `${L}building=bB&company=c-in&bucket=plumbing&statusChip=open` }, plain);
    expect(same).toEqual(a); expect(same).not.toBe(a); expect(same.model).toBeUndefined();
    const more = { kind: 'go', url: `${L}statusChip=closed&bucket=plumbing&building=bA`, where: 'w' };
    expect(placeToGo(more, { ...its, url: more.url }, { kind: 'go', url: `${L}statusChip=closed`, where: 'w' })).toEqual(more);   // "more": her place, though it says more than the sentence
  });
  test('a reading that holds all of her place and one thing more is a reading that says more', () => {
    const open = { kind: 'go', url: `${L}statusChip=open`, where: 'w' }, wider = { ...its, url: `${L}statusChip=open&bucket=plumbing` };
    expect(placeToGo(open, wider, open)).toBe(wider); expect(placeToGo(open, wider)).toBe(wider); expect(placeToGo(open, wider, null)).toBe(wider);
  });
  test('her answer with no page open is no place: against her place', () => {
    for (const none of [null, undefined, { kind: 'later' }, { kind: 'pick', options: [] }, { kind: 'go' }, { kind: 'go', url: '' }]) {
      expect(placeToGo(a, its, none)).toEqual(a);
      expect(placeToGo(a, { ...its, url: `${L}statusChip=closed&building=bB` }, none)).toMatchObject({ url: `${L}statusChip=closed&building=bB`, model: SAID });
    }
  });
  test('nothing to go to, and an answer of hers that is no place: as before', () => {
    expect(placeToGo(a, null, plain)).toBeNull(); expect(placeToGo(a, false, plain)).toBeNull(); expect(placeToGo(a, undefined, plain)).toBeNull();
    for (const other of [{ kind: 'unknown' }, { kind: 'later' }, null]) expect(placeToGo(other, its, plain)).toBe(its);
  });
});
