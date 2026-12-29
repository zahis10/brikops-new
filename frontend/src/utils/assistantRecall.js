// Viola's memory, step 3: she is asked about one thing — "מה את זוכרת על הטיח?" — and she is told to forget — "תשכחי את זה", "תשכחי ש…".
// Zahi, 28.12: "אני יכול לשאול אותך מה אתה זוכר על אחד שתים שלוש ואתה תגיב".
// Both sentences are read here, by her own rules, and answered from her notebook of the user as the server gives it (assistantMemory.js,
// GET /api/assistant/memory). The lines that touch the thing are found ON THE DEVICE, by their words: nothing of the notebook is sent anywhere, and
// the AI model has no part in this step (other wordings of the two sentences are the step right after it).
// A line is never deleted by a sentence. She shows the line she found with the question "למחוק את השורה?" open, and only "מחק" deletes it
// (AssistantMemory.jsx) — a line that was understood wrongly stays.
// Pure functions, no React, no network.
import { plain } from './assistantHelp';
import { MEMORY, recallAnswer } from './assistantMemory';

const MAX_ABOUT = 60;   // characters of the thing, as her answer says it back
const ON = '(?:(?:על|לגבי|בעניין|בנושא) |(?:בקשר|בנוגע) ל)';
// "מה את זוכרת על הטיח", "מה רשמת לך לגבי בניין 2", "מה אמרתי לך בקשר לחניה" — the thing is what comes after
const ABOUT = [
  new RegExp(`^מה (?:את |אתה )?(?:זוכרת|זוכר) ${ON}(.+)$`),
  new RegExp(`^מה (?:רשמת|כתבת|שמרת) (?:לך|לעצמך|אצלך|בפנקס|בפנקס שלך) ${ON}(.+)$`),   // a verb of writing is hers only with "לך" / "בפנקס": "מה רשמת על החשמלאי" may be his defects
  new RegExp(`^מה (?:אמרתי|סיפרתי)(?: לך)? ${ON}(.+)$`),
];
// "תשכחי …", "אל תזכרי …" — and a verb of deleting only with her notebook next to it: "תמחקי את הליקוי" is not hers
const FORGET = /^(?:(?:תשכחי|שכחי|תשכח|אל תזכרי|אל תזכור)|(?:תמחקי|מחקי|תמחק|מחק)(?: לך)? (?:מהפנקס|מהזיכרון|מהזכרון)(?: שלך)?)(?: (.*))?$/;
const THAT = /^(?:(?:את |מ)?(?:זה|זאת|זו)|את השורה(?: הזאת| האחרונה)?|(?:את )?מה שרשמת(?: עכשיו)?)?(?: ?יותר)?$/;   // "תשכחי", "תשכחי את זה", "תשכחי מזה"
const SAID = new RegExp(`^(?:את )?(?:כל )?מה ש(?:אמרתי|סיפרתי|ביקשתי|רשמת|כתבת)(?: לך)? ${ON}`);                     // "את מה שאמרתי על …": the thing is what comes after
const taught = (t, learned) => (Array.isArray(learned) ? learned : []).some((l) => { const p = l && typeof l.phrase === 'string' ? plain(l.phrase) : ''; return !!p && ` ${t} `.includes(` ${p} `); });

