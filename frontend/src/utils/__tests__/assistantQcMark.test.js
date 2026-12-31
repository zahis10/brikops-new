// "תקין" / "לא תקין" through Viola, in execution control (utils/assistantQcMark.js): what a sentence says, what would be written, and her answer.
import { markOf, markRequest, stageOf, planOf, markAnswer, withoutMark, doneNote, MARK_TEXT, LABEL, MAX_NOTE } from '../assistantQcMark';
import { qcAnswer, tidyStages } from '../assistantQc';

const units = (b, from) => Array.from({ length: 6 }, (_, i) => ({ id: `${b}-u${from + i}`, unit_no: String(from + i) }));
const building = (name) => ({ id: `b${name}`, name, floors: [{ id: `b${name}-f5`, name: 'קומה 5', floor_number: 5, units: units(`b${name}`, 37) }, { id: `b${name}-f6`, name: 'קומה 6', floor_number: 6, units: units(`b${name}`, 43) }] });
const S = { buildings: [building('10'), building('11')], companies: [] };
const STAGES = tidyStages({ stages: [['stage_waterproof', 'הצפה/אטימות', 'floor'], ['stage_tiling', 'ריצוף וחיפוי', 'unit'], ['stage_kitchens', 'מטבחים', 'unit']].map(([stage_id, title, scope], i) => ({ stage_id, title, scope, order: i + 1 })) });
const item = (id, more) => ({ id, title: `סעיף ${id}`, status: 'pending', note: '', photos: [], required_photo: false, required_note: false, ...more });
const run = (items, more) => ({ run: { id: 'run-1', stage_statuses: {}, ...more }, stages: [{ id: 'stage_kitchens', items }, { id: 'stage_tiling', items: [item('t1')] }] });
const KITCHEN = { kind: 'go', url: '/projects/P/qc/open?stage=stage_kitchens&unit=b11-u44', where: '"מטבחים" בבקרת הביצוע של דירה 44, בניין 11' };
const req = (text) => markRequest(text, S, []);
const end = (text) => { const r = req(text); return r ? qcAnswer(r, STAGES, 'P') : null; };

describe('the mark a sentence says', () => {
  test.each([
    ['בקרת ביצוע מטבחים דירה 44 בניין 11 תקין', 'pass', 'בקרת ביצוע מטבחים דירה 44 בניין 11', ''],
    ['סמני כתקין את המטבחים בדירה 44', 'pass', 'סמני', 'את המטבחים בדירה 44'],
    ['המטבח בדירה 44 תקינה.', 'pass', 'המטבח בדירה 44', '.'],
    ['מטבחים דירה 44 לא תקין, חסר משטח', 'fail', 'מטבחים דירה 44', ', חסר משטח'],
    ['סמני לא תקין את המטבח בדירה 44', 'fail', 'סמני', 'את המטבח בדירה 44'],
    ['הכול תקינים', 'pass', 'הכול', ''],
  ])('%s', (text, status, before, after) => { expect(markOf(text)).toEqual({ status, before, after }); });
  test.each(['בקרת ביצוע מטבחים דירה 44 בניין 11', 'תקינות המערכת', 'התקין את המטבח', 'לא תקינות', '', null])('no mark: %s', (text) => { expect(markOf(text)).toBe(null); });
});

