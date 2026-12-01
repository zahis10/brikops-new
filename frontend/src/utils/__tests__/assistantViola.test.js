// Tests of what was added when the assistant became Viola and got her first job — taking the manager to a page (#634):
//   the parser (utils/assistantParser.js): verbs in the feminine, a greeting at the start, the bare name of a page or of a place,
//                                          buildings whose name does not hold the word "בניין";
//   her answers (utils/assistantGo.js); who sees her, and on which screens (utils/assistantSwitch.js).
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantViola.test.js
import { parseCommand, pageAddress } from '../assistantParser';
import { answer, examples, TEXT } from '../assistantGo';
import { cleanMode, canSee, projectIdOf, isQuiet, MIN_GAP_MS, REFRESH_MS } from '../assistantSwitch';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const site = (...names) => ({ buildings: names.map((n, i) => mk(`b${i + 1}`, n)), companies: [{ id: 'c-el', name: 'אור חשמל', trade: 'electrical' }], contractors: [], learned: [], habits: {} });
const P = site('בניין 1', 'בניין 2');
const S = { buildings: P.buildings };   // as GET /projects/<id>/hierarchy gives it
const url = (text, project = P) => { const a = pageAddress(parseCommand(text, project), 'P'); return a ? a.url : null; };
const short = (text, project = P) => { const r = parseCommand(text, project); return [r.intent, r.page, r.building ? r.building.id : null, r.unit ? r.unit.id : null, r.questions.length ? r.questions[0].about : null]; };

describe('she is spoken to in the feminine', () => {
  test.each([
    ['תעבירי אותי לדף ליקויים של בניין 2 דירה 1', '/projects/P/units/b2-u1/defects'],
    ['העבירי אותי לבקרת ביצוע של בניין 2', '/projects/P/buildings/b2/qc'],
    ['קחי אותי לדף ליקויים של בניין 2 דירה 1', '/projects/P/units/b2-u1/defects'],
    ['תקחי אותי לדף הבטיחות', '/projects/P/safety'],
    ['תראי לי את דף הבטיחות', '/projects/P/safety'],
    ['הראי לי את דף המסירות', '/projects/P/handover'],
    ['תביאי אותי לדירה 5 בבניין 1', '/projects/P/units/b1-u5/defects'],
    ['לכי לדשבורד', '/projects/P/dashboard'],
    ['תציגי את התוכניות', '/projects/P/plans'],
    ['הציגי את יומן העבודה', '/projects/P/diary'],
    ['כנסי לדירה 3 בניין 2', '/projects/P/units/b2-u3/defects'],
    ['תיכנסי לבניין 2', '/projects/P/buildings/b2'],
    ['עברי לדף ליקויים', '/projects/P/control?workMode=defects'],
    ['תעברי לדף הליקויים של בניין 1', '/projects/P/buildings/b1/defects'],
    ['נווטי לדף בטיחות', '/projects/P/safety'],
    ['תפתחי את דף המסירות', '/projects/P/handover'],
    ['פתחי את התוכניות', '/projects/P/plans'],
  ])('go: %s', (text, where) => { expect(url(text)).toBe(where); });

  test('the masculine still works, word for word', () => {
    expect(url('תעביר אותי לדף ליקויים של בניין 2 דירה 1')).toBe('/projects/P/units/b2-u1/defects');
    expect(url('קח אותי לדף הבטיחות')).toBe('/projects/P/safety');
  });

  test.each(['תפתחי', 'פתחי', 'צרי', 'תיצרי', 'הוסיפי', 'תוסיפי', 'רשמי', 'תרשמי'])('a new defect: "%s ליקוי …" — the verb never gets into the text', (verb) => {
    const r = parseCommand(`${verb} ליקוי בניין 1 דירה 2 ברז דולף`, P);
    expect([r.intent, r.building.id, r.unit.id, r.title]).toEqual(['new', 'b1', 'b1-u2', 'ברז דולף']);
  });

  test.each(['סגרי את הליקוי בבניין 2 דירה 1', 'תסגרי את ליקוי 4', 'תאשרי את ליקוי 12', 'שלחי תזכורת לקבלן של בניין 2 דירה 1', 'מחקי את הליקוי בבניין 2 דירה 1', 'הזכירי לקבלן על דירה 3 בניין 1'])(
    'an order she does not know is never a new defect and never a page: %s', (text) => { expect(parseCommand(text, P).intent).toBe(null); });
});

