// Viola's memory, the second stage of the road — BEFORE SHE ASKS, SHE LOOKS IN HER NOTEBOOK. Zahi, 29.12, after she asked him "באיזה בניין?" although
// she had written "אני אחראי על בניין A": "היא כנראה לא באמת מבינה הקשרים, רק חלקי הקשר". And on 30.12: "בדרך כלל מנהל מנהל יותר מבניין אחד או 2 …
// מחר יכול להוסיף שהוא מנהל בניין נוסף והיא תדע להתמודד עם זה".
// Her question "דירה 7 יש בכמה בניינים. באיזה בניין?" is asked by her own rules in three places — a page (assistantGo.js), a list (assistantList.js) and a
// new defect (assistantDraft.js) — and each of its buttons is the whole answer for one building. From this step a sentence that ends in that question
// goes to the AI model first (for whoever's lines go with a sentence: the super admins, for now), and the reading says, apart from everything else,
// which buildings the lines of her notebook say are the user's: "own", with "by". Here that answer does ONE thing — it works her own question:
//   - exactly one of the user's buildings has the apartment: its button is pressed, as the person would press it, and she says what she leaned on;
//   - several of them have it: she asks only among them ("…בכמה מהבניינים שלך"), with one more button, "בניין אחר", that shows her whole question;
//   - none of them has it, or all the buttons are the user's anyway: her question stays as it is.
// Nothing of the place, of the list or of the draft comes from the model. A draft whose building the sentence pointed at ("בבניין שאני מנהל": the reading
// holds it in "buildings", with "by") gets the line under its place too.
// Pure functions — no React, no network, no storage.
import { usedOf, ownLineOf, usedNote } from './assistantUsedReading';
import { tidyReading, sentenceOf, namesOf, UNDERSTOOD } from './assistantReading';

// her question which building, as her rules ask it (assistantOwnPlace.test.js keeps this and the three places that ask it together)
export const WHICH = /^דירה (.+) יש בכמה בניינים\. באיזה בניין\?$/;
export const OTHER = 'בניין אחר';
export const amongMine = (unit) => `דירה ${unit} יש בכמה מהבניינים שלך. באיזה בניין?`;
const UNIT_WORD = /^[בהלמ]?(?:דירה|דירת)\s+/;   // "דירה 7" -> "7": a reading may say the apartment with its word
const tidy = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const given = (v) => v != null && v !== '' && v !== false && !(Array.isArray(v) && !v.length);
const buildingsOf = (structure) => (structure && Array.isArray(structure.buildings) ? structure.buildings : []);

export const asksBuilding = (x) => !!x && x.kind === 'pick' && typeof x.text === 'string' && WHICH.test(x.text) && Array.isArray(x.options) && x.options.length > 0;

// The buildings the lines of her notebook say are the user's, and the line the reading names:   { buildings: [...], used: { text } }   |   null
// reading.own = their places in the list of names her window sent — each a building of the project, once. A reading that names a building in another
// way has nothing of hers to add.
export function ownOf(reading, structure) {
  const used = ownLineOf(reading);
  if (!used || given(reading.building) || given(reading.buildings)) return null;
  const list = reading.own, all = buildingsOf(structure);
  if (!Array.isArray(list) || new Set(list).size !== list.length) return null;
  const buildings = [];
  for (const at of list) {
    const b = Number.isInteger(at) ? all[at] : null;   // a place outside the list is no building
    if (!b || b.id == null || typeof b.name !== 'string') return null;
    buildings.push(b);
  }
  return { buildings, used };
}

// A new defect whose one building a line of her notebook told ("בבניין שאני מנהל": the reading holds it in "buildings", with "by"):   { buildings: [it], used }   |   null
// Her rules make the draft of such a reading by themselves (assistantDefectReading.js). When they could not, the line still answers her own question which
// building — as "own" does: what the model understood of her notebook is not lost.
export function pointedOf(reading, structure) {
  const used = usedOf(reading), list = used && reading.do === 'defect' && !given(reading.building) ? reading.buildings : null;
  const b = Array.isArray(list) && list.length === 1 && Number.isInteger(list[0]) ? buildingsOf(structure)[list[0]] : null;
  return b && b.id != null && typeof b.name === 'string' ? { buildings: [b], used } : null;
}

