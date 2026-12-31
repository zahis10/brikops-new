import { qcRequest, qcAnswer, stagesFor, tidyStages, stem, TEXT, MAX_OPTIONS } from '../assistantQc';
import { stageMiss, forUser } from '../assistantMiss';

// A site like the one the request came from: two buildings whose names are numbers, the apartments 43-48 on floor 6 of both, and the project's own
// template — seven stages by floor, two by apartment.
const units = (b, from) => Array.from({ length: 6 }, (_, i) => ({ id: `${b}-u${from + i}`, unit_no: String(from + i) }));
const building = (name) => ({ id: `b${name}`, name, floors: [{ id: `b${name}-f5`, name: 'קומה 5', floor_number: 5, units: units(`b${name}`, 37) }, { id: `b${name}-f6`, name: 'קומה 6', floor_number: 6, units: units(`b${name}`, 43) }] });
const S = { buildings: [building('10'), building('11')], companies: [] };
const ONE = { buildings: [building('11')], companies: [] };
const SUMMARY = { stages: [['stage_ceiling_prep', 'הכנה ליציקת תקרה', 'floor'], ['stage_blocks_row1', 'בלוקים — שורה ראשונה', 'floor'], ['stage_electrical', 'הכנות חשמל בקומה', 'floor'],
  ['stage_frames', 'התקנת משקופים', 'floor'], ['stage_plumbing', 'ביטון צנרת אינסטלציה', 'floor'], ['stage_frames_fill', 'ביטון משקופים', 'floor'], ['stage_waterproof', 'הצפה/אטימות', 'floor'],
  ['stage_tiling', 'ריצוף וחיפוי', 'unit'], ['stage_kitchens', 'מטבחים', 'unit']].map(([stage_id, title, scope], i) => ({ stage_id, title, scope, order: i + 1, total: 12, completed: 3 })) };
const STAGES = tidyStages(SUMMARY);
const ask = (text, structure = S, stages = STAGES) => { const rq = qcRequest(text, structure, []); return rq ? qcAnswer(rq, stages, 'P') : null; };
const KITCHEN_44 = { kind: 'go', url: '/projects/P/qc/open?stage=stage_kitchens&unit=b11-u44', where: '"מטבחים" בבקרת הביצוע של דירה 44, בניין 11' };

