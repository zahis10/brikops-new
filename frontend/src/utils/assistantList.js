// Viola's lists (#638): "תראי לי את הליקויים של האינסטלטור", "הליקויים הפתוחים", "ליקויים באיחור", "הליקויים עם המילה טיח".
// A filtered list of the project's defects is a page that already exists — the list of all the project's defects (ProjectTasksPage,
// /projects/<id>/tasks) — opened with its filter already set in the address: statusChip, bucket, overdue, q. She only goes there:
// nothing is fetched here and nothing is created, and what the manager sees is what that page (and the server behind it) lets him see.
// A word she does not know inside such a sentence ("הליקויים הפתוחים של אלקטרה") is asked about — that word, not her own filter words —
// and the list without it is what she offers (listQuestion).
// Pure functions, no React, no network. The sentence itself is read by assistantParser.js; here only the words of a filter are read.
import { parseCommand, pageAddress, wordKind, lex } from './assistantParser';
import { getBucketForTrade, getBucketLabel } from './categoryBuckets';

const { words, isAny, seqAt, S, tidy, TRADE } = lex;
const GO = 'קחי אותי ';
const MAX_WORDS = 4, MAX_BUILDINGS = 12;   // as in assistantAsk.js: a whole sentence is not "a word she does not know"; the buildings she offers as an answer
// the status chips of that page: the key it reads from the address, how she says it, how people say it (the longer phrases first)
const STATUS = [
  ['pending_manager_approval', 'ממתינים לאישור מנהל', ['ממתינים לאישור מנהל', 'ממתין לאישור מנהל', 'מחכים לאישור מנהל', 'ממתינים לאישור', 'ממתין לאישור', 'מחכים לאישור']],
  ['pending_contractor_proof', 'ממתינים להוכחת קבלן', ['ממתינים להוכחת קבלן', 'ממתין להוכחת קבלן', 'ממתינים להוכחה', 'ממתין להוכחה']],
  ['returned_to_contractor', 'הוחזרו לקבלן', ['הוחזרו לקבלן', 'הוחזר לקבלן', 'חזרו לקבלן', 'הוחזרו']],
  ['reopened', 'נפתחו מחדש', ['נפתחו מחדש', 'נפתח מחדש']],
  ['in_progress', 'בביצוע', ['בביצוע', 'בטיפול']],
  ['assigned', 'שויכו', ['שויכו', 'משויכים', 'שויך']],
  ['closed', 'סגורים', ['סגורים', 'סגורות', 'נסגרו']],
  ['open', 'פתוחים', ['פתוחים', 'פתוחות', 'פתוח']],
].map(([key, label, said]) => [key, label, said.map(words)]);
const LATE = ['באיחור', 'עם איחור', 'מאחרים', 'מאוחרים', 'בפיגור', 'שעבר זמנם'].map(words);
const BEFORE_WORD = ['שכלולה בהם המילה', 'שכלולים בהם המילה', 'שכלולה בהן המילה', 'שמופיעה בהם המילה', 'שיש בהם את המילה', 'שיש בהם המילה', 'שיש בהן המילה',
  'שמכילים את המילה', 'שכתוב בהם', 'שכתוב בהן', 'שמכילים', 'עם המילה', 'המילה'].map(words);
// the trades, as the parser knows them (the table a new defect is read with), as the buckets of that page. "כללי" is left out: "הליקויים הכללי" is not a trade.
// A material that is not the name of its bucket ("טיח" belongs to the bucket "שלד") is searched for as a word instead: "ליקויי טיח" = the defects that say "טיח".
const AS_WORD = S('טיח', 'בנייה', 'בניה');
const TRADES = TRADE.filter(([key]) => key !== 'general').flatMap(([key, strong, weak]) => strong.concat(weak.filter((w) => !AS_WORD.has(words(w)[0]))).map((w) => [getBucketForTrade(key), words(w)])).sort((a, b) => b[1].length - a[1].length);
const LIST_WORD = S('ליקויי', 'נושאים');   // "ליקויי ריצוף", "כל הנושאים שקשורים ל…": the defects, said in another way
const WHICH = S('מה', 'איזה', 'אילו', 'איזו');   // "מה הליקויים הפתוחים?" asks for a list too ("כמה …?" asks for a number — not yet)
// words that only tie a filter to the sentence, and the verbs a list is asked for with ("תסנני לי את…", "חפשי את…"). Each one exactly as it is written here:
// a short word must not be found inside a name ("ברק" is not "רק"), and "לפתוח" is the verb, not the status "פתוח"
const STATE_KEY = S('מצב', 'במצב', 'סטטוס', 'בסטטוס');
const LINK = S('כל', 'כלל', 'רק', 'קשורים', 'שקשורים', 'הקשורים', 'שייכים', 'ששייכים', 'השייכים', 'תחום', 'בתחום', 'קטגוריה', 'בקטגוריה', 'קטגוריית', 'בקטגוריית', 'מקצוע',
  'קבלן', 'הקבלן', 'לקבלן', 'קבלני', 'חברה', 'החברה', 'לחברה', 'חברת', 'לחברת', 'אצל', 'של', 'עם', 'מצב', 'במצב', 'סטטוס', 'בסטטוס', 'שהם', 'שהן',
  'סנני', 'תסנני', 'סנן', 'תסנן', 'לסנן', 'חפשי', 'תחפשי', 'חפש', 'תחפש', 'לחפש', 'מצאי', 'תמצאי', 'מצא', 'תמצא', 'למצוא', 'תני', 'תן', 'לראות', 'לפתוח', 'תוכלי', 'תוכל', 'רשימה');
