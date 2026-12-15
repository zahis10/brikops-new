// #655 — Viola prepares a NEW DEFECT from one sentence: "ליקוי בבניין 2 דירה 1, קבלן חשמל, דחוף, כבל חשמל קרוע".
// Her own rules have read such a sentence into the fields of the new-defect form since her first day (assistantParser.parseCommand, intent 'new'); until now
// she answered it with "לפתוח ליקוי בשבילך אלמד בקרוב" (assistantGo.answer, kind 'later'). Here that reading becomes what she shows, and what she does:
//   { kind: 'draft', … }   "זה מה שהבנתי": the apartment and what she is going to fill, row by row, and one button — "הכן את הליקוי". Only when it is pressed
//                          are the fields kept for the form (utils/defectDraft.js: the app's own "a draft is waiting" note — in this tab's memory, for 30 minutes)
//                          and she goes to the defects page of that apartment, where the regular new-defect form opens with them.
//   { kind: 'pick', … }    an apartment number that several buildings have: which building? Each button is the draft for that building.
//   { kind: 'later', … }   no apartment was said: she says that she needs one (and offers the defects page of the building that was said, as before).
//   { kind: 'say', … }     no such building / apartment, two apartments at once, or the buildings of the project were not loaded.
// One row that she got wrong is fixed by itself (amend): the person presses that row and chooses — the other rows stay exactly as they were.
// She creates nothing and sends nothing: the form is the form of today, and a defect exists only after a person added a photo and pressed "צור ליקוי".
// An empty field is better than a wrong one: a field is filled only with what the sentence said, or with what the person chose. The company is filled only
// when her rules are sure of it (it was named, or it is the only company of that trade in the project); when several fit, it is left for the person.
// Everything she shows is text the person typed or a name of his own project, shown as text; the address she goes to is built of ids of the project only.
// Pure functions — no React, no network, no storage.
import { TEXT as GO, newOf } from './assistantGo';
import { getBucketForTrade } from './categoryBuckets';
import { tCategory } from '../i18n';

export const DRAFT_TEXT = {
  head: 'זה מה שהבנתי',
  text: 'ליקוי חדש. משהו לא נכון? לחץ על השורה ותקן.',
  note: 'שום דבר לא נשמר עדיין. בטופס נשאר לצלם ולאשר.',
  make: 'הכן את הליקוי',
  cancel: 'ביטול',
  left: 'מילאתי את הטופס. נשאר לצלם ולאשר.',
  empty: 'לא צוין',
  none: 'בלי חברה',
  ok: 'אישור',
  unit: 'מספר דירה',
  noUnit: 'כדי להכין ליקוי אני צריכה גם דירה. כתוב שוב עם הבניין והדירה.',
  twoUnits: 'אפשר להכין ליקוי לדירה אחת בכל פעם. כתוב שוב עם דירה אחת.',
};
export const ROWS = { place: 'איפה', category: 'תחום', priority: 'דחיפות', title: 'מה', company: 'למי', safety: 'בטיחות' };
// the categories of the new-defect form, in its own order (components/NewDefectModal.js, CATEGORIES), and the names it gives the priorities (PRIORITIES)
export const CATEGORIES = ['electrical', 'plumbing', 'hvac', 'painting', 'flooring', 'carpentry', 'masonry', 'windows', 'doors', 'general', 'bathroom_cabinets', 'finishes', 'structural', 'aluminum', 'metalwork', 'glazing', 'carpentry_kitchen'];
export const PRIORITY_SAID = { low: 'נמוך', medium: 'בינוני', high: 'גבוה', critical: 'קריטי' };
export const SAFETY_SAID = 'יסומן כליקוי בטיחות';
export const MAX_TITLE = 300;   // a sentence to her is never longer (assistantGo.MAX_TEXT)
const MAX_NAMES = 6;

const tidy = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const buildingSaid = (b) => { const name = tidy(b.name); return /^\d+[א-תA-Za-z]?$/.test(name) ? `בניין ${name}` : name; };   // a building called by a number alone is said with the word
const floorSaid = (f) => { const name = tidy(f.name); return /^-?\d+$/.test(name) ? `קומה ${name}` : name; };
const unitsOf = (b) => (b.floors || []).flatMap((f) => f.units || []);
const floorOf = (b, u) => (b.floors || []).find((f) => (f.units || []).some((x) => x.id === u.id)) || null;
const buildingsOf = (structure) => (structure && Array.isArray(structure.buildings) ? structure.buildings : []);
const companiesOf = (structure) => (structure && Array.isArray(structure.companies) ? structure.companies : []);
const sameTrade = (company, category) => !!category && !!company.trade && getBucketForTrade(company.trade) === getBucketForTrade(category);
const isCategory = (key) => CATEGORIES.includes(key);

