// Tests of #640: what Viola says when she is asked what she can do ("מה את יודעת לעשות?") — and small things a manager said to her that she misread:
//   the singular "ליקוי" in a sentence that goes on or asks to see ("רק ליקוי חשמל של דירה 2"), a word a sentence opens with before a page
//   ("ועכשיו קחי אותי לבטיחות", "תני לי את הליקויים של בניין 2"), which defects a place has ("מה הליקויים בבניין 2?"), a question mark right after
//   a number ("בניין 1?"), and the work diary of yesterday ("יומן עבודה של אתמול").
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantHelp.test.js
import { answer, examples, TEXT } from '../assistantGo';
import { isHelp, helpAnswer, HELP, HELP_ASK, FIELD_HINT, offered } from '../assistantHelp';
import { draftOf } from '../assistantDraft';
import { withoutOpening, withoutWhich, inPlural } from '../assistantList';
import { parseCommand, pageAddress, israelDay } from '../assistantParser';

const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
const ask = (text, here) => answer(text, S, 'P', [], here);
const LIST = '/projects/P/tasks?';
const on = (search) => ({ pathname: '/projects/P/tasks', search: search ? `?${search}` : '' });   // the list of the project's defects is the page that is open
const filter = (a) => { expect(a.kind).toBe('go'); expect(a.url.startsWith(LIST)).toBe(true); return Object.fromEntries(new URLSearchParams(a.url.slice(LIST.length))); };
const PROJECT = { buildings: S.buildings, companies: [], contractors: [], learned: [], habits: {} };

