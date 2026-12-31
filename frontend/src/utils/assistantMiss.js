// Where Viola did not do well — what is kept of it, and the words the admin card shows (components/admin/AssistantMissesCard.jsx).
// Zahi, 30.12: "אני אצטרך ואהיה חייב שיהיה לנו דרך ללמוד מהבקשות של המשתמשים … ברגע שהמשתמש מתוסכל כי ויולה לא מתפקדת כמו שהוא רוצה הוא
// יפסיק להשתמש … לנו תהיה בקרה על זה". A sentence of hers that went wrong is a "miss", of one of three kinds:
//   wrong   — the person pressed "לא נכון" on a place she opened;
//   silent  — she asked the AI model and no answer came in time, so she went by her own rules (nobody is told so on the screen);
//   cannot  — nobody understood: she answered "את זה אני עוד לא יודעת לעשות" or "לא הבנתי לאן".
// The first step keeps two things: of every user only that a miss of a kind happened (a number — no sentence, no name); of the platform's super
// admins also the sentence itself and what she did with it. Everything is deleted after 30 days.
// A regular user's app sends the kind alone (forUser): his sentence never leaves the device for this.
// Pure functions — no React, no network. What the server sends is read as data only: anything that is not a miss is dropped.
import { momentOf } from './assistantMemoryDate';
import { mayAsk, worthAsking } from './assistantModel';

export const KINDS = ['wrong', 'silent', 'cannot'];
export const MISS_WORDS = {
  title: 'ויולה: מה לא הלך',
  about: 'כדי לשפר אותה. המספרים מכל המשתמשים, בלי משפטים ובלי שמות. המשפטים עצמם רק של מי שהסכים לכך ושל מנהלי המערכת, בלי לרשום מי כתב אותם. כל משפט נמחק אחרי 30 יום.',
  days: (n) => `ב-${n} הימים האחרונים`,
  kinds: { wrong: 'לא נכון', silent: 'ה-AI לא ענה', cannot: 'לא ידעה' },
  list: 'המשפטים האחרונים',
  none: 'עוד לא נרשם אף משפט.',
  failed: 'שגיאה בטעינת הרשימה',
};

const MAX_TEXT = 300, MAX_DID = 200, MAX_ITEMS = 50;
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const count = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

// ---- what the app reports (services/assistantMissService.js sends it; the server counts it, and keeps a super admin's sentence)

// why no answer came from the model, of how the request ended: the status the server answered with (0 = no answer reached the device) and the
// code of the failure. 'off' — the model is switched off — is no miss: her own rules are then simply all there is.
export const WHYS = ['late', 'offline', 'refused', 'paused', 'busy', 'error'];
export function whyOf(status, code) {
  if (!status) return code === 'ECONNABORTED' || code === 'ETIMEDOUT' ? 'late' : 'offline';
  if (status === 403 || status === 404) return 'refused';
  if (status === 409) return 'off';
  return status === 429 ? 'busy' : 'error';
}
const WHY_WORDS = {
  late: (ms) => `ה-AI לא ענה תוך ${Math.round((ms > 0 ? ms : 8000) / 1000)} שניות`,
  offline: () => 'לא הייתה קליטה, וה-AI לא נשאל',
  refused: () => 'השרת לא נתן לשאול את ה-AI',
  paused: () => 'ה-AI לא נשאל, כי השרת סירב כמה דקות קודם',
  busy: () => 'ה-AI לא ענה: יותר מדי שאלות, או שהתקרה החודשית נגמרה',
  error: () => 'ה-AI לא ענה: שגיאה בשרת',
};
const said = (v) => text(v, MAX_TEXT);
const where = (a) => (a && typeof a.where === 'string' ? a.where.trim() : '');

// "לא נכון" was pressed on the place `a` she had opened for the sentence -> the miss
export function wrongMiss(sentence, a) {
  const by = a && a.model ? 'היא פתחה לפי ה-AI' : a && a.fix ? 'היא פתחה לפי תיקון קודם'
    : a && Array.isArray(a.used) && a.used.length ? 'היא פתחה לפי מה שלימדו אותה' : 'היא פתחה לפי החוקים שלה';
  return said(sentence) ? { kind: 'wrong', text: said(sentence), did: text(where(a) ? `${by}: ${where(a)}` : by, MAX_DID) } : null;
}

