// When Viola could not place a word of the sentence she does not guess and she does not give up: she asks what it is, and remembers the answer.
// Pure functions — no React, no network, no storage. The understanding itself stays in assistantParser.js; here its result is read word by word.
//
//   question(text, project, projectId) -> null (there is nothing to ask about) | {
//     said       the words she does not know, as she shows them ("הכללי") | null when there is nothing to quote
//     guess      { url, where, note? } — where she would go if those words were not there | null
//     kinds      what the words may be: ['page'], ['building'], both, or [] — the buttons she offers when the guess is wrong, or when she has none
//     buildings  [{ id, label }] — the buildings of the project, for the buttons
//     hasPage, span, guessPage, place — what a lesson is made of (lessonFor), and where to go when no lesson fits (fallback) }
//   lessonFor(question, choice) -> a lesson of the notebook (assistantParser.makeLesson) | null
//     choice: { kind: 'guess' } = "yes, open it" | { kind: 'page', key } | { kind: 'building', id }
import { parseCommand, pageAddress, makeLesson, wordKind } from './assistantParser';

// the pages she can take to, in the order of the project's own tabs: [key, the name on the button, the name inside a sentence ("… זה דף הליקויים")]
export const PAGES = [['dashboard', 'דשבורד', 'הדשבורד'], ['structure', 'מבנה', 'מבנה הפרויקט'], ['qc', 'בקרת ביצוע', 'דף בקרת הביצוע'], ['defects', 'ליקויים', 'דף הליקויים'], ['handover', 'מסירות', 'דף המסירות'],
  ['safety', 'בטיחות', 'דף הבטיחות'], ['diary', 'יומן עבודה', 'יומן העבודה'], ['plans', 'תוכניות', 'דף התוכניות'], ['matrix', 'מטריצת ביצוע', 'מטריצת הביצוע'], ['accounts', 'חשבון חודשי', 'החשבון החודשי']];
