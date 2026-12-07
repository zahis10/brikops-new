// Viola's lists (#638, #639): "תראי לי את הליקויים של האינסטלטור", "הליקויים הפתוחים", "ליקויים באיחור", "הליקויים עם המילה טיח",
// "כל מה שקשור לחשמל בדירה 2" — and, when the list is already open, what is said on top of it: "רק הפתוחים", "בדירה 2", "בהמשך לזה …".
// Since #646 also the defects of one company of the project, said by its name or by the name of its contact: "הליקויים הפתוחים של אלקטרה".
// A filtered list of the project's defects is a page that already exists — the list of all the project's defects (ProjectTasksPage,
// /projects/<id>/tasks) — opened with its filter already set in the address: statusChip, bucket, overdue, q, a building or an apartment, and a company.
// She only goes there: nothing is fetched here and nothing is created, and what the manager sees is what that page (and the server behind it)
// lets him see. The address itself is read and written in assistantHere.js.
// A word she does not know inside such a sentence ("הליקויים הפתוחים של אלקטרה") is asked about — that word, not her own filter words —
// and the list without it is what she offers (listQuestion).
// Pure functions, no React, no network. The sentence itself is read by assistantParser.js; here only the words of a filter are read.
import { parseCommand, wordKind, lex } from './assistantParser';
import { getBucketForTrade } from './categoryBuckets';
import { SEARCHABLE, NO_FILTER, isEmpty, listAddress, hereFilter, merge } from './assistantHere';
import { companyLabel, isLegalEnding } from './taskCompany';
import { unitsOf } from './taskPlace';

const { words, isAny, seqAt, S, tidy, TRADE } = lex;
const GO = 'קחי אותי ';
const MAX_WORDS = 4, MAX_BUILDINGS = 12;   // as in assistantAsk.js: a whole sentence is not "a word she does not know"; the buildings she offers as an answer
// the status chips of that page: the key it reads from the address, and how people say it (the longer phrases first). How she says it: STATUS_LABELS (assistantHere.js)
const STATUS = [
  ['pending_manager_approval', ['ממתינים לאישור מנהל', 'ממתין לאישור מנהל', 'מחכים לאישור מנהל', 'ממתינים לאישור', 'ממתין לאישור', 'מחכים לאישור']],
  ['pending_contractor_proof', ['ממתינים להוכחת קבלן', 'ממתין להוכחת קבלן', 'ממתינים להוכחה', 'ממתין להוכחה']],
  ['returned_to_contractor', ['הוחזרו לקבלן', 'הוחזר לקבלן', 'חזרו לקבלן', 'הוחזרו']],
  ['reopened', ['נפתחו מחדש', 'נפתח מחדש']],
  ['in_progress', ['בביצוע', 'בטיפול']],
  ['assigned', ['שויכו', 'משויכים', 'שויך']],
  ['closed', ['סגורים', 'סגורות', 'נסגרו']],
  ['open', ['פתוחים', 'פתוחות', 'פתוח']],
].map(([key, said]) => [key, said.map(words)]);
const LATE = ['באיחור', 'עם איחור', 'מאחרים', 'מאוחרים', 'בפיגור', 'שעבר זמנם'].map(words);
const BEFORE_WORD = ['שכלולה בהם המילה', 'שכלולים בהם המילה', 'שכלולה בהן המילה', 'שמופיעה בהם המילה', 'שיש בהם את המילה', 'שיש בהם המילה', 'שיש בהן המילה',
  'שמכילים את המילה', 'שכתוב בהם', 'שכתוב בהן', 'שמכילים', 'עם המילה', 'המילה'].map(words);