// what she did by herself, in a few words
const hers = (shown) => (!shown ? 'היא ענתה לפי החוקים שלה' : shown.kind === 'go' && where(shown) ? `היא פתחה לפי החוקים שלה: ${where(shown)}`
  : shown.kind === 'draft' ? 'היא הציגה טיוטה של ליקוי לפי החוקים שלה' : shown.kind === 'ask' || shown.kind === 'pick' ? 'היא שאלה שאלה משלה' : 'היא ענתה לפי החוקים שלה');

// The end of a sentence: `shown` = what she does with it (the place she goes to, or the answer she shows), and `lost` = how the question to the model
// failed ({ failed, waited } of the service), or nothing when it was not asked or it answered.   -> the miss, or null when nothing went wrong
//   cannot — what she shows is that nobody understood (assistantModel.worthAsking: she did not understand, she asks which page was meant, she cannot yet)
//   silent — the model was asked and gave no answer, and she went on by her own rules
export function missAfter(sentence, lost, shown) {
  if (!said(sentence)) return null;
  const why = lost && WHYS.includes(lost.failed) ? lost.failed : null;
  const first = why ? `${WHY_WORDS[why](lost.waited)}. ` : '';
  if (worthAsking(shown)) {
    const answered = shown.kind === 'ask' ? 'היא לא הבינה, ושאלה לאיזה דף הכוונה' : `היא ענתה: "${text(shown.text, 120)}"`;
    return { kind: 'cannot', text: said(sentence), did: text(first + answered, MAX_DID) };
  }
  return why ? { kind: 'silent', why, text: said(sentence), did: text(first + hers(shown), MAX_DID) } : null;
}

// execution control (assistantQc.js): a stage was said, and the project has no stage by that name — she asked which one was meant
export const stageMiss = (sentence) => (said(sentence) ? { kind: 'cannot', text: said(sentence), did: 'היא לא מצאה שלב כזה בבקרת הביצוע של הפרויקט, ושאלה איזה שלב' } : null);

// what leaves the device: the whole miss of a super admin, and of a user whose consent says that a sentence she failed on is kept (`keeps` — exactly
// true: assistantKeeps.mayKeep); of everybody else its kind alone (and why the model gave no answer) — never a sentence
export function forUser(miss, user, keeps) {
  if (!miss || !KINDS.includes(miss.kind)) return null;
  if (mayAsk(user) || keeps === true) return miss;
  return miss.kind === 'silent' && WHYS.includes(miss.why) ? { kind: miss.kind, why: miss.why } : { kind: miss.kind };
}

// ---- what the admin card shows

// the server's answer -> { days, counts: { wrong, silent, cannot }, items: [{ id, at, kind, text, did }] } — or null when it is not such an answer
export function cleanMisses(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const given = data.counts && typeof data.counts === 'object' ? data.counts : {};
  const items = (Array.isArray(data.items) ? data.items : []).map((m) => (m && typeof m === 'object' && KINDS.includes(m.kind) && text(m.text, MAX_TEXT)
    ? { id: String(m.id == null ? '' : m.id), at: momentOf(m.at), kind: m.kind, text: text(m.text, MAX_TEXT), did: text(m.did, MAX_DID) } : null)).filter(Boolean).slice(0, MAX_ITEMS);
  return { days: Number.isInteger(data.days) && data.days > 0 ? data.days : 30, counts: { wrong: count(given.wrong), silent: count(given.silent), cannot: count(given.cannot) }, items };
}

const DAY = 24 * 60 * 60 * 1000;
const DAYS = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'שבת'];
const two = (n) => String(n).padStart(2, '0');
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// when a miss happened, as seen from `now`: 'היום, 12:37' | 'אתמול, 16:05' | 'יום שלישי, 15.12, 09:10' — or '' when it has no moment
export function whenOf(at, now) {
  if (typeof at !== 'number' || !Number.isFinite(at) || !(now instanceof Date) || Number.isNaN(now.getTime())) return '';
  const then = new Date(at), hour = `${two(then.getHours())}:${two(then.getMinutes())}`;
  const days = Math.round((midnight(now) - midnight(then)) / DAY);
  if (days <= 0) return `היום, ${hour}`;
  if (days === 1) return `אתמול, ${hour}`;
  return `${DAYS[then.getDay()]}, ${then.getDate()}.${then.getMonth() + 1}, ${hour}`;
}
