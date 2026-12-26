// What lowers the safety score (#678b): the four parts of the score, each with the points it took and with what those points are made of, in words.
// Zahi, 26.12: "חשוב שיובן למשתמש מה מוריד לו את באחוזי בטיחות". The numbers are the server's own (GET /api/safety/<project>/score, `breakdown`); since #678a
// the open defects include the regular defects that are marked "בטיחות", and `flagged_task_counts` says how many of them there are.
// This file is the pure part — the words and the numbers. No React, no network. Shown by components/safety/SafetyScoreReasons.jsx.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const count = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
const part = (v) => (v && typeof v === 'object' ? v : {});

// Points as they are said: "39" for a whole number, "1.5" for a half.
export const pointsText = (v) => { const n = num(v); return Number.isInteger(n) ? String(n) : n.toFixed(1); };

// "ירדו 39 נקודות מתוך 40": the points that went down, and the most this part can take. A part that took nothing says so.
// Zahi, 26.12, on staging: "רצוי שיהיה רשום ירדו 26 נקודות ולא רק ירדו 26 זה יותר ברור" — so the word is always there (#678c).
export const pointsLine = (points, max) => {
  const p = num(points);
  if (p === 0) return 'לא ירדו נקודות';
  const went = p === 1 ? 'ירדה נקודה אחת' : `ירדו ${pointsText(p)} נקודות`;
  return num(max) > 0 ? `${went} מתוך ${pointsText(max)}` : went;
};

// The width of the bar of a part, in percent.
export const share = (points, max) => (num(max) > 0 ? Math.min(100, (num(points) / num(max)) * 100) : 0);

export const defectsWhy = (counts, flagged) => {
  const c = part(counts);
  const severe = count(c.sev3);
  const total = severe + count(c.sev2) + count(c.sev1);
  if (total === 0) return 'אין ליקויים פתוחים.';
  const marked = Math.min(total, count(part(flagged).total));
  let text = total === 1 ? 'ליקוי אחד פתוח' : `${total} ליקויים פתוחים`;
  if (severe > 0) text += total === 1 ? ', והוא חמור' : severe === 1 ? ', מהם אחד חמור' : severe === total ? ', כולם חמורים' : `, מהם ${severe} חמורים`;
  text += '.';
  if (marked === 0) return text;
  if (total === 1) return `${text} זה ליקוי רגיל שסומן "בטיחות".`;
  if (marked === total) return `${text} כולם ליקויים רגילים שסומנו "בטיחות".`;
  return marked === 1 ? `${text} אחד מהם ליקוי רגיל שסומן "בטיחות".` : `${text} ${marked} מהם ליקויים רגילים שסומנו "בטיחות".`;
};

export const tasksWhy = (overdue) => {
  const n = count(part(overdue).total);
  if (n === 0) return 'אין משימות באיחור.';
  return n === 1 ? 'משימה אחת באיחור.' : `${n} משימות באיחור.`;
};

// without: workers with no training at all; missing: workers who lack a required training that is in force.
export const trainingWhy = (without, missing) => {
  const w = count(without), m = count(missing);
  const parts = [];
  if (w > 0) parts.push(w === 1 ? 'עובד אחד בלי שום הדרכה' : `${w} עובדים בלי שום הדרכה`);
  if (m > 0) parts.push(m === 1 ? 'לעובד אחד חסרה הדרכת חובה בתוקף' : `ל-${m} עובדים חסרה הדרכת חובה בתוקף`);
  return parts.length ? `${parts.join(', ו')}.` : 'אין הדרכות חסרות.';
};

export const incidentsWhy = (incidents) => {
  const n = count(part(incidents).total);
  if (n === 0) return 'אין אירועים ב-90 הימים האחרונים.';
  return n === 1 ? 'אירוע אחד ב-90 הימים האחרונים.' : `${n} אירועים ב-90 הימים האחרונים.`;
};

// The four rows, in the order of the page. `tab` is the tab of the safety page that holds the list behind the row.
export const reasons = (breakdown) => {
  const b = part(breakdown), caps = part(b.caps);
  const row = (key, label, tab, color, points, max, why) => ({ key, label, tab, color, points: num(points), max: num(max), why });
  return [
    row('defects', 'ליקויים פתוחים', 'documents', 'bg-red-500', b.doc_penalty, caps.doc_max, defectsWhy(b.doc_counts, b.flagged_task_counts)),
    row('tasks', 'משימות באיחור', 'tasks', 'bg-amber-500', b.task_penalty, caps.task_max, tasksWhy(b.overdue_task_counts)),
    row('training', 'הדרכות', 'workers', 'bg-blue-500', b.training_penalty, caps.training_max, trainingWhy(b.workers_without_training, b.workers_with_expired_training)),
    row('incidents', 'אירועים', 'incidents', 'bg-fuchsia-500', b.incident_penalty, caps.incident_max, incidentsWhy(b.incidents_last_90d)),
  ];
};
