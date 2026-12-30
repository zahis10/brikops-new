// The assistant's command parser ("say what you need, and it prepares everything up to the last click") — the built-in part: rules, no AI model,
// no network, no storage. Pure functions: a sentence + the lists of the project + what the site taught it go in, a filled draft comes out.
//
//   parseCommand(text, project) -> { intent, page, building, unit, category, priority, company, assignee, is_safety, title, questions[], tokens[], used[] }
//   project = { buildings: [{ id, name, floors: [{ id, name, units: [{ id, unit_no }] }] }],
//               companies: [{ id, name, trade, contact_name }], contractors: [{ user_id, name, company_id }],
//               learned: [lesson, ...],     — the notebook: what this site taught the assistant (makeLesson / addLesson / removeLesson / lessonFromAnswer)
//               habits: { '<category bucket>|<building id>': { '<company id>': times } } }   — which company was picked when it had to ask (countChoice)
//   intent: 'new' (a new defect: the fields of the form) | 'page' / 'unit' / 'building' (go there: pageAddress) | null (did not understand — it says so)
//   questions: what it has to ask before the draft is whole —
//     { about: 'building', said }            a building was named that the project does not have
//     { about: 'building', unit }            an apartment number was said that exists in several buildings: which one?
//     { about: 'unit', said } / { about: 'unit', many: true }   no such apartment in that building / two different apartments in one sentence
//     { about: 'company', said?, options: [{ id, name }], suggest? }   which company — several fit; suggest = the one usually picked here
//     { about: 'nickname', said, options: [{ id, name }] }   it picked the only company of the trade; is <said> a name for it?
//   tokens: the sentence word by word, with what each word was understood as: place | trade | pri | who | cmd | page | fill | ask | sep | text
//   used:   the phrases of the notebook that this sentence used
//
// Rules of the house:
//   1. An empty field is better than a wrong one. What is not sure becomes a question, never a guess.
//   2. It never sends or creates anything: the result is a draft for the manager to look at and approve.
//   3. It learns only what a person told it: a lesson comes from an answer to its own question, or from a word the manager marked.
//      A real name of the project always wins over a taught one. A lesson about something that is no longer in the project is ignored.
import { CATEGORY_TO_BUCKET, getBucketForTrade } from './categoryBuckets';

// ---------------------------------------------------------------- words
const FIN = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const fold = (w) => w.replace(/[ךםןףץ]/g, (c) => FIN[c]);   // a final letter is read as the regular one, so "דן חשמל" is "ד.נ. חשמל"; every word list below is folded the same way
const S = (...a) => new Set(a.map(fold));
const K = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [fold(k), v]));
const NUM = K({ 'אפס': 0, 'אחת': 1, 'אחד': 1, 'שתיים': 2, 'שתים': 2, 'שניים': 2, 'שנים': 2, 'שתי': 2, 'שני': 2, 'שלוש': 3, 'שלושה': 3, 'ארבע': 4, 'ארבעה': 4,
  'חמש': 5, 'חמישה': 5, 'חמשה': 5, 'שש': 6, 'שישה': 6, 'ששה': 6, 'שבע': 7, 'שבעה': 7, 'שמונה': 8, 'תשע': 9, 'תשעה': 9, 'עשר': 10, 'עשרה': 10 });
const TENS = K({ 'עשרים': 20, 'שלושים': 30, 'ארבעים': 40, 'חמישים': 50, 'שישים': 60, 'ששים': 60, 'שבעים': 70, 'שמונים': 80, 'תשעים': 90 });
const ORD = K({ 'ראשונה': 1, 'ראשון': 1, 'שנייה': 2, 'שניה': 2, 'שני': 2, 'שלישית': 3, 'שלישי': 3, 'רביעית': 4, 'רביעי': 4, 'חמישית': 5, 'חמישי': 5, 'שישית': 6, 'שישי': 6,
  'שביעית': 7, 'שביעי': 7, 'שמינית': 8, 'שמיני': 8, 'תשיעית': 9, 'תשיעי': 9, 'עשירית': 10, 'עשירי': 10, 'קרקע': 0 });
// trade words -> the app's category keys. strong = a word that is practically never part of the defect text itself.
const TRADE = [
  ['electrical', ['חשמלאי', 'חשמלאים'], ['חשמל']],
  ['plumbing', ['אינסטלטור', 'אינסטלטורים', 'שרברב', 'אינסטלציה', 'שרברבות'], []],
  ['hvac', ['מיזוג אוויר', 'מיזוג אויר'], ['מיזוג', 'מזגנים']],
  ['painting', ['צבעי', 'צבעים', 'צביעה'], ['צבע']],
  ['flooring', ['רצף', 'רצפים'], ['ריצוף', 'ריצופים']],
  ['carpentry_kitchen', ['מטבחים', 'נגרות מטבח'], ['מטבח']],
  ['carpentry', ['נגר', 'נגרים', 'נגרות'], []],
  ['masonry', ['בנאי', 'טייח', 'טייחים'], ['בנייה', 'בניה', 'טיח']],
  ['bathroom_cabinets', ['ארונות אמבטיה'], []],
  ['finishes', ['גמרים'], ['גמר']],
  ['structural', ['קונסטרוקציה'], ['שלד']],
  ['aluminum', [], ['אלומיניום']],
  ['metalwork', ['מסגר', 'מסגרים'], ['מסגרות']],
  ['glazing', ['זגג', 'זיגוג'], ['זכוכית']],
  ['windows', [], ['חלונות']],
  ['doors', [], ['דלתות']],
  ['general', [], ['כללי']],
];
const CATEGORIES = new Set(Object.keys(CATEGORY_TO_BUCKET));
const bucket = getBucketForTrade;   // "נגרות" and "מטבחים" are one bucket, "בנייה" and "שלד" too — the same table the company list of the new-defect form uses
const PRI = K({ 'נמוך': 'low', 'נמוכה': 'low', 'בינוני': 'medium', 'בינונית': 'medium', 'רגיל': 'medium', 'רגילה': 'medium', 'גבוה': 'high', 'גבוהה': 'high',
  'דחוף': 'high', 'דחופה': 'high', 'קריטי': 'critical', 'קריטית': 'critical', 'מיידי': 'critical', 'מיידית': 'critical' });