describe('asked what she can do, she says it', () => {
  test('the question, as people ask it', () => {
    for (const text of ['מה את יודעת לעשות?', 'היי ויולה מה את יודעת לעשות עבורי', 'איך את יכולה להקל על חיי ?', 'במה את יכולה לעזור לי', 'מה את יכולה לעשות', 'מה אתה יודע לעשות', 'מה אפשר לבקש ממך', 'מה אפשר לשאול אותך?',
      'עזרה', 'ויולה, עזרה', 'תעזרי לי', 'מי את?', 'מה היכולות שלך', 'איך משתמשים בך', 'איך זה עובד?', 'אז מה את יודעת לעשות', 'תגידי לי מה את יודעת לעשות', 'טוב ויולה, עזרה בבקשה',
      'מה את עושה?', 'ויולה, מה את עושה פה?', 'בשביל מה את פה', 'למה את טובה', 'אני צריך עזרה', 'עזרי לי', 'איך אני משתמש בך', 'כיצד משתמשים בך', 'מה האפשרויות', 'אילו פקודות יש', 'מה את?', 'מה התפקיד שלך',
      'מה ניתן לבקש', 'איך את עובדת', 'ספרי לי מה את יודעת לעשות', 'תסבירי לי איך את עובדת'])
      expect([text, isHelp(text), ask(text).kind]).toEqual([text, true, 'help']);
    // direction marks around the sentence (a keyboard, or a paste, may add them) and vowel points change nothing; they are written here by their numbers, never as characters
    const mark = (n) => String.fromCodePoint(n);
    for (const text of [mark(0x200f) + 'מה את יודעת לעשות' + mark(0x200e) + '?', mark(0x202b) + 'עזרה' + mark(0x202c), mark(0x2067) + 'מה את עושה' + mark(0x2069), 'עזרה'.split('').join(mark(0x05b0))]) expect([text, isHelp(text)]).toEqual([text, true]);
  });
  test('the question offered as the last example under her field (#665) is one she answers', () => {
    expect(HELP_ASK).toBe('מה את יודעת לעשות?');
    expect([isHelp(HELP_ASK), ask(HELP_ASK).kind]).toEqual([true, 'help']);
    expect(examples(S, 'P')).not.toContain(HELP_ASK);   // the window adds it after the sentence of the project that it offers
  });
  test('her window opens clean (#684): two sentences under her field, and plain words in the empty field', () => {
    expect(offered(examples(S, 'P'))).toEqual(['קחי אותי לדף הבטיחות', 'מה את יודעת לעשות?']);
    expect(offered(examples(null, 'P'))).toEqual(['קחי אותי לדף הבטיחות', 'מה את יודעת לעשות?']);
    expect(offered(examples(S, 'P', { pathname: '/projects/P/tasks', search: '' }))).toEqual(['רק הפתוחים', 'מה את יודעת לעשות?']);   // on the list of defects
    for (const tries of [examples(S, 'P'), examples(null, 'P')]) for (const text of offered(tries)) expect([text, ['go', 'help'].includes(answer(text, S, 'P').kind)]).toEqual([text, true]);
    for (const none of [undefined, null, [], 'x']) expect(offered(none)).toEqual([HELP_ASK]);   // never an empty row, never an undefined button
    // the sentences that left the row are still offered: her answer to the question lists a sentence to try next to each thing she does
    expect(helpAnswer(examples(S, 'P')).items.map((i) => i.example).filter(Boolean)).toHaveLength(6);
    expect(FIELD_HINT).toBe('כתוב כאן מה אתה צריך');
    expect(FIELD_HINT).not.toMatch(/למשל|בניין|דירה|[.:?!]/);   // no example inside the field, and no punctuation
  });
  test('her answer: what she can do, a sentence to try next to four of the five things, and what she cannot do yet', () => {
    expect(ask('מה את יודעת לעשות?')).toEqual({ kind: 'help', head: 'מה אני יודעת לעשות', text: 'לחץ על דוגמה כדי לנסות אותה.', items: [
      { text: 'להעביר אותך לכל דף בפרויקט, לבניין או לדירה', example: 'הליקויים של בניין 1 דירה 1' },
      { text: 'לפתוח רשימת ליקויים מסוננת: לפי תחום, מצב, איחור, מילה, בניין או דירה', example: 'הליקויים הפתוחים של החשמלאי' },
      { text: 'להמשיך מרשימה שכבר פתוחה', example: 'רק הפתוחים' },
      { text: 'להכין ליקוי חדש ממשפט אחד: אני ממלאת את הטופס, ואתה מצלם ומאשר', example: 'ליקוי בבניין 1 דירה 1, נזילה בכיור' },   // #655
      { text: 'להגיד לך מה מחכה לך עכשיו בפרויקט', example: 'מה מחכה לי?' },   // #683
      { text: 'לזכור מה שתבקש: אמור "תזכרי ש…", ואני רושמת בפנקס שלי', example: 'מה את זוכרת?' },   // her memory, step 1
      { text: 'ללמוד מילים שלך: כשאני לא מכירה מילה אני שואלת, וזוכרת לפעם הבאה', example: null },
    ], note: 'עוד לא: לענות על "כמה…?". אלמד בקרוב.' });
    expect(ask('עזרה', on('bucket=electrical'))).toEqual(ask('עזרה'));   // the same answer on every page
    expect(HELP.note).toContain('עוד לא');
  });
  test('every sentence she offers there is one she really does — anywhere, and on the list that is open', () => {
    const tries = ask('עזרה').items.map((x) => x.example).filter(Boolean);
    expect(tries).toHaveLength(6);
    const keeps = tries.pop();   // her memory, step 1: what she remembers is not a place to go to — her window reads her notebook and answers with its lines
    expect([keeps, ask(keeps), ask(keeps, on('overdue=true'))]).toEqual(['מה את זוכרת?', { kind: 'recall' }, { kind: 'recall' }]);
    const waits = tries.pop();   // #683: what waits for the user is not a place to go to either — her window reads the lines and answers with them
    expect([waits, ask(waits), ask(waits, on('overdue=true'))]).toEqual(['מה מחכה לי?', { kind: 'waiting' }, { kind: 'waiting' }]);
    const made = tries.pop();   // #655: the sentence for a new defect is not a place to go to — it is checked below
    expect(tries.map((t) => ask(t).url)).toEqual(['/projects/P/units/b1-u1/defects', `${LIST}statusChip=open&bucket=electrical`, `${LIST}statusChip=open`]);
    expect(filter(ask('רק הפתוחים', on('bucket=plumbing&building=b2')))).toEqual({ statusChip: 'open', bucket: 'plumbing', building: 'b2' });   // on the list it goes on top
    for (const t of tries) expect([t, ask(t, on('overdue=true')).kind]).toEqual([t, 'go']);
    for (const here of [undefined, on('overdue=true')]) expect(draftOf(ask(made, here), 'P', S, made)).toMatchObject({ kind: 'draft', sure: true, draft: { projectId: 'P', unitId: 'b1-u1', title: 'נזילה בכיור' }, url: '/projects/P/units/b1-u1/defects?reopenDefect=1' });
  });
  test('the buildings are not known: the first sentence to try is a page, and it works', () => {
    const a = answer('מה את יודעת לעשות', null, 'P');
    expect(a.items[0].example).toBe('קחי אותי לדף הבטיחות');
    expect(answer(a.items[0].example, null, 'P')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט' });
    expect(helpAnswer(examples({ buildings: [] }, 'P')).items[0].example).toBe('קחי אותי לדף הבטיחות');
    expect(helpAnswer().items).toHaveLength(7);
    expect(helpAnswer().items[3]).toEqual({ text: HELP.make, example: null });   // #655: no apartment is known — no sentence to try for a new defect
    expect(a.items[3].example).toBeNull();
  });
  test('a name of a building is only ever text in her answer', () => {
    const odd = { buildings: [mk('b9', '<img src=x onerror=alert(1)>')] };
    const a = answer('עזרה', odd, 'P');
    expect(a.items[0].example).toBe('הליקויים של <img src=x onerror=alert(1)> דירה 1');   // a string for React to print — never markup
    expect(a.items[3].example).toBe('ליקוי ב<img src=x onerror=alert(1)> דירה 1, נזילה בכיור');
    expect(Object.keys(a).sort()).toEqual(['head', 'items', 'kind', 'note', 'text']);
  });
  test('what is not a question about her stays what it was', () => {
    for (const text of ['מה שלומך', 'מה שלום הפרויקט', 'כמה ליקויים פתוחים יש', 'מה קרה היום']) expect([text, isHelp(text), ask(text)]).toEqual([text, false, { kind: 'say', text: TEXT.cannot }]);
    for (const text of ['מה הליקויים הפתוחים', 'מה פתוח אצל האינסטלטור', 'קחי אותי לבטיחות', 'בניין 2 דירה 1', 'עזרה בבניין 2', 'תעזרי לי לפתוח ליקוי', 'מה את עושה עם הליקויים הסגורים', 'אני צריך עזרה עם בניין 2',
      'תראי לי חשמל', 'ספרי לי על בניין 2', 'איך אני פותח ליקוי', 'מה עושים היום', '', '   ']) expect([text, isHelp(text)]).toEqual([text, false]);
    expect(filter(ask('מה הליקויים הפתוחים'))).toEqual({ statusChip: 'open' });
  });
});

describe('"ליקוי" in the singular', () => {
  test('in a sentence that goes on from a list it is the defects — not a new defect', () => {
    const here = on('bucket=electrical');
    for (const text of ['בהמשך לזה תפתחי רק ליקוי חשמל של דירה 2', 'רק ליקוי חשמל של דירה 2', 'מתוכם ליקוי חשמל של דירה 2'])
      expect([text, ask(text, here)]).toMatchObject([text, { kind: 'pick', text: 'דירה 2 יש בכמה בניינים. באיזה בניין?' }]);
    expect(ask('בהמשך לזה תפתחי רק ליקוי חשמל של דירה 2', here).options.map((o) => o.url)).toEqual(S.buildings.map((b) => `${LIST}bucket=electrical&unit=${b.id}-u2`));   // each button is that list, narrowed to the apartment
    expect(filter(ask('רק ליקוי אינסטלציה בבניין 2', here))).toEqual({ bucket: 'plumbing', building: 'b2' });
    expect(filter(ask('תפתחי רק ליקוי חשמל בבניין 1 דירה 3'))).toEqual({ bucket: 'electrical', unit: 'b1-u3' });   // "רק" right before it says it — off the list too
    expect(filter(ask('רק את הליקוי של האינסטלטור', here))).toEqual({ bucket: 'plumbing' });
  });
  test('… and in a sentence that asks to see, to filter or to search, or that asks which', () => {
    for (const [text, f] of [['תראי לי ליקוי חשמל בבניין 1', { bucket: 'electrical', building: 'b1' }], ['חפשי ליקוי אינסטלציה בבניין 2', { bucket: 'plumbing', building: 'b2' }],
      ['תסנני לי ליקוי פתוח של החשמלאי', { statusChip: 'open', bucket: 'electrical' }], ['הציגי ליקוי באיחור בבניין 2', { overdue: 'true', building: 'b2' }],
      ['מה הליקוי של החשמלאי בבניין 2', { bucket: 'electrical', building: 'b2' }]]) expect([text, filter(ask(text))]).toEqual([text, f]);
  });
  test('with a place and no filter it is the defects page of that place', () => {
    for (const [text, url] of [['תראי לי את הליקוי בדירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['תציגי ליקוי של דירה 3 בניין 2', '/projects/P/units/b2-u3/defects'],
      ['מה הליקוי בדירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['תראי לי את הליקוי של בניין 2', '/projects/P/buildings/b2/defects']]) expect([text, ask(text)]).toMatchObject([text, { kind: 'go', url }]);
    expect(ask('תראי לי את הליקוי בדירה 2')).toMatchObject({ kind: 'pick', options: S.buildings.map((b) => ({ label: b.name, url: `/projects/P/units/${b.id}-u2/defects` })) });
    expect(inPlural('תראי לי את הליקוי בדירה 2')).toBe('תראי לי את הליקויים בדירה 2');
    expect(inPlural('רק את הליקוי של החשמלאי')).toBe('רק את הליקויים של החשמלאי');
    for (const text of ['תפתחי ליקוי בדירה 2', 'ליקוי חשמל בדירה 2 רק שקע שבור', 'תני לי לפתוח ליקוי', 'תראי לי ליקוי חדש', 'הליקויים של דירה 2', 'בטיחות', '', null]) expect([text, inPlural(text)]).toEqual([text, null]);
  });
  test('with none of those it stays a new defect — her next step, not this one', () => {
    for (const text of ['תפתחי ליקוי חשמל בדירה 2', 'תפתח לי ליקוי עבור בניין 2 דירה 1', 'ליקוי חשמל בדירה 3 בניין 1 שקע שבור', 'פתח ליקוי בבניין 1 דירה 4 אינסטלטור נזילה'])
      expect([text, ask(text).kind]).toEqual([text, 'later']);
    expect(ask('תפתחי ליקוי חשמל בדירה 2', on('bucket=electrical')).kind).toBe('later');   // on the list too
  });
  test('a sentence that says a new one is made, or that describes one, stays a new defect — whatever other word it has', () => {
    for (const text of ['אני רק רוצה לפתוח ליקוי חשמל בדירה 2 בניין 1', 'רק לפתוח ליקוי חשמל בדירה 2 בניין 1', 'תן לי לפתוח ליקוי חשמל בדירה 2 בניין 1', 'תני לי לפתוח ליקוי בדירה 2 בניין 1',
      'רק ליקוי אחד: שקע שבור בדירה 2 בניין 1', 'ליקוי חשמל בדירה 2 בניין 1 רק שקע שבור', 'ליקוי בדירה 2 בניין 1 האריח שבור רק בפינה', 'תפתחי ליקוי חדש בדירה 2 בניין 1 רק שיהיה דחוף',
      'ליקוי אינסטלציה בדירה 2 בניין 1 תמצאי את האינסטלטור', 'בנוסף ליקוי חשמל בדירה 2 בניין 1 שקע שבור', 'ליקוי נוסף בדירה 2 בניין 1 נזילה מהתקרה', 'בנוסף תפתחי ליקוי בדירה 2 בניין 1',
      'יש ליקוי חשמל בדירה 2 בניין 1 אלה שקעים שבורים', 'ליקוי חדש בדירה 2 בניין 1 הברזים האלה דולפים', 'תני ליקוי חדש בדירה 2 בניין 1', 'בהמשך לזה תפתחי ליקוי חשמל בדירה 2 בניין 1'])
      for (const here of [undefined, on('bucket=electrical'), on('')]) expect([text, ask(text, here)]).toMatchObject([text, { kind: 'later', guess: { url: '/projects/P/units/b1-u2/defects' } }]);
  });
});

describe('a word a sentence opens with, before a sentence that goes to a page', () => {
  test('she reads the sentence without it', () => {
    for (const [text, url] of [['ועכשיו קחי אותי לבטיחות', '/projects/P/safety'], ['אז ליומן העבודה', '/projects/P/diary'], ['טוב, בטיחות', '/projects/P/safety'], ['בהמשך לזה תעבירי אותי לתוכניות', '/projects/P/plans'],
      ['ועכשיו בניין 2 דירה 1', '/projects/P/units/b2-u1/defects'], ['אוקיי קחי אותי לדירה 3 בבניין 1', '/projects/P/units/b1-u3/defects'], ['היי ויולה, ועכשיו בקרת ביצוע של בניין 2', '/projects/P/buildings/b2/qc'],
      ['יופי, אז עכשיו לדשבורד', '/projects/P/dashboard']]) expect([text, ask(text)]).toMatchObject([text, { kind: 'go', url }]);
    expect(ask('ועכשיו קחי אותי לבטיחות', on('bucket=electrical'))).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט' });   // from the list too
  });
  test('a word that asks for a list, before a sentence that is no list: she goes to the page that was said', () => {
    for (const [text, url] of [['תני לי את הליקויים של דירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['חפשי את הליקויים בבניין 2', '/projects/P/buildings/b2/defects'],
      ['תסנני את הליקויים של דירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['אני רוצה לראות את הליקויים של דירה 2 בניין 1', '/projects/P/units/b1-u2/defects'],
      ['אפשר לראות את הליקויים של בניין 2', '/projects/P/buildings/b2/defects'], ['תן לי את דף הבטיחות', '/projects/P/safety'], ['תני לי את בקרת הביצוע של בניין 2', '/projects/P/buildings/b2/qc'],
      ['מצא את בניין 2', '/projects/P/buildings/b2']]) expect([text, ask(text)]).toMatchObject([text, { kind: 'go', url }]);
    expect(withoutOpening('תני לי את הליקויים של בניין 2', PROJECT)).toBe('לי את הליקויים של בניין 2');
    // with a filter it is a list, as before
    expect(filter(ask('תני לי את הליקויים הפתוחים של בניין 2'))).toEqual({ statusChip: 'open', building: 'b2' });
    expect(filter(ask('חפשי חשמל בבניין 1'))).toEqual({ bucket: 'electrical', building: 'b1' });
    // and a new defect stays one
    for (const text of ['חפשי נזילה בדירה 2 בניין 1', 'תני לי לפתוח ליקוי בדירה 2 בניין 1']) expect([text, ask(text).kind]).toEqual([text, 'later']);
  });
  test('her question is then about the word she really does not know', () => {
    expect(ask('ועכשיו קחי אותי לדף החוסרים')).toMatchObject({ kind: 'ask', said: 'החוסרים' });
    expect(ask('אז קחי אותי לצפוני')).toMatchObject({ kind: 'ask', said: 'צפוני' });
    expect(ask('ועכשיו כמה ליקויים יש')).toEqual({ kind: 'say', text: TEXT.cannot });
  });
  test('what was understood before is not read again, and a new defect stays one', () => {
    expect(withoutOpening('קחי אותי לבטיחות', PROJECT)).toBe(null);
    expect(withoutOpening('בטיחות', PROJECT)).toBe(null);
    expect(withoutOpening('אז', PROJECT)).toBe(null);                       // nothing would be left
    expect(withoutOpening('ועכשיו קחי אותי לבטיחות', PROJECT)).toBe('קחי אותי לבטיחות');
    expect(withoutOpening('היי ויולה, אז בהמשך לזה בטיחות', PROJECT)).toBe('היי ויולה , בטיחות');   // the greeting stays
    for (const text of ['אז תפתחי ליקוי בבניין 2 דירה 1', 'עכשיו יש נזילה בדירה 2 בניין 1', 'טוב, בניין 3, דירה 2, אינסטלטור, צינור מים שבור']) expect([text, ask(text).kind]).toEqual([text, 'later']);
    expect(ask('עכשיו בטיחות')).toEqual({ kind: 'go', url: '/projects/P/safety', where: 'הבטיחות של הפרויקט' });
  });
});

describe('which defects a place has', () => {
  test('with no filter it is the defects page of that place', () => {
    for (const [text, url] of [['מה הליקויים של דירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['מה הליקויים בבניין 2?', '/projects/P/buildings/b2/defects'], ['אילו ליקויים יש בבניין 2', '/projects/P/buildings/b2/defects'],
      ['איזה ליקויים יש בדירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['מה יש בדירה 2 בניין 1', '/projects/P/units/b1-u2/defects'], ['מה הליקויים?', '/projects/P/control?workMode=defects']])
      expect([text, ask(text)]).toMatchObject([text, { kind: 'go', url }]);
    expect(filter(ask('מה הליקויים הפתוחים בבניין 2'))).toEqual({ statusChip: 'open', building: 'b2' });   // with a filter it is a list, as before
    expect(withoutWhich('מה הליקויים בבניין 2', PROJECT)).toBe('הליקויים בבניין 2');
    for (const text of ['כמה ליקויים יש', 'קחי אותי לבטיחות', 'הליקויים של בניין 2', 'מי אחראי על בניין 2', '']) expect([text, withoutWhich(text, PROJECT)]).toEqual([text, null]);
  });
  test('any other question stays what she cannot do yet', () => {
    for (const text of ['מה שלומך', 'מה קורה בבניין 2', 'כמה ליקויים יש בדירה 2 בניין 1', 'מה המצב בדירה 2 בניין 1', 'איפה הליקויים של בניין 2', 'מי אחראי על הליקויים של בניין 2', 'מה הבעיה בדירה 2 בניין 1'])
      expect([text, ask(text)]).toEqual([text, { kind: 'say', text: TEXT.cannot }]);
  });
  test('a sentence is read again at most three times', () => {
    // an opening word, the singular and a question word in one sentence: three readings, and she knows where to go
    expect(ask('ועכשיו מה הליקוי בדירה 2 בניין 1')).toMatchObject({ kind: 'go', url: '/projects/P/units/b1-u2/defects' });
    expect(ask('מה מה הליקויים בדירה 2 בניין 1')).toMatchObject({ kind: 'go', url: '/projects/P/units/b1-u2/defects' });
    // one more than that is not read: her answer of before (a paste of such words must not hold the screen)
    expect(ask('ועכשיו מה מה הליקוי בדירה 2 בניין 1')).toEqual({ kind: 'say', text: TEXT.cannot });
    expect(ask('מה מה מה מה מה הליקויים בבניין 2')).toEqual({ kind: 'say', text: TEXT.cannot });
    expect(ask('מה '.repeat(150))).toEqual({ kind: 'say', text: TEXT.cannot });
  });
});

describe('a question mark or an exclamation mark right after a number', () => {
  test('it ends the sentence — it is not part of the number of the building or of the apartment', () => {
    expect(filter(ask('מה הליקויים הפתוחים בבניין 1?'))).toEqual({ statusChip: 'open', building: 'b1' });
    for (const [text, url] of [['בניין 2?', '/projects/P/buildings/b2'], ['אפשר לעבור לבניין 2?', '/projects/P/buildings/b2'], ['דירה 3 בבניין 1!', '/projects/P/units/b1-u3/defects'],
      ['הליקויים של דירה 2 בניין 1?', '/projects/P/units/b1-u2/defects'], ['בקרת ביצוע של בניין 2?!', '/projects/P/buildings/b2/qc']]) expect([text, ask(text)]).toMatchObject([text, { kind: 'go', url }]);
    expect(parseCommand('בניין 1?', PROJECT).building.id).toBe('b1');
    expect(ask('דירה 2?')).toMatchObject({ kind: 'pick', text: 'דירה 2 יש בכמה בניינים. באיזה בניין?' });
    const many = parseCommand('בניין 1' + '?!'.repeat(140), PROJECT);   // a run of them is one end of a sentence
    expect([many.building.id, many.tokens.map((x) => x.k)]).toEqual(['b1', ['place', 'place', 'sep']]);
    expect(ask('בניין 2?!?!')).toMatchObject({ kind: 'go', url: '/projects/P/buildings/b2' });
  });
  test('… and after the word "בניין" it is not the name of a building', () => {
    for (const text of ['קחי אותי לבניין', 'בניין', 'הבניין']) for (const mark of ['?', '!', ',', ' ?']) expect([text + mark, ask(text + mark)]).toEqual([text + mark, ask(text)]);   // (she used to say "לא מצאתי בניין , בפרויקט")
    expect(ask('קחי אותי לבניין?')).toMatchObject({ kind: 'ask', kinds: ['building'] });   // her usual question: which building
    expect(JSON.stringify(ask('הליקויים של הבניין, בבקשה'))).not.toContain('בניין ,');
    expect(ask('בניין ב')).toEqual({ kind: 'say', text: 'לא מצאתי בניין ב בפרויקט. הבניינים כאן: בניין 1, בניין 2, מגדל המשרדים.' });   // a short word is still a name
    expect(parseCommand('בניין A, דירה 1', { ...PROJECT, buildings: [mk('bA', 'A')] }).building.id).toBe('bA');
  });
});

describe('the work diary of yesterday', () => {
  test('"של אתמול" next to the diary opens it on the day before; "של היום" opens it as before', () => {
    for (const text of ['יומן עבודה של אתמול', 'תעבירי אותי ליומן העבודה של אתמול', 'ועכשיו ליומן עבודה של אתמול', 'קחי אותי ליומן של אתמול'])
      expect([text, ask(text)]).toEqual([text, { kind: 'go', url: `/projects/P/diary?date=${israelDay(-1)}`, where: 'יומן העבודה של אתמול' }]);
    for (const text of ['יומן עבודה של היום', 'תעבירי אותי ליומן עבודה של היום', 'יומן עבודה']) expect([text, ask(text)]).toEqual([text, { kind: 'go', url: '/projects/P/diary', where: 'יומן העבודה' }]);
    expect(parseCommand('יומן עבודה של אתמול', PROJECT).day).toBe(-1);
    expect('day' in parseCommand('יומן עבודה של היום', PROJECT)).toBe(false);   // nothing is added to a result that has no such day
    expect(ask('יומן עבודה של אתמול').url).toMatch(/^\/projects\/P\/diary\?date=\d{4}-\d{2}-\d{2}$/);
  });
  test('the day is the calendar day in Israel, as the diary page itself counts it', () => {
    const at = (iso) => new Date(iso);
    expect(israelDay(0, at('2026-12-02T10:00:00Z'))).toBe('2026-12-02');
    expect(israelDay(-1, at('2026-12-02T10:00:00Z'))).toBe('2026-12-01');
    expect(israelDay(0, at('2026-12-02T22:30:00Z'))).toBe('2026-12-03');    // after midnight in Israel
    expect(israelDay(-1, at('2026-12-02T22:30:00Z'))).toBe('2026-12-02');
    expect(israelDay(-1, at('2026-12-01T10:00:00Z'))).toBe('2026-11-30');   // across a month
    expect(israelDay(-1, at('2027-01-01T10:00:00Z'))).toBe('2026-12-31');   // across a year
    expect(israelDay(-1, at('2026-03-01T10:00:00Z'))).toBe('2026-02-28');
    expect(pageAddress({ intent: 'page', page: 'diary', day: -1, questions: [] }, 'P', at('2026-12-02T10:00:00Z'))).toEqual({ url: '/projects/P/diary?date=2026-12-01', where: 'יומן העבודה של אתמול' });
    expect(pageAddress({ intent: 'page', page: 'diary', questions: [] }, 'P', at('2026-12-02T10:00:00Z'))).toEqual({ url: '/projects/P/diary', where: 'יומן העבודה' });
  });
  test('"אתמול" is a word of the diary only', () => {
    expect(ask('הבטיחות של אתמול')).toMatchObject({ kind: 'ask', said: 'אתמול', guess: { url: '/projects/P/safety' } });
    expect(ask('אתמול')).toMatchObject({ kind: 'ask', said: 'אתמול' });
    expect(ask('בניין 2 דירה 1 נזילה מאתמול').kind).toBe('later');   // in the text of a defect it is a word like any other
  });
});
