// The AI model read a whole sentence (#648). Its reading is a few closed words — what was asked for (the list of the defects | a page), a status, a trade,
// "late" — and pieces of the sentence itself: whose defects, which building, which apartment, a word to search for, and what it could not place.
// Here that reading becomes ONE sentence in Viola's own words ("הליקויים הפתוחים של אינסטלציה בבניין 2"), and her own rules read that sentence: they find
// the company and the place in the project, ask what has to be asked, and go. So the model never decides where she goes and never names anything of
// the project: a reading can only choose among the keys listed here and point at text the person typed. A reading with anything else in it is dropped whole.
// #651: with the sentence go the NAMES of the project's buildings — nothing else of the project — and the model may say which of them the sentence names.
// The server answers with their PLACES in the list that was sent ("buildings": [0, 2]): no name comes back, so a reading can only point at buildings the
// window itself listed. Each of them is then said to her rules by its name, and her rules go there — or they do not, and then nothing is offered.
// Pure functions — no React, no network.
import { PAGES } from './assistantAsk';
import { BUCKET_LABELS } from './categoryBuckets';
import { TEXT } from './assistantGo';
import { worthAsking } from './assistantModel';
import { directOf } from './assistantDirectReading';

// each key of a reading, as she herself says it (her own rules read these words back to the same key: assistantReading.test.js)
export const STATUS_SAID = { open: 'הפתוחים', closed: 'הסגורים', in_progress: 'שבביצוע', assigned: 'ששויכו', pending_manager_approval: 'שממתינים לאישור מנהל',
  pending_contractor_proof: 'שממתינים להוכחת קבלן', returned_to_contractor: 'שהוחזרו לקבלן', reopened: 'שנפתחו מחדש' };
// a trade is said by the name the list page itself gives it ("אינסטלטור", "חשמלאי"…) — the word a manager says, and often the very name of the company in his project:
// her rules then choose between the company and the trade exactly as they do when he types it. "כללי" is not asked for by name (assistantList.js)
export const TRADE_SAID = Object.fromEntries(Object.entries(BUCKET_LABELS).filter(([key]) => key !== 'general'));
export const AGAIN = 'נסה לכתוב את זה במילים אחרות.';   // after "לא נכון" on what she read: she cannot know which part was wrong, so she does not guess — she asks for other words
export const UNDERSTOOD = 'כך הבנתי את המשפט';   // said with the place she opened: its name says what she understood, and "לא נכון" is next to it
// the pieces of the sentence a reading may point at, and how long each may be
const PIECES = [['who', 40], ['building', 20], ['unit', 12], ['floor', 12], ['word', 40], ['rest', 60]];
const MAX_SENT = 60, MAX_NAME = 40;   // a project with more buildings than that, or with a longer name, sends no names: its sentences are read alone, as before #651
const MAX_BUILDINGS = 10;             // buildings one reading may name
export const ONE_BUILDING = 'אפשר להציג בניין אחד בכל פעם. איזה להציג?';   // the list of the defects is narrowed to one building; several were named
const tidy = (name) => name.replace(/\s+/g, ' ').trim();
const nameOf = (name) => (/^\d+[א-תA-Za-z]?$/.test(tidy(name)) ? `בניין ${tidy(name)}` : tidy(name));   // a building called by a number alone is said with the word, as the list page says it (taskPlace.js)
const PLACE_WORD = /^(?:[בהלמ])?(?:בניין|בנין|דירה|דירת|קומה|קומת)\s+/;   // "בניין 2" -> "2": the word itself is hers to say
const isShort = (name) => !/\s/.test(name) && name.length < 4;   // a one-word, very short name is a name to her rules only after a word that says so: "הקבלן הו"
const flat = (s) => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const has = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);

// The names of the project's buildings as they go with a sentence — in the order of the project, so that a place in this list is a building — or null when
// none go (the project was not loaded, a building without a name, very many buildings, a very long name).
export function namesOf(structure) {
  const list = structure && Array.isArray(structure.buildings) ? structure.buildings.map((b) => (b && typeof b.name === 'string' ? b.name : '')) : [];
  return list.length && list.length <= MAX_SENT && list.every((name) => name.trim() && name.length <= MAX_NAME) ? list : null;
}