const PRIORITIES = new Set(['low', 'medium', 'high', 'critical']);
const PRI_STRONG = S('דחוף', 'דחופה', 'קריטי', 'קריטית');
const PRI_KEY = S('סיווג', 'עדיפות', 'דחיפות', 'חומרה');
const TRADE_KEY = S('קבלן', 'קבלני', 'תחום', 'קטגוריה', 'קטגוריית', 'מקצוע');
const CO_KEY = S('חברה', 'חברת', 'קבלן', 'לשייך', 'שייך', 'תשייך', 'שיוך');
const T_KEY = S('תחום', 'קטגוריה', 'קטגוריית', 'מקצוע');   // the trade keys that are never said before a name ("קבלן" is: "הקבלן הו")
const B_KEY = S('בניין'), F_KEY = S('קומה'), U_KEY = S('דירה');
const NEW_VERB = S('פתח', 'תפתח', 'פתחי', 'תפתחי', 'לפתוח', 'צור', 'תיצור', 'צרי', 'תיצרי', 'ליצור', 'הוסף', 'תוסיף', 'הוסיפי', 'תוסיפי', 'להוסיף', 'רשום', 'תרשום', 'רשמי', 'תרשמי');   // the assistant is a woman (Viola): every verb also in the feminine
// pages of the app the manager can ask to be taken to (as he calls them) -> a key; the address is built by pageAddress() below
const PAGES = [
  ['defects', ['ליקויים']], ['qc', ['בקרת ביצוע', 'בקרת הביצוע', 'בקרת איכות', 'בקרה']], ['safety', ['בטיחות']], ['handover', ['מסירות', 'מסירה', 'פרוטוקול מסירה']],
  ['plans', ['תוכניות', 'תכניות']], ['dashboard', ['דשבורד', 'לוח בקרה']], ['diary', ['יומן עבודה', 'יומן']], ['matrix', ['מטריצת ביצוע', 'מטריצה']], ['accounts', ['חשבון חודשי', 'חשבונות']],
  ['structure', ['מבנה הפרויקט', 'מבנה']],
];
const PAGE_KEYS = new Set(PAGES.map((x) => x[0]));
const PAGE_WORD = S('דף', 'עמוד', 'מסך', 'רשימת', 'לשונית', 'טאב');
const NAV_ONLY = S('תעביר', 'העבר', 'תעבירי', 'העבירי', 'קח', 'תיקח', 'תקח', 'קחי', 'תיקחי', 'תקחי', 'תביא', 'תביאי', 'לך', 'תלך', 'לכי', 'תלכי', 'כנס', 'תיכנס', 'היכנס', 'כנסי', 'תיכנסי', 'היכנסי',
  'הצג', 'תציג', 'הציגי', 'תציגי', 'תראה', 'הראה', 'תראי', 'הראי', 'עבור', 'תעבור', 'לעבור', 'עברי', 'תעברי', 'נווט', 'תנווט', 'נווטי', 'תנווטי');
const NAV_SHARED = S('פתח', 'תפתח', 'פתחי', 'תפתחי', 'לפתוח');   // "פתח ליקוי" = a new defect, "פתח את דף הליקויים" = go there
const NAV_FILL = S('אותי', 'לי', 'את', 'דווקא', 'אל', 'של', 'בבקשה', 'נא', 'רגע', 'עכשיו', 'כל', 'כלל', 'הפרויקט', 'בפרויקט', 'נושא', 'הנושא', 'בנושא', 'לנושא', 'רק', 'בלבד');   // "את כל הליקויים", "הליקויים של הפרויקט", "לנושא הבטיחות", "רק את הבטיחות"
const TODAY = S('היום');   // "יומן העבודה של היום": the diary opens on today, so the word carries nothing — next to that page only
const YESTERDAY = S('אתמול');   // "יומן העבודה של אתמול": the diary of the day before — next to that page only (the result then carries day: -1)
// words a defect text may begin with although they look like a command ("תריס שבור", "תקרה סדוקה")
const T_NOUN = S('תקרה', 'תקרת', 'תקרות', 'תריס', 'תריסים', 'תאורה', 'תאורת', 'תיקון', 'תיקוני', 'תקע', 'תעלה', 'תעלת', 'תקלה', 'תפר', 'תוספת', 'תחתית', 'תא', 'תשתית', 'תנור', 'תמיכה', 'תליה', 'תלייה', 'תשתיות', 'תרמוסטט');
const UNKNOWN_START = S('מה', 'כמה', 'מי', 'איזה', 'אילו', 'איזו', 'למה', 'מתי', 'איפה', 'האם', 'שלח', 'תשלח', 'שלחי', 'תשלחי', 'סגור', 'תסגור', 'סגרי', 'תסגרי', 'אשר', 'תאשר', 'אשרי', 'תאשרי',
  'מחק', 'תמחק', 'מחקי', 'תמחקי', 'הזכר', 'תזכיר', 'הזכירי', 'תזכירי');
const HELLO = S('ויולה', 'היי', 'הי', 'הלו', 'שלום');   // a greeting, or her name, at the very start of the sentence is not part of the command
const FILLER = S('לי', 'בבקשה', 'נא', 'עבור', 'את', 'של', 'עם', 'אל', 'על', 'מספר', 'מס', 'חדש', 'חדשה', 'ה', 'ו', 'ב', 'ל', 'יש', 'צריך', 'צריכה', 'אני', 'רוצה', 'אפשר', 'שם', 'גם', 'תודה');
const STATE = S('שבור', 'שבורה', 'שבורים', 'סדוק', 'סדוקה', 'רופף', 'רופפת', 'פגום', 'פגומה', 'דולף', 'דולפת', 'מתקלף', 'מתקלפת', 'עקום', 'עקומה', 'רטוב', 'רטובה',
  'שרוט', 'שרוטה', 'סתום', 'סתומה', 'תקול', 'תקולה', 'מנותק', 'מנותקת', 'חשוף', 'חשופה', 'קרוע', 'קרועה', 'מלוכלך', 'מלוכלכת', 'לקוי', 'לקויה', 'עובד', 'עובדת');