const GO = 'קחי אותי ';   // put in front of a sentence that has no go-word, so that the parser reads it as "take me to …" and says what every word is
const MAX_WORDS = 4, MAX_BUILDINGS = 12;
const bareWord = (w) => String(w).replace(/^[\s"'`׳״.,!?…]+|[\s"'`׳״.,!?…]+$/g, '');
const isLoose = (x) => x.k === 'text' && wordKind(x.w) !== 'fill';   // a word the parser could not place, and that is not a filler

export function question(text, project, projectId) {
  const first = parseCommand(text, project);
  if (first.intent != null || first.cannot || !first.tokens.length) return null;
  // a sentence with a go-word or with the name of a page was already read as "take me to …"; any other one is read again with a go-word in front (after the greeting, if it has one)
  const isGo = first.tokens.some((x) => x.k === 'cmd' || x.k === 'page');
  let lead = 0; while (!isGo && lead < first.tokens.length && (first.tokens[lead].k === 'fill' || first.tokens[lead].k === 'sep')) lead++;
  const r = isGo ? first : parseCommand(GO + first.tokens.slice(lead).map((x) => x.w).join(' '), project);
  const tokens = isGo ? r.tokens : r.tokens.slice(2);
  const loose = tokens.map((x, i) => i).filter((i) => isLoose(tokens[i]));
  // where she would go without the words she could not place
  const g = loose.length ? parseCommand((isGo ? '' : GO) + tokens.filter((x) => !isLoose(x)).map((x) => x.w).join(' '), project) : r;

  // one question at a time: the first run of words she does not know. It may begin with the key word itself — "הבניין הצפוני", "דף החוסרים".
  const run = []; for (const i of loose) { if (run.length && i !== run[run.length - 1] + 1) break; run.push(i); }
  const key = run.length ? wordKind(tokens[run[0]].w) : null;
  const named = key ? run.slice(1) : run;
  const guess = !key && g.intent ? pageAddress(g, projectId) : null;   // "הבניין הצפוני", "דף החוסרים": the sentence itself says what the word is — she asks which one, and does not offer another place
  let words = named.map((i) => bareWord(tokens[i].w));
  if (words.some((w) => !w) || words.length > MAX_WORDS) words = [];   // a whole sentence is not "a word she does not know"
  // "קחי אותי לחוסרים": right after a go-word the first letter ל is "to", not part of the name
  let back = run.length ? run[0] - 1 : -1; while (back >= 0 && tokens[back].k === 'text') back--;
  if (!key && words.length && back >= 0 && tokens[back].k === 'cmd' && /^ל[א-ת]{3}/.test(words[0])) words[0] = words[0].slice(1);

  // the sentence did name a page ("דף הליקויים הכללי"): what is taught is the whole name, from the page's word to the unknown one
  const pageAt = tokens.map((x, i) => i).filter((i) => tokens[i].k === 'page' && wordKind(tokens[i].w) !== 'page');
  let span = null;
  if (pageAt.length && words.length && !key) {
    const lo = Math.min(pageAt[0], named[0]), hi = Math.max(pageAt[pageAt.length - 1], named[named.length - 1]);
    const inside = tokens.slice(lo, hi + 1), ok = inside.every((x, n) => pageAt.includes(lo + n) || named.includes(lo + n) || (x.k === 'text' && wordKind(x.w) === 'fill'));
    const w = inside.map((x, n) => (lo + n === named[0] ? words[0] : bareWord(x.w)));
    if (pageAt[0] === lo && /^ל[א-ת]{3}/.test(w[0]) && parseCommand(w[0].slice(1), project).intent === 'page') w[0] = w[0].slice(1);   // "לליקויים הכללי": here too the ל is "to"
    if (ok && w.every(Boolean) && w.length <= MAX_WORDS) span = w.join(' ');
  }

  const buildings = (project.buildings || []).slice(0, MAX_BUILDINGS).map((b) => ({ id: b.id, label: b.name }));
  const kinds = key === 'building' ? (buildings.length ? ['building'] : []) : key === 'page' || !words.length ? ['page'] : ['page'].concat(buildings.length && !g.building ? ['building'] : []);
  return { said: words.length ? words.join(' ') : null, guess, kinds, buildings, hasPage: pageAt.length > 0, span, guessPage: guess && g.intent === 'page' ? g.page : null, place: { building: g.building || null, unit: g.unit || null } };
}

// The manager answered. A lesson is made only of what he himself said: the words, and the button he pressed.
export function lessonFor(q, choice) {
  if (!q || !q.said || !choice) return null;
  if (choice.kind === 'building') return makeLesson(q.said, 'building', choice.id);
  const key = choice.kind === 'page' ? choice.key : q.guessPage;
  if (!key) return null;
  if (q.hasPage) return q.span ? makeLesson(q.span, 'page', key) : null;   // the page's own word + the unknown one = a name of that page
  return choice.kind === 'page' ? makeLesson(q.said, 'page', key) : null;  // the unknown word alone = the site's name for a page
}

// where she goes when the answer could not be made into a lesson (too long, a number, …): simply where the manager pointed
export function fallback(q, choice, projectId) {
  if (choice.kind === 'guess') return q.guess;
  if (choice.kind === 'building') { const b = q.buildings.find((x) => x.id === choice.id); return { url: `/projects/${projectId}/buildings/${choice.id}`, where: b ? b.label : 'הבניין' }; }
  return pageAddress({ intent: 'page', page: choice.key, building: q.place.building, unit: q.place.unit, questions: [] }, projectId);
}

// what she says after she was taught, and when she uses something she was taught
export function learnedText(lessons, buildings) {
  const nameOf = (l) => (l.kind === 'page' ? (PAGES.find((p) => p[0] === l.value) || [])[2] : ((buildings || []).find((b) => b.id === l.id) || {}).name);
  const parts = (lessons || []).filter((l) => l && nameOf(l)).map((l) => `"${l.phrase}" זה ${nameOf(l)}`);
  return parts.length ? `למדתי ש${parts.join(', וש')}. בפעם הבאה אקח אותך לשם ישר.` : null;
}
export const usedText = (phrases) => (phrases && phrases.length ? `כמו שלימדת אותי: "${phrases.join('", "')}".` : null);