describe('execution control: the stage that was said, of an apartment or of a floor', () => {
  test('the sentence of the field: a stage that is checked in every apartment opens for that apartment', () => {
    expect(ask('תעבירי אותי למטבחים בבקרת ביצוע של בניין 11 דירה 44')).toEqual(KITCHEN_44);
    expect(ask('בקרת ביצוע מטבחים בניין 11 דירה 44')).toEqual(KITCHEN_44);                     // without a verb: not a new defect
    expect(ask('קחי אותי לבקרת הביצוע של דירה 44 בבניין 11 שלב מטבחים')).toEqual(KITCHEN_44);
    expect(ask('בקרת ביצוע מטבח דירה 44 בניין 11')).toEqual(KITCHEN_44);                       // "מטבח" and "מטבחים" are one word
  });

  test('a stage that is checked once for a floor opens for the floor — said with a floor, or with an apartment of it', () => {
    const flood = { kind: 'go', url: '/projects/P/qc/open?stage=stage_waterproof&floor=b11-f6', where: '"הצפה/אטימות" בבקרת הביצוע של קומה 6, בניין 11' };
    expect(ask('בקרת ביצוע הצפה בניין 11 קומה 6')).toEqual(flood);
    expect(ask('בקרת ביצוע הצפה בניין 11 קומה שש')).toEqual(flood);
    expect(ask('בקרת ביצוע הצפה בדירה 44 בבניין 11')).toEqual({ ...flood, note: TEXT.byFloor });
    expect(ask('בקרת ביצוע ביטון צנרת אינסטלציה בקומה 5 בבניין 10').url).toBe('/projects/P/qc/open?stage=stage_plumbing&floor=b10-f5');
  });

  test('a stage by apartment that is said with a floor alone: the apartments of that floor, to choose from', () => {
    expect(ask('בקרת ביצוע מטבחים בקומה 6 בבניין 11')).toEqual({ kind: 'go', url: '/projects/P/buildings/b11/floors/b11-f6/qc/units?stage_id=stage_kitchens', where: '"מטבחים" בבקרת הביצוע של קומה 6, בניין 11', note: TEXT.byUnit });
  });

  test('the place does not say enough for the stage: she asks, and opens nothing', () => {
    expect(ask('בקרת ביצוע מטבחים בבניין 11')).toEqual({ kind: 'say', text: '"מטבחים" נבדק בכל דירה בנפרד. באיזו דירה בבניין 11?' });
    expect(ask('בקרת ביצוע הצפה בבניין 11')).toEqual({ kind: 'say', text: '"הצפה/אטימות" נבדק פעם אחת לכל קומה. באיזו קומה בבניין 11?' });
    expect(ask('בקרת ביצוע מטבחים').kind).toBe('say');
    expect(ask('בקרת ביצוע הצפה בקומה 6')).toEqual({ kind: 'say', text: '"הצפה/אטימות": באיזה בניין? אמור את הבניין יחד עם הקומה.' });   // two buildings, and none was said
    expect(ask('בקרת ביצוע הצפה בקומה 6', ONE).url).toBe('/projects/P/qc/open?stage=stage_waterproof&floor=b11-f6');
  });

  test('only an apartment was said: she asks which of the stages by apartment — and offers the whole floor too', () => {
    const a = ask('בקרת ביצוע של בניין 11 דירה 44');
    expect(a.kind).toBe('pick');
    expect(a.text).toBe('איזה שלב בבקרת הביצוע של דירה 44?');
    expect(a.options.map((o) => [o.label, o.url])).toEqual([['ריצוף וחיפוי', '/projects/P/qc/open?stage=stage_tiling&unit=b11-u44'], ['מטבחים', '/projects/P/qc/open?stage=stage_kitchens&unit=b11-u44'], ['כל קומה 6', '/projects/P/floors/b11-f6']]);
    expect(a.options.every((o) => o.kind === undefined)).toBe(true);   // a button of hers is a place to go, nothing else
  });

  test('a project with one stage by apartment opens it at once; a project with none opens the floor, and says why', () => {
    const one = tidyStages({ stages: SUMMARY.stages.filter((s) => s.stage_id !== 'stage_tiling') });
    expect(ask('בקרת ביצוע של בניין 11 דירה 44', S, one)).toEqual({ ...KITCHEN_44, note: TEXT.onlyOne });
    const none = tidyStages({ stages: SUMMARY.stages.filter((s) => s.scope === 'floor') });
    expect(ask('בקרת ביצוע של בניין 11 דירה 44', S, none)).toEqual({ kind: 'go', url: '/projects/P/floors/b11-f6', where: 'בקרת הביצוע של קומה 6, בניין 11', note: TEXT.allByFloor });
  });

  test('only a floor was said: the page of that floor (until now the floor was not heard at all)', () => {
    expect(ask('בקרת ביצוע של בניין 11 קומה 6')).toEqual({ kind: 'go', url: '/projects/P/floors/b11-f6', where: 'בקרת הביצוע של קומה 6, בניין 11' });
  });

  test('an apartment whose number is in several buildings: she asks in which, and each button already leads to the stage', () => {
    const a = ask('בקרת ביצוע מטבחים דירה 44');
    expect(a).toEqual({ kind: 'pick', text: 'דירה 44 יש בכמה בניינים. באיזה בניין?', options: [
      { label: 'בניין 10', url: '/projects/P/qc/open?stage=stage_kitchens&unit=b10-u44', where: '"מטבחים" בבקרת הביצוע של דירה 44, בניין 10' },
      { label: 'בניין 11', url: '/projects/P/qc/open?stage=stage_kitchens&unit=b11-u44', where: '"מטבחים" בבקרת הביצוע של דירה 44, בניין 11' }] });
    expect(ask('בקרת ביצוע מטבחים דירה 44', ONE)).toEqual(KITCHEN_44);   // a project of one building: it need not be said
    const lettered = { buildings: [{ ...building('11'), name: 'A' }, { ...building('10'), name: 'מגדל הים' }], companies: [] };
    expect(ask('בקרת ביצוע מטבחים דירה 44', lettered).options.map((o) => o.label)).toEqual(['בניין A', 'מגדל הים']);   // a short name is said with the word "בניין"
  });

  test('words that fit several stages: she asks which of them', () => {
    const a = ask('בקרת ביצוע ביטון בקומה 5 בבניין 11');
    expect(a.kind).toBe('pick');
    expect(a.text).toBe('יש כמה שלבים שמתאימים ל"ביטון". איזה מהם?');
    expect(a.options.map((o) => o.label).sort()).toEqual(['ביטון משקופים', 'ביטון צנרת אינסטלציה']);
    expect(a.unknown).toBeUndefined();
  });

  test('a stage the project does not have: she says so, offers the stages of the project — and marks it for the oversight', () => {
    const a = ask('בקרת ביצוע טיח בדירה 44 בבניין 11');
    expect(a.kind).toBe('pick');
    expect(a.unknown).toBe(true);
    expect(a.text).toBe('לא מצאתי בבקרת הביצוע של הפרויקט שלב בשם "טיח". איזה שלב?');
    expect(a.options.slice(0, 2).map((o) => o.label)).toEqual(['ריצוף וחיפוי', 'מטבחים']);   // an apartment was said: its own stages come first
    expect(a.options).toHaveLength(9);
    expect(ask('בקרת ביצוע טיח')).toEqual({ kind: 'say', unknown: true, text: 'לא מצאתי בבקרת הביצוע של הפרויקט שלב בשם "טיח". השלבים בפרויקט: הכנה ליציקת תקרה, בלוקים — שורה ראשונה, הכנות חשמל בקומה, התקנת משקופים, ביטון צנרת אינסטלציה, ביטון משקופים, הצפה/אטימות, ריצוף וחיפוי, מטבחים.' });
  });

  test('the stages could not be read: the floor with a word about it, or a plain sentence — never a guess', () => {
    expect(ask('בקרת ביצוע מטבחים בניין 11 דירה 44', S, null)).toEqual({ kind: 'go', url: '/projects/P/floors/b11-f6', where: 'בקרת הביצוע של קומה 6, בניין 11', note: TEXT.noStages });
    expect(ask('בקרת ביצוע מטבחים בבניין 11', S, null)).toEqual({ kind: 'say', text: TEXT.notRead });
  });

  test('what is not hers here: the page itself, a sentence that does not say execution control, a place that is not in the project', () => {
    for (const text of ['בקרת ביצוע', 'בקרת ביצוע של בניין 11', 'קחי אותי לבקרת הביצוע', 'מטבחים בניין 11 דירה 44', 'ליקוי במטבח בדירה 44 בבניין 11', 'בקרת ביצוע מטבחים בניין 12 דירה 44', 'בקרת ביצוע מטבחים בניין 11 דירה 99', 'תפתחי ליקוי על בקרת ביצוע בדירה 44 בבניין 11', 'ליקויים של בקרת ביצוע בדירה 44 בבניין 11', '']) {
      expect(qcRequest(text, S, [])).toBeNull();
    }
    expect(qcRequest('בקרת ביצוע מטבחים בניין 11 דירה 44', null, [])).toBeNull();          // the places are not known
    expect(qcRequest('בקרת ביצוע מטבחים בניין 11 דירה 44', { buildings: 'x' }, [])).toBeNull();
  });

  test('what the request carries: the place, and only the words that may name a stage', () => {
    const rq = qcRequest('תעבירי אותי בבקשה לשלב המטבחים בבקרת הביצוע של בניין 11, דירה 44', S, []);
    expect(rq.asked).toBe('המטבחים');
    expect(rq.building.id).toBe('b11'); expect(rq.unit.id).toBe('b11-u44'); expect(rq.floor.id).toBe('b11-f6'); expect(rq.among).toBeNull();
    expect(qcAnswer(rq, STAGES, 'P')).toEqual(KITCHEN_44);
  });

  test('a word a person taught her for the page counts as the page', () => {
    const learned = [{ phrase: 'ביקורת', kind: 'page', value: 'qc' }];
    const rq = qcRequest('ביקורת בניין 11 דירה 44', S, learned);
    expect(rq && rq.unit.id).toBe('b11-u44');
    expect(qcRequest('ביקורת בניין 11 דירה 44', S, [])).toBeNull();
  });

  test('the stages as the server gives them: only whole ones, once each, in their order — and a level that is not "unit" is the floor', () => {
    expect(STAGES).toHaveLength(9);
    expect(STAGES[8]).toEqual({ id: 'stage_kitchens', title: 'מטבחים', scope: 'unit' });
    expect(tidyStages({ stages: [{ stage_id: 'b', title: ' ב ', scope: 'unit', order: 2 }, { stage_id: 'a', title: 'א', order: 1 }, { stage_id: 'a', title: 'שוב' }, { stage_id: '', title: 'x' }, { stage_id: 'c' }, null, 'x', { stage_id: 'd', title: 'ד', scope: 'other', order: 3 }] }))
      .toEqual([{ id: 'a', title: 'א', scope: 'floor' }, { id: 'b', title: 'ב', scope: 'unit' }, { id: 'd', title: 'ד', scope: 'floor' }]);
    for (const bad of [null, undefined, 'x', 5, [], {}, { stages: 'x' }]) expect(tidyStages(bad)).toBeNull();
    expect(tidyStages({ stages: [] })).toEqual([]);
  });

  test('a stage is found by its words, with or without an ending and a prefix — and a whole name wins', () => {
    expect(stem('מטבחימ')).toBe(stem('מטבח'));
    expect(stem('הצפות')).toBe(stem('הצפה'));
    expect(stagesFor(['למטבח'], STAGES).map((s) => s.id)).toEqual(['stage_kitchens']);
    expect(stagesFor(['ומשקופימ'], STAGES).map((s) => s.id).sort()).toEqual(['stage_frames', 'stage_frames_fill']);
    expect(stagesFor(['ביטונ', 'משקופימ'], STAGES).map((s) => s.id)).toEqual(['stage_frames_fill']);
    expect(stagesFor(['חשמל'], STAGES).map((s) => s.id)).toEqual(['stage_electrical']);
    expect(stagesFor(['ביטונ', 'צנרת'], STAGES).map((s) => s.id)).toEqual(['stage_plumbing']);   // the stage that holds the most of the words, alone
    const two = [{ id: 'a', title: 'ריצוף', scope: 'unit' }, { id: 'b', title: 'ריצוף וחיפוי', scope: 'unit' }];
    expect(stagesFor(['ריצופ'], two).map((s) => s.id)).toEqual(['a']);                // its whole name was said
    expect(stagesFor(['ריצופ', 'וחיפוי'], two).map((s) => s.id)).toEqual(['b']);
    expect(stagesFor(['טיח'], STAGES)).toEqual([]);
    expect(stagesFor([], STAGES)).toEqual([]); expect(stagesFor(['מטבח'], null)).toEqual([]);
  });

  test('a stage that was said and does not exist is a miss for the oversight — of a regular user only its kind leaves the device', () => {
    const miss = stageMiss('  בקרת ביצוע טיח בדירה 44  ');
    expect(miss).toEqual({ kind: 'cannot', text: 'בקרת ביצוע טיח בדירה 44', did: 'היא לא מצאה שלב כזה בבקרת הביצוע של הפרויקט, ושאלה איזה שלב' });
    expect(forUser(miss, { platform_role: 'user' })).toEqual({ kind: 'cannot' });
    expect(forUser(miss, { platform_role: 'user' }, true)).toEqual(miss);
    expect(stageMiss('')).toBeNull(); expect(stageMiss(null)).toBeNull();
  });

  test('a project with many stages: at most so many buttons', () => {
    const many = tidyStages({ stages: Array.from({ length: 30 }, (_, i) => ({ stage_id: `s${i}`, title: `שלב מספר ${i}`, scope: 'floor', order: i })) });
    expect(ask('בקרת ביצוע טיח בקומה 6 בבניין 11', S, many).options).toHaveLength(MAX_OPTIONS);
  });
});
