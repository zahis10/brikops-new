// #674b — the AI model read a sentence as a NEW DEFECT (the server: assistant_understand.py, "do":"defect"). Here that reading becomes her draft — "זה מה שהבנתי".
// The reading is a few closed keys (a trade, how urgent, safety) and pieces of the sentence the person typed: the apartment, the building, who it is for,
// and the fault itself. What the model understood goes into the draft as it is — her own rules do not read it again:
//   - the keys (the trade, how urgent, safety) and the fault itself are put in the way a person fixes a row of her draft (assistantDraft.amend). So a word
//     inside the fault ("דירה", "דחוף", the name of a company) is never taken for an order — and a key is never said as a word. Until 30.12 the trade was said
//     to her rules ("…, תחום אינסטלציה") and read back; in a project that has a company named exactly "אינסטלציה" her rules took the word for the name of the
//     company, and the whole reading was dropped (Zahi's "מגדלי הדמו": she asked "באיזה בניין?" although the model had answered everything).
//   - the place and the person have to be FOUND in the project, and her rules do that: they are said to them as one sentence in her fixed words
//     ("ליקוי בבניין 1 דירה 5"; with a person: "…, תחום חשמל, לשייך לאהרון" — the trade is said next to a name, because her rules choose by it between
//     two people of that name).
// As with every reading (assistantReading.js) the model decides nothing by itself: a key is of a closed list, a piece is text of the person's own sentence, and
// the apartment, the company and the contractor are found in the project, on the device. A reading with anything else in it is dropped whole, and then she
// goes on as before.
// She creates nothing: what comes out is the draft of #655 — the person reads it, fixes a row, and only "הכן את הליקוי" opens the form.
// Pure functions — no React, no network, no storage.
import { namesOf } from './assistantReading';
import { draftOf, amend } from './assistantDraft';

// each key of the reading, as she says it in a sentence about a new defect (her own rules read these words back to the same key: assistantDefectReading.test.js).
// A reading may hold these keys only; of the words, only a trade is still said — next to the name of a person (draftByReading).
export const TRADE_WORD = { electrical: 'חשמל', plumbing: 'אינסטלציה', painting: 'צבע', carpentry_kitchen: 'נגרות', bathroom_cabinets: 'ארונות אמבטיה', finishes: 'גמרים',
  structural: 'שלד', aluminum: 'אלומיניום', metalwork: 'מסגרות', flooring: 'ריצוף', hvac: 'מיזוג אוויר', glazing: 'זיגוג', doors: 'דלתות' };
export const PRIORITY_WORD = { low: 'נמוכה', medium: 'בינונית', high: 'גבוהה', critical: 'קריטית' };
// the category a trade of the reading is put into her draft as — the one her own word for it is read as: a carpenter ("נגרות") is carpentry, not kitchens
const CATEGORY_AS = { carpentry_kitchen: 'carpentry' };
export const categoryOf = (trade) => CATEGORY_AS[trade] || trade;
const PIECES = [['who', 40], ['building', 20], ['unit', 12], ['floor', 12]];   // the pieces of the sentence a new defect may point at, and how long each may be
const LIST_ONLY = ['page', 'status', 'late', 'more', 'word', 'rest'];          // what only a list or a page has: a new defect with one of them is two requests mixed into one
const MAX_WHAT = 3, WHAT_LONG = 160;                                           // the fault: pieces of the sentence, and characters of all of them together (the server's limits)
const SAID_OK = /^[0-9A-Za-zא-ת'"׳״. -]+$/;                                     // a piece she says inside her own sentence: letters, digits and the marks a name has — nothing that could change that sentence
const PLACE_WORD = /^(?:[בהלמ])?(?:בניין|בנין|דירה|דירת|קומה|קומת)\s+/;         // "בניין 2" -> "2": the word itself is hers to say
const NOT_A_NAME = /(?:^|\s)[בהלמ]?(?:בניין|בנין|דירה|דירת|קומה|קומת|ליקוי|ליקויים)(?:\s|$)/;   // a word of a place or of an order inside such a piece: it is not a name
const EDGES = /^[\s,.!?…:;-]+|[\s,.!?…:;-]+$/g;                                 // what is taken off the two ends of the text of a defect

const tidy = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const flat = (s) => tidy(s).toLowerCase();
const has = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);
const given = (v) => v != null && v !== '' && v !== false && !(Array.isArray(v) && !v.length);
const textOk = (piece) => !/[<>{}\\\u0000-\u001f\u007f]/.test(piece);