// the trades, as the parser knows them (the table a new defect is read with), as the buckets of that page. "כללי" is left out: "הליקויים הכללי" is not a trade.
// A material that is not the name of its bucket ("טיח" belongs to the bucket "שלד") is searched for as a word instead: "ליקויי טיח" = the defects that say "טיח".
const AS_WORD = S('טיח', 'בנייה', 'בניה');
const TRADES = TRADE.filter(([key]) => key !== 'general').flatMap(([key, strong, weak]) => strong.concat(weak.filter((w) => !AS_WORD.has(words(w)[0]))).map((w) => [getBucketForTrade(key), words(w)])).sort((a, b) => b[1].length - a[1].length);
const LIST_WORD = S('ליקויי', 'נושאים');   // "ליקויי ריצוף", "כל הנושאים שקשורים ל…": the defects, said in another way
const WHICH = S('מה', 'איזה', 'אילו', 'איזו');   // "מה הליקויים הפתוחים?" asks for a list too ("כמה …?" asks for a number — not yet)
const AND_WHICH = { 'ומה': 'מה', 'ואיזה': 'איזה', 'ואילו': 'אילו', 'ואיזו': 'איזו' };   // "ומה באיחור?": the same question words, said as one goes on
// the defects, said with no noun at all: "כל מה שקשור לטיח" (everything that …), "הכל על חשמל" (everything about …).
// Without "כל" — "מה שפתוח", "מה שקשור לדירה 2" — it is what is said of the list that is open, when one is
const WHAT = words('מה')[0], EVERY = S('כל', 'כלל'), ALL = S('הכל', 'הכול'), ABOUT = S('על', 'של', 'לגבי', 'בנושא', 'בעניין');
// words that only tie a filter to the sentence, and the verbs a list is asked for with ("תסנני לי את…", "חפשי את…"). Each one exactly as it is written here:
// a short word must not be found inside a name ("ברק" is not "רק"), and "לפתוח" is the verb, not the status "פתוח"
const STATE_KEY = S('מצב', 'במצב', 'סטטוס', 'בסטטוס');
const ASK = S('סנני', 'תסנני', 'סנן', 'תסנן', 'לסנן', 'חפשי', 'תחפשי', 'חפש', 'תחפש', 'לחפש', 'מצאי', 'תמצאי', 'מצא', 'תמצא', 'למצוא', 'תני', 'תן');
// "… שקשור ל<word>": after one of these a word she does not know is the word to search for (without its "ל")
const TIED_TO = S('קשור', 'שקשור', 'הקשור', 'קשורה', 'שקשורה', 'קשורים', 'שקשורים', 'הקשורים', 'קשורות', 'שקשורות', 'שייך', 'ששייך', 'שייכים', 'ששייכים', 'השייכים', 'נוגע', 'שנוגע', 'נוגעים', 'שנוגעים');
const LINK = S('כל', 'כלל', 'רק', 'בלבד', 'גם', 'וגם', 'לפי', 'תחום', 'בתחום', 'קטגוריה', 'בקטגוריה', 'קטגוריית', 'בקטגוריית', 'מקצוע', 'קבלן', 'הקבלן', 'לקבלן', 'קבלני', 'חברה', 'החברה', 'לחברה', 'חברת', 'לחברת',
  'אצל', 'של', 'ושל', 'ואצל', 'עם', 'לגבי', 'בעניין', 'מצב', 'במצב', 'סטטוס', 'בסטטוס', 'שהם', 'שהן', 'שיש', 'שנמצא', 'שנמצאים', 'עדיין', 'שעדיין', 'כרגע', 'שנשאר', 'שנשארו', 'שנותר', 'שנותרו', 'לראות', 'לפתוח', 'תוכלי', 'תוכל', 'רשימה', ...TIED_TO, ...ASK);