describe('a mark in execution control', () => {
  test('said with "בקרת ביצוע", or ordered with "סמני": the request of the stage, and the mark', () => {
    for (const text of ['בקרת ביצוע מטבחים בניין 11 דירה 44 תקין', 'סמני תקין את המטבחים בבניין 11 דירה 44', 'תסמני את המטבחים של דירה 44 בבניין 11 כתקין', 'מטבחים בבקרת ביצוע של בניין 11 דירה 44 תקין']) {
      const r = req(text);
      expect(r && r.mark).toEqual({ status: 'pass', note: '' });
      expect(r.sentence).toBe(text);
      expect(qcAnswer(r, STAGES, 'P')).toEqual(KITCHEN);
    }
  });
  test('"לא תקין" carries its reason, wherever the place was said', () => {
    expect(req('בקרת ביצוע מטבחים בניין 11 דירה 44 לא תקין, חסר משטח עבודה').mark).toEqual({ status: 'fail', note: 'חסר משטח עבודה' });
    expect(req('בקרת ביצוע מטבחים בניין 11 דירה 44 לא תקין כי חסר משטח').mark).toEqual({ status: 'fail', note: 'חסר משטח' });
    expect(req('בקרת ביצוע מטבחים בניין 11 דירה 44 לא תקין חסר משטח').mark).toEqual({ status: 'fail', note: 'חסר משטח' });
    const r = req('סמני לא תקין את המטבחים בבניין 11 דירה 44: חסר משטח');
    expect(r.mark).toEqual({ status: 'fail', note: 'חסר משטח' });
    expect(qcAnswer(r, STAGES, 'P')).toEqual(KITCHEN);
    expect(req('סמני לא תקין את המטבחים בבניין 11 דירה 44').mark).toEqual({ status: 'fail', note: '' });
    expect(req(`בקרת ביצוע מטבחים בניין 11 דירה 44 לא תקין, ${'א'.repeat(400)}`).mark.note).toHaveLength(MAX_NOTE);
  });
  test('without "בקרת ביצוע" and without an order it is not hers: it may be a defect, and a free wording is left to the model', () => {
    for (const text of ['מטבחים בדירה 44 בבניין 11 תקין', 'הברז בדירה 44 בבניין 11 לא תקין', 'המטבח לא תקין', 'סמני תקין', 'סמני תקין ליקוי במטבחים בניין 11 דירה 44']) expect(req(text)).toBe(null);
    expect(markRequest('בקרת ביצוע מטבחים בניין 11 דירה 44 תקין', null, [])).toBe(null);          // the structure of the project is not loaded
    expect(req('בקרת ביצוע מטבחים בניין 77 דירה 44 תקין')).toBe(null);                              // a building the project does not have
  });
  test('the address of one stage of one place, and nothing else', () => {
    expect(stageOf(KITCHEN)).toEqual({ stage: 'stage_kitchens', unit: 'b11-u44' });
    expect(stageOf({ kind: 'go', url: '/projects/P/qc/open?stage=stage_waterproof&floor=b11-f6' })).toEqual({ stage: 'stage_waterproof', floor: 'b11-f6' });
    for (const other of [null, { kind: 'pick', url: KITCHEN.url }, { kind: 'go', url: '/projects/P/floors/b11-f6' }, { kind: 'go', url: '/projects/P/buildings/b11/floors/b11-f6/qc/units?stage_id=stage_kitchens' }, { kind: 'go' }]) expect(stageOf(other)).toBe(null);
  });
});

describe('what would be written', () => {
  const PASS = { status: 'pass', note: '' }, FAIL = { status: 'fail', note: 'חסר משטח' };
  test('only what is not marked yet, and not what needs a photo or a note', () => {
    const data = run([item('a'), item('b', { status: 'pass' }), item('c', { required_photo: true }), item('d', { required_photo: true, photos: [{ id: 'p' }] }), item('e', { required_note: true }), item('f', { required_note: true, note: 'נבדק' }), item('g', { status: 'fail', note: 'x' })]);
    expect(planOf(PASS, data, 'stage_kitchens')).toEqual({ runId: 'run-1', will: [{ id: 'a', title: 'סעיף a' }, { id: 'd', title: 'סעיף d' }, { id: 'f', title: 'סעיף f' }], wont: [{ id: 'c', title: 'סעיף c' }, { id: 'e', title: 'סעיף e' }] });
  });
  test('"לא תקין": one open item, and a reason', () => {
    expect(planOf(FAIL, run([item('a')]), 'stage_kitchens')).toEqual({ runId: 'run-1', will: [{ id: 'a', title: 'סעיף a' }], wont: [] });
    expect(planOf(FAIL, run([item('a', { required_note: true })]), 'stage_kitchens').will).toHaveLength(1);       // the reason is the note
    expect(planOf(FAIL, run([item('a'), item('b')]), 'stage_kitchens')).toEqual({ error: 'many', count: 2 });
    expect(planOf(FAIL, run([item('a'), item('b', { status: 'pass' })]), 'stage_kitchens').will).toEqual([{ id: 'a', title: 'סעיף a' }]);
    expect(planOf({ status: 'fail', note: '' }, run([item('a')]), 'stage_kitchens')).toEqual({ error: 'reason' });
    expect(planOf(FAIL, run([item('a', { required_photo: true })]), 'stage_kitchens')).toEqual({ error: 'photo', wont: [{ id: 'a', title: 'סעיף a' }] });
  });
  test('when nothing can be written she says why', () => {
    expect(planOf(PASS, run([item('a', { status: 'pass' })]), 'stage_kitchens')).toEqual({ error: 'done' });
    for (const state of ['pending_review', 'approved']) expect(planOf(PASS, run([item('a')], { stage_statuses: { stage_kitchens: state } }), 'stage_kitchens')).toEqual({ error: 'locked' });
    expect(planOf(PASS, run([item('a')], { stage_statuses: { stage_tiling: 'approved', stage_kitchens: 'draft' } }), 'stage_kitchens').will).toHaveLength(1);
    for (const data of [null, {}, { run: { id: 'r' } }, { run: {}, stages: [] }, run([]), { run: { id: 'r' }, stages: [{ id: 'stage_kitchens' }] }, run([{ title: 'x' }, null])]) expect(planOf(PASS, data, 'stage_kitchens')).toEqual({ error: 'missing' });
    expect(planOf(PASS, run([item('a')]), 'stage_other')).toEqual({ error: 'missing' });
  });
});

