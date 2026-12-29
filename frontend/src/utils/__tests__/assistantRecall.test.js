// Viola's memory, step 3: which sentences ask her about one thing and which tell her to forget, which lines of her notebook touch a thing,
// and what she answers — a line is only ever SHOWN for deleting; and every sentence near these is answered as it always was.
import { aboutOf, toForget, linesAbout, aboutAnswer, forgetAnswer, forgottenAnswer, keptLine, RECALL } from '../assistantRecall';
import { keptAnswer, tidyMemory } from '../assistantMemory';
import { answer } from '../assistantGo';

const mk = (id, name) => ({ id, name, floors: [{ id: `${id}-f1`, name: 'קומה 1', units: [1, 2, 3].map((k) => ({ id: `${id}-u${k}`, unit_no: String(k) })) }] });
const S = { buildings: [mk('b1', 'בניין 1'), mk('b2', 'בניין 2')] };
const ask = (text, learned) => answer(text, S, 'P', learned || [], null);
const line = (n, text) => ({ id: `mem-0000-000${n}`, text });
const PLASTER = line(5, 'אנחנו מתחילים טיח בשבוע הבא'), MINE = line(4, 'אני מנהל העבודה של בניין 2'), LATE = line(3, 'הקבלן של האלומיניום מאחר תמיד'),
  PARKING = line(2, 'אין חניה באתר'), DONE = line(1, 'בבניין 3 הטיח נגמר');
const ROWS = [PLASTER, MINE, LATE, PARKING, DONE];   // newest first, as the server gives them