// "… and from these": the manager goes on from the list that is open. OPENERS = words such a sentence may begin with, before its go-word ("ועכשיו תראי לי רק …")
const ONLY = words('רק')[0];
const ON_TOP = ['בהמשך לזה', 'בהמשך לכך', 'בהמשך', 'מתוך הרשימה', 'מהרשימה', 'ברשימה הזאת', 'ברשימה הזו', 'מתוכם', 'מתוכן', 'מתוך אלה', 'מתוך אלו', 'מהם', 'מהן', 'מאלה', 'מאלו', 'האלה', 'האלו', 'הללו', 'אלה', 'אלו', 'בנוסף'].map(words);
const OPENERS = S('עכשיו', 'ועכשיו', 'אז', 'ואז', 'טוב', 'אוקיי', 'אוקי', 'יופי', 'מעולה', 'גם', 'וגם'), TO_SEE = words('לראות')[0];
// "רק ליקוי חשמל של דירה 2", "תראי לי ליקוי חשמל בדירה 2" (#640): said in the singular it is still the defects — when "רק" stands right before it
// ("תפתחי רק ליקוי חשמל …"), or when a word that asks to see, to filter or to search, a question word, or a word of going on, comes before it (asDefects below).
// A sentence that says a new one is made stays what it is — a new defect: "תפתחי ליקוי חשמל בדירה 2", "תני לי לפתוח ליקוי", "ליקוי חדש …" —
// and so does a defect that is described: in "ליקוי חשמל בדירה 2, רק שקע שבור" those words come after it
const ONE_DEFECT = S('ליקוי'), SHOW = S('תראי', 'תראה', 'הראי', 'הראה', 'הציגי', 'הצג', 'תציגי', 'תציג'), AT_WORD = words('את')[0], JUST_ONE = S('אחד');
const OPEN = S('פתח', 'תפתח', 'פתחי', 'תפתחי', 'לפתוח');   // "open": a new defect — or a list, when "רק" says so
const MAKE = S('צור', 'תיצור', 'צרי', 'תיצרי', 'ליצור', 'הוסף', 'תוסיף', 'הוסיפי', 'תוסיפי', 'להוסיף', 'רשום', 'תרשום', 'רשמי', 'תרשמי', 'לרשום', 'דווח', 'תדווח', 'דווחי', 'תדווחי', 'לדווח',
  'חדש', 'חדשה', 'נוסף', 'בנוסף');
const NOT = S('לא', 'שלא', 'בלי', 'ללא', 'חוץ', 'מלבד', 'אינם', 'שאינם', 'אינן', 'שאינן');   // "הליקויים שלא סגורים": a filter of what is NOT — she does not have one
const CLOSED_ONE = words('סגור')[0], FLOOR = S('קומה');
const at = (t, i, list) => { for (const name of list) { const n = seqAt(t, i, name); if (n) return n; } return 0; };
const carriesNothing = (x) => x.k === 'cmd' || x.k === 'fill' || x.k === 'sep' || (x.k === 'text' && wordKind(x.w) === 'fill');
// -> for each word of the sentence: is it "ליקוי" said of the defects (see ONE_DEFECT above)
function asDefects(clean) {
  const make = clean.some((w) => MAKE.has(w)), open = clean.some((w) => OPEN.has(w));
  let before = false;   // a word that asks to see / to filter / to search, a question word ("מה הליקוי של …"), or a word of going on, was already said
  return clean.map((w, i) => {
    const only = clean[i - 1] === ONLY || (clean[i - 1] === AT_WORD && clean[i - 2] === ONLY);
    const yes = !!w && !!isAny(w, ONE_DEFECT) && !make && ((only && !JUST_ONE.has(clean[i + 1])) || (before && !open));
    if (w && (SHOW.has(w) || ASK.has(w) || WHICH.has(w) || at(clean, i, ON_TOP))) before = true;
    return yes;
  });
}

export const LIST_TEXT = {
  oneTrade: 'אפשר לסנן לפי תחום אחד בכל פעם. כתוב שוב עם תחום אחד.',
  oneStatus: 'אפשר לסנן לפי מצב אחד בכל פעם. כתוב שוב עם מצב אחד.',
  oneWord: 'אפשר לחפש מילה אחת בכל פעם. כתוב שוב עם מילה אחת.',
  not: 'לסנן לפי מה ש"לא" עוד לא למדתי. אפשר לבקש מצב אחד, למשל: הליקויים הפתוחים.',
  floor: 'לסנן לפי קומה עוד לא למדתי. אפשר לסנן לפי בניין או לפי דירה.',
  oneCompany: 'אפשר לסנן לפי חברה אחת בכל פעם. כתוב שוב עם חברה אחת.',
  whichCompany: 'השם מתאים לכמה חברות בפרויקט. לאיזו התכוונת?',
  whichBoth: 'השם מתאים לכמה חברות, והדירה נמצאת בכמה בניינים. כתוב שוב עם שם הבניין.',
  searched: 'חיפשתי את המילה בכותרת ובתיאור של הליקויים',
};