// The reading of a new defect as she may use it, or null. `names` = the names of the buildings that went with the sentence (assistantReading.namesOf), or nothing.
//   -> { trade, priority: a key | null, safety: boolean, who, building, unit: text | null, at: the place of the building in `names` | null, what: the text of the fault | null }
// One thing that is not as it should be — a key that is not hers, a piece that is not text of the sentence, pieces of the fault that are not in the order of
// the sentence — and the whole reading is dropped: a reading is never used in part.
export function tidyDefect(reading, text, names) {
  if (!reading || typeof reading !== 'object' || Array.isArray(reading) || reading.do !== 'defect') return null;
  if (LIST_ONLY.some((name) => given(reading[name]))) return null;
  const trade = reading.trade == null ? null : has(TRADE_WORD, reading.trade) ? reading.trade : undefined;
  const priority = reading.priority == null ? null : has(PRIORITY_WORD, reading.priority) ? reading.priority : undefined;
  if (trade === undefined || priority === undefined) return null;
  const whole = flat(text);
  const r = { trade, priority, safety: reading.safety === true, at: null, what: null };
  for (const [name, max] of PIECES) {
    const v = reading[name];
    if (v == null || v === '') { r[name] = null; continue; }
    const piece = typeof v === 'string' ? tidy(v) : '';
    if (!piece || piece.length > max || !textOk(piece) || !whole.includes(flat(piece))) return null;
    r[name] = name === 'who' ? piece : piece.replace(PLACE_WORD, '') || null;
  }
  // what she says inside her own sentence is a name or a number, and nothing else
  if ([r.who, r.building, r.unit].some((piece) => piece && (!SAID_OK.test(piece) || NOT_A_NAME.test(piece)))) return null;
  if (given(reading.what)) {   // the fault: one to three pieces of the sentence, each after the one before it — the sentence with words left out, never words in another order
    const list = typeof reading.what === 'string' ? [reading.what] : reading.what;
    if (!Array.isArray(list) || list.length > MAX_WHAT) return null;
    const pieces = [];
    let after = 0, total = 0;
    for (const item of list) {
      const piece = typeof item === 'string' ? tidy(item) : '';
      const found = piece && textOk(piece) ? whole.indexOf(flat(piece), after) : -1;
      total += piece.length;
      if (found < 0 || total > WHAT_LONG) return null;
      after = found + flat(piece).length;
      pieces.push(piece);
    }
    r.what = pieces.join(' ').replace(EDGES, '') || null;
  }
  if (given(reading.buildings)) {   // one building, by its place in the list the window itself sent; and a building is named in one way only
    const list = reading.buildings;
    if (!Array.isArray(list) || list.length !== 1 || !Array.isArray(names) || r.building) return null;
    if (!Number.isInteger(list[0]) || list[0] < 0 || list[0] >= names.length || typeof names[list[0]] !== 'string') return null;
    r.at = list[0];
  }
  return r;
}

