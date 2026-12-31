// Execution control ("בקרת ביצוע") — the stage that was said, of the apartment or of the floor.
// Zahi, 31.12, a request from the field: "הם רוצים עבודה חלקה עם ויולה כמו שעשינו עכשיו עבור הליקויים אבל עבור בקרת הביצוע … צריך להגיד לה תעבירי
// אותי למטבחים בבקרת ביצוע של בניין 11 דירה 44 / אבל היא לא יודעת לעשות את זה / כי היא מכירה שזה לפי קומות / יש לקחת בחשבון שכל פרויקט יוכל לשחק עם
// בקרת הביצוע להוסיף ולגרוע / לכן חשוב שויולה תבין את ההקשר ומתי הם מבקשים לעדכן משהו קומתי ומתי משהו דירתי".
// Until now she knew one rule — "בקרת הביצוע היא לפי קומה, לא לפי דירה" — and it is not true: every project has its own list of stages, and each stage is
// checked either once for a floor or in every apartment by itself (qc_router.py: a stage of the project's template carries scope "floor" | "unit").
// So she does not guess: she reads the project's own stages (services/assistantQcService.js) and finds among them the one that was said.
//   qcRequest(text, structure, learned) -> what the sentence asks of execution control: the place that was said and the words that may name a stage — or null
//   qcAnswer(request, stages, P)    -> her answer: the screen of that stage (of the apartment, or of the floor), or a question with buttons
// The names of the stages never leave the device: they are matched here, as the names of the contractors are. Nothing is written and nothing is marked:
// she brings the person to the right screen, and the marking stays his. Pure functions — no React, no network, no storage.
import { parseCommand, wordKind, lex } from './assistantParser';

const NAMES = ['בקרת ביצוע', 'בקרת איכות'].map((n) => lex.words(n));   // as it is said in full ("בקרת הביצוע" too: a word is read without its ה); the single word "בקרה" counts only when the parser itself took it for the page
const FLOOR = lex.S('קומה', 'קומת'), UNIT = lex.S('דירה', 'דירת'), DEFECT = lex.S('ליקוי', 'ליקויים');
const FILL = lex.S('שלב', 'השלב', 'שלבי', 'סעיף', 'של', 'את', 'אל', 'על', 'עבור', 'גם', 'רק', 'זה', 'זו');   // words that carry nothing next to the name of a stage
const PREFIXES = ['וב', 'ול', 'ומ', 'וש', 'וה', 'של', 'שב', 'מה', 'לה', 'בה', 'כש', 'ו', 'ה', 'ב', 'ל', 'מ', 'ש', 'כ'];   // as the parser reads a word
export const MAX_OPTIONS = 12;

// a word without its ending: "מטבחים" and "מטבח", "הצפות" and "הצפה" are one word (the letters are folded: a final letter is written as a regular one)
export const stem = (w) => {
  let s = String(w || '');
  for (const end of ['יות', 'ימ', 'ות']) if (s.endsWith(end) && s.length - end.length >= 3) { s = s.slice(0, -end.length); break; }
  return s.length >= 4 && /[התי]$/.test(s) ? s.slice(0, -1) : s;
};
const forms = (w) => [w].concat(PREFIXES.filter((p) => w.startsWith(p) && w.length - p.length >= 2).map((p) => w.slice(p.length)));
const titleWords = (title) => lex.words(title).filter((w) => w !== ',');
// a building whose name is only a number or a letter ("11", "A") is said with the word: "בניין 11"
const named = (b) => { const name = String(b.name == null ? '' : b.name).trim(); return name.length <= 3 ? `בניין ${name}` : name; };
const floorOf = (b, u) => (b.floors || []).find((f) => (f.units || []).some((x) => x.id === u.id)) || null;
const numberOf = (f) => (f.floor_number != null && f.floor_number !== '' && Number.isFinite(Number(f.floor_number)) ? String(Number(f.floor_number)) : (String(f.name || '').match(/\d+/) || [null])[0]);