// Which companies of the project these words name — the words the parser itself marked as a name (assistantParser, step 1), with the word that leads to
// them ("חברת …", "לקבלן …"). The parser is asked about every company by itself, so a name is read here exactly as it is read there: with its prefixes,
// as dictation may have written it, and never a name too short to be sure of.
//   -> { found: the companies that these words name — one, or several when the same name fits more than one; two: two different names were said }
function companiesIn(said, project) {
  const hits = [];
  for (const c of project.companies || []) {
    const at = parseCommand(said, { buildings: [], companies: [c], contractors: [], learned: [], habits: {} }).tokens.map((x, i) => (x.k === 'who' ? i : -1)).filter((i) => i >= 0);
    if (at.length) hits.push({ c, at });
  }
  const inside = (a, b) => a.length < b.length && a.every((i) => b.includes(i));          // a shorter name inside a longer one that was said: the longer one is meant
  const top = hits.filter((h) => !hits.some((o) => inside(h.at, o.at)));
  const same = (a, b) => a.length === b.length && a.every((i) => b.includes(i));
  return { found: top.map((h) => h.c), two: top.some((h) => !same(h.at, top[0].at)) };
}

// Reads the words of a filter out of the sentence.
//   -> { f, tokens, drop, loose, onTop, verb, asked } | null (no filter in it — unless she stands on the list, where a place alone is something to add;
//      or it cannot be a list at all: an action, a number that is asked for, a word to search for that is not a plain word)
//      f = the filter that was said (f.guessed: the word to search for is a word she does not know, taken from "שקשור ל…";
//          f.many: what cannot be a filter — two of a kind, what is "not", a floor; f.company: a company of the project that was named;
//          f.companies: the name that was said fits several of them);
//      drop = the words that are not part of what is left to read; loose = the places of the words that are no part of a filter and that she does not know;
//      onTop = a word of going on was said ("רק", "בהמשך לזה", "מתוכם", "מה ש…" with no "כל"); verb = the manager's own sentence has a go-word;
//      asked = it has a word that asks to see, to filter or to search
function scan(text, project, onList) {
  // "ליקויי ריצוף" = the defects …; "במצב סגור" (the page's own name of that status) = the closed ones — "סגור" alone stays an action ("סגור את …");
  // "כל מה שקשור ל…" / "הכל על …" = the defects …
  const typed = String(text == null ? '' : text).split(/\s+/).filter(Boolean).map((w) => AND_WHICH[words(w)[0]] || w), clean = typed.map((w) => words(w)[0]);
  const what = (i) => clean[i] === WHAT && /^ש./.test(clean[i + 1] || '');
  const many = asDefects(clean);
  let given = typed.map((w, i) => (many[i] || (clean[i] && isAny(clean[i], LIST_WORD)) ? 'הליקויים' : clean[i] === CLOSED_ONE && STATE_KEY.has(clean[i - 1]) ? 'סגורים'
    : what(i) || (ALL.has(clean[i]) && ABOUT.has(clean[i + 1])) ? 'הליקויים' : w)).join(' ');
  let onTop = typed.some((w, i) => what(i) && !EVERY.has(clean[i - 1]));
  let first = parseCommand(given, project);
  // "ועכשיו בהמשך לזה תראי לי רק …", "אז מה פתוח?": what such a sentence opens with comes before its go-word or its question word.
  // It is taken off (after the greeting), and the sentence is read again
  const t0 = words(given);
  if (t0.length === first.tokens.length) {
    let a = 0; while (a < t0.length && (first.tokens[a].k === 'fill' || first.tokens[a].k === 'sep')) a++;
    let b = a, went = false;
    for (;;) { const n = at(t0, b, ON_TOP); if (n) { went = true; b += n; } else if (t0[b] === ONLY) { went = true; b++; } else if (OPENERS.has(t0[b]) || (b > a && t0[b] === ',')) b++; else break; }
    if (b > a && b < t0.length) {
      if (went) onTop = true;
      given = first.tokens.filter((x, i) => i < a || i >= b).map((x) => x.w).join(' ');
      first = parseCommand(given, project);
    }
  }
  if (first.cannot) {   // "מה הליקויים הפתוחים?": the question word goes, and the sentence is read again. Any other question, and every action ("סגרי את…"), is not a list
    const which = first.tokens.findIndex((x) => x.k !== 'fill' && x.k !== 'sep');
    if (which < 0 || !WHICH.has(words(first.tokens[which].w)[0])) return null;
    given = first.tokens.filter((x, i) => i !== which).map((x) => x.w).join(' ');
    first = parseCommand(given, project);
    if (first.cannot) return null;
  }
  // a sentence with no go-word is read once more with one in front — after the greeting, if it has one (as assistantAsk does)
  const verb = first.tokens.some((x) => x.k === 'cmd'), isGo = verb || first.tokens.some((x) => x.k === 'page');
  let hello = 0; while (!isGo && hello < first.tokens.length && (first.tokens[hello].k === 'fill' || first.tokens[hello].k === 'sep')) hello++;
  const said = isGo ? given : GO + first.tokens.slice(hello).map((x) => x.w).join(' ');
  const nav = isGo ? first : parseCommand(said, project);
  const t = words(said), tokens = nav.tokens;
  if (t.length !== tokens.length) return null;
  const f = { status: null, bucket: null, late: false, q: null, many: null, guessed: false, company: null, companies: null }, drop = new Array(t.length).fill(false), loose = [];
  let asked = verb;
  const take = (i, n) => { for (let k = i; k < i + n; k++) drop[k] = true; };
  const setWord = (w, guessed) => { if (f.q && f.q !== w) f.many = 'oneWord'; f.q = w; f.guessed = guessed; };
  const filterAt = (i) => at(t, i, LATE) || STATUS.some((x) => at(t, i, x[1])) || isAny(t[i], AS_WORD) || TRADES.some((x) => seqAt(t, i, x[1]));
  for (let i = isGo ? 0 : 2; i < t.length; i++) {
    const k = tokens[i].k;
    if (k === 'place' && isAny(t[i], FLOOR)) f.many = 'floor';   // "בקומה 2": the list is narrowed to a building or to an apartment — not to a floor
    if (k === 'cmd' || k === 'page' || k === 'place' || k === 'sep' || k === 'fill') continue;
    if (k === 'who') {   // a company of the project, by its name or by the name of its contact — the whole run of such words is read at once
      let len = 1; while (tokens[i + len] && tokens[i + len].k === 'who') len++;
      const { found, two } = companiesIn(tokens.slice(i, i + len).map((x) => x.w).join(' '), project);
      if (!found.length) { for (let j = i; j < i + len; j++) { loose.push(j); drop[j] = true; } i += len - 1; continue; }   // a name she cannot place after all: she asks, and never drops it quietly
      if (two || ((f.company || f.companies) && !(f.company && found.length === 1 && found[0].id === f.company.id))) f.many = 'oneCompany';
      else if (found.length === 1) f.company = found[0]; else f.companies = found;
      take(i, len); i += len - 1; continue;
    }
    const lead = at(t, i, BEFORE_WORD);
    if (lead) {   // "… עם המילה טיח": the next word, as it was typed, is what she searches for
      const w = tokens[i + lead] && t[i + lead] !== ',' ? tidy(tokens[i + lead].w) : '';
      if (!SEARCHABLE.test(w)) return null;
      setWord(w, false); take(i, lead + 1); i += lead; continue;
    }
    let n = at(t, i, LATE);
    if (n) { f.late = true; take(i, n); i += n - 1; continue; }
    n = at(t, i, ON_TOP);
    if (n) { onTop = true; take(i, n); i += n - 1; continue; }
    if (NOT.has(t[i])) { f.many = 'not'; drop[i] = true; continue; }
    if (LINK.has(t[i])) {
      if (t[i] === ONLY) onTop = true;
      if (ASK.has(t[i])) asked = true;
      drop[i] = true;
      // "… שקשור לקרמיקה": a word she does not know, right after — the word to search for, without its "ל"
      const next = tokens[i + 1];
      if (TIED_TO.has(t[i]) && next && next.k === 'text' && !filterAt(i + 1) && !LINK.has(t[i + 1]) && !NOT.has(t[i + 1]) && wordKind(next.w) !== 'fill') {
        const typedWord = tidy(next.w), w = /^ל.{2,}$/.test(typedWord) ? typedWord.slice(1) : typedWord;
        if (SEARCHABLE.test(w)) { setWord(w, true); drop[i + 1] = true; i++; }
      }
      continue;
    }
    const status = STATUS.find((x) => (n = at(t, i, x[1])));
    if (status) { if (f.status && f.status !== status[0]) f.many = 'oneStatus'; f.status = status[0]; take(i, n); i += n - 1; continue; }
    const material = isAny(t[i], AS_WORD);
    if (material) { setWord(material, false); drop[i] = true; continue; }
    const trade = TRADES.find((x) => (n = seqAt(t, i, x[1])));
    if (trade) { if (f.bucket && f.bucket !== trade[0]) f.many = 'oneTrade'; f.bucket = trade[0]; take(i, n); i += n - 1; continue; }
    if (wordKind(tokens[i].w) === 'fill') continue;
    loose.push(i); drop[i] = true;   // a word that is not part of a filter, and that she does not know
  }
  return f.status || f.bucket || f.late || f.q || f.company || f.companies || onList ? { f, tokens, drop, loose, onTop, verb, asked } : null;
}

