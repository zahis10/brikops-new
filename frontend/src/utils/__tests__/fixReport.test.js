import { REPORT_STATUSES, MAX_PHOTOS, NOTE_MAX, blockedBy, contractorOf, sourcePhotos, returnReason, failureOf, mayHaveArrived, isWaiting, roomFor, homeOf, fixAddress } from '../fixReport';

const ME = { id: 'u-1', role: 'contractor' };
const task = (more) => ({ id: 't-1', project_id: 'P1', status: 'assigned', assignee_id: 'u-1', user_project_role: 'contractor', is_company_member: false, ...more });
const pic = (more) => ({ update_type: 'attachment', attachment_url: 'https://files/a.jpg', user_id: 'u-pm', created_at: '2026-12-20T08:00:00+00:00', ...more });

describe('the contractor\'s fix report', () => {
  test('the states that take a report are the server\'s own list', () => {
    expect(REPORT_STATUSES).toEqual(['open', 'assigned', 'in_progress', 'pending_contractor_proof', 'returned_to_contractor']);
    expect(MAX_PHOTOS).toBe(10);
    expect(NOTE_MAX).toBe(1000);
  });

  test('a contractor may report on his own defect, and on a defect of his company', () => {
    for (const status of REPORT_STATUSES) expect(blockedBy(task({ status }), ME)).toBe(null);
    expect(blockedBy(task({ assignee_id: 'u-2', is_company_member: true }), ME)).toBe(null);
    // the project says he is a contractor here, whatever he registered as
    expect(blockedBy(task({ user_project_role: 'contractor' }), { id: 'u-1', role: 'project_manager' })).toBe(null);
    // he registered as a contractor, and the defect is his
    expect(blockedBy(task({ user_project_role: 'none' }), ME)).toBe(null);
  });

  test('nobody else may: not a manager, not a contractor the defect is not his', () => {
    expect(blockedBy(task({ user_project_role: 'project_manager' }), { id: 'u-1', role: 'project_manager' })).toBe('not_yours');
    expect(blockedBy(task({ assignee_id: 'u-2' }), ME)).toBe('not_yours');
    expect(blockedBy(task({ assignee_id: 'u-2', is_company_member: 'yes' }), ME)).toBe('not_yours');
    // a defect with nobody on it is not "his" because he has no id either
    expect(blockedBy(task({ assignee_id: undefined }), { role: 'contractor' })).toBe('not_yours');
    expect(blockedBy(task({ assignee_id: null }), null)).toBe('not_yours');
    // who he is comes before the state: a stranger is not told the defect waits or is closed
    expect(blockedBy(task({ assignee_id: 'u-2', status: 'closed' }), ME)).toBe('not_yours');
    expect(blockedBy(task({ assignee_id: 'u-2', status: 'pending_manager_approval' }), ME)).toBe('not_yours');
  });

  test('a defect that waits for the manager, a closed one, and any other state', () => {
    expect(blockedBy(task({ status: 'pending_manager_approval' }), ME)).toBe('waiting');
    expect(blockedBy(task({ status: 'closed' }), ME)).toBe('closed');
    expect(blockedBy(task({ status: 'approved' }), ME)).toBe('closed');
    for (const status of ['waiting_verify', 'reopened', 'something_new', '', undefined]) expect(blockedBy(task({ status }), ME)).toBe('state');
    expect(blockedBy(null, ME)).toBe('state');
    expect(blockedBy(undefined, ME)).toBe('state');
  });

  test('the pictures of what has to be fixed: the opening ones, the oldest first', () => {
    const updates = [
      pic({ attachment_url: 'https://files/second.jpg', created_at: '2026-12-21T08:00:00+00:00' }),
      pic({ attachment_url: 'https://files/first.jpg' }),
      { update_type: 'status_change', new_status: 'assigned', created_at: '2026-12-20T09:00:00+00:00' },
      { update_type: 'comment', content: 'x', attachment_url: 'https://files/no.jpg' },
    ];
    expect(sourcePhotos(updates, 'u-1')).toEqual(['https://files/first.jpg', 'https://files/second.jpg']);
  });

  test('a fix report\'s own pictures, his own uploads, and files that are not pictures are left out', () => {
    const updates = [
      pic({ attachment_url: 'https://files/proof.jpg', user_id: 'u-9', old_status: 'assigned', new_status: 'pending_manager_approval' }),
      pic({ attachment_url: 'https://files/mine.jpg', user_id: 'u-1' }),
      pic({ attachment_url: 'https://files/doc.pdf', content_type: 'application/pdf' }),
      pic({ attachment_url: 'https://files/x.bin', file_name: 'X.BIN' }),
      pic({ attachment_url: 'https://files/notes', content: 'notes.txt' }),
      pic({ attachment_url: '' }),
      pic({ attachment_url: 'https://files/ok.png', content_type: 'IMAGE/PNG', file_name: 'ok.png' }),
      null,
    ];
    expect(sourcePhotos(updates, 'u-1')).toEqual(['https://files/ok.png']);
    // with nobody signed in, nothing is "his own"
    expect(sourcePhotos([pic({ user_id: 'u-1' })], undefined)).toEqual(['https://files/a.jpg']);
    expect(sourcePhotos([pic({ user_id: undefined })], undefined)).toEqual(['https://files/a.jpg']);
    expect(sourcePhotos(null, 'u-1')).toEqual([]);
    expect(sourcePhotos({}, 'u-1')).toEqual([]);
  });

  test('the manager\'s reason, in his words, for a defect that was sent back', () => {
    const back = (content, at) => ({ update_type: 'status_change', new_status: 'returned_to_contractor', content, created_at: at });
    const updates = [back('הוחזר לקבלן: הסיליקון לא אחיד', '2026-12-22T10:00:00+00:00'), back('הוחזר לקבלן:  עדיין נוזל ', '2026-12-24T10:00:00+00:00'),
      { update_type: 'status_change', new_status: 'pending_manager_approval', content: 'הוחזר לקבלן: לא זה', created_at: '2026-12-25T10:00:00+00:00' },
      { update_type: 'comment', new_status: 'returned_to_contractor', content: 'הוחזר לקבלן: גם לא זה', created_at: '2026-12-26T10:00:00+00:00' }];
    expect(returnReason(task({ status: 'returned_to_contractor' }), updates)).toBe('עדיין נוזל');
    // only for a defect that is sent back now
    expect(returnReason(task({ status: 'assigned' }), updates)).toBe('');
    expect(returnReason(task({ status: 'returned_to_contractor' }), [])).toBe('');
    expect(returnReason(task({ status: 'returned_to_contractor' }), null)).toBe('');
    expect(returnReason(null, updates)).toBe('');
    // words that do not open the server's way are kept whole
    expect(returnReason(task({ status: 'returned_to_contractor' }), [back('לתקן שוב', '2026-12-26T10:00:00+00:00')])).toBe('לתקן שוב');
    expect(returnReason(task({ status: 'returned_to_contractor' }), [back(undefined, '2026-12-26T10:00:00+00:00')])).toBe('');
  });

  test('what went wrong with a sending', () => {
    expect(failureOf({ code: 'ECONNABORTED', message: 'timeout of 120000ms exceeded' })).toEqual({ kind: 'timeout', detail: '' });
    expect(failureOf({ message: 'Timeout of 120000ms exceeded' })).toEqual({ kind: 'timeout', detail: '' });
    expect(failureOf({ message: 'Network Error' })).toEqual({ kind: 'offline', detail: '' });
    expect(failureOf(undefined)).toEqual({ kind: 'offline', detail: '' });
    expect(failureOf({ response: { status: 500, data: { detail: 'שגיאה' } } })).toEqual({ kind: 'server', detail: '' });
    expect(failureOf({ response: { status: 502 } })).toEqual({ kind: 'server', detail: '' });
    // the server's own words are shown only when they are in Hebrew
    expect(failureOf({ response: { status: 400, data: { detail: ' לא ניתן לסגור — הליקוי שייך לקטגוריה אחרת. פנה למנהל. ' } } }))
      .toEqual({ kind: 'refused', detail: 'לא ניתן לסגור — הליקוי שייך לקטגוריה אחרת. פנה למנהל.' });
    expect(failureOf({ response: { status: 413, data: { detail: 'קובץ גדול מדי (מקסימום 50MB)' } } })).toEqual({ kind: 'refused', detail: 'קובץ גדול מדי (מקסימום 50MB)' });
    expect(failureOf({ response: { status: 400, data: { detail: 'At least one proof file is required' } } })).toEqual({ kind: 'server', detail: '' });
    expect(failureOf({ response: { status: 422, data: { detail: [{ msg: 'field required' }] } } })).toEqual({ kind: 'server', detail: '' });
    expect(failureOf({ response: { status: 403, data: {} } })).toEqual({ kind: 'server', detail: '' });
    // words are shown only when the server sent them as one sentence
    expect(failureOf({ response: { status: 422, data: { detail: ['שדה חובה'] } } })).toEqual({ kind: 'server', detail: '' });
    expect(failureOf({ response: { status: 400, data: { detail: 'א'.repeat(400) } } }).detail).toHaveLength(300);
  });

  test('a report may have arrived only when no answer came, and the defect says so itself', () => {
    expect(mayHaveArrived({ kind: 'timeout' })).toBe(true);
    expect(mayHaveArrived({ kind: 'offline' })).toBe(true);
    expect(mayHaveArrived({ kind: 'refused' })).toBe(false);
    expect(mayHaveArrived({ kind: 'server' })).toBe(false);
    expect(mayHaveArrived(null)).toBe(false);
    expect(isWaiting({ status: 'pending_manager_approval' })).toBe(true);
    expect(isWaiting({ status: 'assigned' })).toBe(false);
    expect(isWaiting(null)).toBe(false);
  });

  test('room for photos in one report', () => {
    expect(roomFor(0)).toBe(10);
    expect(roomFor(3)).toBe(7);
    expect(roomFor(10)).toBe(0);
    expect(roomFor(14)).toBe(0);
    expect(roomFor(-2)).toBe(10);
    expect(roomFor(undefined)).toBe(10);
  });

  test('where the screen returns to: the page that opened it, inside the app only', () => {
    const t1 = { project_id: 'P1' };
    expect(homeOf(t1, '/')).toBe('/');
    expect(homeOf(t1, '/tasks/t-1')).toBe('/tasks/t-1');
    expect(homeOf(t1, undefined)).toBe('/projects/P1?src=contractor');
    expect(homeOf(t1, '')).toBe('/projects/P1?src=contractor');
    for (const bad of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil.example', 'tasks', 7, null, {}, ['/tasks/t-1']]) expect(homeOf(t1, bad)).toBe('/projects/P1?src=contractor');
    expect(homeOf(null, undefined)).toBe('/projects');
    expect(homeOf({}, '//evil.example')).toBe('/projects');
    // someone who is not a contractor goes to the project's first page, not to a contractor's
    expect(homeOf(t1, undefined, false)).toBe('/projects/P1');
    expect(homeOf(t1, '/tasks/t-1', false)).toBe('/tasks/t-1');
    expect(homeOf(null, undefined, false)).toBe('/projects');
  });

  test('who is a contractor on a defect', () => {
    expect(contractorOf({ user_project_role: 'contractor' }, { role: 'project_manager' })).toBe(true);
    expect(contractorOf({ user_project_role: 'project_manager' }, { role: 'contractor' })).toBe(true);
    expect(contractorOf({ user_project_role: 'project_manager' }, { role: 'project_manager' })).toBe(false);
    expect(contractorOf(null, { role: 'contractor' })).toBe(true);
    expect(contractorOf(null, { role: 'viewer' })).toBe(false);
    expect(contractorOf(null, null)).toBe(false);
  });

  test('the address of the screen', () => {
    expect(fixAddress('t-16')).toBe('/tasks/t-16/fix');
    expect(fixAddress('2f0c9a1e-77aa-4c1b-9a51-0b9d3c2e1f00')).toBe('/tasks/2f0c9a1e-77aa-4c1b-9a51-0b9d3c2e1f00/fix');
    expect(fixAddress('a/b?c')).toBe('/tasks/a%2Fb%3Fc/fix');
    expect(fixAddress(12)).toBe('/tasks/12/fix');
  });
});