describe('her memory, step 3 — asked about one thing, and told to forget', () => {
  test('the sentences that ask about one thing, and the thing in the user\'s words', () => {
    for (const [said, about] of [['מה את זוכרת על הטיח?', 'הטיח'], ['ויולה, מה את זוכרת לגבי בניין 2', 'בניין 2'], ['מה רשמת לך על הקבלן של האלומיניום', 'הקבלן של האלומיניום'],
      ['מה אמרתי לך בקשר לחניה?', 'חניה'], ['מה את זוכרת בנוגע למסירה הראשונה', 'מסירה הראשונה'], ['מה אתה זוכר על הטיח', 'הטיח'], ['מה זוכרת בעניין הריצוף', 'הריצוף'],
      ['מה סיפרתי על המנוף, תודה', 'המנוף'], ['מה כתבת בפנקס שלך בנושא הבטיחות', 'הבטיחות']]) expect([said, ask(said)]).toEqual([said, { kind: 'recall', about }]);
  });
  test('the whole notebook, her help and every other sentence stay what they were', () => {
    for (const said of ['מה את זוכרת?', 'מה את זוכרת עליי', 'מה את זוכרת על הפרויקט', 'מה רשמת לעצמך']) expect([said, ask(said)]).toEqual([said, { kind: 'recall' }]);
    expect(ask('מה את יודעת על בטיחות').kind).toBe('help');
    for (const said of ['מה את זוכרת על זה', 'מה את זוכרת עליו', 'מה זוכרים על הטיח', 'מי זוכר על הטיח', 'מה רשמת על החשמלאי', 'מה כתבת על בניין 2', 'מה את זוכרת מהליקויים של בניין 2', 'קחי אותי לדף הבטיחות', 'ליקויים פתוחים בבניין 1', '']) expect([said, aboutOf(said)]).toEqual([said, null]);
    expect(aboutOf(`מה את זוכרת על ${'ט'.repeat(80)}`)).toBe('ט'.repeat(60));   // the thing is said back in her answer: a very long one is cut
    // a word this site taught her is hers to follow
    expect(aboutOf('מה את זוכרת על הטיח', [{ phrase: 'הטיח', kind: 'page', key: 'qc' }])).toBeNull();
    expect(toForget('תשכחי את הטיח', [{ phrase: 'הטיח', kind: 'page', key: 'qc' }])).toBeNull();
    expect(['recall', 'forget'].includes(ask('מה את זוכרת על הטיח', [{ phrase: 'הטיח', kind: 'page', key: 'qc' }]).kind)).toBe(false);
    expect(['recall', 'forget'].includes(ask('תשכחי את הטיח', [{ phrase: 'הטיח', kind: 'page', key: 'qc' }]).kind)).toBe(false);
  });
  test('the sentences that tell her to forget: the line she has just written, or a line by its words', () => {
    for (const said of ['תשכחי', 'תשכחי את זה', 'ויולה, תשכחי מזה בבקשה', 'שכחי את זה', 'תשכח את זה', 'אל תזכרי את זה יותר', 'אל תזכרי יותר', 'תשכחי את השורה האחרונה',
      'תשכחי את מה שרשמת עכשיו', 'תמחקי מהפנקס', 'תמחקי לך מהזיכרון שלך את זה', 'תשכחי את של על']) expect([said, ask(said)]).toEqual([said, { kind: 'forget', lost: { that: true } }]);
    for (const [said, about] of [['תשכחי שאנחנו מתחילים טיח בשבוע הבא', 'שאנחנו מתחילים טיח בשבוע הבא'], ['תשכחי את מה שאמרתי על הטיח', 'הטיח'],
      ['תשכחי מה שסיפרתי לך בקשר לחניה', 'חניה'], ['תמחקי מהפנקס את השורה על החניה', 'את השורה על החניה'], ['אל תזכרי שאני מנהל העבודה של בניין 2', 'שאני מנהל העבודה של בניין 2'],
      ['תשכחי את הקבלן של האלומיניום', 'את הקבלן של האלומיניום']]) expect([said, ask(said)]).toEqual([said, { kind: 'forget', lost: { about } }]);
  });
  test('what is not hers to forget is answered as before', () => {
    for (const said of ['תמחקי את הליקוי בדירה 3', 'מחק את הליקוי', 'שכחו לסגור את הברז בדירה 3', 'שכח את המפתח במחסן', 'תזכרי שאין חניה באתר', 'מה את זוכרת?', 'תשכחית', '']) expect([said, toForget(said)]).toEqual([said, null]);
    expect(ask('תזכרי שאין חניה באתר')).toEqual({ kind: 'remember', note: { text: 'אין חניה באתר' } });
    expect(ask('תמחקי את הליקוי בדירה 3').kind).not.toBe('forget');
  });
  test('the lines that touch a thing: by their words, whatever letters open a word and however it ends', () => {
    for (const [about, rows] of [['הטיח', [PLASTER, DONE]], ['טיח', [PLASTER, DONE]], ['בטיח', [PLASTER, DONE]], ['בניין 2', [MINE]], ['בניין', [MINE, DONE]], ['הבניינים', [MINE, DONE]],
      ['הקבלנים', [LATE]], ['קבלן האלומיניום', [LATE]], ['החניות', [PARKING]], ['חניה', [PARKING]], ['שאנחנו מתחילים טיח בשבוע הבא', [PLASTER]], ['את השורה על החניה', [PARKING]],
      ['מנהל העבודה', [MINE]], ['מהחניה', [PARKING]], ['ריצוף', []], ['של את על', []], ['', []], ['2', [MINE]], ['3', [DONE]], ['12', []]]) expect([about, linesAbout(ROWS, about)]).toEqual([about, rows]);
    // a short word: one opening letter is taken off down to two letters ("הגג" is "גג"), two opening letters only down to three
    const roof = [line(1, 'הגג בבניין 1 דולף'), line(2, 'איטום גג הושלם'), line(3, 'בשלב הבא מתחילים ריצוף')];
    expect(linesAbout(roof, 'גג')).toEqual([roof[0], roof[1]]);
    expect(linesAbout(roof, 'הגג')).toEqual([roof[0], roof[1]]);
    expect(linesAbout(roof, 'לב')).toEqual([]);   // "בשלב" is not "לב"
    for (const rows of [null, undefined, 'x', {}]) expect(linesAbout(rows, 'טיח')).toEqual([]);
    // a line with more of the words comes instead of a line with fewer — never next to it
    expect(linesAbout([line(1, 'בניין 3 מתעכב'), line(2, 'בניין 2 מוכן למסירה')], 'בניין 2')).toEqual([line(2, 'בניין 2 מוכן למסירה')]);
    expect(linesAbout([line(1, 'הממ"ד בדירה 4 רטוב')], 'ממ״ד')).toEqual([line(1, 'הממ"ד בדירה 4 רטוב')]);
    expect(linesAbout([line(1, 'הממ"ד בדירה 4 רטוב')], 'ממד')).toEqual([line(1, 'הממ"ד בדירה 4 רטוב')]);   // the marks inside a short form are not a break between words
  });
  test('her answer about one thing: its lines, that she wrote nothing about it, an empty notebook, a notebook that was not read', () => {
    expect(aboutAnswer(ROWS, 'הטיח')).toEqual({ kind: 'memory', head: 'על "הטיח" אני זוכרת 2 דברים', text: 'כדי למחוק שורה, לחץ על הפח שלידה.', rows: [PLASTER, DONE] });
    expect(aboutAnswer(ROWS, 'בניין 2')).toEqual({ kind: 'memory', head: 'על "בניין 2" אני זוכרת דבר אחד', text: 'כדי למחוק שורה, לחץ על הפח שלידה.', rows: [MINE] });
    expect(aboutAnswer(ROWS, 'ריצוף')).toEqual({ kind: 'say', head: 'על "ריצוף" לא רשמתי כלום.', text: 'כדי לראות את כל הפנקס, שאל "מה את זוכרת?".' });
    expect(aboutAnswer([], 'הטיח')).toEqual({ kind: 'say', head: 'הפנקס שלי ריק.', text: 'אמור לי "תזכרי ש…", ואני ארשום.' });
    expect(aboutAnswer(null, 'הטיח')).toEqual({ kind: 'say', head: 'לא הצלחתי לקרוא את הפנקס עכשיו.', text: 'בדוק את החיבור ונסה שוב.' });
  });
  test('her answer to "תשכחי …": the line with its question open, several lines to choose from, or nothing found — never a deletion', () => {
    const one = { kind: 'memory', head: 'זה מה שמצאתי בפנקס שלי.', text: 'כדי שאשכח, לחץ "מחק".', rows: [PARKING], ask: PARKING.id };
    expect(forgetAnswer(ROWS, { about: 'את השורה על החניה' }, null)).toEqual(one);
    expect(forgetAnswer(ROWS, { about: 'הטיח' }, null)).toEqual({ kind: 'memory', head: 'מצאתי 2 שורות.', text: 'לחץ על הפח ליד השורה שאשכח.', rows: [PLASTER, DONE] });
    expect(forgetAnswer(ROWS, { about: 'ריצוף' }, PLASTER.id)).toEqual({ kind: 'say', head: 'לא מצאתי בפנקס שורה כזאת.', text: 'כדי לראות את כל הפנקס, שאל "מה את זוכרת?".' });
    // "תשכחי את זה": the line she has just written — and when there is none (or it is gone), she asks which
    expect(forgetAnswer(ROWS, { that: true }, PLASTER.id)).toEqual({ kind: 'memory', head: 'זה מה שמצאתי בפנקס שלי.', text: 'כדי שאשכח, לחץ "מחק".', rows: [PLASTER], ask: PLASTER.id });
    for (const just of [null, undefined, '', 'mem-0000-0099']) expect(forgetAnswer(ROWS, { that: true }, just)).toEqual({ kind: 'memory', head: 'מה לשכוח?', text: 'לחץ על הפח ליד השורה שאשכח.', rows: ROWS });
    expect(forgetAnswer([], { that: true }, PLASTER.id)).toEqual({ kind: 'say', head: 'הפנקס שלי ריק.', text: 'אמור לי "תזכרי ש…", ואני ארשום.' });
    expect(forgetAnswer(null, { about: 'הטיח' }, null).head).toBe('לא הצלחתי לקרוא את הפנקס עכשיו.');
    expect(RECALL.press).toContain('מחק');
  });
  test('after a line was deleted she says so, and which line she has just written is known from her own answer', () => {
    expect(forgottenAnswer([MINE, LATE])).toEqual({ kind: 'memory', head: 'שכחתי.', text: 'זה מה שנשאר בפנקס שלי.', rows: [MINE, LATE] });
    expect(forgottenAnswer([])).toEqual({ kind: 'say', head: 'שכחתי.', text: 'הפנקס שלי ריק עכשיו.' });
    const server = (status) => ({ status, lines: ROWS.map((r) => ({ ...r, at: '2026-12-29T06:00:00+00:00', project_id: 'P' })) });
    const note = { text: MINE.text };
    expect(keptLine(keptAnswer(note, server('kept')), note)).toBe(MINE.id);
    expect(keptLine(keptAnswer(note, server('same')), note)).toBe(MINE.id);
    for (const [a, n] of [[keptAnswer(note, server('full')), note], [keptAnswer(note, null), note], [keptAnswer({ refused: 'secret' }, null), { refused: 'secret' }],
      [keptAnswer({ text: 'שורה שאינה בפנקס' }, server('kept')), { text: 'שורה שאינה בפנקס' }], [null, note], [keptAnswer(note, server('kept')), null]]) expect(keptLine(a, n)).toBeNull();
    expect(tidyMemory(server('kept'))).toEqual(ROWS.map((r) => ({ ...r, at: Date.UTC(2026, 11, 29, 6) })));
  });
});
