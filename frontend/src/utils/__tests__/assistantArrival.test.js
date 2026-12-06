// Tests of #641: what Viola says while a page she was asked for is on its way (assistantArrival.js) — and the word "בלבד": "only", said after
// the thing ("של דירה 2 בלבד", "הפתוחים בלבד"), which she did not know.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantArrival.test.js
import { answer } from '../assistantGo';
import { SOON, SLOW, TEXT, opening, waiting } from '../assistantArrival';

const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
S.buildings[2].floors[1].units.push({ id: 'b3-u77', unit_no: '77' });   // an apartment number that only one building has
const ask = (text, here) => answer(text, S, 'P', [], here);
const LIST = '/projects/P/tasks?';
const on = (search) => ({ pathname: '/projects/P/tasks', search: search ? `?${search}` : '' });   // the list of the project's defects is the page that is open
const filter = (a) => { expect(a.kind).toBe('go'); expect(a.url.startsWith(LIST)).toBe(true); return Object.fromEntries(new URLSearchParams(a.url.slice(LIST.length))); };

describe('while the page she was asked for is on its way', () => {
  test('a page usually comes at once: for a moment she says nothing', () => {
    for (const ms of [0, 1, 200, SOON - 1]) expect([ms, waiting('יומן העבודה', ms)]).toEqual([ms, null]);
    for (const ms of [undefined, null, NaN, -5, 'soon']) expect(waiting('יומן העבודה', ms)).toBeNull();
  });
  test('it did not come: she says that she is opening it — not that she opened it', () => {
    for (const ms of [SOON, SOON + 1, 3000, SLOW - 1]) expect([ms, waiting('יומן העבודה', ms)]).toEqual([ms, { title: 'פותחת את יומן העבודה…' }]);
    expect(opening('רשימת הליקויים: פתוחים · חשמלאי')).toBe('פותחת את רשימת הליקויים: פתוחים · חשמלאי…');
  });
  test('after a long wait she also says why', () => {
    for (const ms of [SLOW, SLOW + 1, 60000]) expect([ms, waiting('הבטיחות של הפרויקט', ms)]).toEqual([ms, { title: 'פותחת את הבטיחות של הפרויקט…', description: 'החיבור איטי. הדף עוד נטען.' }]);
    expect(TEXT.slow).toBe('החיבור איטי. הדף עוד נטען.');
  });
  test('the two waits: less than half a second, and eight seconds', () => {
    expect([SOON, SLOW]).toEqual([400, 8000]);
  });
});

describe('"בלבד" is "רק", said after the thing', () => {
  test('the sentence of the manager, on the list of the electrician', () => {
    const a = ask('בהמשך לזה תסנני לפי ליקויי חשמל של דירה 2 בלבד', on('statusChip=open&bucket=electrical'));
    expect(a).toMatchObject({ kind: 'pick', text: 'דירה 2 יש בכמה בניינים. באיזה בניין?' });
    expect(a.options.map((o) => o.label)).toEqual(['בניין 1', 'בניין 2', 'מגדל המשרדים']);
    expect(a.options.map((o) => filter({ kind: 'go', url: o.url }))).toEqual(['b1', 'b2', 'b3'].map((b) => ({ statusChip: 'open', bucket: 'electrical', unit: `${b}-u2` })));
    expect(a).toEqual(ask('בהמשך לזה תסנני לפי ליקויי חשמל של דירה 2', on('statusChip=open&bucket=electrical')));
  });
  test('on the list it goes on from the list, as "רק" does', () => {
    expect(filter(ask('הפתוחים בלבד', on('bucket=electrical')))).toEqual({ statusChip: 'open', bucket: 'electrical' });
    expect(filter(ask('בבניין 1 בלבד', on('bucket=electrical')))).toEqual({ bucket: 'electrical', building: 'b1' });
    expect(filter(ask('דירה 77 בלבד', on('bucket=electrical')))).toEqual({ bucket: 'electrical', unit: 'b3-u77' });
    expect(filter(ask('של האינסטלטור בלבד', on('statusChip=open')))).toEqual({ statusChip: 'open', bucket: 'plumbing' });
    for (const here of [on('bucket=plumbing'), on('statusChip=open&bucket=electrical'), on('overdue=true'), on('')]) {
      for (const [after, before] of [['הפתוחים בלבד', 'רק הפתוחים'], ['בבניין 1 בלבד', 'רק בבניין 1'], ['חשמל בלבד', 'רק חשמל'], ['דירה 77 בלבד', 'רק דירה 77'], ['דירה 2 בלבד', 'רק דירה 2'], ['באיחור בלבד', 'רק באיחור']])
        expect([after, here.search, ask(after, here)]).toEqual([after, here.search, ask(before, here)]);
    }
  });
  test('anywhere else the word carries nothing: the sentence is read as it is read without it', () => {
    for (const text of ['הליקויים הפתוחים של החשמלאי', 'קחי אותי לבטיחות', 'דירה 77', 'תראי לי את הליקויים של בניין 2', 'יומן העבודה של אתמול', 'התוכניות של בניין 2 דירה 1', 'מה הליקויים בבניין 2?']) {
      const without = ask(text), withIt = ask(text.replace(/\?$/, '') + ' בלבד');
      expect([text, without.kind]).toEqual([text, 'go']);
      expect([text, withIt]).toEqual([text, without]);
    }
  });
  test('a defect that is dictated stays a new defect — with the word in it too', () => {
    for (const text of ['בניין 2 דירה 1 שקע אחד בלבד לא עובד', 'ליקוי חשמל בדירה 2 בניין 1, שקע אחד בלבד', 'תפתחי ליקוי חשמל בדירה 2 בניין 1 בלבד', 'בניין 1 דירה 3, בחדר הרחצה בלבד יש רטיבות',
      'ליקוי חדש בבניין 2 דירה 1: צבע בלבד, בלי שפכטל', 'דווחי על נזילה בבניין 1 דירה 2 במטבח בלבד', 'יש ליקוי בדירה 3 בניין 2 בלבד, סדק בקיר', 'שקע אחד בלבד לא עובד בדירה 77']) {
      for (const here of [undefined, on('bucket=electrical'), on('statusChip=open&bucket=electrical&building=b1')]) expect([text, here && here.search, ask(text, here).kind]).toEqual([text, here && here.search, 'later']);
    }
  });
});
