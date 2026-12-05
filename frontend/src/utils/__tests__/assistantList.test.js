// Tests of Viola's lists (#638, #639): a sentence that asks for some of the project's defects — by trade, by status, late, with a word,
// of one building or of one apartment — opens the list of all the project's defects (/projects/<id>/tasks) with its filter already in the address.
//   the words of a filter (utils/assistantList.js), her answer (utils/assistantGo.js: answer, teach, MAX_TEXT), and what must stay as it was.
// What she is asked while that list is open — "רק הפתוחים", "בדירה 2" — is tested in assistantHere.test.js.
// Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantList.test.js
import { answer, teach, MAX_TEXT, TEXT } from '../assistantGo';
import { listRequest, listQuestion, LIST_TEXT } from '../assistantList';
import { BUCKET_LABELS } from '../categoryBuckets';

// two floors in every building, four apartments on a floor: apartments 1-8, the same numbers in every building
const mk = (id, name) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [1, 2, 3, 4].map((k) => ({ id: `${id}-u${(f - 1) * 4 + k}`, unit_no: String((f - 1) * 4 + k) })) })) });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2'), mk('b3', 'מגדל המשרדים')] };   // as GET /projects/<id>/hierarchy gives it
const ask = (text, learned) => answer(text, S, 'P', learned);
const LIST = '/projects/P/tasks?';
// the filter of a "go" answer, as the page will read it from the address: { statusChip, bucket, overdue, q, building | unit }
const filter = (a) => { expect(a.kind).toBe('go'); expect(a.url.startsWith(LIST)).toBe(true); return Object.fromEntries(new URLSearchParams(a.url.slice(LIST.length))); };
const STATUS_KEYS = ['open', 'assigned', 'in_progress', 'pending_contractor_proof', 'pending_manager_approval', 'returned_to_contractor', 'closed', 'reopened'];   // the chips of ProjectTasksPage