// the stages of a project as the server gives them (GET /qc/projects/{id}/execution-summary) -> [{ id, title, scope }] in their order, or null
export function tidyStages(data) {
  const list = data && typeof data === 'object' && Array.isArray(data.stages) ? data.stages : null;
  if (!list) return null;
  const out = [];
  for (const s of list) {
    if (!s || typeof s.stage_id !== 'string' || !s.stage_id || typeof s.title !== 'string' || !s.title.trim() || out.some((x) => x.id === s.stage_id)) continue;
    out.push({ id: s.stage_id, title: s.title.trim(), scope: s.scope === 'unit' ? 'unit' : 'floor', order: Number.isFinite(Number(s.order)) ? Number(s.order) : out.length });
  }
  return out.sort((a, b) => a.order - b.order).map(({ id, title, scope }) => ({ id, title, scope }));
}

// What does the sentence ask of execution control? null: it is not said of execution control, or it says nothing more than the page itself
// ("בקרת ביצוע", "בקרת ביצוע של בניין 2") — then she answers as she always did.
//   -> { said, words: the words that may name a stage (folded), asked: the same words as they were typed, building, floor, unit,
//        among: the buildings that have an apartment of that number, when no building was said }
export function qcRequest(text, structure, learned) {
  if (!structure || !Array.isArray(structure.buildings)) return null;   // the places of the project are not known: she answers as she always did
  const project = { buildings: structure.buildings, companies: Array.isArray(structure.companies) ? structure.companies : [], contractors: [], learned: learned || [], habits: {} };
  const r = parseCommand(text, project), t = lex.words(text), tk = r.tokens;
  if (!t.length || tk.length !== t.length) return null;
  const page = new Array(t.length).fill(false);
  let said = r.intent === 'page' && r.page === 'qc';
  for (let i = 0; i < t.length; i++) for (const name of NAMES) { const n = lex.seqAt(t, i, name); if (n) { said = true; for (let k = i; k < i + n; k++) page[k] = true; } }
  if (!said || t.some((w) => lex.isAny(w, DEFECT))) return null;   // a sentence that says "ליקוי" is about a defect, wherever it happened
  // the place: the words the parser took for a place, read again as a place and as nothing else — so a word it does not know cannot hide the place
  const placed = tk.map((x, i) => (x.k === 'place' ? i : -1)).filter((i) => i >= 0);
  const p = placed.length ? parseCommand(['בקרת ביצוע'].concat(placed.map((i) => tk[i].w)).join(' '), project) : null;
  const q = p ? p.questions[0] : null;
  const buildings = project.buildings;
  let building = p ? p.building : null, unit = p ? p.unit : null, among = null;
  if (q && q.about === 'building' && q.unit != null && !building) {   // "דירה 44" with no building: the buildings that have such an apartment
    among = buildings.map((b) => ({ building: b, unit: (b.floors || []).flatMap((f) => f.units || []).find((x) => String(x.unit_no) === String(q.unit)) })).filter((x) => x.unit);
    if (!among.length) return null;
    if (among.length === 1) { building = among[0].building; unit = among[0].unit; among = null; }
  } else if (q) return null;   // a building or an apartment that is not in the project: she says so, as for every page
  if (!building && !among && buildings.length === 1) building = buildings[0];   // a project of one building: it need not be said
  // the floor that was said ("קומה 6", "קומה שש"), among the floors of the building; an apartment that was said is on its own floor
  let floor = null;
  const at = placed.find((i) => lex.isAny(t[i], FLOOR));
  if (at != null && building) floor = (building.floors || []).find((f) => { const n = numberOf(f); return n != null && lex.seqAt(t, at + 1, [n]) > 0; }) || null;
  if (unit && building) floor = floorOf(building, unit) || floor;
  const words = [], asked = [];
  tk.forEach((x, i) => {
    if (page[i] || x.k === 'place' || x.k === 'cmd' || x.k === 'page' || x.k === 'sep' || wordKind(x.w) === 'fill' || lex.isAny(t[i], FILL) || lex.isAny(t[i], UNIT) || lex.isAny(t[i], FLOOR)) return;
    words.push(t[i]); asked.push(lex.tidy(x.w));
  });
  if (!words.length && !unit && !floor && !among) return null;   // the page itself, or the page of a building: as before
  return { said: String(text), words, asked: asked.join(' '), building: building || null, floor, unit: unit || null, among };
}

