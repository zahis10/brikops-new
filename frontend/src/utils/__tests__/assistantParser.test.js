// Tests of the assistant's command parser (utils/assistantParser.js). Run in the plain Node environment:
//   cd frontend && CI=true npx craco test --watchAll=false --env=node src/utils/__tests__/assistantParser.test.js
// The sentences are kept exactly as they were written while the parser was developed — most of them BEFORE the code that understands them,
// or after a version was frozen ("held-out") — so they measure the parser instead of describing it. Do not "fix" a sentence to make it pass.
import { parseCommand, pageAddress, makeLesson, addLesson, removeLesson, lessonFromAnswer, countChoice, needsHelp } from '../assistantParser';
import { CATEGORY_TO_BUCKET } from '../categoryBuckets';

// The demo sites of the tests. // hierarchy = buildings -> floors -> units ; companies = project companies (name, trade, contact) ; contractors = project members with role contractor.
const mkBuilding = (id, name, floors, perFloor, startUnit = 1) => {
  let n = startUnit; const fl = [];
  for (let f = 1; f <= floors; f++) { const units = []; for (let i = 0; i < perFloor; i++, n++) units.push({ id: `${id}-u${n}`, unit_no: String(n) }); fl.push({ id: `${id}-f${f}`, name: `קומה ${f}`, units }); }
  return { id, name, floors: fl };
};
const P1 = { // numbered buildings, the same apartment numbers repeat in every building
  id: 'p1', name: 'מגדלי הניסיון',
  buildings: [mkBuilding('b1', 'בניין 1', 4, 4), mkBuilding('b2', 'בניין 2', 4, 4), mkBuilding('b3', 'בניין 3', 4, 4)],
  companies: [
    { id: 'c-el', name: 'ד.נ. חשמל', trade: 'electrical', contact_name: 'דוד נחום' },
    { id: 'c-pl', name: 'כהן אינסטלציה', trade: 'plumbing', contact_name: 'משה כהן' },
    { id: 'c-fl', name: 'א.ב. ריצוף', trade: 'flooring', contact_name: 'אבי בוזגלו' },
    { id: 'c-al', name: 'אלומיניום הצפון', trade: 'aluminum', contact_name: 'אהרון לוי' },
    { id: 'c-pa', name: 'צבעי השרון', trade: 'painting', contact_name: 'טארק חורי' },
    { id: 'c-dr', name: 'רב בריח', trade: 'doors', contact_name: 'דניס' },
    { id: 'c-hv', name: 'קור-אל מיזוג', trade: 'hvac', contact_name: 'יוסי אלון' },
    { id: 'c-kt', name: 'מטבחי זיו', trade: 'carpentry_kitchen', contact_name: 'זיו שמש' },
  ],
};
const P2 = { // like a big site: buildings 20-27, apartments 1-48 in each; TWO electrical companies
  id: 'p2', name: 'מגרש לדוגמה',
  buildings: [20, 21, 22, 23, 24, 25, 26, 27].map(n => mkBuilding(`b${n}`, `בניין ${n}`, 12, 4)),
  companies: [
    { id: 'c-el1', name: 'אור חשמל', trade: 'electrical', contact_name: 'אור דהן' },
    { id: 'c-el2', name: 'ברק אלקטריק', trade: 'electrical', contact_name: 'ברק מזרחי' },
    { id: 'c-pl', name: 'כהן אינסטלציה', trade: 'plumbing', contact_name: 'משה כהן' },
    { id: 'c-fl', name: 'א.ב. ריצוף', trade: 'flooring', contact_name: 'אבי בוזגלו' },
    { id: 'c-al', name: 'אלומיניום הצפון', trade: 'aluminum', contact_name: 'אהרון לוי' },
    { id: 'c-dr', name: 'רב בריח', trade: 'doors', contact_name: 'דניס' },
    { id: 'c-pa', name: 'צבעי השרון', trade: 'painting', contact_name: 'טארק חורי' },
  ],
};
const P3 = { // buildings with names, not numbers; apartment numbers are unique in the whole project
  id: 'p3', name: 'שכונת הדגמה',
  buildings: [mkBuilding('bA', 'בניין A', 4, 4, 1), mkBuilding('bB', 'בניין B', 4, 4, 17), mkBuilding('bN', 'מגדל צפוני', 6, 4, 33)],
  companies: [
    { id: 'c-el', name: 'ד.נ. חשמל', trade: 'electrical', contact_name: 'דוד נחום' },
    { id: 'c-pl', name: 'כהן אינסטלציה', trade: 'plumbing', contact_name: 'משה כהן' },
    { id: 'c-fl', name: 'א.ב. ריצוף', trade: 'flooring', contact_name: 'אבי בוזגלו' },
  ],
};
const P4 = { // buildings named with Hebrew letters; companies whose names begin with a trade word
  id: 'p4', name: 'פרויקט האותיות',
  buildings: [mkBuilding('h1', 'בניין א', 5, 4), mkBuilding('h2', 'בניין ב', 5, 4), mkBuilding('h3', 'בניין ג', 5, 4)],
  companies: [
    { id: 'c-el', name: 'חשמל גל', trade: 'electrical', contact_name: 'גל אוחנה' },
    { id: 'c-pl', name: 'ש.מ. אינסטלציה', trade: 'plumbing', contact_name: 'שמעון מלכה' },
    { id: 'c-fl', name: 'אחים חסון ריצוף', trade: 'flooring', contact_name: 'יוסי חסון' },
    { id: 'c-al', name: 'אלום טק', trade: 'aluminum', contact_name: 'רון טק' },
    { id: 'c-pa', name: 'שיפוצי הדרום', trade: 'painting', contact_name: 'סמיר עיסא' },
  ],
};
const P5 = { ...P1, id: 'p5', name: 'פרויקט עם שישה בניינים', buildings: [1, 2, 3, 4, 5, 6].map(n => mkBuilding(`b${n}`, `בניין ${n}`, 4, 4)) };   // for Zahi's own sentences that name building 5
const P6 = { ...P5, id: 'p6', companies: P5.companies.concat([{ id: 'c-fn', name: 'גמרי המרכז', trade: 'finishes', contact_name: 'לי וואנג' }]) };                        // a project with one finishes company
const P7 = { ...P6, id: 'p7', nicknames: { 'סיני': 'c-fn' } };   // the same project after it was taught once that "סיני" is that company
const P8 = { ...P5, id: 'p8', companies: P5.companies.concat([{ id: 'c-fn', name: 'גמרי המרכז', trade: 'finishes', contact_name: 'לי וואנג' }, { id: 'c-fl2', name: 'ריצוף המזרח', trade: 'flooring', contact_name: 'צ׳ן לי' }]), nicknames: { 'סיני': ['c-fn', 'c-fl2'] } };   // "סיני" = two different crews (Zahi: "צוותים שונים")
// P7 / P8 again in the shape of the notebook (version 8): what the assistant was taught is a list of lessons
P7.learned = [{ phrase: 'סיני', kind: 'company', id: 'c-fn' }];
P8.learned = [{ phrase: 'סיני', kind: 'company', id: 'c-fn' }, { phrase: 'סיני', kind: 'company', id: 'c-fl2' }];
// P9: the site of the learning stream (learn-set.js): six buildings; two electrical companies, two flooring companies, one finishes company. Nothing was taught yet.
const P9 = { ...P5, id: 'p9', companies: P5.companies.concat([
  { id: 'c-fn', name: 'גמרי המרכז', trade: 'finishes', contact_name: 'לי וואנג' }, { id: 'c-fl2', name: 'ריצוף המזרח', trade: 'flooring', contact_name: 'צ׳ן לי' }, { id: 'c-el2', name: 'ברק אלקטריק', trade: 'electrical', contact_name: 'ברק מזרחי' }]) };
for (const p of [P1, P2, P3, P4, P5, P6, P7, P8, P9]) p.contractors = p.companies.map(c => ({ user_id: 'u-' + c.id, name: c.contact_name, company_id: c.id }));
const SITES = { P1, P2, P3, P4, P5, P6, P7, P8, P9 };
const U = (b, n) => `${b}-u${n}`;
// what a test looks at, and the same shape for what it expects (everything that is not named is expected to be empty)
const shape = (r) => { const q = r.questions[0]; return { i: r.intent || null, b: r.building ? r.building.id : null, u: r.unit ? r.unit.id : null, cat: r.category || null, pri: r.priority || null, co: r.company ? r.company.id : null, t: r.title || '', q: q ? q.about : null, safety: !!r.is_safety, pg: r.page || null, sg: q && q.suggest ? q.suggest : null }; };
const want = (e) => ({ i: null, b: null, u: null, cat: null, pri: null, co: null, t: '', q: null, safety: false, pg: null, sg: null, ...e });