// The words of a text, for comparing: letters and digits only, a Hebrew word with its last letter in its usual shape
const FINAL = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
const wordsOf = (text) => String(text == null ? '' : text).normalize('NFC').toLowerCase().replace(/["'`\u05f3\u05f4]/g, '').replace(/[^\u05d0-\u05ea0-9a-z]+/g, ' ').trim().split(' ').filter(Boolean)
  .map((w) => w.replace(/[ךםןףץ]/g, (c) => FINAL[c]));
// words that say nothing about a thing: they are not looked for
const EMPTY = new Set(['של', 'את', 'על', 'עמ', 'אל', 'זה', 'זאת', 'זו', 'אני', 'אנחנו', 'אתה', 'הוא', 'היא', 'המ', 'הנ', 'לי', 'לכ', 'לו', 'לה', 'לנו', 'להמ', 'שלי', 'שלכ', 'שלו', 'שלה', 'שלנו',
  'מה', 'מי', 'כל', 'גמ', 'רק', 'או', 'אמ', 'כי', 'לא', 'יש', 'אינ', 'עוד', 'כבר', 'היה', 'כמו', 'אז', 'פה', 'שמ', 'כאנ', 'לגבי', 'בעניינ', 'בנושא', 'בקשר', 'בנוגע']);
// The shapes one word is known by: itself; without one or two opening letters (ה, ו, ב, ל, מ, ש, כ); and each of those without a common ending.
// "הטיח" is also "טיח", "הגג" is also "גג", "הקבלנים" is also "קבלנ". Two opening letters, or an ending, are taken off only when three letters are left.
function shapes(word) {
  const all = [word];
  if (!/^[\u05d0-\u05ea]+$/.test(word)) return all;
  for (let k = 1; k <= 2; k += 1) if (word.length - k > k && /^[והבלמשכ]+$/.test(word.slice(0, k))) all.push(word.slice(k));
  for (const s of [...all]) for (const end of ['ימ', 'ות', 'ה', 'ת', 'י']) if (s.endsWith(end) && s.length - end.length >= 3) all.push(s.slice(0, -end.length));
  return all;
}
const meets = (a, b) => a.some((x) => b.includes(x));
const thingWords = (about) => wordsOf(about).filter((w) => !EMPTY.has(w) && (w.length > 1 || /\d/.test(w))).map(shapes);
export const hasThing = (about) => thingWords(about).length > 0;   // the words name a thing ("הטיח"), and not "זה" alone — for a reading of the model too (assistantRecallReading.js)

// The lines of the notebook that touch the thing: those that have the most of its words (a line with "בניין 2" before a line with "בניין" alone).
// `rows` = tidyMemory() of the server's answer, newest first; the order is kept. No word of the thing in any line: [].
export function linesAbout(rows, about) {
  const want = thingWords(about);
  if (!Array.isArray(rows) || !want.length) return [];
  let best = 0;
  const found = [];
  for (const row of rows) {
    const have = wordsOf(row && row.text).map(shapes);
    const n = want.filter((w) => have.some((h) => meets(w, h))).length;
    if (n) { found.push([n, row]); if (n > best) best = n; }
  }
  return found.filter(([n]) => n === best).map(([, row]) => row);
}

// The sentence asks what she remembers about one thing -> the thing, in the user's words; anything else -> null.
// ("מה את זוכרת?" and "מה את זוכרת עליי?" are the whole notebook: assistantMemory.isRecall, which is asked first.)
export function aboutOf(text, learned) {
  const t = plain(text);
  if (!t || taught(t, learned)) return null;
  for (const re of ABOUT) {
    const m = re.exec(t);
    if (m) { const about = m[1].trim().slice(0, MAX_ABOUT).trim(); return thingWords(about).length ? about : null; }
  }
  return null;
}

// The sentence tells her to forget:
//   null             it does not
//   { that: true }   "תשכחי", "תשכחי את זה": the line she has just written — or, when there is none, she asks which
//   { about }        "תשכחי ש…", "תשכחי את מה שאמרתי על הטיח": the line is looked for by these words
export function toForget(text, learned) {
  const t = plain(text);
  const m = t && !taught(t, learned) ? FORGET.exec(t) : null;
  if (!m) return null;
  const rest = (m[1] || '').trim();
  if (THAT.test(rest)) return { that: true };
  const about = rest.replace(SAID, '').trim().slice(0, MAX_ABOUT * 5);
  return thingWords(about).length ? { about } : { that: true };
}

export const RECALL = {
  none: (about) => `על "${about}" לא רשמתי כלום.`,
  whole: 'כדי לראות את כל הפנקס, שאל "מה את זוכרת?".',
  found: 'זה מה שמצאתי בפנקס שלי.',
  press: 'כדי שאשכח, לחץ "מחק".',
  several: (n) => `מצאתי ${n} שורות.`,
  which: 'לחץ על הפח ליד השורה שאשכח.',
  missing: 'לא מצאתי בפנקס שורה כזאת.',
  what: 'מה לשכוח?',
  gone: 'שכחתי.',
  left: 'זה מה שנשאר בפנקס שלי.',
  empty: 'הפנקס שלי ריק עכשיו.',
};
const headOf = (about, rows) => (rows.length === 1 ? `על "${about}" אני זוכרת דבר אחד` : `על "${about}" אני זוכרת ${rows.length} דברים`);

// Her answer to "מה את זוכרת על …?". `rows` = the lines that were read (tidyMemory), or null when the server did not answer.
export function aboutAnswer(rows, about) {
  if (!Array.isArray(rows) || !rows.length) return recallAnswer(rows);   // it could not be read, or her notebook is empty: as for "מה את זוכרת?"
  const found = linesAbout(rows, about);
  if (!found.length) return { kind: 'say', head: RECALL.none(about), text: RECALL.whole };
  return { kind: 'memory', head: headOf(about, found), text: MEMORY.how, rows: found };
}

// Her answer to "תשכחי …". `lost` = toForget() of the sentence; `justKept` = the name of the line she wrote in this opening of her window, or null.
// One line that was found is shown with its question open (`ask`): nothing is deleted until "מחק" is pressed.
export function forgetAnswer(rows, lost, justKept) {
  if (!Array.isArray(rows) || !rows.length) return recallAnswer(rows);
  const found = lost && lost.about ? linesAbout(rows, lost.about) : rows.filter((row) => row.id === justKept);
  if (found.length === 1) return { kind: 'memory', head: RECALL.found, text: RECALL.press, rows: found, ask: found[0].id };
  if (found.length > 1) return { kind: 'memory', head: RECALL.several(found.length), text: RECALL.which, rows: found };
  if (lost && lost.about) return { kind: 'say', head: RECALL.missing, text: RECALL.whole };
  return { kind: 'memory', head: RECALL.what, text: RECALL.which, rows };   // "תשכחי את זה", and she has written nothing just now: she asks which
}

// Her answer after a line was deleted. `left` = the lines that are left (tidyMemory).
export const forgottenAnswer = (left) => (left.length ? { kind: 'memory', head: RECALL.gone, text: RECALL.left, rows: left } : { kind: 'say', head: RECALL.gone, text: RECALL.empty });

// The name of the line her answer to "תזכרי ש…" (or to a note of the model) is about — keptAnswer() of assistantMemory.js — or null.
export const keptLine = (answer, note) => {
  const row = answer && answer.kind === 'memory' && note && note.text && [MEMORY.kept, MEMORY.same].includes(answer.head) ? answer.rows.find((r) => r.text === note.text) : null;
  return row ? row.id : null;
};