// The reading as she may use it, or null. A key must be one of hers; a piece must be text that is found in the sentence the person typed, on one line and
// short. One thing that is not so — and the whole reading is dropped: a reading is never used in part (a filter that is left out would show a wider
// list as if it were the answer).
// `names` = the names that went with the sentence (namesOf), or nothing. r.buildings = the places, in that list, of the buildings the reading names.
export function tidyReading(given, text, names) {
  if (!given || typeof given !== 'object' || Array.isArray(given) || (given.do !== 'list' && given.do !== 'page')) return null;
  const whole = flat(text);
  const page = given.page == null ? null : PAGES.some((p) => p[0] === given.page) ? given.page : undefined;
  const status = given.status == null ? null : has(STATUS_SAID, given.status) ? given.status : undefined;
  const trade = given.trade == null ? null : has(TRADE_SAID, given.trade) ? given.trade : undefined;
  if (page === undefined || status === undefined || trade === undefined) return null;
  const r = { do: given.do, page, status, trade, late: given.late === true, more: given.more === true };
  for (const [name, max] of PIECES) {
    const v = given[name];
    if (v == null || v === '') { r[name] = null; continue; }
    const piece = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
    if (!piece || piece.length > max || /[<>{}\\\u0000-\u001f\u007f]/.test(piece) || !whole.includes(flat(piece))) return null;
    r[name] = name === 'building' || name === 'unit' || name === 'floor' ? piece.replace(PLACE_WORD, '') || null : piece;
  }
  r.buildings = [];
  if (given.buildings != null) {   // each one a place in the list the window itself sent — a whole number, once; and a reading names its buildings in one way only
    const list = Array.isArray(given.buildings) ? given.buildings : [];
    if (!list.length || list.length > MAX_BUILDINGS || !Array.isArray(names) || r.building) return null;
    for (const at of list) { if (!Number.isInteger(at) || at < 0 || at >= names.length || typeof names[at] !== 'string' || r.buildings.includes(at)) return null; r.buildings.push(at); }
    if (r.buildings.length === 1) r.building = tidy(names[r.buildings[0]]).replace(PLACE_WORD, '') || tidy(names[r.buildings[0]]);
  }
  return r;
}

// The reading as one sentence in her words, or null when there is nothing to say (a page with no place: assistantModel.byModel goes there by its key).
export function sentenceOf(r) {
  if (!r) return null;
  const place = [r.building && (r.plain ? `ב${r.building}` : `בבניין ${r.building}`), r.floor && `בקומה ${r.floor}`];   // plain: a building that is called by a name — "במגדל הים"
  if (r.do === 'list') {
    const parts = [r.status && STATUS_SAID[r.status], r.trade && `של ${TRADE_SAID[r.trade]}`, r.who && `של ${isShort(r.who) ? 'הקבלן ' : ''}${r.who}`, r.unit && `בדירה ${r.unit}`, ...place, r.late && 'באיחור', r.word && `עם המילה ${r.word}`, r.rest].filter(Boolean);
    return r.more && parts.length ? `רק ${parts.join(' ')}` : ['הליקויים', ...parts].join(' ');
  }
  if (!r.unit && !r.building) return null;
  const page = PAGES.find((p) => p[0] === r.page);
  return ['קחי אותי', page ? `ל${page[1]}` : null, r.unit ? `${page ? 'של דירה' : 'לדירה'} ${r.unit}` : null, r.building ? (r.plain ? `${page || r.unit ? 'ב' : 'ל'}${r.building}` : `${page || r.unit ? 'בבניין' : 'לבניין'} ${r.building}`) : null, r.floor && `בקומה ${r.floor}`].filter(Boolean).join(' ');
}

