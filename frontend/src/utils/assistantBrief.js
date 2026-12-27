// Viola's opening brief (#679): what is relevant, right now, for this user in this project. Her window opens with it as one line under her field —
// "3 דברים מחכים לך" (#684) — and a tap on it opens the list in her answer: "יש לך 3 דברים", a line for each, and a tap on a line takes him there.
// Her greeting on entering the project says how many there are. When nothing is relevant she says nothing: her window and her greeting are as they
// were. Nothing pops up, and nothing is sent to anyone.
// Zahi, 26.12: "אם יש משהו באמת רלוונטי למשתמש היא תציג לו את זה, אם לא אז לא", and: "לא להיות מקובעים למשהו ספציפי".
// So the list is open, and it is the server's (contractor_ops/assistant_brief.py): what she looks for, for whom, the words of every line and the page
// it opens. The app knows no kind by name — it shows the lines that come. This file is what the app keeps of an answer, and her own few words around
// the lines. A line is used as data only: its words are shown as text, and its page can only be a page inside this project.
// No sentence is read here, so her rules and the AI model have no part in it. Pure functions, no React, no network.
export const MAX_LINES = 12;     // the most she says (the server's own limit)
export const FIRST_SHOWN = 4;    // her window opens with these; "הצג את כל" opens the rest

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
// A page inside the project: "/tasks", "/safety" … — words of small letters, digits, "-" and "_" — and, after "?", a filter of plain characters.
// The app itself puts "/projects/<this project>" before it, so a line cannot lead anywhere else.
const PATH = /^(\/[a-z0-9][a-z0-9_-]{0,39}){1,6}(\?[A-Za-z0-9_=&%.,-]{1,200})?$/;
const words = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v) ? v.trim() : null);

// The lines of an answer that are whole, in the server's order: { key, n, text, say, url, where }
//   n: the number that stands next to the line — or null, for a line that has none;  say: the whole line, as it is read aloud
// A line that is not whole — a name that is not a plain word, no words, a page that is not a plain page of the project, a number that is not a
// positive whole number, a name that already came — is dropped; the rest are kept.
export function tidy(answer, projectId) {
  const raw = answer && typeof answer === 'object' && Array.isArray(answer.lines) ? answer.lines : [];
  const rows = [], seen = new Set();
  for (const l of raw) {
    if (rows.length >= MAX_LINES) break;
    if (!l || typeof l !== 'object') continue;
    const key = typeof l.key === 'string' && KEY.test(l.key) ? l.key : null;
    const text = words(l.text, 120), where = words(l.where, 120);
    const path = typeof l.path === 'string' && PATH.test(l.path) ? l.path : null;
    const numbered = l.n !== undefined && l.n !== null;
    if (!key || seen.has(key) || !text || !where || !path || (numbered && !(Number.isInteger(l.n) && l.n > 0))) continue;
    seen.add(key);
    rows.push({ key, n: numbered ? l.n : null, text, say: words(l.say, 160) || text, url: `/projects/${projectId}${path}`, where });
  }
  return rows;
}

// The lines that are on the screen: the first few, or all of them once "הצג את כל" was pressed — and the words of that button (null: there is no more).
export const shownOf = (rows, all) => (all ? rows : rows.slice(0, FIRST_SHOWN));
export const moreOf = (rows, all) => (rows.length > FIRST_SHOWN ? (all ? 'הצג פחות' : `הצג את כל ${rows.length}`) : null);

// "יש לך 3 דברים": the things are the lines, not what is counted in them.
export const headOf = (rows) => (rows.length === 1 ? 'יש לך דבר אחד' : `יש לך ${rows.length} דברים`);
// The last line of her greeting when something waits; null -> her usual line stays.
export const helloOf = (rows) => { const n = Array.isArray(rows) ? rows.length : 0; if (n === 0) return null; return n === 1 ? 'דבר אחד מחכה לך.' : `${n} דברים מחכים לך.`; };
// #684: the same words on the one line her window opens with — a button, so without the full stop; null -> there is no line.
export const lineOf = (rows) => { const said = helloOf(rows); return said ? said.replace(/\.$/, '') : null; };
