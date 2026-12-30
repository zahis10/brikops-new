// Her memory, stage 2 — before she asks which building, she looks in her notebook (assistantOwnPlace.js): the building a line tells presses the
// button of her own question, and nothing else of the answer comes from the model.
import { answer } from '../assistantGo';
import { draftOf, amend } from '../assistantDraft';
import { draftByReading, tidyDefect } from '../assistantDefectReading';
import { byReading, tidyReading } from '../assistantReading';
import { WHICH, OTHER, amongMine, asksBuilding, ownOf, pressedBy, pressedByReading, leanedDraft, withKnown, keepLeaned } from '../assistantOwnPlace';

const mk = (id, name, first) => ({ id, name, floors: [1, 2].map((f) => ({ id: `${id}-f${f}`, name: `קומה ${f}`, units: [0, 1, 2, 3].map((k) => ({ id: `${id}-u${first + (f - 1) * 4 + k}`, unit_no: String(first + (f - 1) * 4 + k) })) })) });
const BUILDINGS = [mk('b1', 'בניין 1', 1), mk('b2', 'בניין 2', 1), mk('b3', 'מגדל הים', 21)];   // apartments 1-8 are in two buildings; 21-28 only in the tower
const S = { buildings: BUILDINGS, companies: [], contractors: [] };
const NAMES = ['בניין 1', 'בניין 2', 'מגדל הים'];
const MINE = 'אני אחראי על בניין 2';
const OWN = { own: [1], by: MINE };
const NOTE = 'לפי מה שרשמתי: "אני אחראי על בניין 2"';
const read = (sentence) => answer(sentence, S, 'P');
const hers = (text) => { const a = read(text); return draftOf(a, 'P', S, text) || a; };   // her own answer to a sentence, as her window shows it
const LIST = 'מה פתוח בדירה 7', PAGE = 'קחי אותי לדירה 7', SURE = 'ליקוי בדירה 7, הברז מטפטף', BARE = 'הברז בדירה 7 מטפטף';
const option = (question, label) => question.options.find((o) => o.label === label);

