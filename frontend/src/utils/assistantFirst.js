// The AI model reads first — the turn Zahi set on 30.12: "ברגע שהיא מתוכנתת בצורה מסוימת ולא משתמשת בAI לצערי זה מתכון לכישלון טוטאלי כי יש אינסוף אפשרויות
// שאנחנו לא יכולים לכסות הכל / לכן תמיד אמרתי והדגשתי שויולה צריכה להיות כמו שאתה או קלוד דואט עבורי".
// Until now the model was asked only about a sentence her own rules did not understand (assistantModel.worthReading). A sentence they did understand she
// acted on at once — and where they were sure and wrong, nobody read it a second time: in a project with a company that is named "אינסטלציה",
// "מה פתוח באינסטלציה בבניין A" opened the list of that COMPANY, and a plumbing defect that was not given to it was simply not there.
// From now on, for whoever the model is open to, such a sentence goes to the model first as well, and her own rules are the spare wheel:
//   - the reading leads to a place that says something her own place does not  -> she goes by the reading, with "לא נכון" as at every place she opens by one;
//   - it says nothing more (the same page, and every part of its filter is in hers, as it is)  -> her own place, exactly as she goes by herself: a reading
//     holds less than her rules do (a day of the diary, two things at once) — and less is never a correction;
//   - no answer in time, no reception, the model is off, the cap of the month, a user who did not agree  -> her own answer, as always.
// What her own rules are sure of gives way only to a place or to a draft: never to her brief, to a note or to her notebook (`sureOf` — her window does not
// let a reading of such a sentence write a line or open her brief).
// What stays hers alone, at once and at no cost: an example that was pressed; her four fixed orders ("מה מחכה לי", "מה את זוכרת", "תשכחי", "תזכרי ש" — her
// window answers them before it comes here); her help; a choice she offers between real things of the project; what she understood and cannot do; a place
// she went to by a lesson a person taught her; and a sentence she was corrected on (assistantFix.js).
// Pure functions — no React, no network, no storage.
import { worthReading } from './assistantModel';
import { TEXT as FIX } from './assistantFix';

const taught = (a) => Array.isArray(a.used) && a.used.length > 0;   // she leaned on her notebook of lessons: what a person told her comes before the model
// her own answer is a place she goes to by herself
export const ownPlace = (a) => !!a && a.kind === 'go' && typeof a.url === 'string' && a.url !== '';

// Is the model asked about the sentence her own answer `a` is to? (Whether this user may ask it at all is her window's to know.)
// As before: every answer that is worth a reading — and, since this step, a draft her rules are sure of and a place she would go to by herself.
export const asksFirst = (a) => worthReading(a) || (ownPlace(a) && !taught(a));

// Her own rules have what to do with the sentence: a place she goes to, or a draft they are sure of (the sentence itself said "ליקוי" — assistantDraft.draftOf).
export const sureOf = (a, made) => ownPlace(a) || !!(made && made.sure);

// How long she waits for the model, in ms. When her own rules already have what to do — a place, a draft they are sure of — a person is not kept
// waiting as long as when there is nothing else to show; undefined = as long as the service itself waits (assistantUnderstandService.js).
export const WAIT_SURE = 5000;
export const waitOf = (a, made) => (sureOf(a, made) ? WAIT_SURE : undefined);

const parts = (url) => { const s = String(url == null ? '' : url), at = s.indexOf('?'); return { path: at < 0 ? s : s.slice(0, at), query: new URLSearchParams(at < 0 ? '' : s.slice(at + 1)) }; };
// Does the address `its` say something the address `hers` does not? — another page, or a part of the filter that is not in hers as it is.
export function saysMore(hers, its) {
  const mine = parts(hers), other = parts(its);
  if (mine.path !== other.path) return true;
  for (const [key, value] of other.query) if (mine.query.get(key) !== value) return true;
  return false;
}

// Where she goes: `to` = the place the model's reading leads to (or nothing), next to her own answer `a` — and `plain`, her own answer to the same
// sentence when no page is open. On the list that is open her rules read a sentence on top of what the list shows (assistantList.js), so her own
// place may hold parts the sentence never said: "מה פתוח באינסטלציה בבניין B", said on the list of the plumbers of building A, kept "אינסטלטור" of
// that list next to the company she took the word for — and the reading, which was right, looked like less (Zahi, 30.12, on staging: "לא היה בכלל
// אפשרות לסמן לא נכון"). So the reading is measured against what her rules read in the sentence itself.
//   -> her own place, when the reading leads to that very place, or says nothing more than her rules read in the sentence
//   -> `to`, as it is (with what makes its "לא נכון"), when it says something they did not   |   nothing, when there was nothing
export function placeToGo(a, to, plain) {
  if (!to) return null;
  if (!ownPlace(a)) return to;
  if (!saysMore(a.url, to.url) && !saysMore(to.url, a.url)) return { ...a };   // the very same place
  return saysMore((ownPlace(plain) ? plain : a).url, to.url) ? to : { ...a };
}

// The model read a new defect, and her rules answered it with `drafted` (assistantDefectReading.draftByReading). In the place of a place she would go
// to by herself only a draft is shown — or her question which building, whose every button is one: never a message about what is missing.
export const replaces = (a, drafted) => !!drafted && (!ownPlace(a) || drafted.kind === 'draft' || drafted.kind === 'pick');

// "לא נכון" was pressed on a place the model's reading led to, and to that sentence her own rules have an answer of their own: she offers it, and does
// not ask for the sentence in other words. `plain` = her own answer; `mine` = the draft her rules made of it, or `plain` itself.
//   -> her draft, when her rules are sure of it   |   her own place, as a button   |   null: she has nothing of her own to offer
export const OFFER = 'אולי התכוונת לזה?';
export function ownAfterWrong(plain, mine) {
  if (mine && mine.kind === 'draft' && mine.sure) return mine;
  if (!ownPlace(plain) || typeof plain.where !== 'string' || !plain.where) return null;
  return { kind: 'pick', head: FIX.sorry, text: OFFER, options: [{ label: plain.where, url: plain.url, where: plain.where, note: plain.note || null }] };
}