describe('her answer', () => {
  test('the card that waits for the approval', () => {
    const text = 'בקרת ביצוע מטבחים בניין 11 דירה 44 תקין';
    expect(markAnswer(req(text), KITCHEN, stageOf(KITCHEN), run([item('a'), item('c', { required_photo: true })]))).toEqual({
      kind: 'mark', said: text, head: 'זה מה שהבנתי', text: 'לסמן "תקין": "מטבחים" בבקרת הביצוע של דירה 44, בניין 11.', status: 'pass', note: '', runId: 'run-1',
      will: [{ id: 'a', title: 'סעיף a' }], wont: [{ id: 'c', title: 'סעיף c' }], url: KITCHEN.url, where: KITCHEN.where, why: '',
    });
    const fail = markAnswer(req('בקרת ביצוע מטבחים בניין 11 דירה 44 לא תקין, חסר משטח'), KITCHEN, stageOf(KITCHEN), run([item('a')]));
    expect([fail.kind, fail.status, fail.note, fail.text]).toEqual(['mark', 'fail', 'חסר משטח', 'לסמן "לא תקין": "מטבחים" בבקרת הביצוע של דירה 44, בניין 11.']);
  });
  test('a stage by floor that was said with an apartment: the card says so', () => {
    const e = end('בקרת ביצוע הצפה בניין 11 דירה 44 תקין');
    expect(stageOf(e)).toEqual({ stage: 'stage_waterproof', floor: 'b11-f6' });
    const a = markAnswer(req('בקרת ביצוע הצפה בניין 11 דירה 44 תקין'), e, stageOf(e), { run: { id: 'run-f' }, stages: [{ id: 'stage_waterproof', items: [item('w')] }] });
    expect([a.kind, a.why, a.where]).toEqual(['mark', 'השלב הזה נבדק פעם אחת לכל הקומה, לא לכל דירה', '"הצפה/אטימות" בבקרת הביצוע של קומה 6, בניין 11']);
  });
  test.each([['done', MARK_TEXT.done], ['locked', MARK_TEXT.locked], ['missing', MARK_TEXT.missing]])('nothing to write (%s): one sentence, and the way to the screen', (why, said) => {
    const data = why === 'done' ? run([item('a', { status: 'pass' })]) : why === 'locked' ? run([item('a')], { stage_statuses: { stage_kitchens: 'approved' } }) : null;
    expect(markAnswer(req('בקרת ביצוע מטבחים בניין 11 דירה 44 תקין'), KITCHEN, stageOf(KITCHEN), data)).toEqual({ kind: 'pick', text: said, options: [{ label: 'לפתוח את המסך של השלב', url: KITCHEN.url, where: KITCHEN.where, note: undefined }] });
  });
  test('"לא תקין" with several open items, or with no reason', () => {
    const r = req('סמני לא תקין את המטבחים בבניין 11 דירה 44');
    expect(markAnswer(r, KITCHEN, stageOf(KITCHEN), run([item('a')])).text).toBe(MARK_TEXT.reason);
    expect(markAnswer(req('בקרת ביצוע מטבחים בניין 11 דירה 44 לא תקין, סדוק'), KITCHEN, stageOf(KITCHEN), run([item('a'), item('b'), item('c')])).text).toBe('בשלב הזה נשארו 3 סעיפים פתוחים. "לא תקין" מסמנים במסך של השלב, סעיף אחד בכל פעם.');
  });
  test('when the stage or the place is not clear her question stays, and the mark waits', () => {
    const ask = end('בקרת ביצוע דירה 44 בניין 11 תקין');           // no stage was said
    expect(ask.kind).toBe('pick');
    expect(stageOf(ask)).toBe(null);
    expect(withoutMark(ask).text).toBe(`${ask.text} ${MARK_TEXT.later}`);
    expect(withoutMark(ask).options).toBe(ask.options);
    expect(withoutMark({ kind: 'go', url: '/projects/P/floors/b11-f6', where: 'x' }).note).toBe(MARK_TEXT.notHere);
    expect(withoutMark({ kind: 'go', url: '/u', where: 'x', note: 'הערה' }).note).toBe(`הערה. ${MARK_TEXT.notHere}`);
    expect(withoutMark(null)).toBe(null);
  });
  test('what she says after the marks were written', () => {
    expect(doneNote(1, 'pass', 0)).toBe('סימנתי סעיף אחד כ"תקין"');
    expect(doneNote(4, 'pass', 0)).toBe('סימנתי 4 סעיפים כ"תקין"');
    expect(doneNote(1, 'fail', 0)).toBe('סימנתי סעיף אחד כ"לא תקין"');
    expect(doneNote(3, 'pass', 1)).toBe('סימנתי 3 סעיפים כ"תקין". סעיף אחד לא נשמר: סמן אותם במסך');
    expect(doneNote(3, 'pass', 2)).toBe('סימנתי 3 סעיפים כ"תקין". 2 סעיפים לא נשמרו: סמן אותם במסך');
    expect(LABEL).toEqual({ pass: 'תקין', fail: 'לא תקין' });
  });
});