// What a sentence that was read asks for. `now` = the filter of the list she stands on (assistantHere.hereFilter) | null.
function decide(read, project, projectId, now) {
  const { f, tokens, drop, loose, onTop, verb, asked } = read;
  const rest = tokens.filter((x, i) => !drop[i]).map((x) => x.w).join(' ');
  const g = parseCommand(rest, project);   // what is left of the sentence, without the words of the filter
  const noun = g.intent === 'page' && g.page === 'defects';                                // "the defects" were said — of the project, or of a place
  const placeOnly = !g.page && (g.intent === 'unit' || g.intent === 'building');           // only a place is left: "בדירה 2"
  const nothing = g.intent == null && !g.cannot && g.tokens.every((x) => carriesNothing(x) || x.k === 'place');   // nothing is left: "רק הפתוחים", "תראי לי חשמל" (or only a floor, which is not a place to go to)
  const filtered = !!(f.status || f.bucket || f.late || f.q || f.company || f.companies);   // words of a filter were said
  const floor = f.many === 'floor';                                                         // … or a floor, which she will say she cannot filter by
  const sure = !loose.length;                                                               // every word of the sentence was read
  // Is a list asked for?
  //   the defects were said, with a filter: "הליקויים הפתוחים של בניין 2". With a place alone it is her usual way to the page of that place —
  //   unless it was said on top of the list that is open: "מתוכם הליקויים של דירה 2";
  //   or nothing but a filter was said: "תראי לי חשמל", "תסנני לפי אינסטלציה", "חשמל", "רק הפתוחים";
  //   or a place alone — when she stands on the list ("בדירה 2", "רק בבניין 1"; but "קחי אותי לדירה 2" still goes to the apartment),
  //   or with a filter next to it ("תראי לי חשמל בבניין 1").
  // With a word she does not know and no "the defects" ("חשמל שקע שרוף" may be a defect that someone describes) it is a list only when
  // the sentence itself says so: a word that asks for a list, or a word of going on.
  const isList = noun ? filtered || (!!now && onTop)
    : nothing ? (filtered || floor) && (sure || asked || onTop)
    : placeOnly ? (!!now && (onTop || (!verb && sure))) || (filtered && (sure || asked))
    : false;
  if (!isList) return null;
  if (f.many) return { kind: 'say', text: LIST_TEXT[f.many] };
  // On the list that is open everything goes on top of what it shows — except a whole new sentence about "the defects" with no word of going on
  const base = now && (onTop || !noun) ? now : NO_FILTER;
  let place = { building: g.building || null, unit: g.unit || null };
  const q = g.questions[0];
  if (q) {
    if (g.questions.length > 1 || q.about !== 'building' || q.unit == null) return { kind: 'place', rest };   // no such building or apartment, two apartments: she says so as she does for any page (assistantGo.answer)
    // "דירה 2" — and several buildings have one. On top of a list of one building it is the apartment of that building; otherwise: which building?
    const same = base.building ? unitsOf(base.building).find((x) => String(x.unit_no) === String(q.unit)) : null;
    if (same) place = { building: base.building, unit: same };
    else if (f.companies) return { kind: 'say', text: LIST_TEXT.whichBoth };   // two things to ask about at once: she asks for a sentence that says more
    else {
      const options = [];
      for (const b of project.buildings || []) {
        const u = unitsOf(b).find((x) => String(x.unit_no) === String(q.unit));
        if (u) { const a = listAddress(merge(base, { ...f, building: b, unit: u }), projectId); options.push(f.guessed ? { label: b.name, url: a.url, where: a.where, note: LIST_TEXT.searched } : { label: b.name, url: a.url, where: a.where }); }
      }
      return options.length ? { kind: 'pick', text: `דירה ${q.unit} יש בכמה בניינים. באיזה בניין?`, options } : { kind: 'place', rest };
    }
  }
  if (f.companies) {   // a name that fits several companies of the project: which one? — the same list, for each of them
    const options = f.companies.map((c) => { const a = listAddress(merge(base, { ...f, ...place, company: c }), projectId); return { label: companyLabel(c), url: a.url, where: a.where }; });
    return { kind: 'pick', text: LIST_TEXT.whichCompany, options };
  }
  const added = { ...f, ...place };
  if (isEmpty(added)) return null;   // nothing was added to the list she stands on
  const a = listAddress(merge(base, added), projectId), out = { kind: 'go', url: a.url, where: a.where };
  if (f.guessed) out.note = LIST_TEXT.searched;
  if (g.used && g.used.length) out.used = g.used;
  return out;
}

