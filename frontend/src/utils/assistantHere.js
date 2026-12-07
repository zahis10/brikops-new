// Where Viola stands, and what she is asked on top of it (#639): "רק הפתוחים", "בדירה 2", "בהמשך לזה …".
// The filtered list she opens is a page with its filter in the address, so the address of the page that is open IS what she remembers of the
// sentence before: nothing is kept anywhere. Here that address is read — and written — in one place:
//   a filter = { status, bucket, late, q, building, unit }   (building / unit = the objects of the project's structure, or null)
//   and, since #646, `company` — the company the list is narrowed to ({ id, name, … }, taskCompany.js) — only when it is narrowed to one: a filter with no company has no such field
// Pure functions, no React, no network.
import { BUCKET_LABELS, getBucketLabel } from './categoryBuckets';
import { findPlace, placeLabel } from './taskPlace';
import { companyOfAddress, companyLabel } from './taskCompany';

// the status chips of that page: the key it reads from the address -> how she says it
export const STATUS_LABELS = {
  pending_manager_approval: 'ממתינים לאישור מנהל', pending_contractor_proof: 'ממתינים להוכחת קבלן', returned_to_contractor: 'הוחזרו לקבלן', reopened: 'נפתחו מחדש',
  in_progress: 'בביצוע', assigned: 'שויכו', closed: 'סגורים', open: 'פתוחים',
};
export const SEARCHABLE = /^[א-תa-zA-Z0-9][א-תa-zA-Z0-9'׳״"]{1,39}$/;   // the one word she searches for: letters and digits only, 2-40 characters
const MAX_KEPT = 100;   // the text of the page's own search box, when she goes on from a list that has one: kept as it is, up to this length
export const NO_FILTER = { status: null, bucket: null, late: false, q: null, building: null, unit: null };
export const isEmpty = (f) => !f || !(f.status || f.bucket || f.late || f.q || f.building || f.unit || f.company);
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// The address of the list with this filter, and how she names it. The fields are always these, always in this order; an apartment is written
// by its id alone (it decides its building); a company comes last, by its id. The name follows the order the page itself writes "מסונן לפי: …":
// status, trade, company, place, late, word.
export function listAddress(f, projectId) {
  const p = new URLSearchParams();
  if (f.status) p.set('statusChip', f.status);
  if (f.bucket) p.set('bucket', f.bucket);
  if (f.late) p.set('overdue', 'true');
  if (f.q) p.set('q', f.q);
  if (f.unit) p.set('unit', f.unit.id); else if (f.building) p.set('building', f.building.id);
  if (f.company) p.set('company', f.company.id);
  const labels = [f.status && STATUS_LABELS[f.status], f.bucket && getBucketLabel(f.bucket), companyLabel(f.company), placeLabel(f.building, f.unit), f.late && 'באיחור', f.q && `"${f.q}"`].filter(Boolean).join(' · ');
  return { url: `/projects/${projectId}/tasks?${p.toString()}`, where: `רשימת הליקויים: ${labels}`, labels };
}

// The filter of the list she is asked from — only when the page that is open is that list of this project.
// Only what that page itself shows is read: one of the eight statuses, a bucket of the app, a building or an apartment that is in the
// structure of this project, the company the list is narrowed to (one of the companies of this project, structure.companies — or its id alone, named
// "חברה", when it is not among them: see companyOfAddress), and the text of its search box (which the manager may have typed himself — so it is kept
// as it is, as text, and written back encoded). Anything else in the address is simply not there for her.
//   -> a filter (it may be empty: the list with no filter) | null (another page)
export function hereFilter(here, structure, projectId) {
  if (!here || here.pathname !== `/projects/${projectId}/tasks`) return null;
  const p = new URLSearchParams(here.search || '');
  const status = p.get('statusChip'), bucket = p.get('bucket'), q = p.get('q');
  const { building, unit } = findPlace(structure, p.get('building'), p.get('unit'));
  const company = companyOfAddress(structure && structure.companies, p.get('company'));
  const f = { status: status && has(STATUS_LABELS, status) ? status : null, bucket: bucket && has(BUCKET_LABELS, bucket) ? bucket : null, late: p.get('overdue') === 'true', q: q && q.trim() && q.length <= MAX_KEPT && !/[\u0000-\u001f\u007f]/.test(q) ? q : null, building, unit };
  return company ? { ...f, company } : f;
}

// What was asked now on top of what the list already shows: every kind that was said replaces that kind, and the rest stays.
// A building that is said alone replaces an apartment too.
export function merge(base, f) {
  const out = { ...NO_FILTER, ...(base || {}) };
  if (f.status) out.status = f.status;
  if (f.bucket) out.bucket = f.bucket;
  if (f.late) out.late = true;
  if (f.q) out.q = f.q;
  if (f.unit) { out.unit = f.unit; out.building = f.building || null; } else if (f.building) { out.building = f.building; out.unit = null; }
  if (f.company) out.company = f.company;
  return out;
}
