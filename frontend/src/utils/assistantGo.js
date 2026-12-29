// What Viola does with a sentence in this step of hers: she takes the manager to a page of the project. Pure functions, no React, no network.
// The understanding itself is assistantParser.js; here its result is turned into one of eleven answers:
//   { kind: 'go', url, where, note? }         go there now (nothing is created, so nothing has to be approved first) — a page, or a filtered list of defects (assistantList.js)
//   { kind: 'pick', text, options: [{ label, url, where, note? }] }   one question with buttons: an apartment number that several buildings have — for a page, or for a filtered list
//   { kind: 'say', text, head? }               she cannot go, and says why (no such building / apartment, two apartments, the buildings were not loaded;
//                                              the manager answered her question with "none of these" — then `head` names the word she still does not know;
//                                              or a list was asked for with two trades, two statuses, or with what is "not")
//   { kind: 'later', text, guess? }            she understood a NEW DEFECT — that is her next step, not this one; guess = the defects page of the place that was said
//   { kind: 'ask', said, guess, kinds, … }     she could not place a word: she asks what it is, and learns from the answer (assistantAsk.js, teach below);
//                                              in a sentence that asks for a list the guess she offers is the list without that word (assistantList.js)
//   { kind: 'unknown', text }                  she did not understand, and has nothing to ask about (an empty sentence)
//   { kind: 'help', head, text, items, note }  she was asked what she can do ("מה את יודעת לעשות?"): a short list, with a sentence to try next to each thing (assistantHelp.js)
//   { kind: 'waiting' }                        she was asked what waits for the user ("מה מחכה לי?", #683): her window reads the lines of her brief, and they are her answer (assistantWaiting.js)
//   { kind: 'recall', about? }                 she was asked what she remembers ("מה את זוכרת?"): her window reads her notebook of the user, and its lines are her answer (assistantMemory.js);
//                                              with `about` ("מה את זוכרת על הטיח?") — only the lines that touch that thing (assistantRecall.js)
//   { kind: 'forget', lost }                   she was told to forget ("תשכחי את זה", "תשכחי ש…"): her window shows the line for deleting — it deletes nothing by itself; lost = assistantRecall.toForget()
//   { kind: 'remember', note }                 she was told to remember something ("תזכרי ש…"): her window sends the line to her notebook; note = assistantMemory.toRemember()
// `learned` = her notebook (assistantNotebook.js): what a person taught her. A "go" that leaned on it carries `used` — the taught words.
// `here` = { pathname, search } of the page that is open (#639): when it is the list of the project's defects, what is said goes on top of the filter
// that list already shows ("רק הפתוחים", "בדירה 2"). Nothing is remembered between sentences: the address of the page is all she knows of the one before.
import { parseCommand, pageAddress, addLesson } from './assistantParser';
import { question, lessonFor, fallback } from './assistantAsk';
import { listRequest, listQuestion, withoutOpening, inPlural, withoutWhich, withoutLegal } from './assistantList';
import { hereFilter } from './assistantHere';
import { isHelp, helpAnswer } from './assistantHelp';
import { isWaiting } from './assistantWaiting';
import { isRecall, toRemember } from './assistantMemory';
import { aboutOf, toForget } from './assistantRecall';

export const TEXT = {
  later: 'לפתוח ליקוי בשבילך אלמד בקרוב. בינתיים אני יודעת להעביר אותך לכל דף בפרויקט.',
  unknown: 'לא הבנתי לאיזה דף. כתוב את שם הדף, ואם צריך גם בניין ודירה.',
  notLoaded: 'לא הצלחתי לטעון את הבניינים של הפרויקט. בדוק את החיבור ונסה שוב.',
  twoUnits: 'אפשר לעבור לדירה אחת בכל פעם. כתוב שוב עם דירה אחת.',
  cannot: 'את זה אני עוד לא יודעת לעשות. בינתיים אני מעבירה אותך לכל דף בפרויקט.',
  none: 'בינתיים אני יודעת להעביר לדפים, לבניינים ולדירות של הפרויקט. נסה לכתוב את זה במילים אחרות.',
};
const MAX_NAMES = 6;
export const MAX_TEXT = 300;   // a sentence to her is short. A longer text is cut: a huge paste must not hold the screen while it is read
const MAX_AGAIN = 3;           // … and a sentence is read again at most three times (an opening word, the singular, a question word — below)
// #655: the reading of a new defect that stands behind her 'later' answer. The answer itself is what it always was; assistantDraft.js asks for the reading
// and makes of it what she shows — "זה מה שהבנתי" — and the fields the new-defect form opens with.
const NEW = new WeakMap();
export const newOf = (a) => (a && typeof a === 'object' && NEW.get(a)) || null;

