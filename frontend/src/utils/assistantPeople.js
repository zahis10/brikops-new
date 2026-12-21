// #673 — who a new defect goes to. Viola's rules know the company (assistantParser.js); here she learns the person:
//   - the registered contractors of the project, each with his company (GET /projects/<id>/memberships — the list the new-defect form offers its "קבלן" from);
//   - the contact of a company: a name only — somebody who has no user in the app.
// A defect is sent (WhatsApp) only to a registered contractor it is assigned to; a contact gets nothing. So she fills the contractor only when she is sure
// who he is — he was named, or he is the only registered contractor of the company — and when nobody of the company is registered she says that no
// message will be sent. Names are matched here, on the device: the list is not sent anywhere and is not kept. Pure functions — no React, no network, no storage.
const MAX = 500;        // memberships of one project that are read
const MAX_ID = 100;     // … the longest id a user or a company may have
const MAX_NAME = 80;    // … and the longest name
export const UNNAMED = 'קבלן';   // a registered contractor whose name is not known: how the new-defect form calls him
export const PEOPLE_TEXT = {
  label: 'קבלן',
  nobody: 'אין קבלן רשום לחברה הזאת. לא תישלח הודעה.',
  contact: (name) => `${name} הוא איש קשר ולא משתמש רשום. לא תישלח לו הודעה.`,
  none: 'בלי קבלן',
};
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const idOf = (v) => (typeof v === 'string' && v && v.length <= MAX_ID ? v : '');
const key = (w) => String(w == null ? '' : w).toLowerCase().replace(/["'`׳״”“’‘.,!?…()[\]]/g, '');   // a word as it is compared: no quote marks, no punctuation
const wordsOf = (name) => text(name, MAX_NAME).split(' ').map(key).filter(Boolean);
const TITLE_EDGES = /^[\s,.!?…]+|[\s,.!?…]+$/g;   // what assistantParser takes off the two ends of the text of a defect

// The memberships of the project as the server gives them -> [{ user_id, name, company_id }]: its registered contractors, a line for each company a
// contractor belongs to. Only an id, a name and the id of the company are kept — no phone number, no e-mail address.
// null when the list did not come: she then says nothing about people, and a new defect is prepared as it was before.
export function contractorsOf(list) {
  if (!Array.isArray(list)) return null;
  const out = [], seen = new Set();
  for (const m of list.slice(0, MAX)) {
    if (!m || m.role !== 'contractor') continue;
    const user_id = idOf(m.user_id) || idOf(m.id), name = text(m.user_name, MAX_NAME) || text(m.name, MAX_NAME) || UNNAMED;
    if (!user_id) continue;
    for (const company_id of [idOf(m.company_id), idOf(m.user_company_id)]) {
      if (!company_id || seen.has(user_id + '\n' + company_id)) continue;
      seen.add(user_id + '\n' + company_id); out.push({ user_id, name, company_id });
    }
  }
  return out;
}

// the registered contractors of one company, each once
export function registeredOf(companyId, contractors) {
  const out = [], seen = new Set();
  for (const m of Array.isArray(contractors) ? contractors : []) {
    if (!m || !companyId || m.company_id !== companyId || seen.has(m.user_id)) continue;
    seen.add(m.user_id); out.push(m);
  }
  return out;
}

// The people of a company that a sentence may name: its registered contractors, and its contact when he is not one of them. The contact of a company is
// often the contractor himself, written by his first name alone: then he is that contractor, and the name he is written by is one more way to say him.
//   -> [{ kind: 'member' | 'contact', user_id?, name, company_id, said: [words of a name he is said by, …] }]      said[0] = his own name
function peopleOf(company, contractors) {
  const people = registeredOf(company.id, contractors).map((m) => ({ kind: 'member', user_id: m.user_id, name: m.name, company_id: company.id, said: [wordsOf(m.name)] })).filter((p) => p.said[0].length);
  const c = wordsOf(company.contact_name);
  if (!c.length) return people;
  const same = people.filter((p) => p.said[0].join(' ') === c.join(' ') || (c.length === 1 && p.said[0][0] === c[0]));
  if (same.length === 1) { if (same[0].said[0].join(' ') !== c.join(' ')) same[0].said.push(c); }
  else if (!same.length) people.push({ kind: 'contact', name: text(company.contact_name, MAX_NAME), company_id: company.id, said: [c] });
  return people;   // a contact written by a first name that two contractors have is nobody in particular
}

// First names that are everyday words as well — "אור לא דולק", "דוד שמש", "מיכל הדחה", "החדר השני". Such a name, said alone, is a person only when the
// sentence points at a person: "לאור", "של אור", "קבלן אור", "לשייך לדוד". (A full name is a name wherever it stands.)
const ORDINARY = new Set(('אביב אגם אדם אדר אופק אור אורה אורן אילן איתן אלון אלי אריה ארז בר ברק גיא גיל גל דב דוד דור דקל דרור הדס הדר ורד זאב זוהר זיו חי חיים חן טל יהלום יובל '
  + 'יונה ים יפה לי מאור מאיר מור מיכל מעיין מתן נוי נועם ניצן ניר נתן סהר סער ספיר עדי עדן עוז עומר עידן עמית ענבל ענבר פז פלג צבי צור ציון קרן רגב רז רון רותם רימון רם שגיא שחר שי שיר '
  + 'שלו שלום שמחה שני שקד שרון תום תומר תמיר תמר').split(' '));
const CUE = new Set(['של', 'עבור', 'קבלן', 'הקבלן', 'לקבלן', 'אצל', 'אל', 'ל']);                       // a word that points at a person: "של אהרון", "קבלן אהרון"
const ASSIGN = new Set(['לשייך', 'שייך', 'שייכי', 'תשייך', 'תשייכי', 'לשיוך', 'שיוך']);                 // "לשייך לאהרון": the verb goes with the name
const TO = ['ול', 'ל'];                                                                                 // "לאהרון", "ולאהרון"
const HINT = ['מה', 'של', 'מ', 'ה', 'ב', 'ל'];                                                          // "אהרון מהאלומיניום", "… של האלומיניום"
const KABLAN = new Set(['קבלן', 'הקבלן', 'לקבלן']);                                                     // the word that opens "קבלן אלומיניום רון …"
const OPENS = new Set(['אור', 'דוד', 'מיכל', 'שני']);                                                   // everyday words that often open the text of a defect: never a person by their place alone
// the word without a letter that says "to", when it has one:  -> [the bare word, had it?]
const bareOf = (w, said) => { if (w === said) return [w, false]; const p = TO.find((x) => w.startsWith(x) && w.slice(x.length) === said); return p ? [said, true] : [w, false]; };

// The person a sentence named. `r` = its reading (assistantParser.parseCommand); `companies` = the companies of the project as her window keeps them, and
// `labelOf(trade)` = how a trade is called (both are needed only to know a company that is said next to the name: "אהרון של האלומיניום").
// Who may be named: when the reading chose a company — somebody of that company; when it chose none — anybody of the project, and his company comes with him.
// By what: his full name, or his first name alone when nobody else who may be named has it. Where:
//   - where the rules themselves took words for "who" (a full name they know), or set a word aside as a name they do not know (alone between commas);
//   - right after the company or its trade: "קבלן אלומיניום אהרון חלון לא נסגר";
//   - with his company right after his name: "דוד של האלומיניום", "דוד מהאלומיניום" — this also tells apart two people who have one first name;
//   - anywhere, when the sentence points at him: "לאהרון", "של אהרון", "עבור אהרון", "קבלן אהרון", "לשייך לאהרון" — the pointing words go with the name;
//   - at the beginning or at the end of a stretch of free text: "אהרון, ליקוי בבניין 2 …", "… חלון לא נסגר אהרון";
//   - a full name: wherever it stands.
// A first name that is an everyday word as well (ORDINARY) counts only when the sentence points at a person: a pointing word before it, "לשייך ל…", his
// company right after it, or the place right after a company that the word "קבלן" opened ("קבלן אלומיניום רון חלון לא נסגר") — there every such name
// but the few that often open the text of a defect (OPENS: "קבלן חשמל אור לא דולק" stays a text). Exactly one person must fit; when two do — two
// contractors with one first name, or two people who were both named — nobody is taken, and the sentence stays as her rules read it.
//   -> { who: { kind: 'member', user_id, name } | { kind: 'contact', name }, companyId, title } | null        title = the text of the defect, without the name
export function personSaid(r, contractors, companies, labelOf) {
  if (!r || !Array.isArray(r.tokens) || !Array.isArray(contractors)) return null;
  const all = Array.isArray(companies) ? companies : [];
  const people = (r.company ? [r.company] : all).flatMap((c) => (c && c.id ? peopleOf(c, contractors) : []));
  if (!people.length) return null;
  const T = r.tokens, W = T.map((t) => key(t && t.w)), isText = (i) => i >= 0 && i < T.length && T[i].k === 'text';
  const before = (i) => { let k = i - 1; while (k >= 0 && T[k].k === 'sep') k--; return k; };
  const firsts = new Map(); for (const p of people) firsts.set(p.said[0][0], (firsts.get(p.said[0][0]) || 0) + 1);
  // the words a company is said by: its name, its label, its trade
  const naming = new Map();
  const namesOf = (id) => {
    if (!naming.has(id)) { const c = all.find((x) => x && x.id === id) || (r.company && r.company.id === id ? r.company : null); naming.set(id, new Set(c ? wordsOf(c.name).concat(wordsOf(c.label), labelOf && c.trade ? wordsOf(labelOf(c.trade)) : []) : [])); }
    return naming.get(id);
  };
  const isCompany = (id, w) => namesOf(id).has(w) || HINT.some((x) => w.startsWith(x) && namesOf(id).has(w.slice(x.length)));
  // His company, said right after his name:  -> how many words of the text say it, or -1 when it is not there.
  //   as text: "… של האלומיניום" 2, "… מהאלומיניום" 1 (the bare name of a company is not enough: "אהרון אלומיניום שרוט");
  //   or where her rules themselves read the company there ("… מהאינסטלציה", "… מאור חשמל", "… של האינסטלציה"): 0, or 1 when the "של" between them is a word of the text.
  const readAs = (id, j) => j < T.length && (T[j].k === 'who' || T[j].k === 'trade') && !!r.company && r.company.id === id;
  const companyAfter = (id, k) => {
    if (isText(k) && W[k] === 'של' && isText(k + 1) && isCompany(id, W[k + 1])) return 2;
    if (isText(k) && isCompany(id, W[k]) && !namesOf(id).has(W[k])) return 1;
    if (readAs(id, k) && !namesOf(id).has(W[k])) return 0;
    if (k < T.length && W[k] === 'של' && T[k].k !== 'sep' && readAs(id, k + 1)) return isText(k) ? 1 : 0;
    return -1;
  };
  // right after the words of a company or a trade that the word "קבלן" opened: "קבלן אלומיניום רון …"
  const called = (p) => { if (p < 0 || (T[p].k !== 'who' && T[p].k !== 'trade')) return false; for (let k = p; k >= 0 && (T[k].k === 'who' || T[k].k === 'trade' || T[k].k === 'sep'); k--) if (KABLAN.has(W[k])) return true; return false; };
  const fits = [];
  for (let i = 0; i < T.length; i++) {
    const kind = T[i].k;
    if (kind !== 'who' && kind !== 'ask' && kind !== 'text') continue;
    for (const person of people) {
      // a whole name he is said by, word for word (its first word may carry "ל"); or — not among the words the rules took for the company — his first name alone
      let n = 0, to = false;
      for (const form of person.said) {
        const [w0, had] = bareOf(W[i], form[0]);
        if (w0 === form[0] && form.every((x, at) => at === 0 || (T[i + at] && T[i + at].k === kind && W[i + at] === x))) { n = form.length; to = had; break; }
      }
      const whole = n > 0, first = person.said[0][0];
      if (!whole) {
        if (kind === 'who') continue;
        const [w0, had] = bareOf(W[i], first);
        if (w0 !== first) continue;
        if (firsts.get(first) !== 1 && !(kind === 'text' && companyAfter(person.company_id, i + 1) >= 0)) continue;   // a first name that two of them have: only with his company right after it
        n = 1; to = had;
      }
      let drop = [], ok = kind !== 'text';
      if (kind === 'text') {
        const cue = isText(i - 1) && CUE.has(W[i - 1]), verb = isText(cue ? i - 2 : i - 1) && ASSIGN.has(W[cue ? i - 2 : i - 1]);
        const edge = !isText(i - 1) || !isText(i + n), plain = whole && n > 1;   // edge: nothing of the text before him, or nothing after him; plain: a full name of two words or more
        const his = companyAfter(person.company_id, i + n) >= 0, opened = called(before(i)) && !OPENS.has(first);
        // an everyday word is a person only when the sentence points at one: a pointing word ("של אור", "קבלן אור"), "לשייך ל…", his company right after him,
        // or the place right after "קבלן <company>"; "לאור" alone is "to the light"
        ok = plain || cue || his || opened || (to && verb) || (!ORDINARY.has(first) && (to || edge));
        if (ok && cue) drop.push(i - 1);
        if (ok && verb && (to || cue)) drop.push(cue ? i - 2 : i - 1);
      }
      if (!ok) continue;
      const at = fits.findIndex((f) => f.person === person);
      if (at < 0) fits.push({ person, at: i, n, whole, inText: kind === 'text', drop });
    }
  }
  const strong = fits.filter((f) => f.whole), chosen = strong.length ? strong : fits;   // a full name that was said decides between people who share a first name
  if (chosen.length !== 1) return null;
  const { person, at, n, inText, drop } = chosen[0];
  let title = r.title;
  if (inText) {
    const gone = new Set(drop); for (let k = at; k < at + n; k++) gone.add(k);
    // his company, said next to his name: "… של האלומיניום", "… מאלומיניום" — it is not part of the text of the defect either
    for (let k = at + n, left = companyAfter(person.company_id, at + n); left > 0; left--, k++) gone.add(k);
    title = T.filter((t, i) => t.k === 'text' && !gone.has(i)).map((t) => t.w).join(' ').replace(TITLE_EDGES, '');
  }
  return { who: person.kind === 'member' ? { kind: 'member', user_id: person.user_id, name: person.name } : { kind: 'contact', name: person.name }, companyId: person.company_id, title };
}

// Who the form will assign the defect to, and what she says about it — for a company that is chosen, when the contractors are known.
//   assigneeId = the registered contractor who was named or chosen (or none); contactSaid = the name of a contact who was named (or none)
//   -> { registered: [{ user_id, name }], assignee: { user_id, name } | null, note: text | null }
// The only registered contractor of a company is always the one: the new-defect form itself puts him in.
export function whoFor(company, contractors, assigneeId, contactSaid) {
  const registered = registeredOf(company.id, contractors);
  const assignee = registered.length === 1 ? registered[0] : registered.find((m) => m.user_id === assigneeId) || null;
  const said = text(contactSaid, MAX_NAME);
  const note = assignee ? null : said ? PEOPLE_TEXT.contact(said) : registered.length ? null : PEOPLE_TEXT.nobody;
  return { registered, assignee, note };
}