// -> her answer when the sentence asks for a filtered list of the project's defects:
//      { kind: 'go', url, where, note?, used? }   the list, with its filter in the address (note: the word was searched for in the text of the defects)
//      { kind: 'pick', text, options }            an apartment number that several buildings have, or a name that fits several companies: the same list, for each of them
//      { kind: 'say', text }                      two trades, two statuses, two words to search for, two companies, a filter of what is "not", or a floor
//      { kind: 'place', rest }                    the place that was said is not in the project (or two apartments were said): `rest` is the sentence without
//                                                 the filter, for assistantGo.answer to say what is wrong with the place
//    null when it does not (a word that is not part of a filter, another page, no filter at all) — then she answers as she did before.
// `here` = { pathname, search } of the page that is open: when it is the list itself, what is said goes on top of the filter it already shows.
export function listRequest(text, project, projectId, here) {
  const now = hereFilter(here, project, projectId), read = scan(text, project, !!now);
  return !read || read.loose.length ? null : decide(read, project, projectId, now);
}

// A list was asked for, with a word she does not know in the sentence ("הליקויים הפתוחים של אלקטרה").
//   -> her question about that word, as assistantAsk.question makes one: the guess she offers is the list without it. | null
// What the manager answers is handled as any answer of his (assistantGo.teach): "yes" opens that list and teaches nothing; a building is learned.
export function listQuestion(text, project, projectId, here) {
  const now = hereFilter(here, project, projectId), read = scan(text, project, !!now);
  if (!read || !read.loose.length) return null;
  const run = read.loose.filter((i, n) => i === read.loose[0] + n);   // one question at a time: the first run of such words
  const said = run.map((i) => tidy(read.tokens[i].w));
  if (said.some((w) => !w) || said.length > MAX_WORDS) return null;
  const list = decide(read, project, projectId, now);   // the same sentence, without the words she does not know
  if (!list || list.kind !== 'go') return null;
  const buildings = (project.buildings || []).slice(0, MAX_BUILDINGS).map((b) => ({ id: b.id, label: b.name }));
  return { said: said.join(' '), guess: { url: list.url, where: list.where }, kinds: buildings.length ? ['page', 'building'] : ['page'], buildings, hasPage: false, span: null, guessPage: null, place: { building: null, unit: null } };
}