describe('a filtered list of defects: the page of all the defects, with the filter in the address', () => {
  test('by trade — the words a new defect is read with, as the buckets of the page', () => {
    for (const [text, bucket] of [
      ['תראי לי את הליקויים של חשמל', 'electrical'], ['הליקויים של החשמלאי', 'electrical'], ['תראי לי את כלל הליקויים שקשורים לחשמל', 'electrical'],
      ['קחי אותי לליקויים של קבלן החשמל', 'electrical'], ['תראי לי את כל הליקויים של האינסטלטור', 'plumbing'], ['תראי לי רק את הליקויים בתחום האינסטלציה', 'plumbing'],
      ['תראי לי ליקויי ריצוף', 'flooring'], ['הליקויים של הצבעי', 'painting'], ['ליקויי אלומיניום', 'aluminum'], ['הליקויים של הנגר', 'carpentry_kitchen'],
      ['ליקויי מיזוג אוויר', 'hvac'], ['הליקויים של הטייח', 'structural'], ['הליקויים של המסגר', 'metalwork'], ['ליקויי חלונות', 'glazing'], ['ליקויי דלתות', 'doors'],
    ]) {
      const a = ask(text);
      expect([text, filter(a), a.where]).toEqual([text, { bucket }, `רשימת הליקויים: ${BUCKET_LABELS[bucket]}`]);
    }
  });
  test('by status — every chip of the page, as people say it', () => {
    const said = {
      open: ['תראי לי את הליקויים הפתוחים', 'ליקויים פתוחים', 'הליקויים במצב פתוח'], assigned: ['הליקויים ששויכו', 'ליקויים משויכים'], in_progress: ['ליקויים בביצוע', 'הליקויים שבטיפול'],
      pending_contractor_proof: ['ליקויים שממתינים להוכחת קבלן'], pending_manager_approval: ['ליקויים שממתינים לאישור מנהל', 'הליקויים שמחכים לאישור'],
      returned_to_contractor: ['הליקויים שהוחזרו לקבלן', 'ליקויים שהוחזרו'], closed: ['הליקויים הסגורים', 'ליקויים שנסגרו', 'ליקויים במצב סגור', 'הליקויים בסטטוס סגור'], reopened: ['ליקויים שנפתחו מחדש'],
    };
    expect(Object.keys(said).sort()).toEqual([...STATUS_KEYS].sort());
    for (const [key, list] of Object.entries(said)) for (const text of list) expect([text, filter(ask(text))]).toEqual([text, { statusChip: key }]);
    expect(ask('תראי לי את הליקויים הפתוחים').where).toBe('רשימת הליקויים: פתוחים');
    expect(ask('ליקויים שממתינים לאישור מנהל').where).toBe('רשימת הליקויים: ממתינים לאישור מנהל');
  });
  test('late', () => {
    for (const text of ['ליקויים באיחור', 'תראי לי את הליקויים שמאחרים', 'הליקויים שעבר זמנם', 'ליקויים מאוחרים', 'הליקויים שבפיגור', 'ליקויים עם איחור']) expect([text, filter(ask(text)), ask(text).where]).toEqual([text, { overdue: 'true' }, 'רשימת הליקויים: באיחור']);
  });
  test('with a word — the word as it was typed; a material that is not the name of its bucket is a word too', () => {
    for (const [text, q] of [
      ['תראי לי את כל הליקויים שיש בהם המילה טיח', 'טיח'], ['כלל הנושאים שכלולים בהם המילה טיח', 'טיח'], ['הליקויים עם המילה "נזילה"', 'נזילה'],
      ['ליקויים שכתוב בהם ברז', 'ברז'], ['ליקויי טיח', 'טיח'], ['ליקויי בנייה', 'בנייה'], ['הליקויים עם המילה Schindler', 'Schindler'],
    ]) {
      const a = ask(text);
      expect([text, filter(a), a.where]).toEqual([text, { q }, `רשימת הליקויים: "${q}"`]);
    }
    expect(ask('הליקויים עם המילה טיח').url).toBe(`${LIST}q=%D7%98%D7%99%D7%97`);   // in the address the word is encoded
  });
  test('together — in one order in the address and in her words (the order of the page\'s own "מסונן לפי"), whatever the order in the sentence', () => {
    expect(filter(ask('הליקויים הפתוחים של החשמלאי'))).toEqual({ statusChip: 'open', bucket: 'electrical' });
    expect(ask('הליקויים הפתוחים של החשמלאי').url).toBe(`${LIST}statusChip=open&bucket=electrical`);
    expect(ask('של החשמלאי, הליקויים הפתוחים').url).toBe(`${LIST}statusChip=open&bucket=electrical`);
    const all = ask('ליקויים פתוחים באיחור של אינסטלציה');
    expect([all.url, all.where]).toEqual([`${LIST}statusChip=open&bucket=plumbing&overdue=true`, 'רשימת הליקויים: פתוחים · אינסטלטור · באיחור']);
    const four = ask('הליקויים הסגורים של הצבעי עם המילה סדק');
    expect([filter(four), four.where]).toEqual([{ statusChip: 'closed', bucket: 'painting', q: 'סדק' }, 'רשימת הליקויים: סגורים · צבעי · "סדק"']);
    expect(filter(ask('הליקויים בטיח של האינסטלטור'))).toEqual({ bucket: 'plumbing', q: 'טיח' });
    expect(filter(ask('חשמל של החשמלאי בליקויים'))).toEqual({ bucket: 'electrical' });   // the same trade twice is one trade
  });
  test('as people ask for a list: a greeting, a question, "filter for me", "the electricity company"', () => {
    for (const [text, f] of [
      ['היי ויולה, תראי לי את הליקויים של האינסטלטור', { bucket: 'plumbing' }], ['היי ויולה, הליקויים הפתוחים', { statusChip: 'open' }], ['ויולה, ליקויים באיחור', { overdue: 'true' }],
      ['מה הליקויים הפתוחים?', { statusChip: 'open' }], ['איזה ליקויים פתוחים יש לחשמלאי', { statusChip: 'open', bucket: 'electrical' }], ['אילו ליקויים באיחור?', { overdue: 'true' }],
      ['היי ויולה, מה הליקויים של הצבעי?', { bucket: 'painting' }], ['יש ליקויים באיחור?', { overdue: 'true' }],
      ['תוכלי לסנן לי את הליקויים של החשמלאי', { bucket: 'electrical' }], ['תסנני לי את הליקויים הפתוחים', { statusChip: 'open' }], ['חפשי את המילה טיח בליקויים', { q: 'טיח' }],
      ['תני לי רשימה של הליקויים שבטיפול', { statusChip: 'in_progress' }], ['אני רוצה לראות את הליקויים הסגורים', { statusChip: 'closed' }],
      ['הליקויים של חברת החשמל', { bucket: 'electrical' }], ['הליקויים בקטגוריית ריצוף', { bucket: 'flooring' }], ['תראי לי את כל הליקויים הפתוחים בפרויקט', { statusChip: 'open' }],
      ['עכשיו תראי לי את הליקויים הפתוחים', { statusChip: 'open' }], ['טוב, אז תראי לי את הליקויים של הצבעי', { bucket: 'painting' }], ['תסנני לפי אינסטלציה', { bucket: 'plumbing' }],   // a word a sentence opens with; "לפי"
      ['הליקויים שעדיין פתוחים', { statusChip: 'open' }], ['מה שנשאר פתוח אצל החשמלאי', { statusChip: 'open', bucket: 'electrical' }], ['הליקויים שיש כרגע באיחור', { overdue: 'true' }],                  // words that only tie
      ['אז מה פתוח?', { statusChip: 'open' }], ['טוב, ומה הליקויים של החשמלאי?', { bucket: 'electrical' }], ['היי ויולה, עכשיו מה באיחור?', { overdue: 'true' }], ['וגם תראי לי את הליקויים הסגורים', { statusChip: 'closed' }],   // … before a question word
      ['תוכלי לפתוח לי את הליקויים של החשמלאי', { bucket: 'electrical' }], ['אפשר לפתוח את הליקויים של הצבעי', { bucket: 'painting' }],   // "לפתוח" is the verb, not the status "פתוח"
    ]) expect([text, filter(ask(text))]).toEqual([text, f]);
  });
  test('one of each: two trades, two statuses or two words are not guessed', () => {
    expect(ask('הליקויים של חשמל ואינסטלציה')).toEqual({ kind: 'say', text: LIST_TEXT.oneTrade });
    expect(ask('הליקויים הפתוחים והסגורים')).toEqual({ kind: 'say', text: LIST_TEXT.oneStatus });
    expect(ask('ליקויי טיח עם המילה סדק')).toEqual({ kind: 'say', text: LIST_TEXT.oneWord });
  });
  test('what is "not", and a floor, are not filters she has: she says so, and does not open the opposite', () => {
    for (const text of ['הליקויים שלא סגורים', 'תראי לי את הליקויים שאינם פתוחים', 'ליקויי חשמל שלא נסגרו']) expect([text, ask(text)]).toEqual([text, { kind: 'say', text: LIST_TEXT.not }]);
    for (const text of ['הליקויים הפתוחים בקומה 2 של בניין 2', 'תראי לי את ליקויי החשמל בקומת קרקע']) expect([text, ask(text)]).toEqual([text, { kind: 'say', text: LIST_TEXT.floor }]);
    expect(ask('הליקויים של בניין 2 קומה 2').url).toBe('/projects/P/buildings/b2/defects');   // no filter in it: her usual way to the page of that building
  });
  test('"כל מה שקשור ל…", "הכל על …", "מה ש…": the defects, said with no noun', () => {
    for (const [text, f] of [
      ['תראי לי כל מה שקשור לטיח', { q: 'טיח' }], ['תראי לי כל מה שקשור לחשמל', { bucket: 'electrical' }], ['כל מה שקשור לאינסטלציה', { bucket: 'plumbing' }], ['הכל על חשמל', { bucket: 'electrical' }],
      ['הכול של האינסטלטור', { bucket: 'plumbing' }], ['מה שפתוח', { statusChip: 'open' }], ['תראי לי מה שבאיחור', { overdue: 'true' }], ['היי ויולה, תראי לי את כל מה ששייך לצבעי', { bucket: 'painting' }],
      ['כל מה שקשור לחשמל ופתוח', { statusChip: 'open', bucket: 'electrical' }], ['מה שיש באיחור אצל החשמלאי', { bucket: 'electrical', overdue: 'true' }],
    ]) expect([text, filter(ask(text))]).toEqual([text, f]);
    for (const text of ['מה שלומך', 'מה שלום הפרויקט', 'מה שצריך', 'כל מה שצריך לעשות היום']) expect([text, ask(text)]).toEqual([text, { kind: 'say', text: TEXT.cannot }]);   // no filter in it: a question, as before
  });
  test('"… שקשור ל<מילה>": a word she does not know is the word to search for, without its "ל" — and she says that she searched', () => {
    for (const [text, q] of [['תראי לי כל מה שקשור לקרמיקה', 'קרמיקה'], ['כל הליקויים שקשורים לנזילות', 'נזילות'], ['הליקויים הקשורים לאיטום', 'איטום'], ['כל מה ששייך ללובי', 'לובי'], ['כל מה שנוגע להארקה', 'הארקה'],
      ['כל מה שקשור Schindler', 'Schindler']]) {
      const a = ask(text);
      expect([text, filter(a), a.where, a.note]).toEqual([text, { q }, `רשימת הליקויים: "${q}"`, LIST_TEXT.searched]);
    }
    expect(ask('הליקויים הפתוחים שקשורים לקרמיקה')).toEqual({ kind: 'go', url: `${LIST}statusChip=open&q=${encodeURIComponent('קרמיקה')}`, where: 'רשימת הליקויים: פתוחים · "קרמיקה"', note: LIST_TEXT.searched });
    expect(ask('כל מה שקשור לטיח').note).toBe(undefined);                 // a word of her own
    expect(ask('הליקויים עם המילה קרמיקה').note).toBe(undefined);         // the manager himself said "the word"
    expect(ask('כל מה שקשור לחשמלאי').note).toBe(undefined);
    expect(ask('כל מה שקשור לקרמיקה ולנזילות').kind).toBe('ask');          // one word: the second is asked about
    expect(ask('כל מה שקשור לקרמיקה ולטיח')).toEqual({ kind: 'say', text: LIST_TEXT.oneWord });
    for (const word of ['<b>', '$ne', 'ל<script>', 'a', '%00']) expect(JSON.stringify(ask(`כל מה שקשור ${word}`))).not.toMatch(/[<>$%]/);   // only a plain word is searched for
    expect(ask('הליקויים של אלקטרה')).toMatchObject({ kind: 'ask', said: 'אלקטרה' });   // "של" is not "שקשור ל": a name is asked about, as before
  });
  test('of one building, of one apartment: the same list, narrowed to that place', () => {
    expect(ask('תראי לי את כל הליקויים של האינסטלטור בבניין 2')).toEqual({ kind: 'go', url: `${LIST}bucket=plumbing&building=b2`, where: 'רשימת הליקויים: אינסטלטור · בניין 2' });
    expect(ask('הליקויים הפתוחים של בניין 2 דירה 1')).toEqual({ kind: 'go', url: `${LIST}statusChip=open&unit=b2-u1`, where: 'רשימת הליקויים: פתוחים · דירה 1, בניין 2' });   // an apartment is written alone: it decides its building
    expect(ask('ליקויים באיחור במגדל המשרדים עם המילה נזילה')).toEqual({ kind: 'go', url: `${LIST}overdue=true&q=${encodeURIComponent('נזילה')}&building=b3`, where: 'רשימת הליקויים: מגדל המשרדים · באיחור · "נזילה"' });
    expect(filter(ask('כל מה שקשור לחשמל בדירה 3 בבניין 1'))).toEqual({ bucket: 'electrical', unit: 'b1-u3' });
    expect(filter(ask('תראי לי חשמל בבניין 1'))).toEqual({ bucket: 'electrical', building: 'b1' });
  });
  test('an apartment number that several buildings have: she asks which building — every answer is that list', () => {
    expect(ask('קחי אותי לליקויים של דירה 5 שקשורים לצבע')).toEqual({ kind: 'pick', text: 'דירה 5 יש בכמה בניינים. באיזה בניין?', options: S.buildings.map((b) => (
      { label: b.name, url: `${LIST}bucket=painting&unit=${b.id}-u5`, where: `רשימת הליקויים: צבעי · דירה 5, ${b.name}` })) });
    const searched = ask('כל מה שקשור לקרמיקה בדירה 2');
    expect(searched.options.map((o) => [o.where, o.note])).toEqual(S.buildings.map((b) => [`רשימת הליקויים: דירה 2, ${b.name} · "קרמיקה"`, LIST_TEXT.searched]));
  });
  test('a place that is not in the project, two apartments: she says so, as she does for any page', () => {
    expect(ask('הליקויים של הצבעי בבניין 7')).toEqual({ kind: 'say', text: 'לא מצאתי בניין 7 בפרויקט. הבניינים כאן: בניין 1, בניין 2, מגדל המשרדים.' });
    expect(ask('הליקויים הפתוחים של דירה 99')).toEqual({ kind: 'say', text: 'לא מצאתי דירה 99 בפרויקט.' });
    expect(ask('הליקויים הפתוחים של בניין 1 דירה 99')).toEqual({ kind: 'say', text: 'לא מצאתי דירה 99 בבניין 1.' });
    expect(ask('הליקויים הפתוחים של דירה 1 ודירה 2')).toEqual({ kind: 'say', text: TEXT.twoUnits });
    expect(answer('הליקויים הפתוחים של בניין 2', null, 'P')).toEqual({ kind: 'say', text: TEXT.notLoaded });   // the buildings were not loaded: no list of a place she cannot find
  });
  test('a word she does not know in such a sentence: she asks about that word — not about her own — and offers the list without it', () => {
    const BLD = S.buildings.map((b) => ({ id: b.id, label: b.name }));
    expect(ask('הליקויים הפתוחים של אלקטרה')).toEqual({ kind: 'ask', said: 'אלקטרה', guess: { url: `${LIST}statusChip=open`, where: 'רשימת הליקויים: פתוחים' }, kinds: ['page', 'building'], buildings: BLD,
      hasPage: false, span: null, guessPage: null, place: { building: null, unit: null } });
    for (const [text, said, url] of [
      ['תראי לי את הליקויים של החשמלאי בסלון', 'בסלון', `${LIST}bucket=electrical`], ['ליקויי אינסטלציה של משה', 'משה', `${LIST}bucket=plumbing`],
      ['הליקויים הדחופים הפתוחים של החשמלאי', 'הדחופים', `${LIST}statusChip=open&bucket=electrical`], ['תראי לי את כל הליקויים של אלקטרה חשמל', 'אלקטרה', `${LIST}bucket=electrical`],
      ['מה הליקויים הפתוחים של אלקטרה?', 'אלקטרה', `${LIST}statusChip=open`], ['הליקויים הפתוחים של אלקטרה מעליות, תודה', 'אלקטרה מעליות', `${LIST}statusChip=open`],
    ]) expect([text, ask(text).kind, ask(text).said, (ask(text).guess || {}).url]).toEqual([text, 'ask', said, url]);
    expect(ask('הליקויים הפתוחים של ברק')).toMatchObject({ kind: 'ask', said: 'ברק', guess: { url: `${LIST}statusChip=open` } });               // a name is not dropped because a tie-word ("רק") sits inside it
    expect(ask('הליקויים של אלקטרה')).toMatchObject({ kind: 'ask', said: 'אלקטרה', guess: { url: '/projects/P/control?workMode=defects' } });   // no filter in it: her question of before
    expect(ask('הבטיחות הפתוחים')).toMatchObject({ kind: 'ask', said: 'הפתוחים', guess: { url: '/projects/P/safety' } });                     // another page: not a list
    expect(listQuestion('הליקויים הפתוחים של החשמלאי', { buildings: S.buildings, learned: [] }, 'P')).toBe(null);                              // nothing she does not know
    expect(ask('הליקויים הפתוחים של בניין 2 של אלקטרה')).toMatchObject({ kind: 'ask', said: 'אלקטרה', guess: { url: `${LIST}statusChip=open&building=b2`, where: 'רשימת הליקויים: פתוחים · בניין 2' } });   // the place stays in what she offers
    expect(listQuestion('הליקויים הפתוחים של דירה 5 של אלקטרה', { buildings: S.buildings, learned: [] }, 'P')).toBe(null);                     // an apartment she must ask about first: no one list to offer
    expect(listQuestion('סגרי את הליקויים הפתוחים של אלקטרה', { buildings: S.buildings, learned: [] }, 'P')).toBe(null);                       // an action is never a list
  });
  test('… and what the manager answers: "yes" opens the list and teaches nothing, a building is learned, "none of these" teaches nothing', () => {
    const text = 'הליקויים הפתוחים של הצפוני', q = ask(text);
    expect([q.kind, q.said, q.guess.where]).toEqual(['ask', 'הצפוני', 'רשימת הליקויים: פתוחים']);
    expect(teach(text, S, 'P', [], q, { kind: 'guess' })).toEqual({ lesson: null, learned: [], next: { kind: 'go', url: `${LIST}statusChip=open`, where: 'רשימת הליקויים: פתוחים' } });
    const t = teach(text, S, 'P', [], q, { kind: 'building', id: 'b2' });
    expect(t.lesson).toMatchObject({ phrase: 'הצפוני', kind: 'building', id: 'b2' });
    expect(t.next).toEqual({ kind: 'go', url: `${LIST}statusChip=open&building=b2`, where: 'רשימת הליקויים: פתוחים · בניין 2' });   // the list of that building
    expect(ask(text, t.learned)).toEqual({ ...t.next, used: ['הצפוני'] });   // and from then on: the same list at once, with no question — and she says that she leaned on it
    expect(teach(text, S, 'P', [], q, { kind: 'none' })).toEqual({ lesson: null, learned: [], next: { kind: 'say', head: 'את "הצפוני" אני עוד לא מכירה.', text: TEXT.none } });
  });
  test('every address she builds is that page of this project, with those six fields only — and a place is an id of this project', () => {
    const texts = ['הליקויים של החשמלאי', 'ליקויים פתוחים באיחור של אינסטלציה', 'הליקויים הסגורים של הצבעי עם המילה סדק', 'ליקויי טיח', 'הליקויים עם המילה O\'Brien', 'ליקויים שכתוב בהם 220V',
      'הליקויים הפתוחים של בניין 2', 'ליקויי חשמל באיחור בבניין 1 דירה 3 עם המילה שקע', 'כל מה שקשור לקרמיקה במגדל המשרדים'];
    const ids = { building: S.buildings.map((b) => b.id), unit: S.buildings.flatMap((b) => b.floors.flatMap((fl) => fl.units.map((u) => u.id))) };
    for (const text of texts) {
      const a = ask(text); const f = filter(a);
      expect(a.url).toMatch(/^\/projects\/P\/tasks\?[A-Za-z0-9_=&%.*+'-]+$/);
      expect(Object.keys(f).every((k) => ['statusChip', 'bucket', 'overdue', 'q', 'building', 'unit'].includes(k))).toBe(true);
      if (f.statusChip) expect(STATUS_KEYS).toContain(f.statusChip);
      if (f.bucket) expect(Object.keys(BUCKET_LABELS)).toContain(f.bucket);
      if (f.overdue) expect(f.overdue).toBe('true');
      if (f.building) expect(ids.building).toContain(f.building);
      if (f.unit) expect(ids.unit).toContain(f.unit);
      expect(!!f.building && !!f.unit).toBe(false);   // one place: an apartment, or a building
    }
  });
  test('the word she searches for is letters and digits only, 2 to 40 characters — anything else is not a list', () => {
    for (const word of ['<script>alert(1)</script>', '<img', '$ne', '{"$gt":""}', 'a', 'א', '=1', '%00', 'javascript:alert(1)', 'א'.repeat(41), '*', '?debug=1', '&bucket=electrical']) {
      const a = ask(`הליקויים עם המילה ${word}`);
      expect([word, a.kind === 'go' && a.url.startsWith(LIST) ? /^[א-תA-Za-z0-9'"׳״]{2,40}$/.test(filter(a).q || '') : true]).toEqual([word, true]);
      expect(JSON.stringify(a.url || '')).not.toMatch(/[<>{}$]|javascript|debug/);
    }
    expect(ask('הליקויים עם המילה סדק&bucket=electrical').kind).not.toBe('go');   // nothing typed as "a word" can add a field to the address
  });
});

describe('what is not a list stays exactly as it was', () => {
  test('a page, a place, a new defect, a question, a word she does not know', () => {
    expect(ask('קחי אותי לליקויים').url).toBe('/projects/P/control?workMode=defects');
    expect(ask('קחי אותי לדף הליקויים של בניין 2 דירה 5').url).toBe('/projects/P/units/b2-u5/defects');
    expect(ask('בטיחות').url).toBe('/projects/P/safety');
    expect(ask('בניין 2 דירה 1 חלון שבור')).toMatchObject({ kind: 'later', guess: { url: '/projects/P/units/b2-u1/defects' } });
    expect(ask('פתחי ליקוי בבניין 2, חשמל, שקע לא עובד').kind).toBe('later');
    expect(ask('בניין 2, דירה 1, אינסטלטור, ברז דולף').kind).toBe('later');
    for (const text of ['כמה ליקויים פתוחים יש אצל החשמלאי', 'כמה ליקויים באיחור?', 'סגור את הליקויים של החשמלאי', 'תסגרי את הליקויים של החשמלאי', 'סגרי את הליקויים הפתוחים של אלקטרה', 'תאשרי את ליקוי 12',
      'מי אחראי על הליקויים הפתוחים', 'מהדירות שבמצב חמור תוכלי לסנן לי איזה מהם קשורים לחברת החשמל']) expect([text, ask(text)]).toEqual([text, { kind: 'say', text: TEXT.cannot }]);
    expect(ask('מה הליקויים?')).toEqual({ kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט' });   // #640: which defects there are — their page (until #640 she said she cannot)
    expect(ask('הליקויים הראשי')).toMatchObject({ kind: 'ask', said: 'הראשי' });
    expect(ask('תראי לי את כל הדירות שחסר לי בהם קרמיקה').kind).toBe('ask');
  });
  test('"all the defects", "of the project": words that mean nothing more are not asked about', () => {
    for (const text of ['תראי לי את כל הליקויים', 'כל הליקויים', 'כלל הליקויים', 'כל הליקויים של הפרויקט', 'קחי אותי לליקויים בפרויקט']) expect([text, ask(text)]).toEqual([text, { kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט' }]);
    expect(ask('תראי לי את כל הליקויים של בניין 2').url).toBe('/projects/P/buildings/b2/defects');
    expect(ask('כל התוכניות של הפרויקט').url).toBe('/projects/P/plans');
    expect(ask('בניין 2 דירה 1 כל הקיר רטוב').kind).toBe('later');   // in the text of a defect "כל" is a word like any other
  });
  test('nothing but the words of a filter is a list too — a trade next to another page, or next to words she does not know, is not', () => {
    for (const [text, f] of [['חשמל', { bucket: 'electrical' }], ['פתוחים', { statusChip: 'open' }], ['באיחור', { overdue: 'true' }], ['האינסטלטור', { bucket: 'plumbing' }], ['טיח', { q: 'טיח' }],
      ['קחי אותי לאינסטלטור', { bucket: 'plumbing' }], ['תראי לי חשמל', { bucket: 'electrical' }], ['מה פתוח אצל האינסטלטור', { statusChip: 'open', bucket: 'plumbing' }], ['חפשי טיח', { q: 'טיח' }]]) expect([text, filter(ask(text))]).toEqual([text, f]);
    for (const text of ['כבל חשמל קרוע', 'ריצוף שבור בסלון', 'חשמל שקע שרוף', 'לוח חשמל פתוח']) expect([text, ask(text)]).toMatchObject([text, { kind: 'ask', guess: null }]);   // it may be a defect that someone describes: her question of before
    expect(ask('תראי לי חשמל שקע שרוף')).toMatchObject({ kind: 'ask', said: 'שקע שרוף', guess: { url: `${LIST}bucket=electrical` } });                                           // "תראי לי" asks for a list
    expect(filter(ask('בניין 2 דירה 1 אינסטלטור'))).toEqual({ bucket: 'plumbing', unit: 'b2-u1' });                                                                              // a place and a trade, and nothing else
    expect(ask('בניין 2, דירה 1, אינסטלטור, ברז דולף').kind).toBe('later');                                                                                                       // … with a description: a defect
    expect(ask('בקרת ביצוע של החשמלאי')).toMatchObject({ kind: 'ask', guess: { url: '/projects/P/qc' } });
    expect(ask('ליקויי בטיחות')).toMatchObject({ kind: 'ask', guess: { url: '/projects/P/safety' } });
    expect(listRequest('קחי אותי לדף הבטיחות', { buildings: S.buildings, learned: [] }, 'P')).toBe(null);
    expect(listRequest('', { buildings: [], learned: [] }, 'P')).toBe(null);
    expect(listRequest(null, { buildings: [], learned: [] }, 'P')).toBe(null);
  });
});

describe('with her notebook', () => {
  test('her own filter words win over a phrase that was taught as a name of a page', () => {
    const taught = [{ phrase: 'הליקויים הפתוחים', kind: 'page', value: 'defects' }];   // from the days she asked about "הפתוחים" (#635)
    expect(ask('הליקויים הפתוחים', taught)).toEqual({ kind: 'go', url: `${LIST}statusChip=open`, where: 'רשימת הליקויים: פתוחים' });
    expect(ask('קחי אותי לליקויים הכללי', [{ phrase: 'הליקויים הכללי', kind: 'page', value: 'defects' }])).toMatchObject({ kind: 'go', url: '/projects/P/control?workMode=defects', used: ['הליקויים הכללי'] });   // a phrase that is not a filter is still hers
  });
  test('a taught name of the defects page is heard in a list too, and she says that she leaned on it', () => {
    const taught = [{ phrase: 'חוסרים', kind: 'page', value: 'defects' }];
    expect(ask('החוסרים של האינסטלטור', taught)).toEqual({ kind: 'go', url: `${LIST}bucket=plumbing`, where: 'רשימת הליקויים: אינסטלטור', used: ['חוסרים'] });
    expect(ask('החוסרים של האינסטלטור').kind).not.toBe('go');   // without the lesson it is not a list
  });
});

describe('a sentence to her is short (MAX_TEXT)', () => {
  test('what is beyond 300 characters is not read', () => {
    expect(MAX_TEXT).toBe(300);
    const long = 'קחי אותי לדף הבטיחות' + ' '.repeat(MAX_TEXT) + 'ושם משהו שאין לו שום משמעות';
    expect(ask(long)).toEqual(ask('קחי אותי לדף הבטיחות'));
    expect(ask('א'.repeat(299) + ' קחי אותי לבטיחות')).toEqual(ask('א'.repeat(299)));
    expect(ask(null)).toEqual(ask(''));
  });
  test('a huge paste is answered at once (it used to hold the screen for seconds)', () => {
    for (const text of [Array(8000).fill('בניין').join(' ') + ' דירה ' + Array(8000).fill('5').join(' '), 'קחי אותי ל' + 'ל'.repeat(200000), Array(4000).fill('קחי אותי לדף הליקויים של בניין 2 דירה 5,').join(' ')]) {
      const t0 = Date.now(); const a = ask(text); const ms = Date.now() - t0;
      expect(typeof a.kind).toBe('string');
      expect(ms).toBeLessThan(500);
    }
  });
});