// What she does with a reading of the sentence `text`, to which her own answer was `a`. `read` = her own rules (assistantGo.answer, with the project and the
// page that is open).   -> { go: her "go" answer, said } — she goes, and says how she understood;
//   { show: her own question or message about the sentence in her words, said } — "דירה 3 יש בכמה בניינים. באיזה בניין?", 'לא הכרתי את "…"';
//   null — the reading gives her nothing (the page the model named, if it named one, is next: assistantModel.byModel).
// When her own answer was a real one ("לפתוח ליקוי בשבילך אלמד בקרוב"), only a place to go — or, for several buildings, the choice between such places —
// replaces it. `structure` = the project as her window knows it: the buildings a reading may name are the ones whose names went with the sentence.
const understood = (b) => ({ ...b, note: [b.note, UNDERSTOOD].filter(Boolean).join('. ') });
// an address of hers that names a building ("…&building=<id>", "/buildings/<id>…") names THIS one — never another building her rules found under the same words
const plainText = (s) => { try { return decodeURIComponent(s); } catch (e) { return s; } };
const leadsTo = (url, id) => { const m = /[?&]building=([^&#]*)|\/buildings\/([^/?#]+)/.exec(url); return !m || plainText(m[1] != null ? m[1] : m[2]) === String(id); };
// A building of the project, said the way her rules find it: after the word ("בבניין 9", "בבניין A"), or by its name alone ("במגדל הים").
// -> { b: her "go" answer, said: the sentence that led to it }, or null when neither way takes her to a place of that building.
function goTo(r, building, read) {
  const name = tidy(building.name);
  for (const way of [{ ...r, building: name.replace(PLACE_WORD, '') || name, plain: false }, { ...r, building: name, plain: true }]) {
    const said = sentenceOf(way), b = said ? read(said) : null;
    if (b && b.kind === 'go' && typeof b.url === 'string' && leadsTo(b.url, building.id)) return { b, said };
  }
  return null;
}

export function byReading(a, given, text, read, structure, projectId, here) {
  const r = tidyReading(given, text, namesOf(structure));
  // what the model understood goes in as it is (assistantDirectReading.js) — for a caller that says which project it is: without one there is no address to build.
  // Only what has to be found in the project is still said to her rules, below
  const direct = typeof projectId === 'string' && projectId ? directOf(r, structure, projectId, here) : null;
  if (direct) return { go: understood(direct), said: sentenceOf(r) };
  const named = r ? r.buildings.map((at) => structure.buildings[at]) : [];
  if (named.length > 1) {   // several buildings: the same reading for each of them, as buttons — the person chooses, and her rules go there
    const found = named.map((building) => goTo(r, building, read));
    if (!found.every(Boolean)) return null;                                            // one of them her rules do not reach: no button to nowhere
    const places = new Set(found.map((x) => x.b.url)).size;
    if (places === 1) return { go: understood(found[0].b), said: found[0].said };      // one place for all of them — a page the whole project has one of ("המסירות"): she goes there
    if (places < found.length) return null;
    // model + read: the place a button opens comes with "לא נכון", as every place she opens by a reading (AssistantSheet.go)
    const options = found.map((x, i) => ({ label: nameOf(named[i].name), url: x.b.url, where: x.b.where, note: understood(x.b).note, model: text, read: true }));
    return { show: { kind: 'pick', text: ONE_BUILDING, options }, said: text };
  }
  const one = named.length === 1 ? goTo(r, named[0], read) : null;
  if (one) return { go: understood(one.b), said: one.said };
  const said = sentenceOf(r);
  if (!said || flat(said) === flat(text)) return null;
  const b = read(said);
  if (!b) return null;
  if (b.kind === 'go') return named.length ? null : { go: understood(b), said };   // a building that was named, and her rules reach only another place: nothing
  if (!worthAsking(a)) return null;
  if (b.kind === 'pick' || b.kind === 'ask' || (b.kind === 'say' && b.text !== TEXT.cannot)) return { show: b, said };
  return null;
}

// "לא נכון" was pressed on a place she went to by a reading: which sentence it was — kept only until her window, which opens again on that sentence, has
// asked (AssistantSheet.jsx). In memory, for this one moment; nothing is stored.
let rejected = null;
export const rejectReading = (text) => { rejected = typeof text === 'string' ? text : null; };
export const wasRejected = (text) => { const was = rejected !== null && rejected === text; rejected = null; return was; };
