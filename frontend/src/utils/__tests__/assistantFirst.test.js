// "The AI reads first" (Zahi, 30.12: "ברגע שהיא מתוכנתת בצורה מסוימת ולא משתמשת בAI לצערי זה מתכון לכישלון טוטאלי") — utils/assistantFirst.js, and the way of a
// sentence through her window with it (AssistantSheet.send). Nothing here calls a model: a reading is given as the server would give it.
// Kept here:
//   1. a sentence her own rules understood goes to the model as well — and what stays hers alone does not;
//   2. the model's place replaces her own only when it says something hers does not; when it says less, or the same, she goes as she goes by herself;
//   3. no reading (no answer in time, the model is off, a user who did not agree): everything is exactly as her rules do it;
//   4. after "לא נכון" on the model's place she offers the answer her own rules had.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantFirst.test.js
import { answer } from '../assistantGo';
import { draftOf } from '../assistantDraft';
import { byModel, worthReading } from '../assistantModel';
import { byReading, UNDERSTOOD } from '../assistantReading';
import { draftByReading } from '../assistantDefectReading';
import { withKnown, pressedByReading } from '../assistantOwnPlace';
import { TEXT as FIX } from '../assistantFix';
import { companiesOf } from '../taskCompany';
import { asksFirst, ownPlace, sureOf, waitOf, WAIT_SURE, saysMore, placeToGo, replaces, ownAfterWrong, OFFER } from '../assistantFirst';

