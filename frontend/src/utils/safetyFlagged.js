// One safety list (#677): the regular defects of a project that are marked "בטיחות" are shown in the safety page too, in its tab "ליקויים", above the
// safety area's own defects (components/safety/SafetyFlaggedDefects.jsx). Nothing is copied: they stay regular defects, and a tap opens the defect's own page.
// This file is the pure part — what is asked of the server, what is kept of its answer, and the words. No React, no network.

// A regular defect that still needs handling. The same statuses the server counts as an open safety defect of an apartment (projects_router.py, #488).
export const OPEN_STATUSES = ['open', 'assigned', 'reopened', 'in_progress', 'pending_contractor_proof', 'pending_manager_approval', 'returned_to_contractor', 'waiting_verify'];
export const MAX_SHOWN = 50;
export const FIRST_SHOWN = 3;   // the group opens short, so that the safety area's own list stays in sight; the rest opens with one tap

// GET /api/tasks with these: the open defects of this project that are marked "בטיחות", the most urgent first (the server's own order).
export const flaggedParams = (projectId) => ({ project_id: projectId, is_safety: true, status_in: OPEN_STATUSES.join(','), limit: MAX_SHOWN });

// What is kept of the answer: only defects that are really marked and really open — whatever the server sent. `total` is the server's count when it is a
// sane one (there may be more than are shown), and never less than what is shown.
export const tidyFlagged = (data) => {
  const raw = data && Array.isArray(data.items) ? data.items : [];
  const items = raw.filter((t) => t && typeof t === 'object' && typeof t.id === 'string' && t.id && t.is_safety === true && OPEN_STATUSES.includes(t.status)).slice(0, MAX_SHOWN);
  if (items.length === 0) return { items: [], total: 0 };   // nothing to show: nothing to count
  const said = Number.isInteger(data.total) && data.total >= 0 ? data.total : 0;
  return { items, total: items.length === raw.length ? Math.max(said, items.length) : items.length };
};

export const STATUS_HE = {
  open: 'פתוח', assigned: 'שויך', reopened: 'נפתח מחדש', in_progress: 'בביצוע', pending_contractor_proof: 'ממתין להוכחת קבלן',
  pending_manager_approval: 'ממתין לאישור מנהל', returned_to_contractor: 'הוחזר לקבלן', waiting_verify: 'ממתין לאימות',
};
export const PRIORITY_HE = { critical: 'קריטי', high: 'גבוה', medium: 'בינוני', low: 'נמוך' };
// the colours of the three severities of the safety area's own defects (SafetyHomePage.js), so that the two groups read alike
export const PRIORITY_COLOR = { critical: 'bg-red-100 text-red-800', high: 'bg-amber-100 text-amber-800', medium: 'bg-blue-100 text-blue-800', low: 'bg-blue-100 text-blue-800' };

export const flaggedLine = (count) => {
  const n = Number.isInteger(count) && count > 0 ? count : 0;
  if (n === 0) return '';
  return n === 1 ? 'אחד פתוח' : `${n} פתוחים`;
};

// The rows that are on the screen: the first three, or all of them once "הצג את כל" was pressed.
export const shownOf = (items, all) => { const list = Array.isArray(items) ? items : []; return all ? list : list.slice(0, FIRST_SHOWN); };

// The day a defect was opened, as the safety list shows a day: 2026-12-26. Anything that is not a date is nothing.
export const dayOf = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : '');

// Where "back" of the defect's page leads: the same tab of the safety page.
export const backToSafety = (projectId) => `/projects/${projectId}/safety?tab=documents`;