// Her question which building, worked by her notebook; or null: the question stays hers to ask as it is.
//   one button is of the user's buildings -> what that button gives, as if the person pressed it:
//       a draft  -> the draft of that building, with `leaned` (AssistantDraft says it under the place)
//       a place  -> her "go" answer with what she leaned on in its note, and with "לא נכון" (model + read), as every place she opens by a reading
//   several are, and not all of them -> the same question among those only, and "בניין אחר" (its answer is her whole question)
// The reading has to be of the kind of her question (a new defect for her draft, a list or a page for a place) and about the apartment she asks about.
// What she leaned on: the line itself when her notebook knows one building; her own words when it knows several (no one line says it all).
// `lead`: what her note says first, when the place came by a reading of the whole sentence.
export function pressedBy(question, reading, structure, said, lead) {
  if (!asksBuilding(question)) return null;
  const own = ownOf(reading, structure) || pointedOf(reading, structure);
  const unit = own && typeof reading.unit === 'string' ? tidy(reading.unit).replace(UNIT_WORD, '') : '';
  if (!unit || unit !== tidy(WHICH.exec(question.text)[1])) return null;
  const options = question.options.filter(Boolean);
  const draft = options.some((o) => o.kind === 'draft');
  if (draft ? reading.do !== 'defect' : reading.do !== 'list' && reading.do !== 'page') return null;
  const ids = own.buildings.map((b) => b.id), names = own.buildings.map((b) => tidy(b.name));
  const mine = (o) => (o.kind === 'draft' ? !!o.fields && ids.includes(o.fields.buildingId) : names.includes(tidy(o.label)));
  const hits = options.filter(mine);
  // a place is told by the name of its building (a draft by its id): a name that two buildings of the project share cannot tell which — the question stays
  if (!draft && names.some((name) => buildingsOf(structure).filter((b) => b && tidy(b.name) === name).length > 1)) return null;
  if (!hits.length || (hits.length > 1 && hits.length === options.length)) return null;
  if (hits.length > 1) return { kind: 'pick', text: amongMine(unit), options: [...hits, { label: OTHER, kind: 'pick', text: question.text, options: question.options }] };
  const leaned = own.buildings.length > 1 ? { many: true } : own.used;
  const { label, ...option } = hits[0];
  if (draft) return { ...option, leaned };
  if (typeof option.url !== 'string' || !option.url) return null;
  return { kind: 'go', url: option.url, where: option.where, note: [option.note, lead, usedNote(leaned)].filter(Boolean).join('. '), model: said, read: true };
}

// The model read the whole sentence as a list or a page, and that reading, said in her own words, ends in her question which building: her notebook
// works it -> her "go" answer (with "כך הבנתי את המשפט", as every place she opens by a reading), her question among the user's buildings, or null.
// `read` = her own rules.
export function pressedByReading(reading, text, read, structure) {
  if (!ownOf(reading, structure)) return null;
  const said = sentenceOf(tidyReading(reading, text, namesOf(structure)));
  return said ? pressedBy(read(said), reading, structure, text, UNDERSTOOD) : null;
}

// A draft of a reading in which a line of her notebook told the building the sentence points at: the same draft, with `leaned`. Anything else: as it is.
export function leanedDraft(x, reading, structure) {
  const used = x && x.kind === 'draft' ? usedOf(reading) : null;
  const list = used ? reading.buildings : null;
  const building = Array.isArray(list) && list.length === 1 && Number.isInteger(list[0]) ? buildingsOf(structure)[list[0]] : null;
  return building && building.id != null && x.fields && x.fields.buildingId === building.id ? { ...x, leaned: used } : x;
}

// What she is about to show, after her notebook had its say
export const withKnown = (x, reading, structure, said) => pressedBy(x, reading, structure, said) || leanedDraft(x, reading, structure);

// A row of her draft was fixed: what she leaned on stays under the place as long as the building is the one it told
export const keepLeaned = (before, next) => (before && before.leaned && next && next.kind === 'draft' && next.fields && before.fields && next.fields.buildingId === before.fields.buildingId
  ? { ...next, leaned: before.leaned } : next);