// a project like Zahi's "מגדלי הדמו": a company that is named exactly as a trade is said, with no trade of its own; apartment 7 is in two buildings, 21-28 in one
const mk = (id, name, first) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [0, 1, 2, 3].map((k) => ({ id: `${id}-u${first + (f - 1) * 4 + k}`, unit_no: String(first + (f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('bA', 'בניין A', 1), mk('bB', 'בניין B', 1), mk('bC', 'בניין C', 21)], contractors: [], companies: companiesOf([
  { id: 'c-in', name: 'אינסטלציה', trade: null, contact_name: null }, { id: 'c-el', name: 'אלקטרה', trade: 'electrical', contact_name: 'משה לוי' }]) };
const DASH = { pathname: '/projects/P/dashboard', search: '' };
const hers = (text, here = DASH, learned = []) => answer(text, S, 'P', learned, here);
const L = '/projects/P/tasks?';

// What her window does with the sentence `text` when the model read it as `reading` (and named the page `page`) — AssistantSheet.send, for a user the model
// is open to, line for line.   -> { asked: was the model asked, does: what she shows or where she goes }
const walk = (text, reading, here = DASH, page = null, learned = []) => {
  const read = (t) => answer(t, S, 'P', learned, here);
  const a = read(text), made = draftOf(a, 'P', S, text);
  if (!asksFirst(a)) return { asked: false, does: made || a };
  const drafted = draftByReading(a, made, reading, text, read, S, 'P');
  if (replaces(a, drafted)) return { asked: true, does: withKnown(drafted, reading, S, text) };
  const mine = pressedByReading(reading, text, read, S);
  if (mine) return { asked: true, does: mine };
  const r = byReading(a, reading, text, read, S, 'P', here);
  if (r && r.show) return { asked: true, does: r.show };
  const p = r ? r.go : byModel(a, page, 'P');
  const to = placeToGo(a, p && { ...p, model: text, read: !!r });
  return { asked: true, does: to || (a.kind === 'go' ? a : withKnown(made || a, reading, S, text)) };
};
const rows = (d) => Object.fromEntries(d.rows.map((r) => [r.key, r.value]));
const PLUMBING = 'מה פתוח באינסטלציה בבניין A';
const COMPANY = `${L}statusChip=open&building=bA&company=c-in`, TRADE = `${L}statusChip=open&bucket=plumbing&building=bA`;

describe('which sentences go to the model', () => {
  test('a place she would go to by herself, and a draft her rules are sure of, go to the model too', () => {
    for (const text of [PLUMBING, 'דירה 21', 'בטיחות', 'פתוחים של אלקטרה בבניין A', 'תראי לי את יומן העבודה של אתמול']) {
      const a = hers(text);
      expect(a.kind).toBe('go'); expect(worthReading(a)).toBe(false);   // until now: hers alone
      expect(ownPlace(a)).toBe(true); expect(asksFirst(a)).toBe(true);
    }
    const ORDER = 'תרשמי ליקוי לחשמלאי בדירה 21 שקע שרוף', a = hers(ORDER), made = draftOf(a, 'P', S, ORDER);
    expect(made).toMatchObject({ kind: 'draft', sure: true });           // until now a sentence that says "ליקוי" was not sent
    expect(asksFirst(a)).toBe(true);
  });
  test('whatever was worth a reading before is asked as before', () => {
    for (const text of ['יש נזילה בדירה 21', 'מי עובד היום בבניין A', 'הקבלן של האינסטלציה לא הגיע היום', 'כמה ליקויים פתוחים יש לחשמלאי', 'בלה בלה']) {
      const a = hers(text);
      expect(worthReading(a)).toBe(true); expect(asksFirst(a)).toBe(true); expect(ownPlace(a)).toBe(false);
    }
  });
  test('what stays hers alone: her help, her fixed orders, her own questions and messages, and a place she went to by a lesson a person taught her', () => {
    expect(hers('מה את יודעת לעשות')).toMatchObject({ kind: 'help' });
    expect(asksFirst(hers('מה את יודעת לעשות'))).toBe(false);
    for (const [text, kind] of [['מה מחכה לי', 'waiting'], ['מה את זוכרת', 'recall'], ['תזכרי שהמפתח אצל השומר', 'remember']]) {
      const a = hers(text);
      expect(a.kind).toBe(kind); expect(asksFirst(a)).toBe(false);   // her window answers these before the model is thought of; and here they are not asked either
    }
    for (const a of [null, undefined, {}, { kind: 'pick', text: 'x', options: [] }, { kind: 'say', text: 'אין דירה 99 בפרויקט.' }, { kind: 'help' }, { kind: 'go' }, { kind: 'go', url: '' }, { kind: 'go', url: 5 }]) expect(asksFirst(a)).toBe(false);
    const taught = [{ phrase: 'הליקויים הכללי', kind: 'page', value: 'defects' }];
    const a = hers('קחי אותי לליקויים הכללי', DASH, taught);
    expect(a).toMatchObject({ kind: 'go', used: ['הליקויים הכללי'] });
    expect(asksFirst(a)).toBe(false);                                  // what a person told her comes before the model
    expect(asksFirst({ ...a, used: [] })).toBe(true);
  });
  test('sureOf — her own rules have what to do: a place, or a draft of a sentence that itself said "ליקוי"', () => {
    expect(sureOf(hers(PLUMBING), null)).toBe(true);
    const ORDER = 'תרשמי ליקוי לחשמלאי בדירה 21 שקע שרוף', TOLD = 'יש נזילה בדירה 21';
    expect(sureOf(hers(ORDER), draftOf(hers(ORDER), 'P', S, ORDER))).toBe(true);
    expect(sureOf(hers(TOLD), draftOf(hers(TOLD), 'P', S, TOLD))).toBe(false);   // a place with words after it: it may as well be a question
    for (const [a, made] of [[{ kind: 'unknown' }, null], [{ kind: 'say', text: 'x' }, null], [{ kind: 'later' }, null], [{ kind: 'later' }, { kind: 'draft' }], [null, null], [{ kind: 'go' }, null]]) expect(sureOf(a, made)).toBe(false);
    expect(sureOf({ kind: 'later' }, { kind: 'pick', sure: true, options: [] })).toBe(true);
  });
  test('how long she waits: less when her own rules already have what to do', () => {
    expect(WAIT_SURE).toBe(5000);
    expect(waitOf(hers(PLUMBING), null)).toBe(5000);
    expect(waitOf({ kind: 'later' }, { kind: 'draft', sure: true })).toBe(5000);
    expect(waitOf({ kind: 'later' }, { kind: 'draft', sure: false })).toBeUndefined();
    expect(waitOf({ kind: 'unknown' }, null)).toBeUndefined();
    expect(waitOf(null, null)).toBeUndefined();
  });
});

describe('the place the model read, next to her own place', () => {
  test('saysMore — another page, or a part of the filter that is not in hers as it is', () => {
    expect(saysMore(COMPANY, TRADE)).toBe(true);                                   // a trade where she took a company
    expect(saysMore(TRADE, COMPANY)).toBe(true);
    expect(saysMore(COMPANY, COMPANY)).toBe(false);
    expect(saysMore(COMPANY, `${L}building=bA&statusChip=open`)).toBe(false);      // less, in any order
    expect(saysMore(COMPANY, `${L}statusChip=open`)).toBe(false);
    expect(saysMore(COMPANY, '/projects/P/tasks')).toBe(false);
    expect(saysMore(`${L}statusChip=open`, COMPANY)).toBe(true);                   // more
    expect(saysMore(COMPANY, `${L}statusChip=closed&building=bA`)).toBe(true);     // another value
    expect(saysMore(COMPANY, `${L}statusChip=open&building=bB`)).toBe(true);
    expect(saysMore('/projects/P/diary?date=2026-12-29', '/projects/P/diary')).toBe(false);
    expect(saysMore('/projects/P/diary', '/projects/P/diary?date=2026-12-29')).toBe(true);
    expect(saysMore('/projects/P/units/u1/defects', '/projects/P/units/u1/plans')).toBe(true);
    expect(saysMore('/projects/P/units/u1/defects', '/projects/P/units/u1')).toBe(true);   // another page, even a shorter one
    expect(saysMore('/projects/P/tasks?q=%D7%98%D7%99%D7%97', `${L}q=טיח`)).toBe(false);   // the same word, however it is written in the address
    expect(saysMore(null, null)).toBe(false); expect(saysMore(undefined, '/x')).toBe(true);
  });
  test('placeToGo — her own place when the reading says nothing more; otherwise the place of the reading, as it is', () => {
    const a = hers(PLUMBING), its = { kind: 'go', url: TRADE, where: 'w', note: UNDERSTOOD, model: PLUMBING, read: true };
    expect(a.url).toBe(COMPANY);
    expect(placeToGo(a, its)).toBe(its);
    const same = placeToGo(a, { ...its, url: `${L}statusChip=open&building=bA` });
    expect(same).toEqual(a); expect(same).not.toBe(a);                 // a copy: what her window adds to its note is not written into her own answer
    expect(same.model).toBeUndefined(); expect(same.read).toBeUndefined();   // no "לא נכון": it is her own place
    expect(placeToGo(a, null)).toBeNull(); expect(placeToGo(a, undefined)).toBeNull(); expect(placeToGo(a, false)).toBeNull();
    for (const other of [{ kind: 'unknown' }, { kind: 'later' }, { kind: 'say', text: 'x' }, null]) expect(placeToGo(other, its)).toBe(its);   // her own answer was no place
  });
  test('replaces — in the place of her own place only a draft is shown, never a message', () => {
    const place = hers('בניין A');
    expect(place).toMatchObject({ kind: 'go' });
    expect(replaces(place, { kind: 'draft' })).toBe(true); expect(replaces(place, { kind: 'pick', options: [] })).toBe(true);
    expect(replaces(place, { kind: 'later', text: 'x' })).toBe(false); expect(replaces(place, { kind: 'say', text: 'x' })).toBe(false);
    expect(replaces(place, null)).toBe(false); expect(replaces({ kind: 'later' }, null)).toBe(false);
    expect(replaces({ kind: 'later' }, { kind: 'later', text: 'x' })).toBe(true); expect(replaces({ kind: 'unknown' }, { kind: 'say', text: 'x' })).toBe(true);   // as before
  });
});

describe('the way of a sentence her own rules understood', () => {
  test('Zahi\'s project, "מה פתוח באינסטלציה בבניין A": by herself she takes the company; by the reading she opens the trade — with "לא נכון"', () => {
    expect(hers(PLUMBING)).toEqual({ kind: 'go', url: COMPANY, where: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין A' });
    const x = walk(PLUMBING, { do: 'list', status: 'open', trade: 'plumbing', buildings: [0] });
    expect(x.asked).toBe(true);
    expect(x.does).toEqual({ kind: 'go', url: TRADE, where: 'רשימת הליקויים: פתוחים · אינסטלטור · בניין A', note: UNDERSTOOD, model: PLUMBING, read: true });
    const y = walk('דירה 7 בניין A ליקויי אינסטלציה', { do: 'list', trade: 'plumbing', unit: '7', buildings: [0] });
    expect(y.does).toMatchObject({ kind: 'go', url: `${L}bucket=plumbing&unit=bA-u7`, model: 'דירה 7 בניין A ליקויי אינסטלציה', read: true });
  });
  test('no reading — no answer in time, the model is off, "none": exactly what her rules do by themselves', () => {
    for (const text of [PLUMBING, 'דירה 21', 'בטיחות', 'פתוחים של אלקטרה בבניין A', 'תראי לי את יומן העבודה של אתמול', 'בניין A']) {
      for (const reading of [null, undefined, { do: 'none' }, {}, 'x']) expect(walk(text, reading).does).toEqual(hers(text));
    }
    const ORDER = 'תרשמי ליקוי לחשמלאי בדירה 21 שקע שרוף';
    expect(walk(ORDER, null).does).toEqual(draftOf(hers(ORDER), 'P', S, ORDER));
  });
  test('a reading that says the same, or less: her own place, as she goes by herself — no "לא נכון"', () => {
    const own = hers(PLUMBING);
    for (const reading of [{ do: 'list', status: 'open', who: 'אינסטלציה', buildings: [0] }, { do: 'list', status: 'open', buildings: [0] }, { do: 'list', status: 'open' }]) {
      const x = walk(PLUMBING, reading);
      expect(x.does).toEqual(own); expect(x.does.model).toBeUndefined();
    }
    expect(walk('פתוחים של אלקטרה בבניין A', { do: 'list', status: 'open', who: 'אלקטרה', buildings: [0] }).does).toEqual(hers('פתוחים של אלקטרה בבניין A'));
    expect(walk('דירה 21', { do: 'page', unit: '21' }).does).toEqual(hers('דירה 21'));
    expect(walk('בטיחות', { do: 'page', page: 'safety' }, DASH, 'safety').does).toEqual(hers('בטיחות'));
    // a day of the diary is hers alone: a reading holds no day, and the page the model names does not replace a place of her own
    const DIARY = 'תראי לי את יומן העבודה של אתמול';
    expect(hers(DIARY).url).toMatch(/^\/projects\/P\/diary\?date=\d{4}-\d\d-\d\d$/);
    for (const reading of [{ do: 'page', page: 'diary', rest: 'אתמול' }, { do: 'page', page: 'diary' }]) expect(walk(DIARY, reading, DASH, 'diary').does).toEqual(hers(DIARY));
    expect(walk(PLUMBING, null, DASH, 'defects').does).toEqual(own);
  });
  test('on top of the list that is open: the reading says the same as she does, with "more" and without it', () => {
    const LIST = { pathname: '/projects/P/tasks', search: '?bucket=electrical&building=bA' }, own = hers('רק הפתוחים', LIST);
    expect(own.url).toBe(`${L}statusChip=open&bucket=electrical&building=bA`);
    expect(walk('רק הפתוחים', { do: 'list', status: 'open', more: true }, LIST).does).toEqual(own);
    expect(walk('רק הפתוחים', { do: 'list', status: 'open' }, LIST).does).toEqual(own);   // "more" was forgotten: less than hers — never a correction
    expect(walk('רק הפתוחים', { do: 'list', status: 'closed', more: true }, LIST).does).toMatchObject({ url: `${L}statusChip=closed&bucket=electrical&building=bA`, model: 'רק הפתוחים' });
  });
  test('a draft her rules are sure of: the reading of a new defect gives its draft; a list the model read replaces it, with "לא נכון"', () => {
    const ORDER = 'תרשמי ליקוי לחשמלאי בדירה 21 שקע שרוף';
    const d = walk(ORDER, { do: 'defect', trade: 'electrical', unit: '21', what: ['שקע שרוף'] }).does;
    expect(d.kind).toBe('draft');
    expect(rows(d)).toMatchObject({ place: 'בניין C · קומה 1 · דירה 21', category: 'חשמל', title: 'שקע שרוף', company: 'אלקטרה' });
    expect(walk(ORDER, { do: 'list', status: 'open', unit: '21' }).does).toMatchObject({ kind: 'go', url: `${L}statusChip=open&unit=bC-u21`, model: ORDER, read: true });
  });
  test('a reading of a new defect over a place of her own: a draft is shown — a message about what is missing is not', () => {
    const d = walk('דירה 21', { do: 'defect', unit: '21', what: ['דירה 21'] }).does;   // a reading no model would give of this sentence: the rule is kept all the same
    expect(d.kind).toBe('draft'); expect(rows(d).place).toBe('בניין C · קומה 1 · דירה 21');
    expect(walk('בניין A', { do: 'defect', what: ['בניין'] }).does).toEqual(hers('בניין A'));   // no apartment: her rules would only say what is missing
  });
  test('what stays hers is not walked at all', () => {
    expect(walk('מה את יודעת לעשות', { do: 'list', status: 'open' })).toMatchObject({ asked: false, does: { kind: 'help' } });
    const taught = [{ phrase: 'הליקויים הכללי', kind: 'page', value: 'defects' }];
    expect(walk('קחי אותי לליקויים הכללי', { do: 'list', status: 'open' }, DASH, null, taught)).toMatchObject({ asked: false, does: { kind: 'go', used: ['הליקויים הכללי'] } });
  });
});

describe('after "לא נכון" on the place of the model: her own answer is offered', () => {
  test('a place of her own — as one button, under "סליחה, טעיתי."', () => {
    const plain = answer(PLUMBING, S, 'P', [], null);
    expect(OFFER).toBe('אולי התכוונת לזה?');
    expect(ownAfterWrong(plain, plain)).toEqual({ kind: 'pick', head: FIX.sorry, text: OFFER, options: [{ label: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין A', url: COMPANY, where: 'רשימת הליקויים: פתוחים · אינסטלציה · בניין A', note: null }] });
  });
  test('a draft her rules are sure of — the draft itself; a draft they are not sure of, or nothing of her own — nothing', () => {
    const ORDER = 'תרשמי ליקוי לחשמלאי בדירה 21 שקע שרוף', a = answer(ORDER, S, 'P', [], null), made = draftOf(a, 'P', S, ORDER);
    expect(ownAfterWrong(a, made)).toBe(made);
    const TOLD = 'יש נזילה בדירה 21', b = answer(TOLD, S, 'P', [], null), unsure = draftOf(b, 'P', S, TOLD);
    expect(unsure).toMatchObject({ kind: 'draft', sure: false });
    expect(ownAfterWrong(b, unsure)).toBeNull();
    for (const x of [{ kind: 'unknown' }, { kind: 'say', text: 'x' }, { kind: 'go' }, { kind: 'go', url: '/x' }, { kind: 'go', url: '/x', where: '' }, null]) expect(ownAfterWrong(x, x)).toBeNull();
  });
});