// Her answer for these fields: what she shows, what the form will get, and where the form is. null when the apartment is not of this project.
//   fields = { buildingId, unitId, category, priority, title, companyId, is_safety } — ids and keys only; every name is looked up in `structure`
function build(fields, structure, projectId, keep) {
  const b = buildingsOf(structure).find((x) => x.id === fields.buildingId), u = b ? unitsOf(b).find((x) => x.id === fields.unitId) : null;
  if (!b || !u) return null;
  const company = fields.companyId ? companiesOf(structure).find((c) => c.id === fields.companyId) || null : null;
  let category = isCategory(fields.category) ? fields.category : null;
  // the form lists the companies whose own trade is the category: when a company is chosen, the category is its trade (the same kind of work, said more exactly)
  if (company && isCategory(company.trade) && (!category || sameTrade(company, category))) category = company.trade;
  const priority = PRIORITY_SAID[fields.priority] ? fields.priority : null;
  const title = tidy(fields.title).slice(0, MAX_TITLE);
  const safety = fields.is_safety === true;
  const floor = floorOf(b, u);
  const rows = [
    { key: 'place', label: ROWS.place, value: [buildingSaid(b), floor && floorSaid(floor), `דירה ${u.unit_no}`].filter(Boolean).join(' · ') },
    { key: 'category', label: ROWS.category, value: category ? tCategory(category) : null },
    { key: 'priority', label: ROWS.priority, value: priority ? PRIORITY_SAID[priority] : null },
    { key: 'title', label: ROWS.title, value: title || null },
    { key: 'company', label: ROWS.company, value: company ? tidy(company.label || company.name) : null },
  ];
  if (safety) rows.push({ key: 'safety', label: ROWS.safety, value: SAFETY_SAID });
  // the fields as utils/defectDraft.js keeps them and the form reads them back; projectId + unitId make the form take them for this apartment only
  const draft = { projectId, unitId: u.id, viola: true };
  if (category) draft.category = category;
  if (title) draft.title = title;
  if (priority) draft.priority = priority;
  if (company) draft.companyId = company.id;
  if (safety) draft.is_safety = true;
  const filled = Object.keys(draft).length > 3;
  const out = {
    kind: 'draft', head: DRAFT_TEXT.head, text: DRAFT_TEXT.text, rows, draft, said: keep.said, sure: keep.sure,
    fields: { buildingId: b.id, unitId: u.id, category, priority, title, companyId: company ? company.id : null, is_safety: safety },
    url: `/projects/${projectId}/units/${u.id}/defects?reopenDefect=1`,
    where: `טופס הליקוי החדש של דירה ${u.unit_no}, ${buildingSaid(b)}`, note: filled ? DRAFT_TEXT.left : null,
  };
  if (keep.used && keep.used.length) out.used = keep.used;   // words of her notebook that the reading leaned on: she says so when she goes, with "לא נכון" (AssistantSheet.go)
  return out;
}
const fromReading = (r, b, u, structure, projectId, keep) => build({ buildingId: b.id, unitId: u.id, category: r.category, priority: r.priority, title: r.title,
  companyId: r.company ? r.company.id : null, is_safety: r.is_safety === true }, structure, projectId, keep);