describe('before she asks which building, she looks in her notebook', () => {
  test('her question is asked in three places — a page, a list and a new defect — and it is known by its words', () => {
    for (const text of [PAGE, LIST, SURE, BARE]) {
      const q = hers(text);
      expect([text, q.kind, WHICH.test(q.text), asksBuilding(q)]).toEqual([text, 'pick', true, true]);
      expect(WHICH.exec(q.text)[1]).toBe('7');
      expect(q.options.map((o) => o.label)).toEqual(['בניין 1', 'בניין 2']);
    }
    expect(hers(SURE).sure).toBe(true);
    expect(hers(BARE).sure).toBe(false);
  });
  test('another answer of hers is not that question', () => {
    for (const text of ['מה פתוח בדירה 21', 'מה פתוח', 'קחי אותי לדירה 99', 'ליקוי בדירה 21, הברז מטפטף', 'שלום']) expect([text, asksBuilding(hers(text))]).toEqual([text, false]);
    const q = hers(LIST);
    for (const x of [null, undefined, 'x', {}, { kind: 'pick' }, { ...q, kind: 'ask' }, { ...q, text: 'באיזה מהם לפתוח?' }, { ...q, text: `${q.text} ` }, { ...q, text: `אולי ${q.text}` }, { ...q, text: 5 }, { ...q, options: [] }, { ...q, options: null }]) expect(asksBuilding(x)).toBe(false);
  });

  test('the building a line of her notebook tells', () => {
    expect(ownOf({ do: 'list', unit: '7', ...OWN }, S)).toEqual({ buildings: [BUILDINGS[1]], used: { text: MINE } });
    expect(ownOf({ do: 'defect', unit: '7', what: ['הברז'], own: [0], by: MINE }, S).buildings).toEqual([BUILDINGS[0]]);
    expect(ownOf({ do: 'page', unit: '7', own: [2, 0], by: MINE }, S).buildings).toEqual([BUILDINGS[2], BUILDINGS[0]]);   // several, in the order they were given
    const good = { do: 'list', unit: '7', ...OWN };
    for (const wrong of [null, undefined, 'x', {}, { ...good, by: undefined }, { ...good, by: 2 }, { ...good, by: '  ' }, { ...good, own: 1 }, { ...good, own: [] }, { ...good, own: [1, 1] }, { ...good, own: [0, 3] }, { ...good, own: [3] },
      { ...good, own: [-1] }, { ...good, own: [1.5] }, { ...good, own: ['1'] }, { ...good, own: ['בניין 2'] }, { ...good, own: null }, { ...good, building: '2' }, { ...good, buildings: [1] }, { ...good, buildings: [0] },
      { ...good, do: 'note' }, { ...good, do: 'brief' }, { ...good, do: 'none' }, { ...good, do: undefined }]) expect([wrong, ownOf(wrong, S)]).toEqual([wrong, null]);
    for (const nothing of [null, undefined, {}, { buildings: null }, { buildings: [] }, { buildings: [BUILDINGS[0]] }]) expect(ownOf(good, nothing)).toBeNull();
    expect(ownOf(good, { buildings: [BUILDINGS[0], { name: 'בניין 2' }] })).toBeNull();          // a building her window cannot tell from another: no id
    expect(ownOf(good, { buildings: [BUILDINGS[0], { id: 'b2' }] })).toBeNull();
  });

  test('a list: the button of that building is pressed — the place is hers, and her message says the line', () => {
    const q = hers(LIST), to = pressedBy(q, { do: 'list', status: 'open', unit: '7', ...OWN }, S, LIST);
    const pressed = option(q, 'בניין 2');
    expect(to).toEqual({ kind: 'go', url: pressed.url, where: pressed.where, note: NOTE, model: LIST, read: true });
    expect(to.url).toContain('b2-u7');
    expect(pressedBy(q, { do: 'list', unit: '7', own: [0], by: 'אני אחראי על בניין 1' }, S, LIST).url).toBe(option(q, 'בניין 1').url);
    // nothing of the reading but the building is used: another status in it changes nothing of the place
    expect(pressedBy(q, { do: 'list', status: 'closed', trade: 'electrical', unit: '7', ...OWN }, S, LIST).url).toBe(pressed.url);
    expect(pressedBy(q, { do: 'page', unit: '7', ...OWN }, S, LIST).url).toBe(pressed.url);
    expect(pressedBy(q, { do: 'defect', unit: '7', what: ['הברז'], ...OWN }, S, LIST)).toBeNull();   // a new defect is not a request to see something: she asks
    expect(pressedBy(q, { do: 'list', unit: '7', ...OWN }, S, LIST, 'כך הבנתי את המשפט').note).toBe(`כך הבנתי את המשפט. ${NOTE}`);
    // a note the button already has stays, before hers
    const noted = { ...q, options: q.options.map((o) => ({ ...o, note: 'חיפשתי לפי המילה' })) };
    expect(pressedBy(noted, { do: 'list', unit: '7', ...OWN }, S, LIST).note).toBe(`חיפשתי לפי המילה. ${NOTE}`);
  });
  test('a page', () => {
    const q = hers(PAGE), to = pressedBy(q, { do: 'page', unit: 'דירה 7', ...OWN }, S, PAGE);   // the reading may say the apartment with its word
    expect(to).toEqual({ kind: 'go', url: option(q, 'בניין 2').url, where: option(q, 'בניין 2').where, note: NOTE, model: PAGE, read: true });
  });
  test('a new defect: the draft of that building, with the line — the draft is the one her own rules made', () => {
    for (const text of [SURE, BARE]) {
      const q = hers(text), d = pressedBy(q, { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'], ...OWN }, S, text);
      const { label, ...pressed } = option(q, 'בניין 2');
      expect(label).toBe('בניין 2');
      expect(d).toEqual({ ...pressed, leaned: { text: MINE } });
      expect([d.kind, d.fields.buildingId, d.fields.unitId, 'label' in d]).toEqual(['draft', 'b2', 'b2-u7', false]);
      expect(d.draft).toEqual(pressed.draft);                                                      // what the form will get knows nothing of the line
      expect(JSON.stringify(d.draft)).not.toContain('אחראי');
      for (const kind of ['list', 'page']) expect(pressedBy(q, { do: kind, unit: '7', ...OWN }, S, text)).toBeNull();   // the model read a request to see something: her draft is not what it meant
    }
  });
  test('the question stays hers to ask when the answer is not exactly one of her buttons', () => {
    const q = hers(LIST), good = { do: 'list', status: 'open', unit: '7', ...OWN };
    expect(pressedBy(q, good, S, LIST)).not.toBeNull();
    for (const reading of [null, { do: 'list', unit: '7' }, { ...good, by: undefined }, { ...good, own: undefined, buildings: [1] }, { ...good, unit: '3' }, { ...good, unit: undefined }, { ...good, unit: 7 },
      { ...good, unit: '77' }, { ...good, own: [2] }, { ...good, building: '2' }]) expect([reading, pressedBy(q, reading, S, LIST)]).toEqual([reading, null]);
    expect(pressedBy(read('מה פתוח בדירה 21'), { ...good, unit: '21', own: [2] }, S, 'מה פתוח בדירה 21')).toBeNull();   // she did not ask: nothing is pressed
    expect(pressedBy({ ...q, options: [option(q, 'בניין 2')] }, good, S, LIST).url).toBe(option(q, 'בניין 2').url);      // her question with one button left: it is still pressed
    // a place is told by the name of its building. Two buildings of one name, the apartment in one of them and the user's is the other: nothing is pressed
    const named = { buildings: [mk('b1', 'בניין 2', 1), mk('b2', 'בניין 2', 21), mk('b3', 'בניין 3', 1)], companies: [], contractors: [] };
    const which = answer(LIST, named, 'P');
    expect([asksBuilding(which), which.options.map((o) => o.label)]).toEqual([true, ['בניין 2', 'בניין 3']]);
    expect(pressedBy(which, { ...good, own: [1] }, named, LIST)).toBeNull();
    expect(pressedBy(which, { ...good, own: [0] }, named, LIST)).toBeNull();
    expect(pressedBy(which, { ...good, own: [2] }, named, LIST).url).toContain('b3-u7');                                 // a building whose name is its own is told as always
    expect(pressedBy(which, { ...good, own: [2, 1] }, named, LIST)).toBeNull();
    expect(pressedBy({ ...q, options: q.options.map((o) => ({ ...o, url: '' })) }, good, S, LIST)).toBeNull();
    expect(pressedBy({ ...q, options: [null, ...q.options] }, good, S, LIST).url).toBe(option(q, 'בניין 2').url);
    const twins = { buildings: [mk('b1', 'בניין 2', 1), mk('b2', 'בניין 2', 1)], companies: [], contractors: [] };        // two buildings of one name: by its name alone she cannot tell
    const asked = answer(LIST, twins, 'P');
    expect(asksBuilding(asked)).toBe(true);
    expect(pressedBy(asked, good, twins, LIST)).toBeNull();
    const draftAsked = draftOf(answer(SURE, twins, 'P'), 'P', twins, SURE);                                              // a draft is told by the id of its building
    expect(pressedBy(draftAsked, { do: 'defect', unit: '7', what: ['הברז מטפטף'], ...OWN }, twins, SURE).fields.buildingId).toBe('b2');
  });

  test('several buildings are the user\'s: one of them has the apartment — its button; several have it — she asks among them only', () => {
    const S4 = { buildings: [mk('b1', 'בניין 1', 1), mk('b2', 'בניין 2', 1), mk('b3', 'בניין 3', 1), mk('b4', 'בניין 4', 1)], companies: [], contractors: [] };
    const hers4 = (t) => { const a = answer(t, S4, 'P'); return draftOf(a, 'P', S4, t) || a; };
    const q = hers4(LIST), two = { do: 'list', status: 'open', unit: '7', own: [1, 2], by: 'אני מנהל גם את בניין 3' };
    expect(q.options.map((o) => o.label)).toEqual(['בניין 1', 'בניין 2', 'בניין 3', 'בניין 4']);
    const narrowed = pressedBy(q, two, S4, LIST);
    expect(narrowed).toEqual({ kind: 'pick', text: 'דירה 7 יש בכמה מהבניינים שלך. באיזה בניין?', options: [option(q, 'בניין 2'), option(q, 'בניין 3'), { label: 'בניין אחר', kind: 'pick', text: q.text, options: q.options }] });
    expect([amongMine('7'), OTHER]).toEqual([narrowed.text, 'בניין אחר']);
    expect(asksBuilding(narrowed)).toBe(false);              // it is not her whole question: nothing works it a second time
    expect(asksBuilding(narrowed.options[2])).toBe(true);    // "בניין אחר" shows her whole question
    expect(pressedBy(q, { ...two, own: [2, 1] }, S4, LIST).options.map((o) => o.label)).toEqual(['בניין 2', 'בניין 3', 'בניין אחר']);   // the order of the buttons is her own
    expect(pressedByReading(two, 'יש משהו שעוד לא נסגר בדירה 7?', (t) => answer(t, S4, 'P'), S4).options.map((o) => o.label)).toEqual(['בניין 2', 'בניין 3', 'בניין אחר']);
    // a new defect: the same, and each button is still the draft of its building — a button the person presses himself is his own choice
    const dn = pressedBy(hers4(BARE), { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'], own: [1, 2], by: MINE }, S4, BARE);
    expect([dn.kind, dn.text, dn.options.map((o) => o.label), dn.options.slice(0, 2).map((o) => [o.kind, o.fields.buildingId, o.leaned])]).toEqual(['pick', 'דירה 7 יש בכמה מהבניינים שלך. באיזה בניין?', ['בניין 2', 'בניין 3', 'בניין אחר'], [['draft', 'b2', undefined], ['draft', 'b3', undefined]]]);
    // all the buttons are the user's: nothing to narrow — her question as it is
    expect(pressedBy(q, { ...two, own: [0, 1, 2, 3] }, S4, LIST)).toBeNull();
    expect(pressedBy(hers(LIST), { ...two, own: [0, 1] }, S, LIST)).toBeNull();
    // only one of the user's buildings has the apartment (in S apartment 7 is in בניין 1 and בניין 2; the user's are בניין 2 and מגדל הים):
    // its button is pressed, and she says so in her own words — no one line says it all
    const only = pressedBy(hers(LIST), { ...two, own: [1, 2] }, S, LIST);
    expect(only).toEqual({ kind: 'go', url: option(hers(LIST), 'בניין 2').url, where: option(hers(LIST), 'בניין 2').where, note: 'לפי מה שרשמתי על הבניינים שלך', model: LIST, read: true });
    const drafted = pressedBy(hers(BARE), { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'], own: [2, 1], by: MINE }, S, BARE);
    expect([drafted.kind, drafted.fields.buildingId, drafted.leaned]).toEqual(['draft', 'b2', { many: true }]);
    expect(pressedBy(hers(LIST), { ...two, own: [2] }, S, LIST)).toBeNull();   // none of them has it: her question as it is
  });

  test('a draft whose building the sentence pointed at gets the line under its place', () => {
    const text = 'הברז בדירה 7 בבניין שאני מנהל תקול', reading = { do: 'defect', buildings: [1], unit: '7', what: ['הברז', 'תקול'], by: MINE };
    const a = read(text), drafted = draftByReading(a, draftOf(a, 'P', S, text), reading, text, read, S, 'P');
    expect([drafted.kind, drafted.fields.buildingId, drafted.fields.title]).toEqual(['draft', 'b2', 'הברז תקול']);
    expect(leanedDraft(drafted, reading, S)).toEqual({ ...drafted, leaned: { text: MINE } });
    expect(withKnown(drafted, reading, S, text)).toEqual({ ...drafted, leaned: { text: MINE } });
    // not hers to say: no line, the building apart ("own"), another building than the draft's, or something that is not a draft
    for (const other of [{ ...reading, by: undefined }, { ...reading, buildings: [0] }, { ...reading, buildings: [0, 1] }, { ...reading, buildings: [1, 0] }, { ...reading, buildings: undefined }, { ...reading, buildings: undefined, own: [1] }, null]) expect(leanedDraft(drafted, other, S)).toBe(drafted);
    for (const x of [null, undefined, hers(LIST), { kind: 'say', text: 'x' }, read('מה פתוח בדירה 21'), { kind: 'pick', fields: drafted.fields }]) expect(leanedDraft(x, reading, S)).toBe(x);
    expect(leanedDraft(drafted, reading, { buildings: [] })).toBe(drafted);
  });
  test('what she is about to show, after her notebook had its say', () => {
    const q = hers(BARE), reading = { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'], ...OWN };
    expect(withKnown(q, reading, S, BARE)).toEqual(pressedBy(q, reading, S, BARE));
    expect(withKnown(q, null, S, BARE)).toBe(q);
    expect(withKnown(q, { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'] }, S, BARE)).toBe(q);
    const say = { kind: 'say', text: 'x' };
    expect(withKnown(say, reading, S, BARE)).toBe(say);
  });
  test('her own readers do not know "own": the reading ends in her question, and only then the button is pressed', () => {
    const reading = { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'], ...OWN };
    expect(tidyDefect(reading, BARE, NAMES)).toEqual(tidyDefect({ do: 'defect', unit: '7', what: ['הברז', 'מטפטף'] }, BARE, NAMES));
    const a = read(BARE), drafted = draftByReading(a, draftOf(a, 'P', S, BARE), reading, BARE, read, S, 'P');
    expect(asksBuilding(drafted)).toBe(true);
    const d = withKnown(drafted, reading, S, BARE);
    expect([d.kind, d.fields.buildingId, d.fields.title, d.leaned]).toEqual(['draft', 'b2', 'הברז מטפטף', { text: MINE }]);
    expect(pressedByReading(reading, BARE, read, S)).toBeNull();                                    // a new defect is not said in her words as a list: its way is the draft
  });
  test('the model read the whole sentence as a list or a page: said in her own words it ends in her question, and her notebook answers it', () => {
    const listed = { do: 'list', status: 'open', unit: '7', ...OWN };
    // her own answer to this one is not a place ("לפתוח ליקוי בשבילך אלמד בקרוב" — it reads as a new defect), and the reading alone would leave it so
    const asked = 'יש משהו שעוד לא נסגר בדירה 7?';
    expect(tidyReading(listed, asked, NAMES)).toEqual(tidyReading({ do: 'list', status: 'open', unit: '7' }, asked, NAMES));
    expect(byReading(read(asked), listed, asked, read, S)).toBeNull();
    const q = read('הליקויים הפתוחים בדירה 7');
    expect(asksBuilding(q)).toBe(true);
    const to = pressedByReading(listed, asked, read, S);
    expect(to).toEqual({ kind: 'go', url: option(q, 'בניין 2').url, where: option(q, 'בניין 2').where, note: `כך הבנתי את המשפט. ${NOTE}`, model: asked, read: true });
    expect(to.url).toContain('b2-u7');
    // … and to this one her answer was a question of her own: the reading would show the same question, and now its button is pressed
    const other = 'תגידי מה קורה עם דירה 7';
    expect(asksBuilding(byReading(read(other), listed, other, read, S).show)).toBe(true);
    expect(pressedByReading(listed, other, read, S).url).toBe(to.url);
    const page = pressedByReading({ do: 'page', unit: '7', ...OWN }, 'איפה דירה 7', read, S);
    expect([page.kind, page.model, page.read, page.note]).toEqual(['go', 'איפה דירה 7', true, `כך הבנתי את המשפט. ${NOTE}`]);
    // nothing of hers to add: no "own", a reading that is not one, an apartment only one building has (her rules go there by themselves)
    for (const reading of [null, { do: 'list', status: 'open', unit: '7' }, { do: 'list', status: 'open', unit: '7', buildings: [1], by: MINE }, { ...listed, status: 'nope' }, { ...listed, unit: '21', own: [2] },
      { ...listed, unit: undefined }]) expect([reading, pressedByReading(reading, asked, read, S)]).toEqual([reading, null]);
  });
  test('a row of the draft is fixed: the line stays as long as the building is the one it told', () => {
    const q = hers(BARE), d = pressedBy(q, { do: 'defect', unit: '7', what: ['הברז', 'מטפטף'], ...OWN }, S, BARE);
    const titled = amend(d, { title: 'הברז בכיור מטפטף' }, S, 'P');
    expect(titled.leaned).toBeUndefined();                                                          // a draft that was made again knows nothing of the line by itself
    expect(keepLeaned(d, titled)).toEqual({ ...titled, leaned: { text: MINE } });
    const sameBuilding = amend(d, { buildingId: 'b2', unitNo: '3' }, S, 'P');
    expect(keepLeaned(d, sameBuilding).leaned).toEqual({ text: MINE });
    const moved = amend(d, { buildingId: 'b1', unitNo: '7' }, S, 'P');
    expect([moved.fields.buildingId, keepLeaned(d, moved)]).toEqual(['b1', moved]);                 // the person chose another building: the line no longer tells the place
    const failed = amend(d, { buildingId: 'b2', unitNo: '99' }, S, 'P');
    expect(failed.error).toBeTruthy();
    expect(keepLeaned(d, failed)).toBe(failed);
    const plain = hers('ליקוי בדירה 21, הברז מטפטף');
    const next = amend(plain, { title: 'x' }, S, 'P');
    expect(keepLeaned(plain, next)).toBe(next);                                                    // a draft that leaned on nothing: what was fixed is what is shown
    const notDraft = { kind: 'pick', fields: d.fields };
    expect(keepLeaned(d, notDraft)).toBe(notDraft);
    expect(keepLeaned(null, titled)).toBe(titled);
    expect(keepLeaned(d, null)).toBeNull();
  });
});
