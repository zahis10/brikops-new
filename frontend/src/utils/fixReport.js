// The contractor's fix report — the screen "דיווח תיקון" (/tasks/<id>/fix). What the screen decides, apart from drawing it. No React and no texts here:
// the screen has the words (i18n, section fixReport), and this file says which of them.
// A contractor reports a fix by sending photos of it. The server (POST /tasks/<id>/contractor-proof) keeps them and moves the defect to "waiting for the
// manager's approval"; the manager then approves the fix, or sends it back to the contractor with a reason.

// the server takes a fix report in these states only (tasks_router.py, PROOF_ALLOWED_STATUSES)
export const REPORT_STATUSES = ['open', 'assigned', 'in_progress', 'pending_contractor_proof', 'returned_to_contractor'];
export const MAX_PHOTOS = 10;    // in one report
export const NOTE_MAX = 1000;    // letters in the note to the manager
const WAITING = 'pending_manager_approval';
const RETURNED = 'returned_to_contractor';
const RETURNED_WORDS = /^הוחזר לקבלן:\s*/;   // how the server opens the update that carries the manager's reason

const list = (v) => (Array.isArray(v) ? v : []);
const byTime = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''));

// is the user a contractor on this defect: the project says so, or he registered as one (with no defect read yet: what he registered as)
export const contractorOf = (task, user) => (!!task && task.user_project_role === 'contractor') || (!!user && user.role === 'contractor');

// May this user report a fix of `task` now? -> null when he may. Otherwise why not: 'not_yours' (he is not a contractor of this defect),
// 'waiting' (a report was sent and the manager has not decided), 'closed', or 'state' (any other state the server would refuse).
// The same rule as the defect page and the server: a contractor, and the defect is his own or his company's.
export const blockedBy = (task, user) => {
  if (!task) return 'state';
  const his = (!!user && !!user.id && task.assignee_id === user.id) || task.is_company_member === true;
  if (!contractorOf(task, user) || !his) return 'not_yours';
  if (task.status === WAITING) return 'waiting';
  if (task.status === 'closed' || task.status === 'approved') return 'closed';
  return REPORT_STATUSES.includes(task.status) ? null : 'state';
};

// an update of the defect that is a picture (the defect page's own rule)
const isPicture = (u) => {
  if (!u || u.update_type !== 'attachment' || !u.attachment_url) return false;
  const type = String(u.content_type || '').toLowerCase(), name = String(u.file_name || u.content || '').toLowerCase();
  if (name.endsWith('.bin') || name.endsWith('.txt')) return false;
  return !type || type.startsWith('image/');
};

// The pictures that show what has to be fixed, the oldest first: the ones the defect was opened with. A fix report's own pictures are left out — the
// server marks them with the state they moved the defect to — and so is anything this user added himself.
export const sourcePhotos = (updates, userId) => list(updates)
  .filter((u) => isPicture(u) && !u.new_status && (!userId || u.user_id !== userId))
  .sort(byTime)
  .map((u) => u.attachment_url);

// The reason the manager gave when he sent the fix back, in his words ('' when the defect was not sent back, or when he wrote none)
export const returnReason = (task, updates) => {
  if (!task || task.status !== RETURNED) return '';
  const last = list(updates).filter((u) => u && u.update_type === 'status_change' && u.new_status === RETURNED).sort(byTime).pop();
  return last ? String(last.content || '').replace(RETURNED_WORDS, '').trim() : '';
};

// What went wrong with a sending -> { kind, detail }. kind: 'timeout' | 'offline' (no answer came) | 'refused' (the server said why, in Hebrew, and
// `detail` has its words) | 'server' (anything else)
export const failureOf = (err) => {
  if (err && (err.code === 'ECONNABORTED' || /timeout/i.test(String(err.message || '')))) return { kind: 'timeout', detail: '' };
  const res = err && err.response;
  if (!res) return { kind: 'offline', detail: '' };
  const detail = res.data && typeof res.data.detail === 'string' ? res.data.detail.trim() : '';
  if (res.status >= 500 || !/[\u0590-\u05FF]/.test(detail)) return { kind: 'server', detail: '' };
  return { kind: 'refused', detail: detail.slice(0, 300) };
};

// no answer came: the report may have arrived all the same
export const mayHaveArrived = (failure) => !!failure && (failure.kind === 'timeout' || failure.kind === 'offline');
// the defect as the server has it now says the report is in
export const isWaiting = (task) => !!task && task.status === WAITING;

// how many more photos this report takes
export const roomFor = (count) => Math.max(0, MAX_PHOTOS - (Number.isInteger(count) && count > 0 ? count : 0));

// Where the screen returns to: the page it was opened from when that page said so (the contractor's home passes its own address — an address inside
// the app only). Otherwise the project of the defect: for a contractor his own page of it, for anyone else the project's first page.
export const homeOf = (task, returnTo, contractor = true) => {
  if (typeof returnTo === 'string' && /^\/(?!\/)/.test(returnTo) && !returnTo.includes('\\')) return returnTo;
  if (!task || !task.project_id) return '/projects';
  return contractor ? `/projects/${task.project_id}?src=contractor` : `/projects/${task.project_id}`;
};

// the address of the screen for one defect
export const fixAddress = (taskId) => `/tasks/${encodeURIComponent(String(taskId))}/fix`;