// A reading — or the part of it that is given — as one sentence in her own words. `where` = the building as it is said ("בבניין 2", "במגדל הים"), or nothing.
export function defectSaid(r, where, withTrade, withWho) {
  const place = [where, r.unit && (where ? `דירה ${r.unit}` : `בדירה ${r.unit}`)].filter(Boolean).join(' ');
  return [['ליקוי', r.safety && 'בטיחות', place].filter(Boolean).join(' '), withTrade && r.trade && `תחום ${TRADE_WORD[r.trade]}`,
    r.priority && `דחיפות ${PRIORITY_WORD[r.priority]}`, withWho && r.who && `לשייך ל${r.who}`].filter(Boolean).join(', ');
}

const isDraft = (d) => !!d && (d.kind === 'draft' || d.kind === 'pick');
const draftsOf = (d) => (d.kind === 'draft' ? [d] : d.options || []);
// her rules read every word of her sentence: nothing of it was left over as the text of the defect
const clean = (d) => draftsOf(d).length > 0 && draftsOf(d).every((x) => x && x.kind === 'draft' && x.fields && !x.fields.title);
const within = (d, building) => !building || d.kind !== 'draft' || d.fields.buildingId === building.id;

// What she shows for a reading of the sentence `text`, to which her own answer was `a` (and `made` = her own draft of it, when her rules made one).
// `read` = her own rules (assistantGo.answer, with the project and the page that is open); `structure` = the project as her window knows it.
//   -> her draft (kind 'draft'), her question which building (kind 'pick': each button is the draft for that building), what is missing or was not found, in
//      her words (kind 'later' / 'say') — or null: the reading is not of a new defect, or it gives her nothing, and she goes on as before.
// A draft her own rules already made stays, unless the reading gives a draft with the fault in it.
export function draftByReading(a, made, reading, text, read, structure, projectId) {
  const r = tidyDefect(reading, text, namesOf(structure));
  if (!r) return null;
  const own = isDraft(made);
  if (own && !r.what) return null;
  const building = r.at == null ? null : structure.buildings[r.at];
  if (r.at != null && !(building && building.id)) return null;
  // her rules find the place in the project — and the person, when one was named (`withWho`; with `withTrade` the trade is said next to him): nothing else is said to them
  const find = (where, withTrade, withWho) => { const b = read(defectSaid({ unit: r.unit, trade: r.trade, who: r.who }, where, withTrade, withWho)); return b ? draftOf(b, projectId, structure, text) : null; };
  // one row, fixed the way a person fixes it — in a draft, or in every button of her question which building
  const fix = (d, change) => (d.kind === 'draft' ? amend(d, change, structure, projectId) || d
    : { ...d, options: d.options.map((o) => ({ ...(amend(o, change, structure, projectId) || o), label: o.label })) });
  // a building of the list is said the way her rules find it: after the word ("בבניין 9"), or by its name alone ("במגדל הים")
  const name = building ? tidy(building.name) : '';
  const wheres = building ? [...new Set([`בבניין ${name.replace(PLACE_WORD, '') || name}`, `ב${name}`])] : [r.building ? `בבניין ${r.building}` : ''];
  let found = null;
  for (const where of wheres) {
    const base = find(where, false, false);
    if (!base) continue;
    if (!isDraft(base)) { found = base; break; }                  // no apartment, no such building, no such apartment: she says so
    if (!clean(base) || !within(base, building)) continue;
    // who it is for: somebody of the company of that trade; or, when the name is of another company, the person who was named — he was said in so many words
    let named = null;
    if (r.who) for (const withTrade of [true, false]) { const d = find(where, withTrade, true); if (isDraft(d) && d.kind === base.kind && clean(d) && within(d, building)) { named = d; break; } }
    // the keys of the reading. The trade brings the only company of that trade with it, as her rules do for a sentence; next to a person it was already said
    found = named || (r.trade ? fix(base, { category: categoryOf(r.trade) }) : base);
    if (r.priority) found = fix(found, { priority: r.priority });
    if (r.safety) found = fix(found, { safety: true });
    break;
  }
  if (!found) return null;
  if (!isDraft(found)) return own ? null : found;
  return r.what ? fix(found, { title: r.what }) : found;
}