const PREFIXES = ['וב', 'ול', 'ומ', 'וש', 'וה', 'של', 'שב', 'מה', 'לה', 'בה', 'כש', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש', 'כ'];
const W_DEFECT = fold('ליקוי'), W_NUMBER = S('מספר', 'מס');

// ---------------------------------------------------------------- text helpers
const pieces = (s) => String(s == null ? '' : s).normalize('NFC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/([א-תa-z0-9]{3})[.!?]+(?=\s|$)/gi, '$1 , ').replace(/[!?]+/g, ' , ').replace(/[,:;]/g, ' , ').replace(/\s[-–—]\s/g, ' , ').replace(/[-–—/\\()]/g, ' ').split(/\s+/).filter(Boolean);
const clean = (w) => fold(w.replace(/[\u0591-\u05C7]/g, '').replace(/["'`׳״”“’‘.]/g, '').toLowerCase());
const tok = (s) => { const raw = [], t = []; for (const p of pieces(s)) { const c = p === ',' ? ',' : clean(p); if (c) { raw.push(p); t.push(c); } } return { raw, t }; };   // one tokenizer for the sentence and for the names; raw = the words as typed, for the text of the defect
const words = (s) => tok(s).t;
const norm = (s) => words(s).filter((w) => w !== ',').join(' ');
const tidy = (w) => w.replace(/^[\s"'`׳״.,!?…]+|[\s"'`׳״.,!?…]+$/g, '');   // a word as it was typed, without the punctuation around it
const STRONG_WORDS = new Set(TRADE.flatMap((x) => x[1]).map(norm));   // trade words that are practically never part of a defect text
const SPELL = Object.fromEntries(Object.entries({ 'בנין': 'בניין', 'בניינים': 'בניין', 'דירת': 'דירה', 'קומת': 'קומה', 'מגדלי': 'מגדל' }).map(([k, v]) => [fold(k), fold(v)]));
const canon = (w) => SPELL[w] || w;
// every way a word may be read: itself, and itself without a one- or two-letter prefix (ב/ל/ה/ו/מ/ש/כ)
const forms = (w) => { const out = [canon(w)]; for (const p of PREFIXES) if (w.startsWith(p) && w.length - p.length >= 2) out.push(canon(w.slice(p.length))); return out; };
const isAny = (w, set) => forms(w).find((f) => set.has(f)) || null;
const numAt = (t, i) => {   // a number written at position i: digits, or Hebrew words ("עשרים ושתיים", "אחת עשרה") -> [value, tokensUsed]
  const w = t[i]; if (w == null) return null;
  if (/^\d+[א-ת]?$/.test(w)) return [w, 1];
  const one = (x) => (x in NUM ? NUM[x] : null), stripVav = (x) => (x && x.startsWith('ו') ? x.slice(1) : x);
  if (w in TENS) { const u = one(stripVav(t[i + 1])); return u != null && u < 10 && t[i + 1].startsWith('ו') ? [String(TENS[w] + u), 2] : [String(TENS[w]), 1]; }
  if (w in NUM) { const nx = t[i + 1]; if (NUM[w] < 10 && (nx === 'עשרה' || nx === 'עשר')) return [String(NUM[w] + 10), 2]; return [String(NUM[w]), 1]; }
  if (w === 'מאה') { const r = numAt(t.map(stripVav), i + 1); return r && Number(r[0]) < 100 ? [String(100 + Number(r[0])), 1 + r[1]] : ['100', 1]; }
  return null;
};
// does the token sequence `name` sit at position i of t?  (prefix letters allowed on every word, number words = digits)
const seqAt = (t, i, name) => {
  let j = i;
  for (const n of name) {
    if (t[j] == null) return 0;
    if (/^\d+[א-ת]?$/.test(n)) { const r = numAt(t.map((x, k) => (k === j ? (forms(x).find((f) => /^\d/.test(f) || f in NUM || f in TENS) || x) : x)), j); if (!r || r[0] !== n) return 0; j += r[1]; continue; }
    if (!forms(t[j]).includes(canon(n))) return 0; j++;
  }
  return j - i;
};
// a name as dictation may write it — the same letters, cut differently: "ד.נ. חשמל" -> "ד נ חשמל", "קור-אל מיזוג" -> "קוראל מיזוג"
const squashAt = (t, i, name, used) => {
  const want = name.join(''); if (name.length < 2 || want.length < 5) return 0;
  for (const first of forms(t[i])) {
    let got = first, j = i + 1;
    while (got.length < want.length && want.startsWith(got) && t[j] != null && t[j] !== ',' && !used[j]) got += t[j++];
    if (got === want) return j - i;
  }
  return 0;
};

// what a single word is, for the one who asks about the words the parser could not place (assistantAsk.js):
// 'building' / 'page' = the key word itself ("בניין", "דף"), 'fill' = a word that carries nothing, null = a word of content
export const wordKind = (word) => { const w = clean(String(word == null ? '' : word)); return !w || w === ',' ? 'fill' : isAny(w, B_KEY) ? 'building' : isAny(w, PAGE_WORD) ? 'page' : FILLER.has(w) || NAV_FILL.has(w) ? 'fill' : null; };
// the parser's own word tools, for the one who reads the words of a filter (assistantList.js): the same folding, the same prefixes, the same trades
export const lex = { words, isAny, seqAt, S, tidy, TRADE };

// ---------------------------------------------------------------- the notebook: what a site taught the assistant
// A lesson = { phrase, kind, id | value }: "when I say <phrase> I mean …"
//   company  -> id of a company of the project   (a nickname, a first name, a name as dictation writes it; several companies may share one phrase)
//   building -> id of a building                 (the site's name for a building)
//   category -> one of the app's category keys   (the site's word for a trade; it also overrides a built-in word)
//   priority -> low | medium | high | critical   (the site's word for urgency)
//   page     -> one of the page keys             (the site's name for a page)
const LESSON_KINDS = new Set(['company', 'building', 'category', 'priority', 'page']);
export function makeLesson(phrase, kind, target) {
  const { raw, t } = tok(phrase); const keep = raw.map(tidy).filter((w, i) => t[i] !== ',' && w);
  const w = norm(phrase).split(' ').filter(Boolean);
  if (!LESSON_KINDS.has(kind) || !target || !w.length || w.length > 4) return null;
  if (w.every((x) => FILLER.has(x) || /^\d+$/.test(x))) return null;                       // "של", "3" — not a name of anything
  if (kind === 'category' && !CATEGORIES.has(target)) return null;
  if (kind === 'priority' && !PRIORITIES.has(target)) return null;
  if (kind === 'page' && !PAGE_KEYS.has(target)) return null;
  return kind === 'company' || kind === 'building' ? { phrase: keep.join(' '), kind, id: target } : { phrase: keep.join(' '), kind, value: target };
}
// one meaning per phrase — except that several companies may carry the same nickname (then the trade that was said decides, or it asks)
export function addLesson(learned, lesson) {
  if (!lesson) return learned || []; const key = norm(lesson.phrase);
  const rest = (learned || []).filter((l) => norm(l.phrase) !== key || (l.kind === 'company' && lesson.kind === 'company' && l.id !== lesson.id));
  return rest.concat([lesson]);
}
export function removeLesson(learned, phrase, id) { const key = norm(phrase); return (learned || []).filter((l) => norm(l.phrase) !== key || (id != null && l.id !== id)); }
// the manager answered a question the assistant asked about a word ("who is מוישה?")
export function lessonFromAnswer(question, companyId) { return question && question.said && (question.about === 'nickname' || question.about === 'company') ? makeLesson(question.said, 'company', companyId) : null; }
// the manager picked one of the companies it offered: counted per trade and building; after it repeats, that company is offered first
export function countChoice(habits, result, companyId) {
  if (!result || !result.category || !result.building || !companyId) return habits || {};
  const key = bucket(result.category) + '|' + result.building.id; const h = { ...(habits || {}) }; h[key] = { ...(h[key] || {}) }; h[key][companyId] = (h[key][companyId] || 0) + 1; return h;
}

// ---------------------------------------------------------------- the parser
export function parseCommand(text, project) {
  const { t, raw } = tok(text);
  const used = new Array(t.length).fill(false), tag = new Array(t.length).fill(null), who = new Array(t.length).fill(false);
  const take = (i, n = 1, kind = 'fill') => { for (let k = i; k < i + n; k++) { used[k] = true; tag[k] = kind; } };
  const takeWho = (i, n = 1, kind = 'who') => { take(i, n, kind); for (let k = i; k < i + n; k++) who[k] = true; };
  const out = { intent: null, page: null, building: null, unit: null, category: null, priority: null, company: null, assignee: null, is_safety: false, title: '', questions: [], tokens: [], used: [] };
  const done = (o) => { o.tokens = raw.map((w, i) => ({ w, k: t[i] === ',' ? 'sep' : used[i] ? tag[i] : 'text' })); return o; };
  if (!t.length) return out;
  const buildings = project.buildings || [], companies = project.companies || [], contractors = project.contractors || [];
  const unitsOf = (b) => (b.floors || []).flatMap((f) => f.units || []);
  const allUnits = buildings.flatMap((b) => unitsOf(b).map((u) => ({ ...u, building: b })));
  const said = { building: null, unit: null };
  const usedLesson = (p) => { if (p && !out.used.includes(p)) out.used.push(p); };

  // ---- 0. the notebook, sorted by kind. A lesson about something that is no longer in the project is simply not there.
  const L = { company: new Map(), building: [], category: [], priority: [], page: [] };
  for (const l of project.learned || []) {
    if (!l || !l.phrase) continue; const name = norm(l.phrase).split(' ').filter(Boolean); if (!name.length) continue;
    if (l.kind === 'company') { const c = companies.find((x) => x.id === l.id); if (!c) continue; const key = name.join(' '); if (!L.company.has(key)) L.company.set(key, { said: l.phrase, name, companies: [] }); const e = L.company.get(key); if (!e.companies.includes(c)) e.companies.push(c); }
    else if (l.kind === 'building') { const b = buildings.find((x) => x.id === l.id); if (b) L.building.push({ said: l.phrase, name, ref: b }); }
    else if (l.kind === 'category' && CATEGORIES.has(l.value)) L.category.push({ said: l.phrase, name, value: l.value, strong: STRONG_WORDS.has(name.join(' ')) });
    else if (l.kind === 'priority' && PRIORITIES.has(l.value)) L.priority.push({ said: l.phrase, name, value: l.value });
    else if (l.kind === 'page' && PAGE_KEYS.has(l.value)) L.page.push({ said: l.phrase, name, value: l.value });
  }
  const bare = (name) => (name[0].startsWith('ה') && name[0].length >= 4 ? [[name[0].slice(1)].concat(name.slice(1))] : []);   // "הפינתי" is also heard in "לפינתי"
  const priAt = (i) => {   // a word of urgency at i -> [priority, tokensUsed, taught phrase | null]
    if (t[i] == null) return null;
    for (const l of L.priority) { const len = seqAt(t, i, l.name); if (len) return [l.value, len, l.said]; }
    const v = forms(t[i]).find((f) => f in PRI); return v ? [PRI[v], 1, null] : null;
  };
  const tradeAt = (i, strongOnly) => {   // a trade word at i -> [category, tokensUsed, isStrong, taught phrase | null]; what the site taught comes first
    for (const l of L.category) if (!strongOnly || l.strong) { const len = seqAt(t, i, l.name); if (len) return [l.value, len, l.strong, l.said]; }
    for (const [key, strong, weak] of TRADE) for (const w of (strongOnly ? strong : strong.concat(weak))) { const len = seqAt(t, i, words(w)); if (len) return [key, len, strong.includes(w), null]; }
    return null;
  };
  // Her own key words keep their meaning when a company or a person of the project is named the same: right after "תחום" a trade word is the trade, right after
  // "דחיפות" a word of urgency is the urgency, and right after "ליקוי" the word "בטיחות" marks a safety defect. (30.12: a company named "אינסטלציה" took the
  // word of "…, תחום אינסטלציה", and "תחום" was left as the text of the defect.)
  const keyed = (i, len) => i > 0 && !used[i - 1] && ((isAny(t[i - 1], T_KEY) && (tradeAt(i, false) || [])[1] >= len) || (isAny(t[i - 1], PRI_KEY) && (priAt(i) || [])[1] >= len)
    || (len === 1 && forms(t[i - 1]).includes(W_DEFECT) && (t[i] === 'בטיחות' || t[i] === 'בטיחותי')));

  // ---- 1. things with names: buildings, companies, contractors, and the names the site taught (longest name first, so "אור חשמל" wins over the bare word "חשמל";
  //         on a tie the real name comes before a taught one)
  const named = [];
  for (const b of buildings) named.push({ kind: 'building', ref: b, name: words(b.name) });
  for (const c of companies) { named.push({ kind: 'company', ref: c, name: words(c.name) }); if (c.contact_name) named.push({ kind: 'person', ref: c, name: words(c.contact_name) }); }
  for (const m of contractors) named.push({ kind: 'member', ref: m, name: words(m.name) });
  for (const e of L.company.values()) for (const name of [e.name].concat(bare(e.name))) named.push({ kind: 'nick', ref: e, name, taught: e.said });
  for (const e of L.building) for (const name of [e.name].concat(bare(e.name))) named.push({ kind: 'building', ref: e.ref, name, taught: e.said });
  named.sort((a, b) => b.name.length - a.name.length);
  const hits = { building: [], company: [], person: [], member: [], nick: [] };
  for (const n of named) for (let i = 0; i < t.length; i++) {
    if (used[i]) continue; const len = seqAt(t, i, n.name) || (n.kind === 'building' ? 0 : squashAt(t, i, n.name, used));
    if (!len || used.slice(i, i + len).some(Boolean)) continue;
    // a one-word, very short name is too easy to hit by accident: it is a name only right after a word that says so — "הקבלן הו", "חברת גל" (#648)
    if (!n.taught && n.kind !== 'building' && n.name.length === 1 && n.name[0].length < 4 && !(i > 0 && !used[i - 1] && isAny(t[i - 1], CO_KEY))) continue;
    if (!n.taught && n.kind === 'building' && n.name.length === 1 && (/^\d+[א-ת]?$/.test(n.name[0]) || n.name[0].length < 3)) continue;   // a building called just "2" or "B": only after the word "בניין" (step 2)
    if (n.kind !== 'building' && keyed(i, len)) continue;
    if (!hits[n.kind].includes(n.ref)) hits[n.kind].push(n.ref);
    usedLesson(n.taught);
    if (n.kind === 'building') { take(i, len, 'place'); if (n.taught && i > 0 && !used[i - 1] && isAny(t[i - 1], B_KEY)) take(i - 1, 1, 'place'); }   // "בבניין הפינתי"
    else { takeWho(i, len); let k = i - 1; while (k >= 0 && !used[k] && (isAny(t[k], CO_KEY) || t[k] === 'ל' || t[k] === 'עבור')) take(k--, 1, 'who'); }   // "חברת …", "לשייך ל…", "לקבלן …"
  }
  if (hits.building.length === 1) out.building = hits.building[0];

  // ---- 2. words with a key in front: בניין / קומה / דירה / סיווג / קבלן
  for (let i = 0; i < t.length; i++) {
    if (used[i]) continue;
    const skip = (j) => { while (W_NUMBER.has(t[j])) j++; return j; };
    if (isAny(t[i], B_KEY) && !out.building) { const j = skip(i + 1); const r = numAt(t, j); if (r || (t[j] && t[j] !== ',' && t[j].length <= 2)) { said.building = r ? r[0] : raw[j]; take(i, (r ? j + r[1] : j + 1) - i, 'place'); } continue; }   // a short word after "בניין" is its name ("בניין ב") — the end of a sentence is not ("לבניין?")
    if (isAny(t[i], F_KEY)) { const j = skip(i + 1); const r = numAt(t, j) || (t[j] in ORD ? [String(ORD[t[j]]), 1] : null); if (r) take(i, j + r[1] - i, 'place'); continue; }
    if (isAny(t[i], U_KEY)) { const j = skip(i + 1); const r = numAt(t, j); if (r) { if (said.unit != null && said.unit !== r[0]) said.many = true; said.unit = r[0]; take(i, j + r[1] - i, 'place'); } continue; }
    if (isAny(t[i], PRI_KEY)) { const r = !used[i + 1] && priAt(i + 1); if (r) { out.priority = r[0]; take(i, 1 + r[1], 'pri'); usedLesson(r[2]); } continue; }
  }
  if (said.building && !out.building) {   // "בניין 2" when the project calls it just "2" or "B", or "מגדל 2": the word "בניין" is the manager's, not part of the name
    const key = clean(String(said.building)), nameOf = (b) => words(b.name).filter((w) => w !== ',');
    const whole = buildings.filter((b) => { const n = nameOf(b); return n.length === 1 && n[0] === key; });
    const fit = whole.length ? whole : buildings.filter((b) => { const n = nameOf(b); return n.length > 1 && n[n.length - 1] === key; });
    if (fit.length === 1) out.building = fit[0];
  }
  const setTrade = (r) => { if (!out.category) { out.category = r[0]; usedLesson(r[3]); } };
  for (let i = 0; i < t.length; i++) {   // "קבלן חשמל", "תחום אינסטלציה", "של קבלן האינסטלציה"
    if (used[i] || !isAny(t[i], TRADE_KEY)) continue;
    let j = i + 1; while (t[j] === 'של' || t[j] === 'את') j++;   // "הקבלן של המיזוג"
    const r = !used[j] && tradeAt(j, false); if (r) { setTrade(r); takeWho(i, j - i + r[1], 'trade'); }
  }
  for (let i = 0; i < t.length; i++) {   // a tradesman anywhere: "לאינסטלטור", "… אינסטלטור"
    if (used[i]) continue; const r = tradeAt(i, true); if (r && !used.slice(i, i + r[1]).some(Boolean)) { setTrade(r); takeWho(i, r[1], 'trade'); }
  }
  for (let i = 0; i < t.length; i++) {   // "דחוף", "קריטי", and the site's own word for it — anywhere
    if (used[i]) continue;
    const l = L.priority.map((x) => [x, seqAt(t, i, x.name)]).find((x) => x[1] && !used.slice(i, i + x[1]).some(Boolean));
    if (l) { if (!out.priority) { out.priority = l[0].value; usedLesson(l[0].said); } take(i, l[1], 'pri'); }
    else if (PRI_STRONG.has(t[i])) {   // #674b: with "לא" right before it — "לא דחוף", "לא קריטי" — it is not urgent, and the two words go together
      const not = i > 0 && !used[i - 1] && t[i - 1] === 'לא';
      if (!out.priority) out.priority = not ? 'low' : PRI[t[i]];
      take(not ? i - 1 : i, not ? 2 : 1, 'pri');
    }
  }

  // ---- 3. what kind of command is it
  let lead = 0; while (lead < t.length && (t[lead] === ',' || (!used[lead] && HELLO.has(t[lead])))) { if (t[lead] !== ',') take(lead); lead++; }   // "היי ויולה, …": the sentence starts after the greeting
  const hasDefect = t.findIndex((w, i) => !used[i] && forms(w).includes(W_DEFECT));
  const firstI = t.findIndex((w, i) => i >= lead && w !== ',' && !FILLER.has(w)); const first = t[firstI];
  const blank = () => done({ ...out, building: null, unit: null, category: null, priority: null, company: null, questions: [], used: [], cannot: true });   // cannot = a question or an action it does not do yet — not words it failed to place
  // an action it does not know ("תאשר …", "שלח …"), or a defect that already exists ("ליקוי 12"), is never a new defect
  if (t.some((w, i) => UNKNOWN_START.has(w) && (hasDefect < 0 || i < hasDefect))) return blank();
  if (hasDefect >= 0 && (/^\d+$/.test(t[hasDefect + 1] || '') || W_NUMBER.has(t[hasDefect + 1]))) return blank();
  // "take me to the page of …": a go-verb at the start, or the word "דף" with the name of a page
  const pageAt = (i) => {
    for (const l of L.page) for (const name of [l.name].concat(bare(l.name))) { const len = seqAt(t, i, name); if (len) return [l.value, len, l.said]; }   // "החוסרים" is also heard in "לחוסרים"
    for (const [key, names] of PAGES) for (const nm of names) { const len = seqAt(t, i, words(nm)); if (len) return [key, len, null]; }
    return null;
  };
  let nav = false, pageSaid = null;
  if (hasDefect < 0 || NAV_ONLY.has(first)) {
    for (let i = 0; i < t.length && !pageSaid; i++) { if (used[i]) continue; const hasWord = !!isAny(t[i], PAGE_WORD); const r = pageAt(hasWord ? i + 1 : i); if (r && (hasWord || NAV_ONLY.has(first) || NAV_SHARED.has(first))) { pageSaid = r[0]; usedLesson(r[2]); take(i, (hasWord ? 1 : 0) + r[1], 'page'); } }
    nav = !!pageSaid || NAV_ONLY.has(first) || NAV_SHARED.has(first);
    if (!nav) {   // nothing but the name of a page and / or a place — "בטיחות", "הליקויים של בניין 2 דירה 1", "בניין 2 דירה 1": that is where the manager wants to go
      const onlyPlaces = (a, n, page) => t.every((w, i) => (i >= a && i < a + n) || w === ',' || (used[i] ? tag[i] === 'place' || tag[i] === 'fill' : FILLER.has(w) || NAV_FILL.has(w) || (page === 'diary' && (TODAY.has(w) || YESTERDAY.has(w)))));
      let at = null; for (let i = 0; i < t.length && !at; i++) { if (used[i]) continue; const r = pageAt(i); if (r && onlyPlaces(i, r[1], r[0])) at = [i, r]; }
      if (at) { pageSaid = at[1][0]; usedLesson(at[1][2]); take(at[0], at[1][1], 'page'); nav = true; }
      else if ((said.building || said.unit != null || out.building) && onlyPlaces(0, 0)) nav = true;
    }
  }
  if (nav) { out.intent = 'go'; out.page = pageSaid; if (NAV_ONLY.has(first) || NAV_SHARED.has(first)) take(firstI, 1, 'cmd'); }
  else if (hasDefect >= 0) {
    out.intent = 'new'; take(hasDefect, 1, 'cmd');
    if (t[hasDefect + 1] === 'בטיחות' || t[hasDefect + 1] === 'בטיחותי') { out.is_safety = true; take(hasDefect + 1, 1, 'cmd'); }
    t.forEach((w, i) => { if (!used[i] && ((NEW_VERB.has(w) && i < hasDefect) || forms(w).includes(W_DEFECT))) take(i, 1, 'cmd'); });
  }

  // ---- 4. the apartment
  if (said.building && !out.building) out.questions.push({ about: 'building', said: said.building });
  if (said.many) out.questions.push({ about: 'unit', many: true });   // two different apartments in one sentence
  else if (said.unit != null) {
    if (out.building) { const u = unitsOf(out.building).find((x) => String(x.unit_no) === said.unit); if (u) out.unit = u; else out.questions.push({ about: 'unit', said: said.unit }); }
    else if (!said.building) { const m = allUnits.filter((x) => String(x.unit_no) === said.unit); if (m.length === 1) { out.unit = m[0]; out.building = m[0].building; } else out.questions.push(m.length ? { about: 'building', unit: said.unit } : { about: 'unit', said: said.unit }); }   // the apartment number exists in several buildings / in none
  }
  if (out.intent === 'go') {
    if (out.page === 'diary') t.forEach((w, i) => { if (!used[i] && (TODAY.has(w) || YESTERDAY.has(w))) { if (YESTERDAY.has(w)) out.day = -1; take(i); } });
    const rest = t.filter((w, i) => !used[i] && w !== ',' && !FILLER.has(w) && !NAV_FILL.has(w));   // words it could not place: then it did not really understand
    out.intent = rest.length ? null : out.page ? 'page' : out.unit ? 'unit' : ((out.building || said.building) && said.unit == null ? 'building' : (said.unit != null ? 'unit' : null));
  }
  const firstFree = t.find((w, i) => !used[i] && !FILLER.has(w) && w !== ',');
  const looksLikeOrder = !nav && firstFree && /^ת.{3,}$/.test(firstFree) && !T_NOUN.has(firstFree) && t.indexOf(firstFree) === firstI;
  if (out.intent == null && !nav && !looksLikeOrder && (out.unit || said.unit != null || out.building) && t.some((w, i) => !used[i] && !FILLER.has(w) && w !== ',')) out.intent = 'new';   // "בניין 23 דירה 41 חסר ברזי מטבח …"
  if (out.intent !== 'new') { out.category = null; out.priority = null; out.company = null; if (out.intent == null) { out.building = null; out.unit = null; out.page = null; out.questions = []; out.used = []; } return done(out); }

  // ---- 5. what is left is the text; a bare trade / priority word counts only at its edges or alone between commas
  const live = () => t.map((w, i) => i).filter((i) => !used[i]);
  const dropFillers = () => { let Lv = live(); for (let pass = 0; pass < 2; pass++) { Lv = live(); for (let a = 0; a < Lv.length; a++) { const i = Lv[a]; const edge = (a === 0 || Lv[a - 1] !== i - 1); if (edge && (FILLER.has(t[i]) || t[i] === ',')) take(i); } } while ((Lv = live()).length && (FILLER.has(t[Lv[Lv.length - 1]]) || t[Lv[Lv.length - 1]] === ',')) take(Lv[Lv.length - 1]); };
  dropFillers();
  for (let guard = 0; guard < 4; guard++) {   // leading words: "חשמל שקע לא עובד", "גבוה אלומיניום חלון לא נסגר"
    const Lv = live(); if (!Lv.length) break; const i = Lv[0];
    const p = priAt(i);
    if (p && !out.priority && Lv.length > p[1]) { out.priority = p[0]; usedLesson(p[2]); take(i, p[1], 'pri'); dropFillers(); continue; }
    const r = tradeAt(i, false);
    if (r) {
      const next = t[i + r[1]]; const alone = next == null || next === ',' || used[i + r[1]];
      setTrade(r);
      if (alone || !(next && STATE.has(next))) { if (Lv.length > r[1] || alone) { take(i, r[1], 'trade'); dropFillers(); continue; } }   // "ריצוף שבור בסלון": the trade word is the subject, it stays in the text
    }
    break;
  }
  { const Lv = live().filter((i) => t[i] !== ','); let a = Lv.length - 1; while (a > 0 && Lv[a - 1] === Lv[a] - 1) a--;   // the last words standing alone after a comma: "…, אלומיניום"
    const i = Lv[a], n = Lv.length - a;
    if (i != null && t[i - 1] === ',') { const r = tradeAt(i, false); const p = priAt(i); if (r && r[1] === n && !out.category) { setTrade(r); take(i, n, 'trade'); } else if (p && p[1] === n && !out.priority) { out.priority = p[0]; usedLesson(p[2]); take(i, n, 'pri'); } } }
  { const Lv = live(); const i = Lv[Lv.length - 1]; const p = i != null && Lv.length > 1 && forms(t[i]).find((f) => f in PRI);   // "… עדיפות בינונית" was taken with its key; a bare last "גבוה" only when a key-less header had none
    if (p && !out.priority && PRI_STRONG.has(t[i])) { out.priority = PRI[p]; take(i, 1, 'pri'); } }
  dropFillers();
  let saidWho = null;
  { const Lv = live().filter((i) => t[i] !== ','); const runs = []; for (const i of Lv) { const r = runs[runs.length - 1]; if (r && r[r.length - 1] === i - 1) r.push(i); else runs.push([i]); }
    // a name it does not know: one or two words that come right after the trade, when there is other text as well — at the end of the sentence ("…, קבלן גמרים. סיני."),
    // or one word alone between commas ("…, קבלן אלומיניום, אהרל׳ה, תריס תקוע")
    const afterWho = (r) => { let k = r[0] - 1; while (k >= 0 && t[k] === ',') k--; return k >= 0 && who[k]; };
    const name = runs.length >= 2 ? runs.find((r, n) => afterWho(r) && (n === runs.length - 1 ? r.length <= 2 : r.length === 1 && t[r[0] + 1] === ',')) : null;
    if (name) { saidWho = name.map((i) => tidy(raw[i])).join(' '); name.forEach((i) => take(i, 1, 'ask')); } }
  out.title = live().filter((i) => t[i] !== ',').map((i) => raw[i]).join(' ').replace(/^[\s,.!?…]+|[\s,.!?…]+$/g, '');   // dictation ends a sentence with a full stop — it is not part of the text

  // ---- 6. the company: by name, by what the site taught, or the only company of that trade
  const opt = (cs) => cs.map((c) => ({ id: c.id, name: c.name }));
  const byName = [...new Set(hits.company.concat(hits.person, hits.member.map((m) => companies.find((c) => c.id === m.company_id)).filter(Boolean)))];
  const sameTrade = out.category ? companies.filter((c) => bucket(c.trade) === bucket(out.category)) : [];
  if (byName.length === 1) { out.company = byName[0]; if (!out.category && byName[0].trade) out.category = byName[0].trade; if (hits.member.length === 1) out.assignee = hits.member[0]; }
  else if (byName.length > 1) out.questions.push({ about: 'company', options: opt(byName) });
  else if (hits.nick.length) {   // "סיני": the crews that carry this name, narrowed by the trade that was said
    const nk = hits.nick[0]; const fit = out.category ? nk.companies.filter((c) => bucket(c.trade) === bucket(out.category)) : nk.companies;
    if (fit.length === 1) { out.company = fit[0]; if (!out.category && fit[0].trade) out.category = fit[0].trade; }
    else if (fit.length > 1) out.questions.push({ about: 'company', said: nk.said, options: opt(fit) });
    else if (sameTrade.length === 1) { out.company = sameTrade[0]; out.questions.push({ about: 'nickname', said: nk.said, options: opt([sameTrade[0]]) }); }   // a crew of this trade was never called that: pick the only one, and ask
    else out.questions.push({ about: 'company', said: nk.said, options: opt(sameTrade.length ? sameTrade : companies) });
  }
  else if (out.category) {
    if (sameTrade.length === 1) out.company = sameTrade[0];
    else if (sameTrade.length > 1 && !saidWho) {   // several companies of this trade: it asks — and offers first the one that was picked here before
      const h = (out.building && (project.habits || {})[bucket(out.category) + '|' + out.building.id]) || {}; const n = (c) => h[c.id] || 0;
      const sorted = sameTrade.slice().sort((a, b) => n(b) - n(a)); const total = sameTrade.reduce((s, c) => s + n(c), 0); const q = { about: 'company', options: opt(sorted) };
      if (n(sorted[0]) >= 2 && n(sorted[0]) / total >= 0.75) q.suggest = sorted[0].id;
      out.questions.push(q);
    }
  }
  // a name it does not know ("סיני" before it was taught): never glued to the text, never guessed — it asks, and the answer is remembered (lessonFromAnswer)
  if (saidWho && byName.length === 0 && !hits.nick.length) out.questions.push({ about: sameTrade.length === 1 ? 'nickname' : 'company', said: saidWho, options: opt(sameTrade.length ? sameTrade : companies) });
  return done(out);
}

// The calendar day in Israel as the work diary writes it in its address (YYYY-MM-DD, as WorkDiaryPage's todayIL does): today, or `offset` days from it
export function israelDay(offset, now) {
  const [y, m, d] = (now || new Date()).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + (offset || 0))).toISOString().slice(0, 10);
}

// where a "go" result leads, with the real addresses of the app (`now`: the clock, for a test)
export function pageAddress(r, projectId, now) {
  if (!r || (r.questions && r.questions.length)) return null;   // something is still open: ask first, then go
  const P = `/projects/${projectId}`, b = r.building, u = r.unit; const floor = u && b ? (b.floors || []).find((f) => (f.units || []).some((x) => x.id === u.id)) : null;
  if (r.intent === 'unit') return u && b ? { url: `${P}/units/${u.id}/defects`, where: `הליקויים של דירה ${u.unit_no}, ${b.name}` } : null;
  if (r.intent === 'building') return b ? { url: `${P}/buildings/${b.id}`, where: b.name } : null;
  if (r.intent !== 'page') return null;
  switch (r.page) {
    case 'defects': return u ? { url: `${P}/units/${u.id}/defects`, where: `הליקויים של דירה ${u.unit_no}, ${b.name}` } : b ? { url: `${P}/buildings/${b.id}/defects`, where: `הליקויים של ${b.name}` } : { url: `${P}/control?workMode=defects`, where: 'הליקויים של הפרויקט' };
    case 'qc': return u && floor ? { url: `${P}/floors/${floor.id}`, where: `בקרת הביצוע של ${floor.name}, ${b.name}`, note: 'בקרת הביצוע היא לפי קומה, לא לפי דירה' } : b ? { url: `${P}/buildings/${b.id}/qc`, where: `בקרת הביצוע של ${b.name}` } : { url: `${P}/qc`, where: 'בקרת הביצוע של הפרויקט' };
    case 'handover': return u ? { url: `${P}/units/${u.id}/handover`, where: `המסירה של דירה ${u.unit_no}, ${b.name}` } : { url: `${P}/handover`, where: 'המסירות של הפרויקט', note: b ? 'אין דף מסירות לבניין; נפתח הדף של הפרויקט' : undefined };
    case 'plans': return u ? { url: `${P}/units/${u.id}/plans`, where: `התוכניות של דירה ${u.unit_no}, ${b.name}` } : { url: `${P}/plans`, where: 'התוכניות של הפרויקט' };
    case 'safety': return { url: `${P}/safety`, where: 'הבטיחות של הפרויקט', note: (u || b) ? 'דף הבטיחות הוא של כל הפרויקט' : undefined };
    case 'dashboard': return { url: `${P}/dashboard`, where: 'הדשבורד' };
    case 'diary': return r.day === -1 ? { url: `${P}/diary?date=${israelDay(-1, now)}`, where: 'יומן העבודה של אתמול' } : { url: `${P}/diary`, where: 'יומן העבודה' };
    case 'matrix': return { url: `${P}/execution-matrix`, where: 'מטריצת הביצוע' };
    case 'accounts': return { url: `${P}/monthly-close`, where: 'החשבון החודשי' };
    case 'structure': return b ? { url: `${P}/buildings/${b.id}`, where: b.name } : { url: `${P}/control?workMode=structure`, where: 'מבנה הפרויקט' };
    default: return null;
  }
}

// does the result look like something it did not really understand? Looks only at the result itself. Later: such sentences go to a small model,
// and are kept (with what the manager approved in the end) so that the rules can be improved for everybody. null = it is sure.
const FORM = S('קטגוריה', 'עדיפות', 'דחיפות', 'סיווג', 'תיאור', 'קבלן', 'חברה', 'בניין', 'דירה', 'קומה', 'היא', 'הוא');
const EDGE = S('חשמל', 'ריצוף', 'צבע', 'אינסטלציה', 'אלומיניום', 'מיזוג', 'מסגרות', 'דלתות', 'חלונות', 'גמרים', 'טיח', 'שלד', 'גבוה', 'גבוהה', 'נמוך', 'נמוכה', 'בינוני', 'בינונית');
export function needsHelp(r) {
  if (!r || r.intent == null) return 'not-understood';
  if (r.intent !== 'new') return null;
  const w = words(r.title).filter((x) => x !== ',');
  if (w.length > 7) return 'long-text';
  if (w.some((x) => isAny(x, FORM))) return 'form-word-in-text';
  if (w.length > 1 && (EDGE.has(w[0]) || EDGE.has(w[w.length - 1]))) return 'trade-word-at-edge';
  if (!r.category && !r.company && w.length >= 2 && !r.questions.length) return 'no-trade';
  return null;
}