// The stages that the words name, the best first: every stage that holds the most of the words; a stage whose whole name was said comes before the others.
export function stagesFor(words, stages) {
  if (!words || !words.length || !stages || !stages.length) return [];
  const mine = words.map((w) => new Set(forms(w).map(stem)));
  const scored = stages.map((s) => {
    const title = titleWords(s.title), stems = new Set(title.map(stem));
    const hit = mine.filter((set) => [...set].some((x) => stems.has(x))).length;
    const whole = title.length > 0 && title.every((w) => mine.some((set) => set.has(stem(w))));
    return { s, hit, whole, rest: title.length - hit };
  }).filter((x) => x.hit > 0);
  if (!scored.length) return [];
  const best = Math.max(...scored.map((x) => x.hit));
  const top = scored.filter((x) => x.hit === best);
  const whole = top.filter((x) => x.whole);
  return (whole.length ? whole : top).sort((a, b) => a.rest - b.rest).map((x) => x.s);
}

const P = (projectId) => `/projects/${projectId}`;
export const TEXT = {
  byFloor: 'השלב הזה נבדק פעם אחת לכל הקומה, לא לכל דירה',
  byUnit: 'השלב הזה נבדק בכל דירה בנפרד: בחר דירה',
  onlyOne: 'זה השלב היחיד בפרויקט שנבדק לפי דירה',
  allByFloor: 'בפרויקט הזה כל שלבי בקרת הביצוע הם לפי קומה',
  noStages: 'לא הצלחתי לקרוא את שלבי בקרת הביצוע של הפרויקט, אז פתחתי את הקומה',
  notRead: 'לא הצלחתי לקרוא את שלבי בקרת הביצוע של הפרויקט. נסה שוב בעוד רגע.',
  which: 'איזה שלב, ובאיזו קומה או דירה?',
  noUnit: 'לא מצאתי את הדירה הזאת בפרויקט.',
  floorToo: 'בדף הקומה נמצאים גם השלבים של הדירות',
};
// where one stage leads, for a place: the screen of the stage itself — of the apartment, or of the floor. When the place does not say enough, she asks.
function place(stage, at, projectId) {
  const { building: b, floor: f, unit: u } = at, name = `"${stage.title}"`;
  if (!b) return { kind: 'say', text: `${name}: באיזה בניין? אמור את הבניין יחד עם ${stage.scope === 'unit' ? 'הדירה' : 'הקומה'}.` };
  if (stage.scope === 'unit') {
    if (u) return { kind: 'go', url: `${P(projectId)}/qc/open?stage=${encodeURIComponent(stage.id)}&unit=${encodeURIComponent(u.id)}`, where: `${name} בבקרת הביצוע של דירה ${u.unit_no}, ${named(b)}` };
    if (f) return { kind: 'go', url: `${P(projectId)}/buildings/${b.id}/floors/${f.id}/qc/units?stage_id=${encodeURIComponent(stage.id)}`, where: `${name} בבקרת הביצוע של ${f.name}, ${named(b)}`, note: TEXT.byUnit };
    return { kind: 'say', text: `${name} נבדק בכל דירה בנפרד. באיזו דירה ב${named(b)}?` };
  }
  if (f) return { kind: 'go', url: `${P(projectId)}/qc/open?stage=${encodeURIComponent(stage.id)}&floor=${encodeURIComponent(f.id)}`, where: `${name} בבקרת הביצוע של ${f.name}, ${named(b)}`, ...(u ? { note: TEXT.byFloor } : {}) };
  return { kind: 'say', text: `${name} נבדק פעם אחת לכל קומה. באיזו קומה ב${named(b)}?` };
}
const floorPage = (at, projectId, note) => ({ kind: 'go', url: `${P(projectId)}/floors/${at.floor.id}`, where: `בקרת הביצוע של ${at.floor.name}, ${named(at.building)}`, ...(note ? { note } : {}) });
const option = (label, a) => ({ label, url: a.url, where: a.where, ...(a.note ? { note: a.note } : {}) });
const options = (list, at, projectId) => list.map((s) => ({ s, a: place(s, at, projectId) })).filter((x) => x.a.kind === 'go').slice(0, MAX_OPTIONS).map((x) => option(x.s.title, x.a));