describe('a greeting, her name, a thank-you', () => {
  test.each([
    ['היי ויולה, קחי אותי לדף הבטיחות', '/projects/P/safety'],
    ['ויולה, תעבירי אותי לבניין 2', '/projects/P/buildings/b2'],
    ['שלום ויולה, בטיחות', '/projects/P/safety'],
    ['קחי אותי לדף הבטיחות תודה', '/projects/P/safety'],
    ['בטיחות בבקשה', '/projects/P/safety'],
  ])('%s', (text, where) => { expect(url(text)).toBe(where); });
  test('"ויולה תפתחי ליקוי …": her name is not part of the text', () => {
    expect(parseCommand('ויולה תפתחי ליקוי בבניין 2 דירה 1 שקע לא עובד', P).title).toBe('שקע לא עובד');
    expect(parseCommand('שלום, בניין 2 דירה 1 חלון שבור', P).title).toBe('חלון שבור');
  });
  test.each(['שלום', 'היי', 'ויולה', 'תודה'])('a greeting alone is not a command: %s', (text) => { expect(parseCommand(text, P).intent).toBe(null); });
  test('a name at the end of the sentence is still a name she asks about, not a greeting', () => {
    const r = parseCommand('נזילה בתקרה, בניין 2, דירה 1, קבלן חשמל, שלום', { ...P, companies: [{ id: 'c1', name: 'אור חשמל', trade: 'electrical' }, { id: 'c2', name: 'ברק אלקטריק', trade: 'electrical' }] });
    expect([r.intent, r.title, r.questions.map((q) => q.said)]).toEqual(['new', 'נזילה בתקרה', ['שלום']]);
  });
});

describe('nothing but the name of a page, or of a place', () => {
  test.each([
    ['בטיחות', '/projects/P/safety'], ['ליקויים', '/projects/P/control?workMode=defects'], ['בקרת ביצוע', '/projects/P/qc'], ['דף התוכניות', '/projects/P/plans'], ['מסירות', '/projects/P/handover'],
    ['דשבורד', '/projects/P/dashboard'], ['יומן', '/projects/P/diary'], ['המטריצה', '/projects/P/execution-matrix'], ['חשבון חודשי', '/projects/P/monthly-close'],
    ['הליקויים של בניין 2 דירה 1', '/projects/P/units/b2-u1/defects'], ['בקרת ביצוע של בניין 1', '/projects/P/buildings/b1/qc'], ['תוכניות דירה 3 בניין 1', '/projects/P/units/b1-u3/plans'],
    ['בניין 2', '/projects/P/buildings/b2'], ['בניין 2 דירה 1', '/projects/P/units/b2-u1/defects'], ['דירה 5 בניין 1', '/projects/P/units/b1-u5/defects'], ['בניין 2 קומה 2', '/projects/P/buildings/b2'],
  ])('%s', (text, where) => { expect(url(text)).toBe(where); });

  test('with anything else in the sentence it is not a page', () => {
    expect(short('בניין 2 דירה 1 חלון שבור')).toEqual(['new', null, 'b2', 'b2-u1', null]);
    expect(parseCommand('מעקה בטיחות חסר בבניין 2 דירה 1', P).title).toBe('מעקה בטיחות חסר');
    expect(parseCommand('ליקוי בטיחות בבניין 2 דירה 1 מעקה רופף', P).is_safety).toBe(true);
    expect(parseCommand('בטיחות דחוף', P).intent).toBe(null);
    expect(parseCommand('בניין 2 דירה 1 אינסטלטור', P).intent).toBe(null);
  });
  test('an apartment number that every building has: she asks which building', () => {
    expect(short('דירה 5')).toEqual(['unit', null, null, null, 'building']);
    expect(short('מסירה דירה 5')).toEqual(['page', 'handover', null, null, 'building']);
  });
  test('a building or an apartment the project does not have: she says which one is missing', () => {
    expect(short('בניין 7')).toEqual(['building', null, null, null, 'building']);
    expect(short('קחי אותי לבניין 7')).toEqual(['building', null, null, null, 'building']);
    expect(short('דירה 99 בניין 1')).toEqual(['unit', null, 'b1', null, 'unit']);
    expect(url('בניין 7')).toBe(null);
  });
});