export function answer(given, structure, projectId, learned, here, again) {
  const text = String(given == null ? '' : given).slice(0, MAX_TEXT), tries = again || { left: MAX_AGAIN };   // `again` is hers alone: the count of the readings that are left, when she reads a sentence again
  // her notebook of the user (assistantMemory.js): "מה את זוכרת?" — before her help, which opens with the same words ("מה את יודעת עליי?") — and "תזכרי ש…"
  if (isRecall(text, learned)) return { kind: 'recall' };
  const about = aboutOf(text, learned);   // her memory, step 3 (assistantRecall.js): "מה את זוכרת על הטיח?" — only the lines that touch it
  if (about) return { kind: 'recall', about };
  const lost = toForget(text, learned);   // … and "תשכחי את זה", "תשכחי ש…": the line is shown, and only "מחק" deletes it
  if (lost) return { kind: 'forget', lost };
  const note = toRemember(text);
  if (note) return { kind: 'remember', note };
  if (isHelp(text)) return helpAnswer(examples(structure, projectId));   // "מה את יודעת לעשות?": she says what she can do today, with a sentence to try next to each thing
  if (isWaiting(text, learned)) return { kind: 'waiting' };   // #683: "מה מחכה לי?" — her window reads the lines of her brief, and they are her answer
  const ready = !!(structure && Array.isArray(structure.buildings));
  const buildings = ready ? structure.buildings : [];
  const companies = ready && Array.isArray(structure.companies) ? structure.companies : [];   // #646: the companies of the project (taskCompany.companiesOf), when her window loaded them
  const project = { buildings, companies, contractors: [], learned: learned || [], habits: {} };
  const plain = withoutLegal(text, project);   // #647: "… של מיזוג בע״מ" — the legal ending after a name she knows is part of the name, however it is typed
  if (plain != null) return answer(plain, structure, projectId, learned, here, tries);
  const r = parseCommand(text, project);
  // "the open defects of the plumber": a filtered list (assistantList.js). Her own filter words win over a taught phrase ("הליקויים הפתוחים" taught as a name of a page)
  const list = listRequest(text, { ...project, learned: [] }, projectId, here) || (project.learned.length ? listRequest(text, project, projectId, here) : null);
  if (list) return list.kind === 'place' ? answer(list.rest, structure, projectId, learned) : list;   // the place that was said for the list is not in the project: she says so, as for any page
  if (r.intent == null || r.intent === 'new') {   // a list, with a word she does not know ("הליקויים הפתוחים של אלקטרה בבניין 2"): she asks about that word, and offers the list without it
    const about = listQuestion(text, project, projectId, here);
    if (about) return { kind: 'ask', ...about };
    // She reads the sentence again — at most MAX_AGAIN times in all:
    //   without the words it opens with ("ועכשיו ליומן העבודה", "אז קחי אותי לבטיחות", "ועכשיו בניין 2 דירה 1") — whatever her answer then is;
    //   and in two more ways, taken only when she then knows where to go: "תראי לי את הליקוי בדירה 2 בניין 1" (the singular, said of the defects),
    //   and "מה הליקויים של דירה 2 בניין 1?" (which defects a place has — its defects page)
    const reread = (other) => { if (other == null || tries.left <= 0) return null; tries.left -= 1; return answer(other, structure, projectId, learned, here, tries); };
    const opened = reread(withoutOpening(text, project));
    if (opened) return opened;
    for (const other of [inPlural(text), withoutWhich(text, project)]) {
      const a = reread(other);
      if (a && (a.kind === 'go' || a.kind === 'pick')) return a;
    }
  }
  if (r.intent === 'new') {   // not yet — but the place was said, so she offers its defects page (that is where a defect is opened by hand)
    const at = r.building && !r.questions.some((x) => x.about === 'building' || x.about === 'unit') ? pageAddress({ intent: 'page', page: 'defects', building: r.building, unit: r.unit, questions: [] }, projectId) : null;
    const later = at ? { kind: 'later', text: TEXT.later, guess: at } : { kind: 'later', text: TEXT.later };
    NEW.set(later, r);
    return later;
  }
  if (r.intent == null) {
    if (r.cannot) return { kind: 'say', text: TEXT.cannot };   // a question, or an action on a defect that exists: not yet
    const ask = question(text, project, projectId);
    if (!ask) return { kind: 'unknown', text: TEXT.unknown };
    return ask.kinds.length ? { kind: 'ask', ...ask } : { kind: 'say', text: ready ? TEXT.unknown : TEXT.notLoaded };   // "בניין …" with no buildings to offer
  }
  const q = r.questions[0];
  if (!ready && (q || r.building || r.unit)) return { kind: 'say', text: TEXT.notLoaded };   // a place was said, and the places are not known
  if (q) {
    if (q.about === 'building' && q.unit != null) {   // "דירה 5" — which building?
      const options = [];
      for (const b of buildings) {
        const u = (b.floors || []).flatMap((f) => f.units || []).find((x) => String(x.unit_no) === String(q.unit));
        const a = u ? pageAddress({ ...r, intent: r.page ? 'page' : 'unit', building: b, unit: u, questions: [] }, projectId) : null;
        if (a) options.push({ label: b.name, ...a });
      }
      return options.length ? { kind: 'pick', text: `דירה ${q.unit} יש בכמה בניינים. באיזה בניין?`, options } : { kind: 'unknown', text: TEXT.unknown };
    }
    if (q.about === 'building') {
      const names = buildings.slice(0, MAX_NAMES).map((b) => b.name).join(', ') + (buildings.length > MAX_NAMES ? ' ועוד' : '');
      return { kind: 'say', text: `לא מצאתי בניין ${q.said} בפרויקט.` + (names ? ` הבניינים כאן: ${names}.` : '') };
    }
    if (q.about === 'unit' && q.many) return { kind: 'say', text: TEXT.twoUnits };
    if (q.about === 'unit') return { kind: 'say', text: r.building ? `לא מצאתי דירה ${q.said} ב${r.building.name}.` : `לא מצאתי דירה ${q.said} בפרויקט.` };
    return { kind: 'unknown', text: TEXT.unknown };
  }
  const a = pageAddress(r, projectId);
  return a ? (r.used.length ? { kind: 'go', ...a, used: r.used } : { kind: 'go', ...a }) : { kind: 'unknown', text: TEXT.unknown };
}

