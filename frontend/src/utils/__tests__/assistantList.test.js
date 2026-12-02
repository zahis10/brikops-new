// Tests of Viola's lists (#638): a sentence that asks for some of the project's defects — by trade, by status, late, or with a word —
// opens the list of all the project's defects (/projects/<id>/tasks) with its filter already in the address.
//   the words of a filter (utils/assistantList.js), her answer (utils/assistantGo.js: answer, teach, MAX_TEXT), and what must stay as it was.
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
// the filter of a "go" answer, as the page will read it from the address: { statusChip, bucket, overdue, q }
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
      ['תוכלי לפתוח לי את הליקויים של החשמלאי', { bucket: 'electrical' }], ['אפשר לפתוח את הליקויים של הצבעי', { bucket: 'painting' }],   // "לפתוח" is the verb, not the status "פתוח"
    ]) expect([text, filter(ask(text))]).toEqual([text, f]);
  });
  test('one of each: two trades, two statuses or two words are not guessed', () => {
    expect(ask('הליקויים של חשמל ואינסטלציה')).toEqual({ kind: 'say', text: LIST_TEXT.oneTrade });
    expect(ask('הליקויים הפתוחים והסגורים')).toEqual({ kind: 'say', text: LIST_TEXT.oneStatus });
    expect(ask('ליקויי טיח עם המילה סדק')).toEqual({ kind: 'say', text: LIST_TEXT.oneWord });
  });
  test('a place was said too: that page does not filter by place yet — she says so, and offers what she can open', () => {
    expect(ask('תראי לי את כל הליקויים של האינסטלטור בבניין 2')).toEqual({ kind: 'pick', text: LIST_TEXT.place, options: [
      { label: 'אינסטלטור — בכל הפרויקט', url: `${LIST}bucket=plumbing`, where: 'רשימת הליקויים: אינסטלטור' },
      { label: 'הליקויים של בניין 2', url: '/projects/P/buildings/b2/defects', where: 'הליקויים של בניין 2' },
    ] });
    expect(ask('הליקויים הפתוחים של בניין 2 דירה 1').options.map((o) => o.url)).toEqual([`${LIST}statusChip=open`, '/projects/P/units/b2-u1/defects']);
    for (const text of ['קחי אותי לליקויים של דירה 5 שקשורים לצבע', 'הליקויים של הצבעי בבניין 7'])   // an apartment that several buildings have; a building that is not there
      expect([text, ask(text)]).toEqual([text, { kind: 'pick', text: LIST_TEXT.place, options: [{ label: 'צבעי — בכל הפרויקט', url: `${LIST}bucket=painting`, where: 'רשימת הליקויים: צבעי' }] }]);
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
    expect(listQuestion('הליקויים הפתוחים של בניין 2 של אלקטרה', { buildings: S.buildings, learned: [] }, 'P')).toBe(null);                    // with a place there is no one list to offer
    expect(listQuestion('סגרי את הליקויים הפתוחים של אלקטרה', { buildings: S.buildings, learned: [] }, 'P')).toBe(null);                       // an action is never a list
  });
  test('… and what the manager answers: "yes" opens the list and teaches nothing, a building is learned, "none of these" teaches nothing', () => {
    const text = 'הליקויים הפתוחים של הצפוני', q = ask(text);
    expect([q.kind, q.said, q.guess.where]).toEqual(['ask', 'הצפוני', 'רשימת הליקויים: פתוחים']);
    expect(teach(text, S, 'P', [], q, { kind: 'guess' })).toEqual({ lesson: null, learned: [], next: { kind: 'go', url: `${LIST}statusChip=open`, where: 'רשימת הליקויים: פתוחים' } });
    const t = teach(text, S, 'P', [], q, { kind: 'building', id: 'b2' });
    expect(t.lesson).toMatchObject({ phrase: 'הצפוני', kind: 'building', id: 'b2' });
    expect(t.next).toEqual({ kind: 'pick', text: LIST_TEXT.place, options: [
      { label: 'פתוחים — בכל הפרויקט', url: `${LIST}statusChip=open`, where: 'רשימת הליקויים: פתוחים' },
      { label: 'הליקויים של בניין 2', url: '/projects/P/buildings/b2/defects', where: 'הליקויים של בניין 2' },
    ] });
    expect(ask(text, t.learned)).toEqual(t.next);   // and from then on: the same choice at once, with no question
    expect(teach(text, S, 'P', [], q, { kind: 'none' })).toEqual({ lesson: null, learned: [], next: { kind: 'say', head: 'את "הצפוני" אני עוד לא מכירה.', text: TEXT.none } });
  });
  test('every address she builds is that page of this project, with those four fields only', () => {
    const texts = ['הליקויים של החשמלאי', 'ליקויים פתוחים באיחור של אינסטלציה', 'הליקויים הסגורים של הצבעי עם המילה סדק', 'ליקויי טיח', 'הליקויים עם המילה O\'Brien', 'ליקויים שכתוב בהם 220V'];
    for (const text of texts) {
      const a = ask(text); const f = filter(a);
      expect(a.url).toMatch(/^\/projects\/P\/tasks\?[A-Za-z0-9_=&%.*+'-]+$/);
      expect(Object.keys(f).every((k) => ['statusChip', 'bucket', 'overdue', 'q'].includes(k))).toBe(true);
      if (f.statusChip) expect(STATUS_KEYS).toContain(f.statusChip);
      if (f.bucket) expect(Object.keys(BUCKET_LABELS)).toContain(f.bucket);
      if (f.overdue) expect(f.overdue).toBe('true');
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
    for (const text of ['כמה ליקויים פתוחים יש אצל החשמלאי', 'כמה ליקויים באיחור?', 'סגור את הליקויים של החשמלאי', 'תסגרי את הליקויים של החשמלאי', 'סגרי את הליקויים הפתוחים של אלקטרה', 'תאשרי את ליקוי 12', 'מה הליקויים?',
      'מי אחראי על הליקויים הפתוחים', 'מהדירות שבמצב חמור תוכלי לסנן לי איזה מהם קשורים לחברת החשמל']) expect([text, ask(text)]).toEqual([text, { kind: 'say', text: TEXT.cannot }]);
    expect(ask('הליקויים הראשי')).toMatchObject({ kind: 'ask', said: 'הראשי' });
    expect(ask('תראי לי את כל הדירות שחסר לי בהם קרמיקה').kind).toBe('ask');
  });
  test('"all the defects", "of the project": words that mean nothing more are not asked about', () => {
    for (const text of ['תראי לי את כל הליקויים', 'כל הליקויים', 'כלל הליקויים', 'כל הליקויים של הפרויקט', 'קחי אותי לליקויים בפרויקט']) expect([text, ask(text)]).toEqual([text, { kind: 'go', url: '/projects/P/control?workMode=defects', where: 'הליקויים של הפרויקט' }]);
    expect(ask('תראי לי את כל הליקויים של בניין 2').url).toBe('/projects/P/buildings/b2/defects');
    expect(ask('כל התוכניות של הפרויקט').url).toBe('/projects/P/plans');
    expect(ask('בניין 2 דירה 1 כל הקיר רטוב').kind).toBe('later');   // in the text of a defect "כל" is a word like any other
  });
  test('a filter word with no "defects", and a trade next to another page, are not lists', () => {
    for (const text of ['חשמל', 'פתוחים', 'באיחור', 'האינסטלטור']) expect([text, ask(text).kind]).toEqual([text, 'ask']);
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