describe('buildings whose name does not hold the word "בניין"', () => {
  test.each([
    ['2', ['1', '2'], 'בניין 2'], ['B', ['A', 'B'], 'בניין B'], ['ב', ['א', 'ב'], 'בניין ב'], ['מגדל 2', ['מגדל 1', 'מגדל 2'], 'בניין 2'], ['מגדל 2', ['מגדל 1', 'מגדל 2'], 'מגדל 2'],
    ['בניין B', ['בניין A', 'בניין B'], 'בניין B'], ['הדרומי', ['הצפוני', 'הדרומי'], 'הדרומי'],
  ])('the project calls it "%s" (%j), the manager says "%s"', (name, names, said) => {
    const Q = site(...names);
    expect(url(`תעבירי אותי לדף ליקויים של ${said} דירה 1`, Q)).toBe('/projects/P/units/b2-u1/defects');
    expect(url(`בקרת ביצוע ${said}`, Q)).toBe('/projects/P/buildings/b2/qc');
    expect(url(`קחי אותי ל${said}`, Q)).toBe('/projects/P/buildings/b2');
  });
  test('a building called just "1" is not found by any number in the sentence', () => {
    const Q = site('1', '2');
    expect(short('תעבירי אותי לדף ליקויים של בניין 2 דירה 1', Q)).toEqual(['page', 'defects', 'b2', 'b2-u1', null]);
    expect(short('פתחי ליקוי בבניין 2 דירה 1 חסרים 2 ברזים', Q).slice(0, 4)).toEqual(['new', null, 'b2', 'b2-u1']);
  });
  test('two buildings that end with the same number: she asks', () => {
    expect(short('קחי אותי לבניין 2', site('מגדל 2', 'בית 2'))).toEqual(['building', null, null, null, 'building']);
  });
});

describe('her answers (assistantGo)', () => {
  test('a page: she goes at once, and says where', () => {
    expect(answer('קחי אותי לדף הבטיחות', S, 'P')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט', note: undefined });
    expect(answer('הליקויים של בניין 2 דירה 1', S, 'P')).toEqual({ kind: 'go', url: '/projects/P/units/b2-u1/defects', where: 'הליקויים של דירה 1, בניין 2' });
    expect(answer('בקרת ביצוע של בניין 2 דירה 1', S, 'P')).toEqual({ kind: 'go', url: '/projects/P/floors/b2-f1', where: 'בקרת הביצוע של קומה 1, בניין 2', note: 'בקרת הביצוע היא לפי קומה, לא לפי דירה' });
    expect(answer('בטיחות בניין 2', S, 'P').note).toBe('דף הבטיחות הוא של כל הפרויקט');
  });
  test('an apartment number that several buildings have: one question, a button for every building', () => {
    expect(answer('דירה 5', S, 'P')).toEqual({ kind: 'pick', text: 'דירה 5 יש בכמה בניינים. באיזה בניין?', options: [
      { label: 'בניין 1', url: '/projects/P/units/b1-u5/defects', where: 'הליקויים של דירה 5, בניין 1' },
      { label: 'בניין 2', url: '/projects/P/units/b2-u5/defects', where: 'הליקויים של דירה 5, בניין 2' }] });
    expect(answer('מסירה דירה 5', S, 'P').options.map((o) => o.url)).toEqual(['/projects/P/units/b1-u5/handover', '/projects/P/units/b2-u5/handover']);
  });
  test('what she cannot go to, she says', () => {
    expect(answer('בניין 7', S, 'P')).toEqual({ kind: 'say', text: 'לא מצאתי בניין 7 בפרויקט. הבניינים כאן: בניין 1, בניין 2.' });
    expect(answer('דירה 99 בניין 1', S, 'P')).toEqual({ kind: 'say', text: 'לא מצאתי דירה 99 בבניין 1.' });
    expect(answer('דירה 99', S, 'P')).toEqual({ kind: 'say', text: 'לא מצאתי דירה 99 בפרויקט.' });
    expect(answer('דירה 1 ודירה 2 בניין 1', S, 'P')).toEqual({ kind: 'say', text: TEXT.twoUnits });
    const many = { buildings: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => mk(`b${n}`, `בניין ${n}`)) };
    expect(answer('בניין 30', many, 'P').text).toBe('לא מצאתי בניין 30 בפרויקט. הבניינים כאן: בניין 1, בניין 2, בניין 3, בניין 4, בניין 5, בניין 6 ועוד.');
  });
  test('a new defect is her next step; a question or an action she does not do yet, she says (since #635 — what she could not place she asks about: assistantAsk.test.js)', () => {
    expect(answer('בניין 2 דירה 1 חלון שבור', S, 'P')).toEqual({ kind: 'later', text: TEXT.later, guess: { url: '/projects/P/units/b2-u1/defects', where: 'הליקויים של דירה 1, בניין 2' } });
    expect(answer('פתחי ליקוי בבניין 2 דירה 1, חשמל, שקע לא עובד', S, 'P').kind).toBe('later');
    expect(answer('מה שלומך', S, 'P')).toEqual({ kind: 'say', text: TEXT.cannot });
    expect(answer('כמה ליקויים פתוחים יש בבניין 2', S, 'P').kind).toBe('say');
    expect(answer('', S, 'P').kind).toBe('unknown');
  });
  test('the buildings could not be loaded: a page of the whole project still works, a place does not', () => {
    for (const none of [null, undefined, {}, { buildings: 'x' }]) {
      expect(answer('קחי אותי לדף הבטיחות', none, 'P').url).toBe('/projects/P/safety');
      expect(answer('בניין 2', none, 'P')).toEqual({ kind: 'say', text: TEXT.notLoaded });
      expect(answer('הליקויים של בניין 2 דירה 1', none, 'P')).toEqual({ kind: 'say', text: TEXT.notLoaded });
      expect(answer('דירה 5', none, 'P')).toEqual({ kind: 'say', text: TEXT.notLoaded });
    }
  });
  test('the examples she offers are sentences she herself understands', () => {
    expect(examples(S)).toEqual(['קחי אותי לדף הבטיחות', 'הליקויים של בניין 1 דירה 1', 'בקרת ביצוע של בניין 1']);
    for (const text of examples(S)) expect(answer(text, S, 'P').kind).toBe('go');
    expect(examples(null)).toEqual(['קחי אותי לדף הבטיחות', 'דף התוכניות', 'בקרת ביצוע']);
    for (const text of examples(null)) expect(answer(text, null, 'P').kind).toBe('go');
    const named = { buildings: [{ id: 'x', name: 'ריק', floors: [] }, mk('n', 'מגדל צפוני')] };   // the first building has no apartments yet
    expect(examples(named)[1]).toBe('הליקויים של מגדל צפוני דירה 1');
    for (const text of examples(named)) expect(answer(text, named, 'P').kind).toBe('go');
    for (const names of [['1', '2'], ['A', 'B'], ['א', 'ב'], ['12א', '12ב']]) {   // a building called just "1" or "A" is said "בניין 1", "בניין A"
      const Q = { buildings: site(...names).buildings };
      expect(examples(Q)[1]).toBe(`הליקויים של בניין ${names[0]} דירה 1`);
      for (const text of examples(Q)) expect([text, answer(text, Q, 'P').kind]).toEqual([text, 'go']);
    }
  });
});

