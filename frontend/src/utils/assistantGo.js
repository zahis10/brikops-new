// What Viola does with a sentence in this step of hers: she takes the manager to a page of the project. Pure functions, no React, no network.
// The understanding itself is assistantParser.js; here its result is turned into one of five answers:
//   { kind: 'go', url, where, note? }         go there now (nothing is created, so nothing has to be approved first)
//   { kind: 'pick', text, options: [{ label, url, where, note? }] }   one question with buttons: an apartment number that several buildings have
//   { kind: 'say', text }                      she cannot go, and says why (no such building / apartment, two apartments, the buildings were not loaded)
//   { kind: 'later', text }                    she understood a NEW DEFECT — that is her next step, not this one
//   { kind: 'unknown', text }                  she did not understand
import { parseCommand, pageAddress } from './assistantParser';

export const TEXT = {
  later: 'לפתוח ליקוי בשבילך אלמד בקרוב. בינתיים אני יודעת להעביר אותך לכל דף בפרויקט.',
  unknown: 'לא הבנתי לאיזה דף. כתוב את שם הדף, ואם צריך גם בניין ודירה.',
  notLoaded: 'לא הצלחתי לטעון את הבניינים של הפרויקט. בדוק את החיבור ונסה שוב.',
  twoUnits: 'אפשר לעבור לדירה אחת בכל פעם. כתוב שוב עם דירה אחת.',
};
const MAX_NAMES = 6;

export function answer(text, structure, projectId) {
  const ready = !!(structure && Array.isArray(structure.buildings));
  const buildings = ready ? structure.buildings : [];
  const r = parseCommand(text, { buildings, companies: [], contractors: [], learned: [], habits: {} });
  if (r.intent === 'new') return { kind: 'later', text: TEXT.later };
  if (r.intent == null) return { kind: 'unknown', text: TEXT.unknown };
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
  return a ? { kind: 'go', ...a } : { kind: 'unknown', text: TEXT.unknown };
}

// Three things one can say to her, with a real building and apartment of this project when they are known
export function examples(structure) {
  const first = 'קחי אותי לדף הבטיחות';
  const b = ((structure && structure.buildings) || []).find((x) => (x.floors || []).some((f) => (f.units || []).length));
  if (!b) return [first, 'דף התוכניות', 'בקרת ביצוע'];
  const u = b.floors.find((f) => (f.units || []).length).units[0];
  const name = String(b.name || '').trim();
  const said = !/\s/.test(name) && (/^\d+[א-ת]?$/.test(name) || name.length < 3) ? `בניין ${name}` : name;   // a building called just "2" or "B" is said "בניין 2", "בניין B"
  return [first, `הליקויים של ${said} דירה ${u.unit_no}`, `בקרת ביצוע של ${said}`];
}
