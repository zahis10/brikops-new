// Viola's notebook of the user (her memory, step 1): what he asked her to remember, kept on our own server — a notebook for every USER, not for every
// project. Zahi, 28.12: "תזכור הכל ותיצור לעצמה זכרון לא עבור כל פרויקט בנפרד, אלא עבור כל משתמש בנפרד", and: "מה שאתה בשבילי זה מה שאני רוצה שויולה
// תהיה עבור המשתמשים שלנו".
// In this step he tells her to remember — "תזכרי ש…" — and she writes the line; he asks what she remembers — "מה את זוכרת?" — and she shows her lines,
// each with a button that deletes it. The lines are the server's (contractor_ops/assistant_memory.py): his own alone, at most MAX_LINES of them.
// She does not use the lines yet. The AI model has no part in this file: what she writes by herself, when a sentence tells her a thing without
// "תזכרי ש", is step 2 (assistantNoteReading.js).
// "תזכירי לי …" (a reminder for a day) is not hers here either: that is the step of the reminders.
// Two things she never writes: a password, and a long number (a phone, an identity number, a card). The server refuses them too.
// Pure functions, no React, no network.
import { plain } from './assistantHelp';
import { momentOf } from './assistantMemoryDate';

export const MAX_LINES = 200;   // the server's own limits: the lines of one user,
export const MAX_LEN = 300;     // and the length of a line — a whole sentence to her (assistantGo.MAX_TEXT)

const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;   // direction marks a keyboard or a paste may add
const OPEN = '(?:(?:היי|הי|הלו|שלום|ויולה|אז|טוב|אוקיי|אוקי|רגע|בבקשה)[ ,]+)*';
const HERS = '(?:לך|לעצמך|אצלך|בפנקס(?: שלך)?)';
// "תזכרי …" by itself; a verb of writing only with "לך" / "לעצמך" / "בפנקס" — "תרשמי ליקוי בדירה 2 …" is an order of a new defect, not a line of her notebook
const VERB = `(?:(?:תזכרי|זכרי|תזכור|זכור)(?: ${HERS})?|(?:תרשמי|רשמי|תרשום|רשום|תשמרי|שמרי|תשמור|שמור|תכתבי|כתבי|תכתוב|כתוב) ${HERS})(?: בבקשה)?`;
const KEEP = new RegExp(`^${OPEN}${VERB}(?:\\s*[:,]\\s*|\\s+)(.+)$`);
const BARE = new RegExp(`^${OPEN}${VERB}[ .!?]*$`);
// "ש" that opens what is to be remembered — "תזכרי שהפרויקט בשלב גמרים" — is not part of the line. It is taken off only where it cannot be the first
// letter of a word: "תזכרי שרברב מגיע מחר" and "תזכרי שיש קררה הוזמן" keep theirs.
const THAT = /^ש(?=ה[א-ת]|(?:אני|אנחנו|אתה|הוא|היא|הם|הן|זה|זאת|זו|אין|לא|כל|צריך|צריכה|צריכים|אסור|מותר|כדאי|חסר|חסרה|חסרים)(?: |$)|יש (?:לי|לנו|לו|לה|להם|לך|כאן|פה|שם|עוד)(?: |$))/;
const THIS = /^(?:את )?(?:זה|זאת|זו|הכל|הכול)[ .!?]*$/;        // "תזכרי את זה": she remembers nothing of the sentence before — she asks what
const TAIL = /(?:[ ,]+(?:בבקשה|תודה|ויולה))+[ .!]*$/;
const SECRET = /סיסמ[הא]|ססמ[הא]|סיסמת|ססמת|password|passcode/i;
const LONG_NUMBER = /\d(?:[ -]?\d){8,}/;   // nine digits and more, with spaces or dashes between them: a phone, an identity number, a card — not a date or a sum
export const isSecret = (text) => SECRET.test(text) || LONG_NUMBER.test(text);

// The sentence asks her to remember something:
//   null                  it does not
//   { text }              the line to keep, in the user's own words
//   { refused: 'what' }   nothing was said to remember ("תזכרי", "תזכרי את זה")
//   { refused: 'secret' } a password or a long number: she does not write it
export function toRemember(given) {
  const s = String(given == null ? '' : given).normalize('NFC').replace(MARKS, '').replace(/\s+/g, ' ').trim();
  if (BARE.test(s)) return { refused: 'what' };
  const m = KEEP.exec(s);
  if (!m) return null;
  const said = m[1].replace(THAT, '').replace(TAIL, '').trim();
  if (!said || THIS.test(said)) return { refused: 'what' };
  if (isSecret(said)) return { refused: 'secret' };
  return { text: said.slice(0, MAX_LEN) };
}