const CLOSED_ONE = words('סגור')[0];
const SEARCHABLE = /^[א-תa-zA-Z0-9][א-תa-zA-Z0-9'׳״"]{1,39}$/;   // the one word she searches for: letters and digits only, 2-40 characters
const at = (t, i, list) => { for (const name of list) { const n = seqAt(t, i, name); if (n) return n; } return 0; };

export const LIST_TEXT = {
  oneTrade: 'אפשר לסנן לפי תחום אחד בכל פעם. כתוב שוב עם תחום אחד.',
  oneStatus: 'אפשר לסנן לפי מצב אחד בכל פעם. כתוב שוב עם מצב אחד.',
  oneWord: 'אפשר לחפש מילה אחת בכל פעם. כתוב שוב עם מילה אחת.',
  place: 'רשימה מסוננת של בניין או של דירה עוד לא למדתי. מה לפתוח?',
};

// Reads the words of a filter out of the sentence.
//   -> { f, tokens, drop, loose } | null (no filter in it; or it cannot be a list at all: an action, a number that is asked for, a word to search for that is not a plain word)
//      f = the filter; drop = the words that are not part of what is left to read; loose = the places of the words that are no part of a filter and that she does not know
function scan(text, project) {
  // "ליקויי ריצוף" = the defects …; "במצב סגור" (the page's own name of that status) = the closed ones — "סגור" alone stays an action ("סגור את …")
  const typed = String(text == null ? '' : text).split(/\s+/).filter(Boolean), clean = typed.map((w) => words(w)[0]);
  let given = typed.map((w, i) => (clean[i] && isAny(clean[i], LIST_WORD) ? 'הליקויים' : clean[i] === CLOSED_ONE && STATE_KEY.has(clean[i - 1]) ? 'סגורים' : w)).join(' ');
  let first = parseCommand(given, project);
  if (first.cannot) {   // "מה הליקויים הפתוחים?": the question word goes, and the sentence is read again. Any other question, and every action ("סגרי את…"), is not a list
    const which = first.tokens.findIndex((x) => x.k !== 'fill' && x.k !== 'sep');
    if (which < 0 || !WHICH.has(words(first.tokens[which].w)[0])) return null;
    given = first.tokens.filter((x, i) => i !== which).map((x) => x.w).join(' ');
    first = parseCommand(given, project);
    if (first.cannot) return null;
  }
  // a sentence with no go-word is read once more with one in front — after the greeting, if it has one (as assistantAsk does)
  const isGo = first.tokens.some((x) => x.k === 'cmd' || x.k === 'page');
  let hello = 0; while (!isGo && hello < first.tokens.length && (first.tokens[hello].k === 'fill' || first.tokens[hello].k === 'sep')) hello++;
  const said = isGo ? given : GO + first.tokens.slice(hello).map((x) => x.w).join(' ');
  const nav = isGo ? first : parseCommand(said, project);
  const t = words(said), tokens = nav.tokens;
  if (t.length !== tokens.length) return null;
  const f = { status: null, bucket: null, late: false, q: null, many: null }, drop = new Array(t.length).fill(false), loose = [];
  const take = (i, n) => { for (let k = i; k < i + n; k++) drop[k] = true; };
  for (let i = isGo ? 0 : 2; i < t.length; i++) {
    const k = tokens[i].k;
    if (k === 'cmd' || k === 'page' || k === 'place' || k === 'sep' || k === 'fill') continue;
    const lead = at(t, i, BEFORE_WORD);
    if (lead) {   // "… עם המילה טיח": the next word, as it was typed, is what she searches for
      const w = tokens[i + lead] && t[i + lead] !== ',' ? tidy(tokens[i + lead].w) : '';
      if (!SEARCHABLE.test(w)) return null;
      if (f.q && f.q !== w) f.many = 'oneWord';
      f.q = w; take(i, lead + 1); i += lead; continue;
    }
    let n = at(t, i, LATE);
    if (n) { f.late = true; take(i, n); i += n - 1; continue; }
    if (LINK.has(t[i])) { drop[i] = true; continue; }
    const status = STATUS.find((x) => (n = at(t, i, x[2])));
    if (status) { if (f.status && f.status !== status[0]) f.many = 'oneStatus'; f.status = status[0]; take(i, n); i += n - 1; continue; }
    const material = isAny(t[i], AS_WORD);
    if (material) { if (f.q && f.q !== material) f.many = 'oneWord'; f.q = material; drop[i] = true; continue; }
    const trade = TRADES.find((x) => (n = seqAt(t, i, x[1])));
    if (trade) { if (f.bucket && f.bucket !== trade[0]) f.many = 'oneTrade'; f.bucket = trade[0]; take(i, n); i += n - 1; continue; }
    if (wordKind(tokens[i].w) === 'fill') continue;
    loose.push(i); drop[i] = true;   // a word that is not part of a filter, and that she does not know
  }
  return f.status || f.bucket || f.late || f.q ? { f, tokens, drop, loose } : null;
}

// -> her answer when the sentence asks for a filtered list of the project's defects:
//      { kind: 'go', url, where, used? }        the list, with its filter in the address
//      { kind: 'pick', text, options }          a place was said too: the filtered list of the whole project, or (when the place was found) the defects page of that place
//      { kind: 'say', text }                    two trades, two statuses, or two words to search for
//    null when it does not (a word that is not part of a filter, another page, no filter at all) — then she answers as she did before.
export function listRequest(text, project, projectId) {
  const read = scan(text, project);
  if (!read || read.loose.length) return null;
  const { f, tokens, drop } = read;
  const g = parseCommand(tokens.filter((x, i) => !drop[i]).map((x) => x.w).join(' '), project);   // what is left must be "the defects" — of the project, or of a place
  if (g.intent !== 'page' || g.page !== 'defects') return null;
  if (f.many) return { kind: 'say', text: LIST_TEXT[f.many] };
  const p = new URLSearchParams();
  if (f.status) p.set('statusChip', f.status);
  if (f.bucket) p.set('bucket', f.bucket);
  if (f.late) p.set('overdue', 'true');
  if (f.q) p.set('q', f.q);
  // said in the order the page itself writes its filter ("מסונן לפי: …"): status, trade, late, word
  const labels = [f.status && STATUS.find((x) => x[0] === f.status)[1], f.bucket && getBucketLabel(f.bucket), f.late && 'באיחור', f.q && `"${f.q}"`].filter(Boolean).join(' · ');
  const list = { url: `/projects/${projectId}/tasks?${p.toString()}`, where: `רשימת הליקויים: ${labels}` };
  if (g.building || g.unit || g.questions.length) {   // a list of one building or one apartment is not something that page does yet: she says so, and offers what she can open
    const place = g.questions.length ? null : pageAddress(g, projectId);
    return { kind: 'pick', text: LIST_TEXT.place, options: [{ label: `${labels} — בכל הפרויקט`, ...list }].concat(place ? [{ label: place.where, ...place }] : []) };
  }
  return g.used && g.used.length ? { kind: 'go', ...list, used: g.used } : { kind: 'go', ...list };
}

// A list was asked for, with a word she does not know in the sentence ("הליקויים הפתוחים של אלקטרה").
//   -> her question about that word, as assistantAsk.question makes one: the guess she offers is the list without it. | null
// What the manager answers is handled as any answer of his (assistantGo.teach): "yes" opens that list and teaches nothing; a building is learned.
export function listQuestion(text, project, projectId) {
  const read = scan(text, project);
  if (!read || !read.loose.length) return null;
  const run = read.loose.filter((i, n) => i === read.loose[0] + n);   // one question at a time: the first run of such words
  const said = run.map((i) => tidy(read.tokens[i].w));
  if (said.some((w) => !w) || said.length > MAX_WORDS) return null;
  const list = listRequest(read.tokens.filter((x, i) => !read.loose.includes(i)).map((x) => x.w).join(' '), project, projectId);
  if (!list || list.kind !== 'go') return null;
  const buildings = (project.buildings || []).slice(0, MAX_BUILDINGS).map((b) => ({ id: b.id, label: b.name }));
  return { said: said.join(' '), guess: { url: list.url, where: list.where }, kinds: buildings.length ? ['page', 'building'] : ['page'], buildings, hasPage: false, span: null, guessPage: null, place: { building: null, unit: null } };
}