describe('who sees her, and where (assistantSwitch)', () => {
  const admin = { id: 'u1', platform_role: 'super_admin' }, manager = { id: 'u2', platform_role: 'none', role: 'project_manager' };
  test('the switch: three values, anything else is off', () => {
    expect(['off', 'admin', 'all'].map(cleanMode)).toEqual(['off', 'admin', 'all']);
    expect([undefined, null, '', 'ALL', 'on', true, 1, {}, 'everyone'].map(cleanMode)).toEqual(Array(9).fill('off'));
  });
  test('off: nobody; admin: super admins only; all: every signed-in user', () => {
    expect([canSee('off', admin), canSee('off', manager)]).toEqual([false, false]);
    expect([canSee('admin', admin), canSee('admin', manager)]).toEqual([true, false]);
    expect([canSee('all', admin), canSee('all', manager)]).toEqual([true, true]);
    expect([canSee('all', null), canSee('admin', undefined), canSee('weird', admin)]).toEqual([false, false, false]);
  });
  test('only on the screens of a project', () => {
    expect(['/projects/p1/control', '/projects/p1/units/u9/defects', '/projects/abc-123/safety'].map(projectIdOf)).toEqual(['p1', 'p1', 'abc-123']);
    expect(['/projects', '/projects/', '/projects/p1', '/projects/p1/', '/tasks/t1', '/admin', '/login', '', undefined].map(projectIdOf)).toEqual(Array(9).fill(null));
  });
  test('not on the screens of filling in and signing', () => {
    expect(['/projects/p1/units/u1/handover/h1/sections/s1', '/projects/p1/qc/floors/f1/run/r1/stage/s1', '/projects/p1/safety/registration'].map(isQuiet)).toEqual([true, true, true]);
    expect(['/projects/p1/units/u1/handover/h1', '/projects/p1/qc', '/projects/p1/safety', '/projects/p1/floors/f1'].map(isQuiet)).toEqual([false, false, false, false]);
  });
  test('the switch is read again every few minutes, and never more often than once a minute', () => {
    expect([MIN_GAP_MS, REFRESH_MS]).toEqual([60 * 1000, 5 * 60 * 1000]);
  });
});