// Her answer to a request of execution control, with the stages of the project (`stages`: tidyStages; null when they could not be read).
//   -> { kind: 'go', url, where, note? } | { kind: 'pick', text, options } | { kind: 'say', text }      (unknown: true — a stage was said, and the project has none by that name)
export function qcAnswer(request, stages, projectId) {
  const rq = request || {}, at = { building: rq.building || null, floor: rq.floor || null, unit: rq.unit || null }, words = rq.words || [];
  const found = stages ? stagesFor(words, stages) : [];
  const onFloor = at.floor && at.building;
  if (rq.among) {   // "דירה 44" is in several buildings: she asks in which — and each button already leads to the stage that was said
    const list = rq.among.slice(0, MAX_OPTIONS).map((x) => {
      const here = { building: x.building, unit: x.unit, floor: floorOf(x.building, x.unit) };
      const a = found.length === 1 ? place(found[0], here, projectId) : here.floor ? floorPage(here, projectId, TEXT.floorToo) : null;
      return a && a.kind === 'go' ? option(named(x.building), a) : null;
    }).filter(Boolean);
    return list.length ? { kind: 'pick', text: `דירה ${rq.among[0].unit.unit_no} יש בכמה בניינים. באיזה בניין?`, options: list } : { kind: 'say', text: TEXT.noUnit };
  }
  if (!stages) return onFloor ? floorPage(at, projectId, TEXT.noStages) : { kind: 'say', text: TEXT.notRead };
  if (found.length === 1) return place(found[0], at, projectId);
  if (!words.length) {   // only the place was said
    if (!at.unit) return onFloor ? floorPage(at, projectId) : { kind: 'say', text: TEXT.which };
    const mine = stages.filter((s) => s.scope === 'unit');
    if (!mine.length) return onFloor ? floorPage(at, projectId, TEXT.allByFloor) : { kind: 'say', text: TEXT.which };
    if (mine.length === 1) return { ...place(mine[0], at, projectId), note: TEXT.onlyOne };
    return { kind: 'pick', text: `איזה שלב בבקרת הביצוע של דירה ${at.unit.unit_no}?`, options: options(mine, at, projectId).concat(onFloor ? [option(`כל ${at.floor.name}`, floorPage(at, projectId))] : []) };
  }
  if (found.length > 1) {   // the words fit several stages: she asks which of them
    const list = options(found, at, projectId);
    return list.length ? { kind: 'pick', text: `יש כמה שלבים שמתאימים ל"${rq.asked}". איזה מהם?`, options: list } : place(found[0], at, projectId);
  }
  // no stage of the project is named so: she says so, and offers the stages that can be opened for the place that was said — of the apartment first
  const sorted = at.unit ? stages.filter((s) => s.scope === 'unit').concat(stages.filter((s) => s.scope !== 'unit')) : stages;
  const list = options(sorted, at, projectId);
  const none = `לא מצאתי בבקרת הביצוע של הפרויקט שלב בשם "${rq.asked}".`;
  return list.length ? { kind: 'pick', text: `${none} איזה שלב?`, options: list, unknown: true } : { kind: 'say', text: `${none} השלבים בפרויקט: ${stages.slice(0, MAX_OPTIONS).map((s) => s.title).join(', ')}${stages.length > MAX_OPTIONS ? ' ועוד' : ''}.`, unknown: true };
}