// ---------------------------------------------------------------- the sentence sets: [site, sentence, what a person understands]
const DEV = (() => {
  // The DEV set: written BEFORE the parser, as a manager would type or dictate. Each row: [project, sentence, expected].
  // expected: i = intent ('new' | 'unit' | 'building' | null), b = building id, u = unit number, cat = category, pri = priority,
  //           co = company id (null = must stay empty), t = the defect text, q = a question the assistant must ask ('building' | 'unit' | 'company'),
  //           safety = true when the sentence says it is a safety defect. A field that is absent is "must be empty".
  return [
  // ---- level 1: only where
  ['P1', 'תפתח לי ליקוי עבור בניין 2 דירה 1', { i: 'new', b: 'b2', u: U('b2', 1) }],
  ['P1', 'פתח ליקוי בניין 2 דירה 1', { i: 'new', b: 'b2', u: U('b2', 1) }],
  ['P1', 'ליקוי חדש בבניין 3 דירה 12', { i: 'new', b: 'b3', u: U('b3', 12) }],
  ['P1', 'תפתח ליקוי בדירה 7 בבניין 1', { i: 'new', b: 'b1', u: U('b1', 7) }],
  ['P1', 'פתח ליקוי בניין שתיים דירה אחת', { i: 'new', b: 'b2', u: U('b2', 1) }],
  ['P1', 'לפתוח ליקוי בבניין 1 קומה 2 דירה 5', { i: 'new', b: 'b1', u: U('b1', 5) }],
  ['P1', 'ליקוי בניין 2 דירה 16', { i: 'new', b: 'b2', u: U('b2', 16) }],
  ['P1', 'תוסיף ליקוי לדירה 3 בניין 2', { i: 'new', b: 'b2', u: U('b2', 3) }],
  // ---- level 2: where + trade + priority + what
  ['P1', 'פתח ליקוי עבור בניין 2 דירה 1 קבלן חשמל סיווג גבוה כבל חשמל קרוע', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', pri: 'high', co: 'c-el', t: 'כבל חשמל קרוע' }],
  ['P1', 'פתח ליקוי עבור בניין 2 דירה 1, קבלן חשמל, סיווג גבוה, כבל חשמל קרוע', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', pri: 'high', co: 'c-el', t: 'כבל חשמל קרוע' }],
  ['P1', 'תפתח ליקוי בבניין 1 דירה 4 אינסטלציה דחוף נזילה מתחת לכיור במטבח', { i: 'new', b: 'b1', u: U('b1', 4), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'נזילה מתחת לכיור במטבח' }],
  ['P1', 'ליקוי חדש בניין 3 דירה 9 ריצוף עדיפות נמוכה אריח סדוק בסלון', { i: 'new', b: 'b3', u: U('b3', 9), cat: 'flooring', pri: 'low', co: 'c-fl', t: 'אריח סדוק בסלון' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 6 אלומיניום חסר תריס גלילה בויטרינה', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'aluminum', co: 'c-al', t: 'חסר תריס גלילה בויטרינה' }],
  ['P1', 'בניין 1 דירה 2 ליקוי חשמל שקע לא עובד בחדר שינה', { i: 'new', b: 'b1', u: U('b1', 2), cat: 'electrical', co: 'c-el', t: 'שקע לא עובד בחדר שינה' }],
  ['P1', 'תפתח ליקוי לאינסטלטור בבניין 2 דירה 10 ברז גן דולף', { i: 'new', b: 'b2', u: U('b2', 10), cat: 'plumbing', co: 'c-pl', t: 'ברז גן דולף' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 1 צבע תיקוני צבע בכל הדירה עדיפות בינונית', { i: 'new', b: 'b3', u: U('b3', 1), cat: 'painting', pri: 'medium', co: 'c-pa', t: 'תיקוני צבע בכל הדירה' }],
  ['P1', 'ליקוי קריטי בבניין 1 דירה 8 חשמל לוח חשמל חשוף', { i: 'new', b: 'b1', u: U('b1', 8), cat: 'electrical', pri: 'critical', co: 'c-el', t: 'לוח חשמל חשוף' }],
  ['P1', 'פתח ליקוי בבניין 2 דירה 3 קטגוריה דלתות דלת כניסה לא נסגרת', { i: 'new', b: 'b2', u: U('b2', 3), cat: 'doors', co: 'c-dr', t: 'דלת כניסה לא נסגרת' }],
  ['P1', 'פתח ליקוי בניין שלוש דירה חמש קבלן ריצוף סיווג גבוה רובה חסרה באמבטיה', { i: 'new', b: 'b3', u: U('b3', 5), cat: 'flooring', pri: 'high', co: 'c-fl', t: 'רובה חסרה באמבטיה' }],
  ['P1', 'תפתח ליקוי בדירה 11 בבניין 2, מיזוג, המזגן בסלון מטפטף', { i: 'new', b: 'b2', u: U('b2', 11), cat: 'hvac', co: 'c-hv', t: 'המזגן בסלון מטפטף' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 14 קבלן מטבחים חסרות ידיות בארונות', { i: 'new', b: 'b1', u: U('b1', 14), cat: 'carpentry_kitchen', co: 'c-kt', t: 'חסרות ידיות בארונות' }],
  ['P1', 'פתח ליקוי בניין 1 קומה 3 דירה 10 צביעה סיווג נמוך כתם בתקרת הסלון', { i: 'new', b: 'b1', u: U('b1', 10), cat: 'painting', pri: 'low', co: 'c-pa', t: 'כתם בתקרת הסלון' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 15 גבוה אלומיניום חלון לא נסגר', { i: 'new', b: 'b3', u: U('b3', 15), cat: 'aluminum', pri: 'high', co: 'c-al', t: 'חלון לא נסגר' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 1 אינסטלציה סיווג גבוהה נזילה בתקרה', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'נזילה בתקרה' }],
  ['P1', 'פתח ליקוי בניין 2 דירה מספר 1 קבלן חשמל סיווג גבוה כבל חשמל קרוע', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', pri: 'high', co: 'c-el', t: 'כבל חשמל קרוע' }],
  ['P1', 'תפתח בבקשה ליקוי חדש בבניין 1 בדירה 6 של קבלן האינסטלציה בעדיפות גבוהה סתימה בכיור המטבח', { i: 'new', b: 'b1', u: U('b1', 6), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'סתימה בכיור המטבח' }],
  ['P1', 'פתח ליקוי בטיחות בבניין 2 דירה 2 חשמל חוטים חשופים במרפסת', { i: 'new', b: 'b2', u: U('b2', 2), cat: 'electrical', co: 'c-el', t: 'חוטים חשופים במרפסת', safety: true }],
  ['P1', 'פתח ליקוי בנין 2 דירה 1 חשמל כבל קרוע', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', co: 'c-el', t: 'כבל קרוע' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 9 ריצוף שבור בסלון', { i: 'new', b: 'b1', u: U('b1', 9), cat: 'flooring', co: 'c-fl', t: 'ריצוף שבור בסלון' }],   // the trade word is also the first word of the text
  // ---- level 3: a company or a contractor by name
  ['P1', 'פתח ליקוי בניין 2 דירה 1 חשמל סיווג גבוה כבל חשמל קרוע לשייך לד.נ. חשמל', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', pri: 'high', co: 'c-el', t: 'כבל חשמל קרוע' }],
  ['P1', 'פתח ליקוי בבניין 1 דירה 5 חברת כהן אינסטלציה נזילה בצנרת מתחת לאמבטיה', { i: 'new', b: 'b1', u: U('b1', 5), cat: 'plumbing', co: 'c-pl', t: 'נזילה בצנרת מתחת לאמבטיה' }],
  ['P1', 'תפתח ליקוי בבניין 3 דירה 2 לקבלן אבי בוזגלו אריח שבור במרפסת', { i: 'new', b: 'b3', u: U('b3', 2), cat: 'flooring', co: 'c-fl', t: 'אריח שבור במרפסת' }],
  ['P1', 'ליקוי בניין 2 דירה 9 רב בריח דלת ממד לא ננעלת דחוף', { i: 'new', b: 'b2', u: U('b2', 9), cat: 'doors', pri: 'high', co: 'c-dr', t: 'דלת ממד לא ננעלת' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 3 עבור משה כהן ברז מטפטף בשירותי אורחים', { i: 'new', b: 'b1', u: U('b1', 3), cat: 'plumbing', co: 'c-pl', t: 'ברז מטפטף בשירותי אורחים' }],
  // ---- a big site: two electrical companies, "defect - contractor" order as in the OneNote of lot 806
  ['P2', 'פתח ליקוי בניין 23 דירה 41 קבלן חשמל שקע שרוף', { i: 'new', b: 'b23', u: U('b23', 41), cat: 'electrical', t: 'שקע שרוף', q: 'company' }],
  ['P2', 'פתח ליקוי בניין 25 דירה 1 חלון ממד רב בריח', { i: 'new', b: 'b25', u: U('b25', 1), cat: 'doors', co: 'c-dr', t: 'חלון ממד' }],
  ['P2', 'בניין 23 דירה 41 חסר ברזי מטבח אינסטלטור', { i: 'new', b: 'b23', u: U('b23', 41), cat: 'plumbing', co: 'c-pl', t: 'חסר ברזי מטבח' }],
  ['P2', 'דירה 30 בניין 25 דוד לא מחובר לצנרת דודים', { i: 'new', b: 'b25', u: U('b25', 30), t: 'דוד לא מחובר לצנרת' }],   // "דודים" is a nickname of a contractor that is not in the list
  ['P2', 'פתח ליקוי בניין 21 דירה 44 אור חשמל אין זרם בממד', { i: 'new', b: 'b21', u: U('b21', 44), cat: 'electrical', co: 'c-el1', t: 'אין זרם בממד' }],
  // ---- buildings with names
  ['P3', 'פתח ליקוי בניין A דירה 4 חשמל אין זרם בשקעי המטבח', { i: 'new', b: 'bA', u: U('bA', 4), cat: 'electrical', co: 'c-el', t: 'אין זרם בשקעי המטבח' }],
  ['P3', 'פתח ליקוי במגדל הצפוני דירה 40 ריצוף פוגות חסרות', { i: 'new', b: 'bN', u: U('bN', 40), cat: 'flooring', co: 'c-fl', t: 'פוגות חסרות' }],
  ['P3', 'פתח ליקוי דירה 20 אינסטלציה ניאגרה דולפת', { i: 'new', b: 'bB', u: U('bB', 20), cat: 'plumbing', co: 'c-pl', t: 'ניאגרה דולפת' }],   // apartment numbers are unique here, so no building is needed
  // ---- must ask instead of guessing
  ['P1', 'פתח ליקוי בניין 7 דירה 1 חשמל שקע שבור', { i: 'new', cat: 'electrical', co: 'c-el', t: 'שקע שבור', q: 'building' }],
  ['P1', 'פתח ליקוי דירה 5 חשמל שקע שבור', { i: 'new', cat: 'electrical', co: 'c-el', t: 'שקע שבור', q: 'building' }],
  ['P1', 'פתח ליקוי בבניין 2 דירה 99 אינסטלציה נזילה', { i: 'new', b: 'b2', cat: 'plumbing', co: 'c-pl', t: 'נזילה', q: 'unit' }],
  // ---- other commands
  ['P1', 'תראה לי את דירה 5 בבניין 3', { i: 'unit', b: 'b3', u: U('b3', 5) }],
  ['P1', 'לך לבניין 2', { i: 'building', b: 'b2' }],
  // ---- things it does not know yet: must say so, not guess
  ['P1', 'מה פתוח אצל האינסטלטור', { i: null }],
  ['P1', 'שלח תזכורת לקבלן הריצוף', { i: null }],
];
})();
const HELD_A = (() => {
  // HELD-OUT set A: written AFTER version 1 of the parser was frozen (parse.v1.js), in other voices: more spoken, other verbs, other orders,
  // punctuation, first names, nicknames. The parser was not touched to fit these.
  return [
  ['P1', 'תרשום ליקוי בבניין 2 דירה 4 לחשמלאי שקע בסלון לא מחובר', { i: 'new', b: 'b2', u: U('b2', 4), cat: 'electrical', co: 'c-el', t: 'שקע בסלון לא מחובר' }],
  ['P1', 'יש ליקוי בדירה 12 בניין 1 נזילה מהתקרה באמבטיה אינסטלטור דחוף', { i: 'new', b: 'b1', u: U('b1', 12), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'נזילה מהתקרה באמבטיה' }],
  ['P1', 'ליקוי חדש דירה 3 בניין 3 קבלן אלומיניום חלון חדר שינה לא נסגר עדיפות גבוהה', { i: 'new', b: 'b3', u: U('b3', 3), cat: 'aluminum', pri: 'high', co: 'c-al', t: 'חלון חדר שינה לא נסגר' }],
  ['P1', 'פתח לי ליקוי בבניין אחת דירה שש עשרה צבעי קילופים בקיר המסדרון', { i: 'new', b: 'b1', u: U('b1', 16), cat: 'painting', co: 'c-pa', t: 'קילופים בקיר המסדרון' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 8 ריצוף אריחים לא מפולסים במרפסת סיווג בינוני', { i: 'new', b: 'b2', u: U('b2', 8), cat: 'flooring', pri: 'medium', co: 'c-fl', t: 'אריחים לא מפולסים במרפסת' }],
  ['P1', 'בבניין 3 בדירה 6 צריך לפתוח ליקוי על הדלת של הממד שלא נסגרת טוב רב בריח', { i: 'new', b: 'b3', u: U('b3', 6), cat: 'doors', co: 'c-dr', t: 'הדלת של הממד שלא נסגרת טוב' }],
  ['P1', 'ליקוי דחוף בניין 1 דירה 1 הצפה בחדר רחצה הורים אינסטלציה', { i: 'new', b: 'b1', u: U('b1', 1), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'הצפה בחדר רחצה הורים' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 13 מיזוג אוויר ניקוז המזגן לא מחובר', { i: 'new', b: 'b2', u: U('b2', 13), cat: 'hvac', co: 'c-hv', t: 'ניקוז המזגן לא מחובר' }],
  ['P1', 'תפתח ליקוי בבניין 2 בדירה 2 חסר ברז במטבח תשייך לכהן אינסטלציה', { i: 'new', b: 'b2', u: U('b2', 2), cat: 'plumbing', co: 'c-pl', t: 'חסר ברז במטבח' }],
  ['P1', 'פתח ליקוי דירה 9 בניין 3 קטגוריה כללי ניקיון לא בוצע לפני מסירה', { i: 'new', b: 'b3', u: U('b3', 9), cat: 'general', t: 'ניקיון לא בוצע לפני מסירה' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 7 חשמלאי סיווג קריטי חוט חשוף בארון החשמל', { i: 'new', b: 'b1', u: U('b1', 7), cat: 'electrical', pri: 'critical', co: 'c-el', t: 'חוט חשוף בארון החשמל' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 11 נגרות דלת ארון מטבח עקומה', { i: 'new', b: 'b3', u: U('b3', 11), cat: 'carpentry', co: 'c-kt', t: 'דלת ארון מטבח עקומה' }],
  ['P1', 'פתח ליקוי בבניין 2 קומה שלישית דירה 12 טיח סדקים בקיר הסלון', { i: 'new', b: 'b2', u: U('b2', 12), cat: 'masonry', t: 'סדקים בקיר הסלון' }],
  ['P1', 'ליקוי בניין 1 דירה 15 אין מים חמים בדירה', { i: 'new', b: 'b1', u: U('b1', 15), t: 'אין מים חמים בדירה' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 5 אבי בוזגלו רובה מתפוררת במקלחת סיווג נמוך', { i: 'new', b: 'b2', u: U('b2', 5), cat: 'flooring', pri: 'low', co: 'c-fl', t: 'רובה מתפוררת במקלחת' }],
  ['P1', 'תוסיף ליקוי בדירה 10 בבניין 3 בעדיפות נמוכה לצבעי כתמים על הקיר בחדר ילדים', { i: 'new', b: 'b3', u: U('b3', 10), cat: 'painting', pri: 'low', co: 'c-pa', t: 'כתמים על הקיר בחדר ילדים' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 14 חלונות תריס חשמלי תקוע בסלון', { i: 'new', b: 'b2', u: U('b2', 14), cat: 'windows', t: 'תריס חשמלי תקוע בסלון' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 1 קבלן חשמל כבל חשמל קרוע במרפסת שירות סיווג גבוה', { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', pri: 'high', co: 'c-el', t: 'כבל חשמל קרוע במרפסת שירות' }],
  ['P1', 'אני צריך ליקוי בבניין 3 דירה 3 על נזילה בגג אינסטלטור', { i: 'new', b: 'b3', u: U('b3', 3), cat: 'plumbing', co: 'c-pl', t: 'נזילה בגג' }],
  ['P1', 'פתח ליקוי בבניין 1 דירה 12: חשמל - אין תאורה בחדר מדרגות', { i: 'new', b: 'b1', u: U('b1', 12), cat: 'electrical', co: 'c-el', t: 'אין תאורה בחדר מדרגות' }],
  ['P1', 'פתח ליקוי לבניין 2 לדירה 9 למשה כהן על סתימה בניקוז המרפסת', { i: 'new', b: 'b2', u: U('b2', 9), cat: 'plumbing', co: 'c-pl', t: 'סתימה בניקוז המרפסת' }],
  ['P2', 'פתח ליקוי בניין עשרים ושלוש דירה ארבעים ואחת אינסטלטור חסר ברז מטבח', { i: 'new', b: 'b23', u: U('b23', 41), cat: 'plumbing', co: 'c-pl', t: 'חסר ברז מטבח' }],
  ['P2', 'ליקוי בבניין 27 דירה 48 ברק אלקטריק לוח חשמל בלי כיסוי דחוף', { i: 'new', b: 'b27', u: U('b27', 48), cat: 'electrical', pri: 'high', co: 'c-el2', t: 'לוח חשמל בלי כיסוי' }],
  ['P2', 'פתח ליקוי בניין 20 דירה 2 חשמל גלאי עשן חסר', { i: 'new', b: 'b20', u: U('b20', 2), cat: 'electrical', t: 'גלאי עשן חסר', q: 'company' }],
  ['P2', 'בניין 22 דירה 17 תיקוני צבע בכל הדירה טארק', { i: 'new', b: 'b22', u: U('b22', 17), cat: 'painting', co: 'c-pa', t: 'תיקוני צבע בכל הדירה' }],   // a first name only
  ['P2', 'דירה 5 בניין 24 אלומיניום לחזור על כל התריסים', { i: 'new', b: 'b24', u: U('b24', 5), cat: 'aluminum', co: 'c-al', t: 'לחזור על כל התריסים' }],
  ['P3', 'פתח ליקוי בבניין B דירה 18 ריצוף אריח שבור בכניסה', { i: 'new', b: 'bB', u: U('bB', 18), cat: 'flooring', co: 'c-fl', t: 'אריח שבור בכניסה' }],
  ['P3', 'פתח ליקוי מגדל צפוני דירה 33 קבלן חשמל שקע חסר בממד', { i: 'new', b: 'bN', u: U('bN', 33), cat: 'electrical', co: 'c-el', t: 'שקע חסר בממד' }],
  ['P3', 'ליקוי בדירה 50 דוד נחום אין חשמל בחדר שינה הורים', { i: 'new', b: 'bN', u: U('bN', 50), cat: 'electrical', co: 'c-el', t: 'אין חשמל בחדר שינה הורים' }],
  ['P1', 'תפתח את דירה 4 בבניין 1', { i: 'unit', b: 'b1', u: U('b1', 4) }],
  ['P1', 'כנס לבניין 3', { i: 'building', b: 'b3' }],
  ['P1', 'הצג דירה 9 בניין 2', { i: 'unit', b: 'b2', u: U('b2', 9) }],
  ['P1', 'כמה ליקויים פתוחים יש בבניין 2', { i: null }],
  ['P1', 'תאשר את ליקוי 12', { i: null }],
  ['P1', 'מי הקבלן של דירה 5', { i: null }],
  ['P1', 'פתח ליקוי דירה 4 אינסטלציה נזילה', { i: 'new', cat: 'plumbing', co: 'c-pl', t: 'נזילה', q: 'building' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 20 חשמל שקע', { i: 'new', b: 'b2', cat: 'electrical', co: 'c-el', t: 'שקע', q: 'unit' }],
  ['P1', 'פתח ליקוי בניין שתיים קומה שתיים דירה שבע עדיפות גבוהה אינסטלציה ברז ראשי דולף', { i: 'new', b: 'b2', u: U('b2', 7), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'ברז ראשי דולף' }],
  ['P1', 'ליקוי בטיחותי בניין 3 דירה 2 מעקה מרפסת רופף מסגר', { i: 'new', b: 'b3', u: U('b3', 2), cat: 'metalwork', t: 'מעקה מרפסת רופף', safety: true }],
  ['P1', 'פתח ליקוי בניין 1 דירה 6 גבוה נזילה בצנרת', { i: 'new', b: 'b1', u: U('b1', 6), pri: 'high', t: 'נזילה בצנרת' }],
  ['P1', 'פתח ליקוי בבניין 2 דירה 15 הקבלן של המיזוג מזגן לא מקרר', { i: 'new', b: 'b2', u: U('b2', 15), cat: 'hvac', co: 'c-hv', t: 'מזגן לא מקרר' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 4 קרמיקה שבורה בשירותים ריצוף', { i: 'new', b: 'b3', u: U('b3', 4), cat: 'flooring', co: 'c-fl', t: 'קרמיקה שבורה בשירותים' }],
];
})();
const HELD_B = (() => {
  // HELD-OUT set B: written AFTER version 2 of the parser was frozen (parse.v2.js). New project (Hebrew-letter buildings, company names that
  // begin with a trade word), traps ("תקרה נמוכה", "אין אור", "מספר דירה" inside the text), very spoken sentences, two apartments at once.
  return [
  ['P4', 'פתח ליקוי בניין א דירה 3 חשמל שקע כפול לא עובד במטבח', { i: 'new', b: 'h1', u: U('h1', 3), cat: 'electrical', co: 'c-el', t: 'שקע כפול לא עובד במטבח' }],
  ['P4', 'ליקוי בבניין ב׳ דירה 14 אינסטלטור נזילה בדוד', { i: 'new', b: 'h2', u: U('h2', 14), cat: 'plumbing', co: 'c-pl', t: 'נזילה בדוד' }],
  ['P4', 'פתח ליקוי בניין ג דירה 7, ריצוף, אריח חלול ליד המטבח, עדיפות נמוכה', { i: 'new', b: 'h3', u: U('h3', 7), cat: 'flooring', pri: 'low', co: 'c-fl', t: 'אריח חלול ליד המטבח' }],
  ['P4', 'תפתח ליקוי בדירה 20 בבניין א לקבלן האלומיניום מסילה של ויטרינה עקומה', { i: 'new', b: 'h1', u: U('h1', 20), cat: 'aluminum', co: 'c-al', t: 'מסילה של ויטרינה עקומה' }],
  ['P4', 'פתח ליקוי בניין ב דירה 2 חשמל גל אין הארקה בשקע המרפסת', { i: 'new', b: 'h2', u: U('h2', 2), cat: 'electrical', co: 'c-el', t: 'אין הארקה בשקע המרפסת' }],
  ['P4', 'ליקוי בניין א דירה 11 שמעון מלכה סיפון דולף באמבטיה סיווג גבוה', { i: 'new', b: 'h1', u: U('h1', 11), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'סיפון דולף באמבטיה' }],
  ['P1', 'פתח ליקוי בבניין 2 דירה 7 בעדיפות קריטית לחשמלאי קצר בלוח החשמל', { i: 'new', b: 'b2', u: U('b2', 7), cat: 'electrical', pri: 'critical', co: 'c-el', t: 'קצר בלוח החשמל' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 13 תקרה נמוכה מדי במסדרון', { i: 'new', b: 'b1', u: U('b1', 13), t: 'תקרה נמוכה מדי במסדרון' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 8 לחץ מים גבוה מדי בברזים אינסטלציה', { i: 'new', b: 'b3', u: U('b3', 8), cat: 'plumbing', co: 'c-pl', t: 'לחץ מים גבוה מדי בברזים' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 4 אין אור בחדר ארונות חשמלאי', { i: 'new', b: 'b2', u: U('b2', 4), cat: 'electrical', co: 'c-el', t: 'אין אור בחדר ארונות' }],
  ['P2', 'פתח ליקוי בניין 26 דירה 9 אין אור בממד', { i: 'new', b: 'b26', u: U('b26', 9), t: 'אין אור בממד' }],
  ['P2', 'ליקוי בניין 24 דירה 30 לאור חשמל שקע טלוויזיה לא עובד', { i: 'new', b: 'b24', u: U('b24', 30), cat: 'electrical', co: 'c-el1', t: 'שקע טלוויזיה לא עובד' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 6 מטבחי זיו דלת ארון עליון לא נסגרת', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'carpentry_kitchen', co: 'c-kt', t: 'דלת ארון עליון לא נסגרת' }],
  ['P1', 'ליקוי בניין 3 דירה 13 חסר מספר דירה על הדלת', { i: 'new', b: 'b3', u: U('b3', 13), t: 'חסר מספר דירה על הדלת' }],
  ['P1', 'פתח ליקוי בבניין 3 דירה 16 צביעה חוזרת בחדר ילדים צבעי השרון', { i: 'new', b: 'b3', u: U('b3', 16), cat: 'painting', co: 'c-pa', t: 'צביעה חוזרת בחדר ילדים' }],
  ['P1', 'תפתח ליקוי בניין 2 דירה 12 חיפוי קרמיקה במטבח לא גמור קבלן ריצוף', { i: 'new', b: 'b2', u: U('b2', 12), cat: 'flooring', co: 'c-fl', t: 'חיפוי קרמיקה במטבח לא גמור' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 5 ברז גן במרפסת לא סגור עד הסוף דחיפות בינונית כהן אינסטלציה', { i: 'new', b: 'b1', u: U('b1', 5), cat: 'plumbing', pri: 'medium', co: 'c-pl', t: 'ברז גן במרפסת לא סגור עד הסוף' }],
  ['P1', 'ליקוי בניין 2 דירה 3 איטום חדירת מים במרפסת', { i: 'new', b: 'b2', u: U('b2', 3), t: 'איטום חדירת מים במרפסת' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 6 גבס סדק בתקרת גבס בסלון', { i: 'new', b: 'b3', u: U('b3', 6), t: 'סדק בתקרת גבס בסלון' }],   // "גבס" is a trade the app has no category for
  ['P1', 'פתח ליקוי בבניין 1 דירה 10 קבלן שלד פיצוץ בבטון בתקרת החניה', { i: 'new', b: 'b1', u: U('b1', 10), cat: 'structural', t: 'פיצוץ בבטון בתקרת החניה' }],
  ['P1', 'תוסיף ליקוי בבניין 2 בדירה 9 על חלון הממד שלא נאטם כמו שצריך אלומיניום הצפון', { i: 'new', b: 'b2', u: U('b2', 9), cat: 'aluminum', co: 'c-al', t: 'חלון הממד שלא נאטם כמו שצריך' }],
  ['P1', 'פתח ליקוי בניין 1 דירה 4 דניס צילינדר חסר בדלת המחסן', { i: 'new', b: 'b1', u: U('b1', 4), cat: 'doors', co: 'c-dr', t: 'צילינדר חסר בדלת המחסן' }],
  ['P3', 'פתח ליקוי בבניין a דירה 9 אינסטלציה אסלה לא מחוברת', { i: 'new', b: 'bA', u: U('bA', 9), cat: 'plumbing', co: 'c-pl', t: 'אסלה לא מחוברת' }],
  ['P3', 'ליקוי במגדל צפוני בדירה 44 חשמל תאורת חירום לא עובדת עדיפות גבוהה', { i: 'new', b: 'bN', u: U('bN', 44), cat: 'electrical', pri: 'high', co: 'c-el', t: 'תאורת חירום לא עובדת' }],
  ['P2', 'פתח ליקוי בבניין 21 דירה 12 כהן אינסטלציה ברזים לא מותקנים בכל הדירה דחוף', { i: 'new', b: 'b21', u: U('b21', 12), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'ברזים לא מותקנים בכל הדירה' }],
  ['P2', 'בניין 20 דירה 3 חסר תריס ממד אהרון לוי', { i: 'new', b: 'b20', u: U('b20', 3), cat: 'aluminum', co: 'c-al', t: 'חסר תריס ממד' }],
  ['P2', 'בניין 25 דירה 39 דוד לא מחובר - אינסטלטור', { i: 'new', b: 'b25', u: U('b25', 39), cat: 'plumbing', co: 'c-pl', t: 'דוד לא מחובר' }],
  ['P2', 'פתח ליקוי בניין 23 דירה 40 איטום מאחורי קורות', { i: 'new', b: 'b23', u: U('b23', 40), t: 'איטום מאחורי קורות' }],
  ['P4', 'תראה לי דירה 5 בבניין ג', { i: 'unit', b: 'h3', u: U('h3', 5) }],
  ['P1', 'פתח בניין 3', { i: 'building', b: 'b3' }],
  ['P1', 'תזכיר לקבלן האינסטלציה על דירה 5', { i: null }],
  ['P1', 'איפה יש ליקויים פתוחים', { i: null }],
  ['P1', 'סגור את הליקוי בדירה 3 בניין 2', { i: null }],
  ['P1', 'פתח ליקוי', { i: 'new' }],
  ['P1', 'פתח ליקוי בניין 2', { i: 'new', b: 'b2' }],
  ['P1', 'פתח ליקוי בבניין 2 דירה 1 וגם בדירה 2 חשמל שקע שבור', { i: 'new', b: 'b2', cat: 'electrical', co: 'c-el', t: 'שקע שבור', q: 'unit' }],   // two apartments: must ask, not pick one
  ['P1', 'פתח ליקוי בניין 1 דירה 8 ליקוי חשמל שקע בלי כיסוי', { i: 'new', b: 'b1', u: U('b1', 8), cat: 'electrical', co: 'c-el', t: 'שקע בלי כיסוי' }],
  ['P1', 'תפתח לי בבקשה ליקוי חדש בבניין מספר 3 בדירה מספר 14 הקטגוריה היא אינסטלציה העדיפות גבוהה והתיאור הוא נזילה מתחת לכיור', { i: 'new', b: 'b3', u: U('b3', 14), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'נזילה מתחת לכיור' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 10 חשמלאי - שקע שרוף בחדר שינה - דחוף', { i: 'new', b: 'b2', u: U('b2', 10), cat: 'electrical', pri: 'high', co: 'c-el', t: 'שקע שרוף בחדר שינה' }],
  ['P1', 'פתח ליקוי בניין 3 דירה 1 מעקה מרפסת לא מעוגן מסגרות סיווג קריטי', { i: 'new', b: 'b3', u: U('b3', 1), cat: 'metalwork', pri: 'critical', t: 'מעקה מרפסת לא מעוגן' }],
];
})();
const ZAHI = (() => {
  // REAL sentences from Zahi, exactly as he sent them (30.11.2026 onward). The expected result is what a person would understand.
  return [
  ['P1', 'בניין 2, דירה 3, קבלן חשמל, ליקוי כבל קרוע.', { i: 'new', b: 'b2', u: U('b2', 3), cat: 'electrical', co: 'c-el', t: 'כבל קרוע' }],
  ['P1', 'בניין 3, דירה 2, אינסטלטור, צינור מים שבור.', { i: 'new', b: 'b3', u: U('b3', 2), cat: 'plumbing', co: 'c-pl', t: 'צינור מים שבור' }],
  ['P5', 'תפתח ליקוי, בניין 5, דירה 12, עבור קבלן אינסטלציה, פיצוץ מים, דחיפות גבוהה.', { i: 'new', b: 'b5', u: U('b5', 12), cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'פיצוץ מים' }],
  ['P6', 'סדק בטיח, בניין 2, דירה 6, קבלן גמרים. סיני.', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'finishes', co: 'c-fn', t: 'סדק בטיח', q: 'nickname' }],   // first contact (v4): text came out "סדק בטיח סיני", no company, no question
  ['P7', 'סדק בטיח, בניין 2, דירה 6, קבלן גמרים. סיני.', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'finishes', co: 'c-fn', t: 'סדק בטיח' }],                  // the same sentence after the project was taught that "סיני" is that company
  // "סיני" = several crews (Zahi, 30.11): the nickname is narrowed by the trade
  ['P8', 'סדק בטיח, בניין 2, דירה 6, קבלן גמרים. סיני.', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'finishes', co: 'c-fn', t: 'סדק בטיח' }],
  ['P8', 'אריח שבור, בניין 2, דירה 6, ריצוף, סיני.', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'flooring', co: 'c-fl2', t: 'אריח שבור' }],
  ['P8', 'סדק בקיר, בניין 2, דירה 6, סיני.', { i: 'new', b: 'b2', u: U('b2', 6), t: 'סדק בקיר', q: 'company' }],
  ['P8', 'נזילה, בניין 2, דירה 6, אינסטלטור, סיני.', { i: 'new', b: 'b2', u: U('b2', 6), cat: 'plumbing', co: 'c-pl', t: 'נזילה', q: 'nickname' }],
  // the second family (Zahi, 30.11): "take me to the page of ..."  — first contact (v6): the first three were read as NEW DEFECTS (wrong), the last two as unknown
  ['P1', 'תעביר אותי לדף ליקויים של בניין 2 דירה 1', { i: 'page', pg: 'defects', b: 'b2', u: U('b2', 1) }],
  ['P1', 'תעביר אותי לדף ליקויים של בניין 2 דירה 2', { i: 'page', pg: 'defects', b: 'b2', u: U('b2', 2) }],
  ['P1', 'תעביר אותי דווקא לדף בקרת ביצוע של בניין 2 דירה 1', { i: 'page', pg: 'qc', b: 'b2', u: U('b2', 1) }],
  ['P1', 'תעביר אותי לדף בטיחות', { i: 'page', pg: 'safety' }],
  ['P1', 'תעביר אותי לדף מסירות', { i: 'page', pg: 'handover' }],
];
})();
const NAV = (() => {
  // More "go to" sentences, written AFTER the navigation family was added (v7 frozen), plus sentences that must NOT become a new defect.
  return [
  ['P1', 'קח אותי לליקויים של בניין 3', { i: 'page', pg: 'defects', b: 'b3' }],
  ['P1', 'תעביר אותי למסירה של דירה 5 בבניין 1', { i: 'page', pg: 'handover', b: 'b1', u: U('b1', 5) }],
  ['P1', 'פתח את דף התוכניות', { i: 'page', pg: 'plans' }],
  ['P1', 'תראה לי את התוכניות של דירה 3 בניין 2', { i: 'page', pg: 'plans', b: 'b2', u: U('b2', 3) }],
  ['P1', 'לך לבקרת ביצוע של בניין 2', { i: 'page', pg: 'qc', b: 'b2' }],
  ['P1', 'תעביר אותי לדשבורד', { i: 'page', pg: 'dashboard' }],
  ['P1', 'תעביר אותי ליומן העבודה', { i: 'page', pg: 'diary' }],
  ['P1', 'פתח לי את המטריצה', { i: 'page', pg: 'matrix' }],
  ['P1', 'תעביר אותי לחשבון החודשי', { i: 'page', pg: 'accounts' }],
  ['P1', 'דף ליקויים בניין 1 דירה 9', { i: 'page', pg: 'defects', b: 'b1', u: U('b1', 9) }],
  ['P1', 'בטיחות', { i: 'page', pg: 'safety' }],                             // since #634: the bare name of a page is where the manager wants to go
  ['P1', 'תעביר אותי לדף הליקויים של דירה 4', { i: 'page', pg: 'defects', q: 'building' }],   // apartment 4 exists in every building: must ask
  ['P1', 'תעביר אותי לדף ליקויים של בניין 9 דירה 1', { i: 'page', pg: 'defects', q: 'building' }],
  ['P1', 'תבדוק את דירה 5 בבניין 2', { i: null }],                           // an order it does not know + a place: never a new defect
  ['P1', 'תעדכן את הקבלן של דירה 3 בניין 1', { i: null }],
  ['P1', 'תעביר את הליקוי לקבלן אחר בדירה 3 בניין 1', { i: null }],          // "move the defect to another contractor": not a page
  ['P1', 'תריס שבור בניין 2 דירה 4 אלומיניום', { i: 'new', b: 'b2', u: U('b2', 4), cat: 'aluminum', co: 'c-al', t: 'תריס שבור' }],   // begins with ת but is a defect
  ['P1', 'תקרה סדוקה, בניין 1, דירה 2, צבעי', { i: 'new', b: 'b1', u: U('b1', 2), cat: 'painting', co: 'c-pa', t: 'תקרה סדוקה' }],
  ['P1', 'פתח ליקוי בניין 2 דירה 3 חשמל תאורה לא עובדת בדף המדרגות', { i: 'new', b: 'b2', u: U('b2', 3), cat: 'electrical', co: 'c-el', t: 'תאורה לא עובדת בדף המדרגות' }],   // the word "דף" inside a defect text
  ['P1', 'פתח ליקוי בניין 1 דירה 7 ניקיון לפני מסירה לא בוצע', { i: 'new', b: 'b1', u: U('b1', 7), t: 'ניקיון לפני מסירה לא בוצע' }],
];
})();
const ALL = [...DEV, ...HELD_A, ...HELD_B, ...ZAHI, ...NAV];
// Sentences it does not yet understand in full, with the careful answer it gives today: a field stays empty, or the text keeps a word — never a wrong value.
// When the parser gets better, the line of that sentence is deleted from here (and the sentence then has to pass as written above).
const NOT_YET = {
  'דירה 30 בניין 25 דוד לא מחובר לצנרת דודים': { i: 'new', b: 'b25', u: 'b25-u30', t: 'דוד לא מחובר לצנרת דודים' },
  'בניין 22 דירה 17 תיקוני צבע בכל הדירה טארק': { i: 'new', b: 'b22', u: 'b22-u17', t: 'תיקוני צבע בכל הדירה טארק' },
  'פתח ליקוי בניין 3 דירה 4 קרמיקה שבורה בשירותים ריצוף': { i: 'new', b: 'b3', u: 'b3-u4', t: 'קרמיקה שבורה בשירותים ריצוף' },
  'פתח ליקוי בבניין 3 דירה 16 צביעה חוזרת בחדר ילדים צבעי השרון': { i: 'new', b: 'b3', u: 'b3-u16', cat: 'painting', co: 'c-pa', t: 'חוזרת בחדר ילדים' },
  'פתח ליקוי בניין 3 דירה 6 גבס סדק בתקרת גבס בסלון': { i: 'new', b: 'b3', u: 'b3-u6', t: 'גבס סדק בתקרת גבס בסלון' },
  'פתח ליקוי בבניין 2 דירה 1 וגם בדירה 2 חשמל שקע שבור': { i: 'new', b: 'b2', t: 'וגם חשמל שקע שבור', q: 'unit' },
  'תפתח לי בבקשה ליקוי חדש בבניין מספר 3 בדירה מספר 14 הקטגוריה היא אינסטלציה העדיפות גבוהה והתיאור הוא נזילה מתחת לכיור': { i: 'new', b: 'b3', u: 'b3-u14', cat: 'plumbing', pri: 'high', co: 'c-pl', t: 'הקטגוריה היא והתיאור הוא נזילה מתחת לכיור' },   // since #634 "בבניין מספר 3" is understood; the text is still not clean
  'פתח ליקוי בניין 3 דירה 1 מעקה מרפסת לא מעוגן מסגרות סיווג קריטי': { i: 'new', b: 'b3', u: 'b3-u1', pri: 'critical', t: 'מעקה מרפסת לא מעוגן מסגרות' },
  'תריס שבור בניין 2 דירה 4 אלומיניום': { i: 'new', b: 'b2', u: 'b2-u4', t: 'תריס שבור אלומיניום' },
};

describe('sentences', () => {
  test('the sets are whole', () => {
    expect([DEV.length, HELD_A.length, HELD_B.length, ZAHI.length, NAV.length]).toEqual([49, 42, 40, 14, 20]);
    expect(Object.keys(NOT_YET).length).toBe(9);
    expect(Object.keys(NOT_YET).every((text) => ALL.some((row) => row[1] === text))).toBe(true);
  });
  test.each(ALL)('%s: %s', (site, text, exp) => {
    expect(shape(parseCommand(text, SITES[site]))).toEqual(want(NOT_YET[text] || exp));
  });
  test.each(ALL.filter((row) => NOT_YET[row[1]]))('not yet in full, but nothing wrong — %s: %s', (site, text, exp) => {
    const got = shape(parseCommand(text, SITES[site])), w = want(exp);
    for (const k of ['b', 'u', 'cat', 'pri', 'co', 'pg']) if (got[k] !== null) expect([k, got[k]]).toEqual([k, w[k]]);
    if (got.i !== null) expect(got.i).toBe(w.i);
  });
  test('a sentence never changes the lists it was given', () => {
    const site = { ...SITES.P8, habits: { 'flooring|b2': { 'c-fl2': 3 } } }; const before = JSON.stringify(site);
    for (const row of ALL.slice(0, 40)) parseCommand(row[1], site);
    expect(JSON.stringify(site)).toBe(before);
  });
  test('odd input', () => {
    for (const text of ['', '   ', null, undefined, ',,,', '...', '12', 'בניין']) {
      const r = parseCommand(text, SITES.P1); expect(r.intent).toBe(null); expect(r.questions).toEqual([]); expect(r.title).toBe('');
    }
    expect(shape(parseCommand('בניין 2 דירה 3 שקע שבור', {}))).toEqual(want({ i: 'new', t: 'שקע שבור', q: 'building' }));   // a project with no lists: it asks, it does not invent
    expect(shape(parseCommand('בניין 2 דירה 3 שקע שבור', { buildings: [{ id: 'x', name: 'בניין 2', floors: [{ id: 'f', name: 'קומה 1', units: [{ id: 'u', unit_no: 3 }] }] }] })))
      .toEqual(want({ i: 'new', b: 'x', u: 'u', t: 'שקע שבור' }));                                 // an apartment number that arrives as a number
    expect(shape(parseCommand('‏בניין 2 דירה 3 שקע שבור‏', SITES.P1))).toEqual(want({ i: 'new', b: 'b2', u: 'b2-u3', t: 'שקע שבור' }));   // direction marks that a keyboard adds
    expect(parseCommand('פתח ליקוי בניין 9 דירה 1 שקע', SITES.P1).questions).toEqual([{ about: 'building', said: '9' }]);
    expect(parseCommand('פתח ליקוי בניין 2 דירה 99 שקע', SITES.P1).questions).toEqual([{ about: 'unit', said: '99' }]);
    expect(parseCommand('פתח ליקוי בבניין 2 דירה 1 וגם בדירה 2 חשמל שקע שבור', SITES.P1).questions).toEqual([{ about: 'unit', many: true }]);
    expect(shape(parseCommand('בניין 2 דירה 3 שקע שבור', { buildings: [{ id: 'x', name: 'בניין 2' }] }))).toEqual(want({ i: 'new', b: 'x', t: 'שקע שבור', q: 'unit' }));   // a building with no floors loaded
  });
});

// ---------------------------------------------------------------- where "take me to …" leads: the real addresses of the app
describe('pageAddress', () => {
  const go = (text) => pageAddress(parseCommand(text, SITES.P1), 'p1');
  test.each([
    ['תעביר אותי לדף ליקויים של בניין 2 דירה 1', '/projects/p1/units/b2-u1/defects'],
    ['תעביר אותי לדף ליקויים של בניין 2', '/projects/p1/buildings/b2/defects'],
    ['תעביר אותי לדף ליקויים', '/projects/p1/control?workMode=defects'],
    ['תעביר אותי לדף בקרת ביצוע של בניין 2 דירה 6', '/projects/p1/floors/b2-f2'],
    ['תעביר אותי לדף בקרת ביצוע של בניין 2', '/projects/p1/buildings/b2/qc'],
    ['תעביר אותי לדף בקרת ביצוע', '/projects/p1/qc'],
    ['תעביר אותי לדף מסירות של בניין 3 דירה 16', '/projects/p1/units/b3-u16/handover'],
    ['תעביר אותי לדף מסירות של בניין 3', '/projects/p1/handover'],
    ['תעביר אותי לדף מסירות', '/projects/p1/handover'],
    ['תעביר אותי לדף תוכניות של בניין 1 דירה 2', '/projects/p1/units/b1-u2/plans'],
    ['תעביר אותי לדף תוכניות', '/projects/p1/plans'],
    ['תעביר אותי לדף בטיחות', '/projects/p1/safety'],
    ['תעביר אותי לדף בטיחות של בניין 2', '/projects/p1/safety'],
    ['תעביר אותי לדשבורד', '/projects/p1/dashboard'],
    ['תעביר אותי ליומן העבודה', '/projects/p1/diary'],
    ['תעביר אותי למטריצת הביצוע', '/projects/p1/execution-matrix'],
    ['תעביר אותי לחשבון החודשי', '/projects/p1/monthly-close'],
    ['תפתח את דירה 4 בבניין 1', '/projects/p1/units/b1-u4/defects'],
    ['כנס לבניין 3', '/projects/p1/buildings/b3'],
  ])('%s -> %s', (text, url) => {
    expect(go(text).url).toBe(url);
  });
  test('it says where it is taking you, and why when that is not what was asked', () => {
    expect(go('תעביר אותי לדף בקרת ביצוע של בניין 2 דירה 6')).toEqual({ url: '/projects/p1/floors/b2-f2', where: 'בקרת הביצוע של קומה 2, בניין 2', note: 'בקרת הביצוע היא לפי קומה, לא לפי דירה' });
    expect(go('תעביר אותי לדף בטיחות של בניין 2').note).toBe('דף הבטיחות הוא של כל הפרויקט');
    expect(go('תעביר אותי לדף מסירות של בניין 3').note).toBe('אין דף מסירות לבניין; נפתח הדף של הפרויקט');
    expect(go('תעביר אותי לדף בטיחות').note).toBe(undefined);
    expect(go('תעביר אותי לדף ליקויים של בניין 2 דירה 1').where).toBe('הליקויים של דירה 1, בניין 2');
  });
  test('nothing to go to', () => {
    expect(go('פתח ליקוי בניין 2 דירה 1 חשמל שקע שבור')).toBe(null);
    expect(go('כמה ליקויים פתוחים יש בבניין 2')).toBe(null);
    expect(pageAddress(null, 'p1')).toBe(null);
  });
  test('while a question is open it goes nowhere: first ask, then go', () => {
    const a = parseCommand('תפתח את דירה 4', SITES.P1);                       // apartment 4 exists in three buildings
    expect([a.intent, a.questions]).toEqual(['unit', [{ about: 'building', unit: '4' }]]); expect(pageAddress(a, 'p1')).toBe(null);
    const b = parseCommand('תעביר אותי לדף ליקויים של דירה 4', SITES.P1);
    expect([b.intent, b.page, b.questions]).toEqual(['page', 'defects', [{ about: 'building', unit: '4' }]]); expect(pageAddress(b, 'p1')).toBe(null);
    expect(pageAddress({ ...b, building: SITES.P1.buildings[1], unit: SITES.P1.buildings[1].floors[0].units[3], questions: [] }, 'p1').url).toBe('/projects/p1/units/b2-u4/defects');   // after the answer
  });
});

// ---------------------------------------------------------------- the notebook: learning from what people answer and correct
const LEARN = (() => {
  // THE LEARNING STREAM — written BEFORE version 8 (the notebook) was coded. One site (P9), one notebook that starts EMPTY, steps in order:
  //   { say, expect }            a sentence, and what a careful assistant should return with the notebook AS IT IS AT THAT MOMENT
  //   { answer: { company } }    the manager answers the question the assistant asked about a word ("who is מוישה?") — remembered
  //   { teach: { mark, kind, id | value } }   the manager touches a word of his sentence and says what it is — remembered
  //   { choose: { company } }    the manager picks one of the offered companies (a habit is counted; no word is learned)
  //   { forget: phrase }         the manager deletes a lesson
  // "before" expectations are the CAREFUL behaviour (an empty field or a question, never a guess); "after" expectations are what a person would understand.
  return [
  // ---- A. a nickname, learned from the answer to the assistant's own question
  { say: 'נזילה בתקרה, בניין 4, דירה 9, אינסטלציה, מוישה.', expect: { i: 'new', b: 'b4', u: U('b4', 9), cat: 'plumbing', co: 'c-pl', t: 'נזילה בתקרה', q: 'nickname' }, phase: 'before' },
  { answer: { company: 'c-pl' } },
  { say: 'מוישה, בניין 2, דירה 5, ברז דולף במטבח', expect: { i: 'new', b: 'b2', u: U('b2', 5), cat: 'plumbing', co: 'c-pl', t: 'ברז דולף במטבח' }, phase: 'after' },
  { say: 'פתח ליקוי בניין 3 דירה 1 למוישה סתימה בכיור', expect: { i: 'new', b: 'b3', u: U('b3', 1), cat: 'plumbing', co: 'c-pl', t: 'סתימה בכיור' }, phase: 'after' },
  // ---- B. a first name, taught by touching the word
  { say: 'בניין 2 דירה 7 תיקוני צבע בכל הדירה טארק', expect: { i: 'new', b: 'b2', u: U('b2', 7), t: 'תיקוני צבע בכל הדירה טארק' }, phase: 'before' },
  { teach: { mark: 'טארק', kind: 'company', id: 'c-pa' } },
  { say: 'בניין 5 דירה 3 קילופים בתקרת האמבטיה טארק', expect: { i: 'new', b: 'b5', u: U('b5', 3), cat: 'painting', co: 'c-pa', t: 'קילופים בתקרת האמבטיה' }, phase: 'after' },
  { say: 'טארק, בניין 1, דירה 4, כתמים על הקיר בסלון', expect: { i: 'new', b: 'b1', u: U('b1', 4), cat: 'painting', co: 'c-pa', t: 'כתמים על הקיר בסלון' }, phase: 'after' },
  { say: 'בניין 2 דירה 7 תיקוני צבע בכל הדירה טארק', expect: { i: 'new', b: 'b2', u: U('b2', 7), cat: 'painting', co: 'c-pa', t: 'תיקוני צבע בכל הדירה' }, phase: 'after' },
  // ---- C. a word of a trade that the app has no word for
  { say: 'פתח ליקוי בניין 3 דירה 6 גבס סדק בתקרת גבס בסלון', expect: { i: 'new', b: 'b3', u: U('b3', 6), t: 'גבס סדק בתקרת גבס בסלון' }, phase: 'before' },
  { teach: { mark: 'גבס', kind: 'category', value: 'finishes' } },
  { say: 'בניין 4, דירה 2, גבס, חור בקיר ליד המזגן', expect: { i: 'new', b: 'b4', u: U('b4', 2), cat: 'finishes', co: 'c-fn', t: 'חור בקיר ליד המזגן' }, phase: 'after' },
  { say: 'פתח ליקוי בניין 1 דירה 8 קבלן גבס פינה שבורה במסדרון', expect: { i: 'new', b: 'b1', u: U('b1', 8), cat: 'finishes', co: 'c-fn', t: 'פינה שבורה במסדרון' }, phase: 'after' },
  { say: 'פתח ליקוי בניין 3 דירה 6 גבס סדק בתקרת גבס בסלון', expect: { i: 'new', b: 'b3', u: U('b3', 6), cat: 'finishes', co: 'c-fn', t: 'סדק בתקרת גבס בסלון' }, phase: 'after' },
  { say: 'סדק בתקרת גבס, בניין 2, דירה 3, קבלן צבע', expect: { i: 'new', b: 'b2', u: U('b2', 3), cat: 'painting', co: 'c-pa', t: 'סדק בתקרת גבס' }, phase: 'control' },   // the learned word inside the text stays text
  { say: 'בניין 2 דירה 3 חסר לוח גבס בנישה', expect: { i: 'new', b: 'b2', u: U('b2', 3), t: 'חסר לוח גבס בנישה' }, phase: 'control' },
  // ---- D. the site's name for a building
  { say: 'פתח ליקוי בבניין הפינתי דירה 4 אלומיניום חלון לא נסגר', expect: { i: 'new', t: 'בבניין הפינתי אלומיניום חלון לא נסגר', q: 'building' }, phase: 'before' },
  { teach: { mark: 'הפינתי', kind: 'building', id: 'b6' } },
  { say: 'פתח ליקוי בבניין הפינתי דירה 4 אלומיניום חלון לא נסגר', expect: { i: 'new', b: 'b6', u: U('b6', 4), cat: 'aluminum', co: 'c-al', t: 'חלון לא נסגר' }, phase: 'after' },
  { say: 'תעביר אותי לדף ליקויים של הפינתי', expect: { i: 'page', pg: 'defects', b: 'b6' }, phase: 'after' },
  { say: 'סדק בקיר, הפינתי, דירה 12, טארק', expect: { i: 'new', b: 'b6', u: U('b6', 12), cat: 'painting', co: 'c-pa', t: 'סדק בקיר' }, phase: 'after' },   // two lessons in one sentence
  // ---- E. the site's word for "urgent"
  { say: 'בניין 2 דירה 6 אינסטלטור פיצוץ בצנרת בוער', expect: { i: 'new', b: 'b2', u: U('b2', 6), cat: 'plumbing', co: 'c-pl', t: 'פיצוץ בצנרת בוער' }, phase: 'before' },
  { teach: { mark: 'בוער', kind: 'priority', value: 'critical' } },
  { say: 'בניין 3 דירה 3 אינסטלטור הצפה בחדר רחצה בוער', expect: { i: 'new', b: 'b3', u: U('b3', 3), cat: 'plumbing', pri: 'critical', co: 'c-pl', t: 'הצפה בחדר רחצה' }, phase: 'after' },
  { say: 'בוער, בניין 1 דירה 16, מוישה, אין מים בכל הדירה', expect: { i: 'new', b: 'b1', u: U('b1', 16), cat: 'plumbing', pri: 'critical', co: 'c-pl', t: 'אין מים בכל הדירה' }, phase: 'after' },
  // ---- F. a habit: two electrical companies on the site
  { say: 'פתח ליקוי בניין 2 דירה 1 חשמל שקע לא עובד', expect: { i: 'new', b: 'b2', u: U('b2', 1), cat: 'electrical', t: 'שקע לא עובד', q: 'company' }, phase: 'before' },
  { choose: { company: 'c-el2' } },
  { say: 'בניין 2 דירה 9 חשמלאי אין תאורה במרפסת', expect: { i: 'new', b: 'b2', u: U('b2', 9), cat: 'electrical', t: 'אין תאורה במרפסת', q: 'company' }, phase: 'before' },   // one time is not a habit yet
  { choose: { company: 'c-el2' } },
  { say: 'בניין 2 דירה 14 חשמל מפסק שרוף', expect: { i: 'new', b: 'b2', u: U('b2', 14), cat: 'electrical', t: 'מפסק שרוף', q: 'company', sg: 'c-el2' }, phase: 'after' },   // still asks, but offers the usual one first
  { choose: { company: 'c-el2' } },
  { say: 'בניין 5 דירה 2 חשמל שקע רופף', expect: { i: 'new', b: 'b5', u: U('b5', 2), cat: 'electrical', t: 'שקע רופף', q: 'company' }, phase: 'control' },   // another building: no habit there
  { say: 'בניין 2 דירה 3 ברק אלקטריק לוח חשמל פתוח', expect: { i: 'new', b: 'b2', u: U('b2', 3), cat: 'electrical', co: 'c-el2', t: 'לוח חשמל פתוח' }, phase: 'control' },   // a name always wins
  { say: 'בניין 2 דירה 4 ד.נ. חשמל גוף תאורה שבור', expect: { i: 'new', b: 'b2', u: U('b2', 4), cat: 'electrical', co: 'c-el', t: 'גוף תאורה שבור' }, phase: 'control' },
  // ---- G. what dictation writes wrong
  { say: 'רב בריך, בניין 4, דירה 10, דלת כניסה לא ננעלת', expect: { i: 'new', b: 'b4', u: U('b4', 10), t: 'רב בריך דלת כניסה לא ננעלת' }, phase: 'before' },
  { teach: { mark: 'רב בריך', kind: 'company', id: 'c-dr' } },
  { say: 'רב בריך, בניין 4, דירה 10, דלת כניסה לא ננעלת', expect: { i: 'new', b: 'b4', u: U('b4', 10), cat: 'doors', co: 'c-dr', t: 'דלת כניסה לא ננעלת' }, phase: 'after' },
  { say: 'בניין 6 דירה 1 לרב בריך משקוף עקום', expect: { i: 'new', b: 'b6', u: U('b6', 1), cat: 'doors', co: 'c-dr', t: 'משקוף עקום' }, phase: 'after' },
  // names that dictation writes a little differently — the built-in should get these with no teaching at all
  { say: 'בניין 1 דירה 3 דן חשמל, שקע שבור', expect: { i: 'new', b: 'b1', u: U('b1', 3), cat: 'electrical', co: 'c-el', t: 'שקע שבור' }, phase: 'builtin' },
  { say: 'בניין 2 דירה 2 קוראל מיזוג מזגן מטפטף', expect: { i: 'new', b: 'b2', u: U('b2', 2), cat: 'hvac', co: 'c-hv', t: 'מזגן מטפטף' }, phase: 'builtin' },
  { say: 'בניין 3 דירה 5 א ב ריצוף אריח רופף', expect: { i: 'new', b: 'b3', u: U('b3', 5), cat: 'flooring', co: 'c-fl', t: 'אריח רופף' }, phase: 'builtin' },
  // ---- H. the site's name for a page
  { say: 'תעביר אותי לדף חוסרים', expect: { i: null }, phase: 'before' },
  { teach: { mark: 'חוסרים', kind: 'page', value: 'defects' } },
  { say: 'תעביר אותי לדף חוסרים של בניין 2 דירה 1', expect: { i: 'page', pg: 'defects', b: 'b2', u: U('b2', 1) }, phase: 'after' },
  { say: 'קח אותי לחוסרים של בניין 3', expect: { i: 'page', pg: 'defects', b: 'b3' }, phase: 'after' },
  // ---- I. the site gives a known word its own meaning
  { say: 'בניין 1, דירה 5, קבלן טיח, סדקים בקיר המסדרון', expect: { i: 'new', b: 'b1', u: U('b1', 5), cat: 'masonry', t: 'סדקים בקיר המסדרון' }, phase: 'before' },
  { teach: { mark: 'טיח', kind: 'category', value: 'finishes' } },
  { say: 'בניין 6, דירה 2, קבלן טיח, טיח מתקלף בתקרה', expect: { i: 'new', b: 'b6', u: U('b6', 2), cat: 'finishes', co: 'c-fn', t: 'טיח מתקלף בתקרה' }, phase: 'after' },
  // ---- J. the notebook must be safe
  { teach: { mark: 'כהן', kind: 'company', id: 'c-el' } },   // a strange lesson that collides with a real name
  { say: 'כהן אינסטלציה, בניין 1, דירה 1, נזילה מתחת לכיור', expect: { i: 'new', b: 'b1', u: U('b1', 1), cat: 'plumbing', co: 'c-pl', t: 'נזילה מתחת לכיור' }, phase: 'control' },   // the real, longer name wins
  { forget: 'כהן' },
  { teach: { mark: 'מוישה', kind: 'company', id: 'c-kt' } },   // now two crews are called "מוישה"
  { say: 'מוישה, בניין 2, דירה 5, ברז דולף במטבח', expect: { i: 'new', b: 'b2', u: U('b2', 5), t: 'ברז דולף במטבח', q: 'company' }, phase: 'control' },   // no trade was said: it asks which of the two
  { say: 'בניין 2 דירה 5 אינסטלציה מוישה ברז דולף', expect: { i: 'new', b: 'b2', u: U('b2', 5), cat: 'plumbing', co: 'c-pl', t: 'ברז דולף' }, phase: 'control' },   // the trade decides
  { forget: 'מוישה' },
  { say: 'מוישה, בניין 2, דירה 5, ברז דולף במטבח', expect: { i: 'new', b: 'b2', u: U('b2', 5), t: 'מוישה ברז דולף במטבח' }, phase: 'control' },   // forgotten = unknown again
  { teach: { mark: 'זיו', kind: 'company', id: 'c-gone' } },   // a lesson about a company that is no longer in the project
  { say: 'זיו, בניין 1, דירה 2, דלת ארון עקומה', expect: { i: 'new', b: 'b1', u: U('b1', 2), t: 'זיו דלת ארון עקומה' }, phase: 'control' },
];
})();
const LEARN_HELD = (() => {
  // HELD-OUT learning stream: written AFTER version 8 was frozen (parse.v8a.js), in other positions and shapes than learn-set.js:
  // a nickname in the middle of the sentence, two-word lessons, a lesson with a number in it, a habit that is not clear-cut, forgetting and teaching again.
  // The site is P2 (buildings 20–27, two electrical companies). "before" = the careful behaviour a person would want; "after" = what a person understands.
  return { site: 'P2', steps: [
  // A. an unknown name right after the trade, in the MIDDLE of the sentence
  { say: 'בניין 20, דירה 3, קבלן אלומיניום, אהרל׳ה, תריס תקוע בסלון', expect: { i: 'new', b: 'b20', u: U('b20', 3), cat: 'aluminum', co: 'c-al', t: 'תריס תקוע בסלון', q: 'nickname' }, phase: 'before' },
  { answer: { company: 'c-al' } },
  { say: 'תריס לא יורד, בניין 22 דירה 40, אהרל׳ה', expect: { i: 'new', b: 'b22', u: U('b22', 40), cat: 'aluminum', co: 'c-al', t: 'תריס לא יורד' }, phase: 'after' },
  { say: 'פתח ליקוי לאהרל׳ה בבניין 23 דירה 8 על ידית שבורה בחלון המטבח', expect: { i: 'new', b: 'b23', u: U('b23', 8), cat: 'aluminum', co: 'c-al', t: 'ידית שבורה בחלון המטבח' }, phase: 'after' },
  // B. a two-word name of a trade
  { say: 'בניין 24 דירה 12 איטום גג רטיבות בתקרה של חדר השינה', expect: { i: 'new', b: 'b24', u: U('b24', 12), t: 'איטום גג רטיבות בתקרה של חדר השינה' }, phase: 'before' },
  { teach: { mark: 'איטום גג', kind: 'category', value: 'general' } },
  { say: 'בניין 25, דירה 30, איטום גג, כתם רטיבות ליד המרזב', expect: { i: 'new', b: 'b25', u: U('b25', 30), cat: 'general', t: 'כתם רטיבות ליד המרזב' }, phase: 'after' },
  { say: 'קבלן איטום גג בניין 26 דירה 47 נזילה מהגג אחרי גשם', expect: { i: 'new', b: 'b26', u: U('b26', 47), cat: 'general', t: 'נזילה מהגג אחרי גשם' }, phase: 'after' },
  { say: 'כתם בתקרה, בניין 25, דירה 31, איטום גג', expect: { i: 'new', b: 'b25', u: U('b25', 31), cat: 'general', t: 'כתם בתקרה' }, phase: 'after' },
  { say: 'בניין 26 דירה 47 חסר איטום גג מעל הממ״ד', expect: { i: 'new', b: 'b26', u: U('b26', 47), t: 'חסר איטום גג מעל הממ״ד' }, phase: 'control' },
  // C. the site's name for a building, with a prefix that swallows the "ה"
  { say: 'תעביר אותי לליקויים של המגדל', expect: { i: null }, phase: 'before' },
  { teach: { mark: 'המגדל', kind: 'building', id: 'b27' } },
  { say: 'תעביר אותי לליקויים של המגדל', expect: { i: 'page', pg: 'defects', b: 'b27' }, phase: 'after' },
  { say: 'ליקוי חדש במגדל דירה 48 ברק אלקטריק שקע בלי מכסה', expect: { i: 'new', b: 'b27', u: U('b27', 48), cat: 'electrical', co: 'c-el2', t: 'שקע בלי מכסה' }, phase: 'after' },
  // D. two words for "urgent", alone and after the key word
  { say: 'בניין 21 דירה 5 אינסטלטור סתימה בביוב עוצר מסירה', expect: { i: 'new', b: 'b21', u: U('b21', 5), cat: 'plumbing', co: 'c-pl', t: 'סתימה בביוב עוצר מסירה' }, phase: 'before' },
  { teach: { mark: 'עוצר מסירה', kind: 'priority', value: 'critical' } },
  { say: 'עוצר מסירה, בניין 22, דירה 9, ריצוף, אריח חסר בכניסה', expect: { i: 'new', b: 'b22', u: U('b22', 9), cat: 'flooring', pri: 'critical', co: 'c-fl', t: 'אריח חסר בכניסה' }, phase: 'after' },
  { say: 'בניין 23 דירה 2 אלומיניום חלון סדוק בסלון דחיפות עוצר מסירה', expect: { i: 'new', b: 'b23', u: U('b23', 2), cat: 'aluminum', pri: 'critical', co: 'c-al', t: 'חלון סדוק בסלון' }, phase: 'after' },
  // E. a habit that is not clear-cut: 75% is the line
  { say: 'בניין 20 דירה 4 חשמל שקע שרוף', expect: { i: 'new', b: 'b20', u: U('b20', 4), cat: 'electrical', t: 'שקע שרוף', q: 'company' }, phase: 'before' },
  { choose: { company: 'c-el1' } },
  { say: 'בניין 20 דירה 5 חשמל אין זרם בחדר', expect: { i: 'new', b: 'b20', u: U('b20', 5), cat: 'electrical', t: 'אין זרם בחדר', q: 'company' }, phase: 'control' },
  { choose: { company: 'c-el2' } },
  { say: 'בניין 20 דירה 6 חשמלאי מפסק רופף', expect: { i: 'new', b: 'b20', u: U('b20', 6), cat: 'electrical', t: 'מפסק רופף', q: 'company' }, phase: 'control' },
  { choose: { company: 'c-el1' } },
  { say: 'בניין 20 דירה 7 חשמל נורה שרופה', expect: { i: 'new', b: 'b20', u: U('b20', 7), cat: 'electrical', t: 'נורה שרופה', q: 'company' }, phase: 'control' },   // 2 of 3 is not a habit yet
  { choose: { company: 'c-el1' } },
  { say: 'בניין 20 דירה 8 חשמל שקע רופף', expect: { i: 'new', b: 'b20', u: U('b20', 8), cat: 'electrical', t: 'שקע רופף', q: 'company', sg: 'c-el1' }, phase: 'after' },   // 3 of 4
  // F. a first name that is also a word; the real name still wins
  { teach: { mark: 'אורי', kind: 'company', id: 'c-el1' } },
  { say: 'אורי, בניין 20, דירה 2, שקע שבור', expect: { i: 'new', b: 'b20', u: U('b20', 2), cat: 'electrical', co: 'c-el1', t: 'שקע שבור' }, phase: 'after' },
  { say: 'בניין 21 דירה 2 אור חשמל שקע שבור', expect: { i: 'new', b: 'b21', u: U('b21', 2), cat: 'electrical', co: 'c-el1', t: 'שקע שבור' }, phase: 'control' },
  { say: 'בניין 21 דירה 3 אין אור בחדר השירותים חשמלאי', expect: { i: 'new', b: 'b21', u: U('b21', 3), cat: 'electrical', t: 'אין אור בחדר השירותים', q: 'company' }, phase: 'control' },
  // G. a taught name with a number in it
  { say: 'בניין 24 דירה 1 ריצוף אריח שבור צוות 3', expect: { i: 'new', b: 'b24', u: U('b24', 1), cat: 'flooring', co: 'c-fl', t: 'אריח שבור צוות 3' }, phase: 'before' },
  { teach: { mark: 'צוות 3', kind: 'company', id: 'c-fl' } },
  { say: 'צוות שלוש, בניין 24, דירה 2, רובה חסרה במקלחת', expect: { i: 'new', b: 'b24', u: U('b24', 2), cat: 'flooring', co: 'c-fl', t: 'רובה חסרה במקלחת' }, phase: 'after' },
  { say: 'בניין 24 דירה 1 ריצוף אריח שבור צוות 3', expect: { i: 'new', b: 'b24', u: U('b24', 1), cat: 'flooring', co: 'c-fl', t: 'אריח שבור' }, phase: 'after' },
  // H. forget, and teach again otherwise
  { forget: 'המגדל' },
  { say: 'תעביר אותי לליקויים של המגדל', expect: { i: null }, phase: 'control' },
  { teach: { mark: 'המגדל', kind: 'building', id: 'b26' } },
  { say: 'קח אותי לבקרת ביצוע של המגדל', expect: { i: 'page', pg: 'qc', b: 'b26' }, phase: 'after' },
  // J. the site's name for a page, with a prefix, and a place after it
  { teach: { mark: 'פרוטוקולים', kind: 'page', value: 'handover' } },
  { say: 'תעביר אותי לפרוטוקולים של דירה 5 בבניין 21', expect: { i: 'page', pg: 'handover', b: 'b21', u: U('b21', 5) }, phase: 'after' },
] };
})();
// plays a stream on one site, with a notebook that starts empty
const play = (siteKey, steps) => {
  let learned = [], habits = {}, last = null; const rows = [];
  for (const s of steps) {
    if (s.say) { last = parseCommand(s.say, { ...SITES[siteKey], learned, habits }); rows.push([s.phase, s.say, shape(last), want(s.expect)]); }
    else if (s.answer) learned = addLesson(learned, lessonFromAnswer(last.questions[0], s.answer.company));
    else if (s.teach) learned = addLesson(learned, makeLesson(s.teach.mark, s.teach.kind, s.teach.id || s.teach.value));
    else if (s.choose) habits = countChoice(habits, last, s.choose.company);
    else if (s.forget) learned = removeLesson(learned, s.forget);
  }
  return { rows, learned, habits };
};
describe('learning: a week on a site (written before the notebook was coded)', () => {
  const run = play('P9', LEARN);
  test.each(run.rows)('%s: %s', (phase, text, got, exp) => { expect(got).toEqual(exp); });
  test('the notebook at the end', () => {
    expect(run.rows.length).toBe(42);
    expect(run.learned.map((l) => `${l.phrase}>${l.id || l.value}`)).toEqual(['טארק>c-pa', 'גבס>finishes', 'הפינתי>b6', 'בוער>critical', 'רב בריך>c-dr', 'חוסרים>defects', 'טיח>finishes', 'זיו>c-gone']);
    expect(run.habits).toEqual({ 'electrical|b2': { 'c-el2': 3 } });
  });
});
describe('learning: a second stream (written after the notebook was frozen)', () => {
  const run = play(LEARN_HELD.site, LEARN_HELD.steps);
  test.each(run.rows)('%s: %s', (phase, text, got, exp) => { expect(got).toEqual(exp); });
  test('the notebook at the end', () => {
    expect(run.rows.length).toBe(28);
    expect(run.learned.map((l) => `${l.phrase}>${l.id || l.value}`)).toEqual(['אהרל׳ה>c-al', 'איטום גג>general', 'עוצר מסירה>critical', 'אורי>c-el1', 'צוות 3>c-fl', 'המגדל>b26', 'פרוטוקולים>handover']);
    expect(run.habits).toEqual({ 'electrical|b20': { 'c-el1': 3, 'c-el2': 1 } });
  });
});

describe('the notebook functions', () => {
  test('makeLesson refuses what is not a name of anything', () => {
    expect(makeLesson('של', 'company', 'c-pl')).toBe(null);                              // a filler word
    expect(makeLesson('3', 'building', 'b3')).toBe(null);                                // a bare number
    expect(makeLesson('', 'company', 'c-pl')).toBe(null);
    expect(makeLesson('   ', 'company', 'c-pl')).toBe(null);
    expect(makeLesson(null, 'company', 'c-pl')).toBe(null);
    expect(makeLesson('אחד שתיים שלוש ארבע חמש', 'company', 'c-pl')).toBe(null);          // more than four words
    expect(makeLesson('גבס', 'category', 'drywall')).toBe(null);                         // a category the app does not have
    expect(makeLesson('בוער', 'priority', 'urgent')).toBe(null);
    expect(makeLesson('חוסרים', 'page', 'nowhere')).toBe(null);
    expect(makeLesson('גבס', 'colour', 'x')).toBe(null);
    expect(makeLesson('גבס', 'category', '')).toBe(null);
  });
  test('makeLesson keeps the phrase as it was typed, without the punctuation around it', () => {
    expect(makeLesson(' סיני. ', 'company', 'c-fn')).toEqual({ phrase: 'סיני', kind: 'company', id: 'c-fn' });
    expect(makeLesson('"חוסרים"', 'page', 'defects')).toEqual({ phrase: 'חוסרים', kind: 'page', value: 'defects' });
    expect(makeLesson('איטום גג,', 'category', 'general')).toEqual({ phrase: 'איטום גג', kind: 'category', value: 'general' });
    expect(makeLesson('הפינתי', 'building', 'b6')).toEqual({ phrase: 'הפינתי', kind: 'building', id: 'b6' });
    expect(makeLesson('בוער', 'priority', 'critical')).toEqual({ phrase: 'בוער', kind: 'priority', value: 'critical' });
  });
  test('every category of the app can be taught, and only those', () => {
    for (const key of Object.keys(CATEGORY_TO_BUCKET)) expect(makeLesson('מילה', 'category', key)).toEqual({ phrase: 'מילה', kind: 'category', value: key });
    expect(Object.keys(CATEGORY_TO_BUCKET).length).toBe(17);
  });
  test('addLesson: one meaning per phrase — except several companies under one nickname', () => {
    let L = [];
    L = addLesson(L, makeLesson('סיני', 'company', 'c-fn')); L = addLesson(L, makeLesson('סיני', 'company', 'c-fl2')); expect(L.length).toBe(2);
    L = addLesson(L, makeLesson('סיני', 'company', 'c-fn')); expect(L.length).toBe(2);                                    // the same lesson twice is one lesson
    L = addLesson(L, makeLesson('גבס', 'category', 'finishes')); L = addLesson(L, makeLesson('גבס', 'category', 'general'));
    expect(L.filter((l) => l.phrase === 'גבס')).toEqual([{ phrase: 'גבס', kind: 'category', value: 'general' }]);          // the last one taught
    L = addLesson(L, makeLesson('גבס', 'company', 'c-fn')); expect(L.filter((l) => l.phrase === 'גבס')).toEqual([{ phrase: 'גבס', kind: 'company', id: 'c-fn' }]);
    L = addLesson(L, makeLesson('סיני', 'building', 'b1')); expect(L.filter((l) => l.phrase === 'סיני')).toEqual([{ phrase: 'סיני', kind: 'building', id: 'b1' }]);
    expect(addLesson(L, null)).toEqual(L); expect(addLesson(undefined, null)).toEqual([]);
  });
  test('removeLesson', () => {
    const M = addLesson(addLesson([], makeLesson('סיני', 'company', 'c-fn')), makeLesson('סיני', 'company', 'c-fl2'));
    expect(removeLesson(M, 'סיני', 'c-fn')).toEqual([{ phrase: 'סיני', kind: 'company', id: 'c-fl2' }]);                  // one crew of a shared nickname
    expect(removeLesson(M, 'סיני.')).toEqual([]);                                                                          // by the phrase as it is said
    expect(removeLesson(M, 'לא קיים')).toEqual(M); expect(removeLesson(undefined, 'סיני')).toEqual([]);
  });
  test('the list that was passed in is never changed', () => {
    const M = addLesson(addLesson([], makeLesson('סיני', 'company', 'c-fn')), makeLesson('סיני', 'company', 'c-fl2')); const before = JSON.stringify(M);
    addLesson(M, makeLesson('משהו אחר', 'company', 'c-el')); removeLesson(M, 'סיני'); expect(JSON.stringify(M)).toBe(before);
    const h = { 'electrical|b2': { 'c-el2': 1 } }; const hb = JSON.stringify(h);
    countChoice(h, parseCommand('בניין 2 דירה 1 חשמל שקע', SITES.P9), 'c-el2'); expect(JSON.stringify(h)).toBe(hb);
  });
  test('lessonFromAnswer: only an answer about a word teaches a word', () => {
    expect(lessonFromAnswer({ about: 'company', options: [] }, 'c-el')).toBe(null);
    expect(lessonFromAnswer(null, 'c-el')).toBe(null);
    expect(lessonFromAnswer({ about: 'building', said: '7' }, 'b7')).toBe(null);
    expect(lessonFromAnswer({ about: 'nickname', said: 'מוישה' }, 'c-pl')).toEqual({ phrase: 'מוישה', kind: 'company', id: 'c-pl' });
    expect(lessonFromAnswer({ about: 'company', said: 'מוישה' }, 'c-pl')).toEqual({ phrase: 'מוישה', kind: 'company', id: 'c-pl' });
  });
  test('countChoice: counted per trade (as the company list groups trades) and building', () => {
    const r0 = parseCommand('בניין 2 דירה 1 חשמל שקע', SITES.P9); const h1 = countChoice({}, r0, 'c-el2'); const h2 = countChoice(h1, r0, 'c-el2');
    expect(h1).toEqual({ 'electrical|b2': { 'c-el2': 1 } }); expect(h2).toEqual({ 'electrical|b2': { 'c-el2': 2 } });
    expect(countChoice(h2, { category: null, building: null }, 'c-el')).toEqual(h2); expect(countChoice(undefined, r0, null)).toEqual({});
    expect(countChoice({}, parseCommand('בניין 2 דירה 1 טיח סדק', SITES.P9), 'c-x')).toEqual({ 'structural|b2': { 'c-x': 1 } });
  });
  test('the sentence word by word, and which lessons it used', () => {
    const site = { ...SITES.P9, learned: [makeLesson('מוישה', 'company', 'c-pl'), makeLesson('בוער', 'priority', 'critical'), makeLesson('הפינתי', 'building', 'b6')] };
    const r = parseCommand('פתח ליקוי בבניין הפינתי, דירה 4, למוישה, נזילה מתחת לכיור, בוער.', site);
    expect(r.tokens.map((x) => `${x.w}:${x.k}`)).toEqual(['פתח:cmd', 'ליקוי:cmd', 'בבניין:place', 'הפינתי:place', ',:sep', 'דירה:place', '4:place', ',:sep', 'למוישה:who', ',:sep', 'נזילה:text', 'מתחת:text', 'לכיור:text', ',:sep', 'בוער:pri', ',:sep']);
    expect(r.used.slice().sort()).toEqual(['בוער', 'הפינתי', 'מוישה'].sort());
    expect(shape(r)).toEqual(want({ i: 'new', b: 'b6', u: 'b6-u4', cat: 'plumbing', pri: 'critical', co: 'c-pl', t: 'נזילה מתחת לכיור' }));
    const asked = parseCommand('סדק בטיח, בניין 2, דירה 6, קבלן גמרים. סיני.', SITES.P9);
    expect(asked.tokens.find((x) => x.w === 'סיני').k).toBe('ask'); expect(asked.used).toEqual([]);
    expect(asked.questions).toEqual([{ about: 'nickname', said: 'סיני', options: [{ id: 'c-fn', name: 'גמרי המרכז' }] }]);
    const lost = parseCommand('כמה ליקויים פתוחים יש בבניין 2', site); expect(lost.intent).toBe(null); expect(lost.used).toEqual([]); expect(lost.tokens.length).toBe(6);
  });
  test('a lesson changes nothing for a sentence that does not use it', () => {
    const lessons = [makeLesson('הפינתי', 'building', 'b3'), makeLesson('בוער', 'priority', 'critical'), makeLesson('מוישה', 'company', 'c-pl'), makeLesson('חוסרים', 'page', 'defects')];
    for (const [site, text] of ALL.filter((row) => row[0] === 'P1')) expect([text, shape(parseCommand(text, { ...SITES.P1, learned: lessons }))]).toEqual([text, shape(parseCommand(text, SITES.P1))]);
  });
  test('needsHelp: does it know when it did not really understand', () => {
    expect(needsHelp(parseCommand('כמה ליקויים פתוחים יש', SITES.P1))).toBe('not-understood');
    expect(needsHelp(parseCommand('תעביר אותי לדף בטיחות', SITES.P1))).toBe(null);
    expect(needsHelp(parseCommand('פתח ליקוי בניין 2 דירה 1 קבלן חשמל כבל חשמל קרוע', SITES.P1))).toBe(null);
    expect(needsHelp(parseCommand('פתח ליקוי בניין 3 דירה 4 קרמיקה שבורה בשירותים ריצוף', SITES.P1))).toBe('trade-word-at-edge');
    expect(needsHelp(parseCommand('תפתח לי בבקשה ליקוי חדש בבניין מספר 3 בדירה מספר 14 הקטגוריה היא אינסטלציה העדיפות גבוהה והתיאור הוא נזילה מתחת לכיור', SITES.P1))).toBe('form-word-in-text');
    expect(needsHelp(null)).toBe('not-understood');
  });
});
