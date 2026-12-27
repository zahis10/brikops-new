// The manager's fix review — the screen "בדיקת תיקון" (/tasks/<id>/review). What the screen decides, apart from drawing it. No React and no texts here:
// the screen has the words (i18n, section fixReview), and this file says which of them.
// A contractor reports a fix with photos (POST /tasks/<id>/contractor-proof), and the defect then waits for a manager. The manager approves the fix —
// the defect closes — or sends it back to the contractor with a reason (POST /tasks/<id>/manager-decision).

export const WAITING = 'pending_manager_approval';
export const RETURNED = 'returned_to_contractor';
export const REASON_MAX = 500;    // letters in the reason of a return
const MANAGERS = ['project_manager', 'management_team'];    // who the server lets decide (MANAGEMENT_ROLES)
const NO_NOTE = 'הוכחת תיקון הועלתה';    // what the server writes on a report whose contractor wrote no note
const RETURNED_WORDS = /^הוחזר לקבלן:\s*/;    // how the server opens the update that carries the manager's reason

const list = (v) => (Array.isArray(v) ? v : []);
const byTime = (a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''));

// an update of the defect that is a picture (the defect page's own rule)
const isPicture = (u) => {
  if (!u || u.update_type !== 'attachment' || !u.attachment_url) return false;
  const type = String(u.content_type || '').toLowerCase(), name = String(u.file_name || u.content || '').toLowerCase();
  if (name.endsWith('.bin') || name.endsWith('.txt')) return false;
  return !type || type.startsWith('image/');
};
const isReturn = (u) => !!u && u.update_type === 'status_change' && u.new_status === RETURNED;

// May this user decide on the fix of `task` now? -> null when he may. Otherwise why not: 'not_manager' (the decision is a manager's), 'closed',
// 'sent_back' (the fix was sent back and no new report came), or 'state' (no fix report waits). The same rule as the defect page and the server.
export const blockedBy = (task) => {
  if (!task) return 'state';
  if (!MANAGERS.includes(task.user_project_role)) return 'not_manager';
  if (task.status === WAITING) return null;
  if (task.status === 'closed' || task.status === 'approved') return 'closed';
  return task.status === RETURNED ? 'sent_back' : 'state';
};

// "לפני": the pictures the defect was opened with, the oldest first. A fix report's pictures are left out — the server marks them with the state
// they moved the defect to.
export const beforePhotos = (updates) => list(updates).filter((u) => isPicture(u) && !u.new_status).sort(byTime).map((u) => u.attachment_url);

// The fix reports of the defect, the oldest first. One report is the pictures a contractor sent together: { at, by, note, photos }
export const reports = (updates) => {
  const found = new Map();
  list(updates).filter((u) => isPicture(u) && u.new_status === WAITING).sort(byTime).forEach((u) => {
    const key = `${u.created_at || ''}|${u.user_id || ''}`;
    const note = String(u.content || '').trim();
    if (!found.has(key)) found.set(key, { at: u.created_at || '', by: String(u.user_name || '').trim(), note: note === NO_NOTE ? '' : note, photos: [] });
    found.get(key).photos.push(u.attachment_url);
  });
  return [...found.values()];
};

// "אחרי": the report the manager is asked about — the last one (null when there is none)
export const lastReport = (updates) => reports(updates).pop() || null;

// how many times this fix was sent back so far
export const timesReturned = (updates) => list(updates).filter(isReturn).length;

// What the manager asked for the last time he sent the fix back, in his words ('' when he never did, or wrote nothing)
export const lastAsked = (updates) => {
  const last = list(updates).filter(isReturn).sort(byTime).pop();
  return last ? String(last.content || '').replace(RETURNED_WORDS, '').trim() : '';
};

// What went wrong with a decision: 'timeout' | 'offline' (no answer came) | 'forbidden' | 'server' (anything else — the server's own words for these
// are in English, so the screen says its own)
export const failureOf = (err) => {
  if (err && (err.code === 'ECONNABORTED' || /timeout/i.test(String(err.message || '')))) return 'timeout';
  const res = err && err.response;
  if (!res) return 'offline';
  return res.status === 403 ? 'forbidden' : 'server';
};

// A decision whose answer did not come may have arrived all the same: what the defect, as the server has it now, says about `decision`
// -> 'approved' | 'returned' | null (it did not arrive, or the defect is in a state this decision does not lead to)
export const arrived = (decision, task) => {
  if (!task) return null;
  if (decision === 'approve') return task.status === 'closed' || task.status === 'approved' ? 'approved' : null;
  return decision === 'reject' && task.status === RETURNED ? 'returned' : null;
};

// the reason as it is sent: trimmed, and no longer than the screen allows
export const cleanReason = (text) => String(text || '').trim().slice(0, REASON_MAX);

// the address of the screen for one defect
export const reviewAddress = (taskId) => `/tasks/${encodeURIComponent(String(taskId))}/review`;

// the list of the defects whose fix waits for a manager, in the project of this defect — where he goes on to the next one
export const waitingList = (task) => (task && task.project_id ? `/projects/${task.project_id}/tasks?statusChip=${WAITING}` : '/projects');