// "הליקויים של מיזוג בע״מ", "… בעמ", '… בע"מ' (#647): the legal ending that comes right after a name she recognized — a company of the project, its contact — is
// part of that name, however it is typed. The sentence is read without it; an ending after a word she does not know stays where it is (and is asked about, as before).
//   -> the sentence without such endings | null when it has none
export function withoutLegal(text, project) {
  const tokens = parseCommand(String(text == null ? '' : text), project).tokens; let name = false, cut = false;
  const kept = tokens.filter((x) => { const ending = name && isLegalEnding(x.w); if (ending) cut = true; else name = x.k === 'who'; return !ending; });
  return cut ? kept.map((x) => x.w).join(' ') : null;
}

// "ועכשיו קחי אותי לבטיחות", "אז ליומן העבודה", "בהמשך לזה תעבירי אותי לתוכניות" (#640): the words a sentence may open with come before a sentence
// that goes to a page too — and so does a word that asks for a list, when the sentence is no list after all ("תני לי את הליקויים של דירה 2 בניין 1",
// "אפשר לראות את הליקויים של בניין 2": no filter, so it is the defects page of that place).
//   -> the sentence without them (after the greeting, which stays) | null when it opens with none of them
export function withoutOpening(text, project) {
  const given = String(text == null ? '' : text), first = parseCommand(given, project), t0 = words(given);
  if (t0.length !== first.tokens.length) return null;
  let a = 0; while (a < t0.length && (first.tokens[a].k === 'fill' || first.tokens[a].k === 'sep')) a++;
  let b = a;
  for (;;) { const n = at(t0, b, ON_TOP); if (n) b += n; else if (OPENERS.has(t0[b]) || ASK.has(t0[b]) || t0[b] === TO_SEE || (b > a && t0[b] === ',')) b++; else break; }
  return b > a && b < t0.length ? first.tokens.filter((x, i) => i < a || i >= b).map((x) => x.w).join(' ') : null;
}

// "מה הליקויים של דירה 2 בניין 1?", "אילו ליקויים יש בבניין 2?" (#640): which defects a place has, with no filter — that is the defects page of the place.
//   -> the sentence without its question word | null when it is not such a question (any other question stays what she cannot do yet)
export function withoutWhich(text, project) {
  const first = parseCommand(String(text == null ? '' : text), project);
  if (!first.cannot) return null;
  const which = first.tokens.findIndex((x) => x.k !== 'fill' && x.k !== 'sep');
  return which >= 0 && WHICH.has(words(first.tokens[which].w)[0]) ? first.tokens.filter((x, i) => i !== which).map((x) => x.w).join(' ') : null;
}

// "תראי לי את הליקוי בדירה 2 בניין 1" (#640): a place and no filter is not a list — it is the defects page of that place. The singular is read
// there as it is read in a list. -> the sentence with that word said as "הליקויים" | null when nothing in it is read so
export function inPlural(text) {
  const typed = String(text == null ? '' : text).split(/\s+/).filter(Boolean), many = asDefects(typed.map((w) => words(w)[0]));
  return many.some(Boolean) ? typed.map((w, i) => (many[i] ? 'הליקויים' : w)).join(' ') : null;
}