// The manager answered her question. What he said becomes a lesson only when the same sentence is really understood with it; then she goes on from there
// (to the page, or to her next question). When no lesson fits she simply goes where he pointed, and learns nothing.
// "None of these" ({ kind: 'none' }) is an answer too: nothing is learned and she goes nowhere — she says that she does not know the word yet.
//   -> { lesson | null, learned: the notebook after the answer, next: her next answer }
export function teach(text, structure, projectId, learned, ask, choice, here) {
  if (choice && choice.kind === 'none') return { lesson: null, learned: learned || [], next: { kind: 'say', head: ask && ask.said ? `את "${ask.said}" אני עוד לא מכירה.` : null, text: TEXT.none } };
  const lesson = lessonFor(ask, choice);
  if (lesson) {
    const all = addLesson(learned, lesson), next = answer(text, structure, projectId, all, here);
    const ok = choice.kind === 'guess' ? next.kind === 'go' && next.url === ask.guess.url : ['go', 'pick', 'say'].includes(next.kind) || (next.kind === 'ask' && next.said !== ask.said);
    if (ok) return { lesson, learned: all, next: next.kind === 'go' ? { kind: 'go', url: next.url, where: next.where, note: next.note } : next };
  }
  const to = fallback(ask, choice, projectId);
  return { lesson: null, learned: learned || [], next: to ? { kind: 'go', ...to } : { kind: 'unknown', text: TEXT.unknown } };
}

// Three things one can say to her, with a real building and apartment of this project when they are known.
// When the list of the project's defects is the page that is open, they are three ways to go on from it.
export function examples(structure, projectId, here) {
  const first = 'קחי אותי לדף הבטיחות';
  const onList = !!hereFilter(here, structure, projectId);
  const b = ((structure && structure.buildings) || []).find((x) => (x.floors || []).some((f) => (f.units || []).length));
  if (!b) return onList ? ['רק הפתוחים', 'רק באיחור', 'רק חשמל'] : [first, 'דף התוכניות', 'בקרת ביצוע'];
  const u = b.floors.find((f) => (f.units || []).length).units[0];
  const name = String(b.name || '').trim();
  const said = !/\s/.test(name) && (/^\d+[א-ת]?$/.test(name) || name.length < 3) ? `בניין ${name}` : name;   // a building called just "2" or "B" is said "בניין 2", "בניין B"
  return onList ? ['רק הפתוחים', `רק ב${said}`, 'רק באיחור'] : [first, `הליקויים של ${said} דירה ${u.unit_no}`, `בקרת ביצוע של ${said}`];
}