// What she does with her own answer `a` to the sentence `said`:  -> her answer about the new defect, or null when `a` is not about a new defect.
// `structure` = the project as her window knows it (its buildings, floors and apartments, and its companies). `sure` on every answer: the sentence itself
// said "ליקוי" (an order to open one) — and not only a place with words after it, which may as well be a question about what is already there.
export function draftOf(a, projectId, structure, said) {
  const r = newOf(a);
  if (!r || r.intent !== 'new') return null;
  const sure = (r.tokens || []).some((x) => x.k === 'cmd');
  const keep = { said: tidy(said), sure, used: r.used };
  if (!(structure && Array.isArray(structure.buildings))) return { kind: 'say', text: GO.notLoaded, sure };
  const buildings = structure.buildings;
  const q = (r.questions || []).find((x) => x.about === 'building' || x.about === 'unit');
  if (q && q.about === 'building' && q.unit != null) {   // "דירה 5": which building?
    const options = [];
    for (const b of buildings) {
      const u = unitsOf(b).find((x) => String(x.unit_no) === String(q.unit));
      const d = u ? fromReading(r, b, u, structure, projectId, keep) : null;
      if (d) options.push({ label: buildingSaid(b), ...d });
    }
    return options.length ? { kind: 'pick', text: `דירה ${q.unit} יש בכמה בניינים. באיזה בניין?`, options, sure } : { kind: 'later', text: DRAFT_TEXT.noUnit, sure };
  }
  if (q && q.about === 'building') {
    const names = buildings.slice(0, MAX_NAMES).map((b) => b.name).join(', ') + (buildings.length > MAX_NAMES ? ' ועוד' : '');
    return { kind: 'say', text: `לא מצאתי בניין ${q.said} בפרויקט.` + (names ? ` הבניינים כאן: ${names}.` : ''), sure };
  }
  if (q && q.about === 'unit' && q.many) return { kind: 'say', text: DRAFT_TEXT.twoUnits, sure };
  if (q && q.about === 'unit') return { kind: 'say', text: r.building ? `לא מצאתי דירה ${q.said} ב${buildingSaid(r.building)}.` : `לא מצאתי דירה ${q.said} בפרויקט.`, sure };
  const made = r.building && r.unit ? fromReading(r, r.building, r.unit, structure, projectId, keep) : null;
  if (made) return made;
  return a.guess ? { kind: 'later', text: DRAFT_TEXT.noUnit, guess: a.guess, sure } : { kind: 'later', text: DRAFT_TEXT.noUnit, sure };
}

// What a row of her draft `d` can be changed to — the lists the person chooses from. Every one of them is a closed list of the app or of his own project.
export function choicesOf(d, structure) {
  const f = (d && d.fields) || {}, companies = companiesOf(structure);
  const fit = f.category ? companies.filter((c) => sameTrade(c, f.category)) : [];
  return {
    building: buildingsOf(structure).map((b) => ({ id: b.id, label: buildingSaid(b) })),
    category: CATEGORIES.map((key) => ({ id: key, label: tCategory(key) })),
    priority: Object.keys(PRIORITY_SAID).map((key) => ({ id: key, label: PRIORITY_SAID[key] })),
    company: (fit.length ? fit : companies).map((c) => ({ id: c.id, label: tidy(c.label || c.name) })).concat([{ id: null, label: DRAFT_TEXT.none }]),   // of that trade, when the project has such
  };
}

// The person fixed one row of her draft `d`: the same draft with that one thing changed.   -> the new draft | { error: text } | null (not a draft, or not a change she knows)
//   change = { category: key } | { priority: key } | { title: text } | { companyId: id | null } | { buildingId, unitNo }
// Nothing else moves — but a company is always one of the trade that is chosen: a company of another trade is taken off when the trade is changed, the only
// company of the new trade is put in (as her rules do for a sentence), and a company that is chosen where no trade was said brings its trade with it.
export function amend(d, change, structure, projectId) {
  if (!d || d.kind !== 'draft' || !d.fields || !change || typeof change !== 'object') return null;
  const f = { ...d.fields }, companies = companiesOf(structure);
  if ('category' in change) {
    if (!isCategory(change.category)) return null;
    f.category = change.category;
    const now = f.companyId ? companies.find((c) => c.id === f.companyId) : null;
    if (now && !sameTrade(now, f.category)) f.companyId = null;
    const fit = companies.filter((c) => sameTrade(c, f.category));
    if (!f.companyId && fit.length === 1) f.companyId = fit[0].id;
  } else if ('priority' in change) {
    if (!PRIORITY_SAID[change.priority]) return null;
    f.priority = change.priority;
  } else if ('title' in change) {
    if (typeof change.title !== 'string') return null;
    f.title = tidy(change.title).slice(0, MAX_TITLE);
  } else if ('companyId' in change) {
    const next = change.companyId == null ? null : companies.find((c) => c.id === change.companyId);
    if (next === undefined) return null;
    f.companyId = next ? next.id : null;
    if (next && isCategory(next.trade) && !sameTrade(next, f.category)) f.category = next.trade;
  } else if ('buildingId' in change) {
    const b = buildingsOf(structure).find((x) => x.id === change.buildingId), no = tidy(change.unitNo);
    if (!b) return null;
    const u = unitsOf(b).find((x) => String(x.unit_no) === no);
    if (!u) return { error: no ? `לא מצאתי דירה ${no.slice(0, 12)} ב${buildingSaid(b)}.` : 'כתוב את מספר הדירה.' };
    f.buildingId = b.id; f.unitId = u.id;
  } else return null;
  return build(f, structure, projectId, { said: d.said, sure: d.sure, used: d.used });
}
