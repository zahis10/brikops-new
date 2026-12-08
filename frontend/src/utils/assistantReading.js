// The AI model read a whole sentence (#648). Its reading is a few closed words — what was asked for (the list of the defects | a page), a status, a trade,
// "late" — and pieces of the sentence itself: whose defects, which building, which apartment, a word to search for, and what it could not place.
// Here that reading becomes ONE sentence in Viola's own words ("הליקויים הפתוחים של אינסטלציה בבניין 2"), and her own rules read that sentence: they find
// the company and the place in the project, ask what has to be asked, and go. So the model never decides where she goes and never names anything of
// the project: a reading can only choose among the keys listed here and point at text the person typed. A reading with anything else in it is dropped whole.
// Pure functions — no React, no network.
import { PAGES } from './assistantAsk';
import { BUCKET_LABELS } from './categoryBuckets';
import { TEXT } from './assistantGo';
import { worthAsking } from './assistantModel';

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
const PLACE_WORD = /^(?:[בהלמ])?(?:בניין|בנין|דירה|דירת|קומה|קומת)\s+/;   // "בניין 2" -> "2": the word itself is hers to say
const isShort = (name) => !/\s/.test(name) && name.length < 4;   // a one-word, very short name is a name to her rules only after a word that says so: "הקבלן הו"
const flat = (s) => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();
const has = (table, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(table, key);

// The reading as she may use it, or null. A key must be one of hers; a piece must be text that is found in the sentence the person typed, on one line and
// short. One thing that is not so — and the whole reading is dropped: a reading is never used in part (a filter that is left out would show a wider
// list as if it were the answer).
export function tidyReading(given, text) {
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
  return r;
}

// The reading as one sentence in her words, or null when there is nothing to say (a page with no place: assistantModel.byModel goes there by its key).
export function sentenceOf(r) {
  if (!r) return null;
  const place = [r.building && `בבניין ${r.building}`, r.floor && `בקומה ${r.floor}`];
  if (r.do === 'list') {
    const parts = [r.status && STATUS_SAID[r.status], r.trade && `של ${TRADE_SAID[r.trade]}`, r.who && `של ${isShort(r.who) ? 'הקבלן ' : ''}${r.who}`, r.unit && `בדירה ${r.unit}`, ...place, r.late && 'באיחור', r.word && `עם המילה ${r.word}`, r.rest].filter(Boolean);
    return r.more && parts.length ? `רק ${parts.join(' ')}` : ['הליקויים', ...parts].join(' ');
  }
  if (!r.unit && !r.building) return null;
  const page = PAGES.find((p) => p[0] === r.page);
  return ['קחי אותי', page ? `ל${page[1]}` : null, r.unit ? `${page ? 'של דירה' : 'לדירה'} ${r.unit}` : null, r.building ? `${page || r.unit ? 'בבניין' : 'לבניין'} ${r.building}` : null, r.floor && `בקומה ${r.floor}`].filter(Boolean).join(' ');
}

// What she does with a reading of the sentence `text`, to which her own answer was `a`. `read` = her own rules (assistantGo.answer, with the project and the
// page that is open).   -> { go: her "go" answer, said } — she goes, and says how she understood;
//   { show: her own question or message about the sentence in her words, said } — "דירה 3 יש בכמה בניינים. באיזה בניין?", 'לא הכרתי את "…"';
//   null — the reading gives her nothing (the page the model named, if it named one, is next: assistantModel.byModel).
// When her own answer was a real one ("לפתוח ליקוי בשבילך אלמד בקרוב"), only a place to go replaces it.
export function byReading(a, given, text, read) {
  const said = sentenceOf(tidyReading(given, text));
  if (!said || flat(said) === flat(text)) return null;
  const b = read(said);
  if (!b) return null;
  if (b.kind === 'go') return { go: { ...b, note: [b.note, UNDERSTOOD].filter(Boolean).join('. ') }, said };
  if (!worthAsking(a)) return null;
  if (b.kind === 'pick' || b.kind === 'ask' || (b.kind === 'say' && b.text !== TEXT.cannot)) return { show: b, said };
  return null;
}

// "לא נכון" was pressed on a place she went to by a reading: which sentence it was — kept only until her window, which opens again on that sentence, has
// asked (AssistantSheet.jsx). In memory, for this one moment; nothing is stored.
let rejected = null;
export const rejectReading = (text) => { rejected = typeof text === 'string' ? text : null; };
export const wasRejected = (text) => { const was = rejected !== null && rejected === text; rejected = null; return was; };