const RECALL = [
  /^מה (?:את |אתה )?(?:זוכרת|זוכר)(?: (?:עליי|עלי|ממני|על הפרויקט|על הפרויקט שלי|עד עכשיו))?$/,          // "מה את זוכרת", "מה את זוכרת עליי"
  /^מה (?:רשמת|כתבת|שמרת)(?: (?:לך|לעצמך|אצלך|בפנקס|בפנקס שלך|עליי|עלי))*$/,                               // "מה רשמת לעצמך"
  /^מה (?:את|אתה) (?:יודעת|יודע) (?:עליי|עלי)$/,                                                           // "מה את יודעת עליי" (not "… לעשות": that is her help)
  /^מה (?:יש )?(?:בפנקס|בזיכרון|בזכרון)(?: שלך)?$/,                                                        // "מה יש בפנקס שלך"
  /^(?:(?:תציגי|הציגי|תפתחי|פתחי|תני)(?: לי)? )?(?:את )?(?:הפנקס|הזיכרון|הזכרון)(?: שלך)?$/,               // "תראי לי את הפנקס", "הפנקס שלך"
  /^מה (?:ביקשתי|אמרתי)(?: (?:ממך|לך))? (?:שתזכרי|שתזכור|לזכור|לרשום)$/,                                   // "מה ביקשתי שתזכרי"
];
// the sentence asks what she remembers. `learned` = the words this site taught her: a sentence that has one stays with what she was taught
export function isRecall(text, learned) {
  const t = plain(text);
  if (!t || !RECALL.some((re) => re.test(t))) return false;
  return !(Array.isArray(learned) ? learned : []).some((l) => { const p = l && typeof l.phrase === 'string' ? plain(l.phrase) : ''; return !!p && ` ${t} `.includes(` ${p} `); });
}

const ID = /^[A-Za-z0-9-]{8,64}$/;
// The lines of an answer of the server that are whole, newest first: [{ id, text, at? }] — or null when it is not an answer at all.
// `at` = the moment the line was written, when the server gave one (assistantMemoryDate.js: its words are shown under the line).
// A line is used as data only: its words are shown as text, and its name is only sent back to delete it.
export function tidyMemory(answer) {
  const raw = answer && typeof answer === 'object' && Array.isArray(answer.lines) ? answer.lines : null;
  if (!raw) return null;
  const rows = [], seen = new Set();
  for (const l of raw) {
    if (rows.length >= MAX_LINES) break;
    if (!l || typeof l !== 'object') continue;
    const id = typeof l.id === 'string' && ID.test(l.id) ? l.id : null;
    const text = typeof l.text === 'string' && l.text.trim() && l.text.length <= MAX_LEN && !/[\u0000-\u001f\u007f]/.test(l.text) ? l.text.trim() : null;
    if (!id || !text || seen.has(id)) continue;
    seen.add(id);
    const at = momentOf(l.at);
    rows.push(at === null ? { id, text } : { id, text, at });
  }
  return rows;
}

export const MEMORY = {
  kept: 'רשמתי לעצמי.',
  same: 'את זה אני כבר זוכרת.',
  full: 'הפנקס שלי מלא.',
  fullHow: `יש בו ${MAX_LINES} שורות. מחק שורה כדי שאוכל לרשום עוד.`,
  how: 'כדי למחוק שורה, לחץ על הפח שלידה.',
  none: 'הפנקס שלי ריק.',
  say: 'אמור לי "תזכרי ש…", ואני ארשום.',
  what: 'מה לרשום?',
  never: 'את זה אני לא רושמת.',
  secret: 'סיסמאות ומספרים ארוכים, כמו טלפון או תעודת זהות, לא נשמרים בפנקס שלי.',
  failed: 'לא הצלחתי לרשום עכשיו.',
  unread: 'לא הצלחתי לקרוא את הפנקס עכשיו.',
  again: 'בדוק את החיבור ונסה שוב.',
  ask: 'למחוק את השורה?',
  notDeleted: 'לא הצלחתי למחוק עכשיו. נסה שוב.',
};
const headOf = (rows) => (rows.length === 1 ? 'אני זוכרת דבר אחד' : `אני זוכרת ${rows.length} דברים`);

// Her answer to "מה את זוכרת?" — and after a line was deleted. `rows` = the lines that were read (tidyMemory), or null when the server did not answer.
//   -> { kind: 'memory', head, text, rows }   her lines, in her answer box, each with its button
//      { kind: 'say', head, text }             her notebook is empty, or it could not be read
export function recallAnswer(rows) {
  if (!Array.isArray(rows)) return { kind: 'say', head: MEMORY.unread, text: MEMORY.again };
  if (!rows.length) return { kind: 'say', head: MEMORY.none, text: MEMORY.say };
  return { kind: 'memory', head: headOf(rows), text: MEMORY.how, rows };
}

// Her answer to "תזכרי ש…". `note` = toRemember() of the sentence; `got` = what the server answered when the line was sent to it
// ({ status: 'kept' | 'same' | 'full' | 'refused', lines }), or null — it was not sent, or the server did not answer.
export function keptAnswer(note, got) {
  if (note && note.refused === 'what') return { kind: 'say', head: MEMORY.what, text: MEMORY.say };
  const status = got && typeof got === 'object' ? got.status : null;
  if ((note && note.refused) || status === 'refused') return { kind: 'say', head: MEMORY.never, text: MEMORY.secret };
  const rows = tidyMemory(got);
  if (!rows || !rows.length || !['kept', 'same', 'full'].includes(status)) return { kind: 'say', head: MEMORY.failed, text: MEMORY.again };
  if (status === 'full') return { kind: 'memory', head: MEMORY.full, text: MEMORY.fullHow, rows };
  return { kind: 'memory', head: status === 'same' ? MEMORY.same : MEMORY.kept, text: MEMORY.how, rows };
}
