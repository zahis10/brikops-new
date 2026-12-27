import {
  WAITING, RETURNED, REASON_MAX, blockedBy, beforePhotos, reports, lastReport, timesReturned, lastAsked,
  failureOf, arrived, cleanReason, reviewAddress, waitingList,
} from '../fixReview';

const task = (status, role = 'project_manager', more) => ({ id: 't1', project_id: 'P1', status, user_project_role: role, ...more });
const pic = (url, at, more) => ({ update_type: 'attachment', attachment_url: url, created_at: at, user_id: 'pm', user_name: 'מנהל', content: '', ...more });
const proof = (url, at, more) => pic(url, at, { user_id: 'c1', user_name: 'אהרון לוי', content: 'הוכחת תיקון הועלתה', old_status: 'assigned', new_status: 'pending_manager_approval', ...more });
const sentBack = (at, reason) => ({ update_type: 'status_change', content: `הוחזר לקבלן: ${reason}`, old_status: 'pending_manager_approval', new_status: 'returned_to_contractor', created_at: at, user_id: 'pm' });

describe('the manager\'s fix review: who decides, and when', () => {
  test('the states the server knows', () => {
    expect(WAITING).toBe('pending_manager_approval');
    expect(RETURNED).toBe('returned_to_contractor');
    expect(REASON_MAX).toBe(500);
  });

  test('a manager of the project decides on a fix that waits', () => {
    expect(blockedBy(task('pending_manager_approval', 'project_manager'))).toBeNull();
    expect(blockedBy(task('pending_manager_approval', 'management_team'))).toBeNull();
  });

  test('anyone else does not, whatever the state', () => {
    for (const role of ['contractor', 'viewer', 'none', 'owner', 'super_admin', '', undefined, null]) {
      expect(blockedBy({ id: 't1', status: 'pending_manager_approval', user_project_role: role })).toBe('not_manager');
      expect(blockedBy({ id: 't1', status: 'closed', user_project_role: role })).toBe('not_manager');
    }
    expect(blockedBy({ id: 't1', status: 'pending_manager_approval' })).toBe('not_manager');
  });

  test('a defect that does not wait says why there is nothing to decide', () => {
    expect(blockedBy(task('closed'))).toBe('closed');
    expect(blockedBy(task('approved'))).toBe('closed');
    expect(blockedBy(task('returned_to_contractor'))).toBe('sent_back');
    for (const status of ['open', 'assigned', 'in_progress', 'pending_contractor_proof', 'reopened', 'waiting_verify', 'something_new', '', undefined]) expect(blockedBy(task(status))).toBe('state');
    expect(blockedBy(null)).toBe('state');
    expect(blockedBy(undefined)).toBe('state');
  });
});

describe('the manager\'s fix review: "לפני" and "אחרי"', () => {
  const updates = [
    proof('after-2.jpg', '2026-12-26T10:00:00', { content: '  החלפתי את הגלגלים.  ' }),
    pic('before-2.jpg', '2026-12-20T08:00:05'),
    { update_type: 'comment', content: 'הערה', created_at: '2026-12-21T08:00:00' },
    pic('before-1.jpg', '2026-12-20T08:00:00'),
    proof('after-1.jpg', '2026-12-26T10:00:00', { content: '  החלפתי את הגלגלים.  ' }),
    proof('old-after.jpg', '2026-12-22T09:00:00'),
    sentBack('2026-12-23T09:00:00', 'עדיין נתקע'),
  ];

  test('"לפני" is what the defect was opened with, the oldest first, without the pictures of a fix report', () => {
    expect(beforePhotos(updates)).toEqual(['before-1.jpg', 'before-2.jpg']);
    expect(beforePhotos([proof('a.jpg', '1')])).toEqual([]);
  });

  test('what is not a picture is left out', () => {
    expect(beforePhotos([pic('', '1'), pic('x.pdf', '2', { content_type: 'application/pdf' }), pic('y', '3', { file_name: 'data.BIN' }), pic('z', '4', { content: 'notes.txt' }),
      { update_type: 'status_change', attachment_url: 'q.jpg', created_at: '5' }, null, pic('ok.jpg', '6', { content_type: 'IMAGE/JPEG' })])).toEqual(['ok.jpg']);
    expect(beforePhotos(null)).toEqual([]);
    expect(beforePhotos('x')).toEqual([]);
  });

  test('a fix report is the pictures that were sent together, with who sent them, when, and his note', () => {
    expect(reports(updates)).toEqual([
      { at: '2026-12-22T09:00:00', by: 'אהרון לוי', note: '', photos: ['old-after.jpg'] },
      { at: '2026-12-26T10:00:00', by: 'אהרון לוי', note: 'החלפתי את הגלגלים.', photos: ['after-2.jpg', 'after-1.jpg'] },
    ]);
  });

  test('two contractors who reported at the same moment are two reports', () => {
    const two = reports([proof('a.jpg', '5'), proof('b.jpg', '5', { user_id: 'c2', user_name: ' דוד ' })]);
    expect(two.map((r) => [r.by, r.photos])).toEqual([['אהרון לוי', ['a.jpg']], ['דוד', ['b.jpg']]]);
  });

  test('the words the server writes when the contractor wrote nothing are not a note', () => {
    expect(reports([proof('a.jpg', '1')])[0].note).toBe('');
    expect(reports([proof('a.jpg', '1', { content: 'הוכחת תיקון הועלתה.' })])[0].note).toBe('הוכחת תיקון הועלתה.');
    expect(reports([proof('a.jpg', '1', { content: null, user_name: null, created_at: null })])[0]).toEqual({ at: '', by: '', note: '', photos: ['a.jpg'] });
  });

  test('"אחרי" is the last report', () => {
    expect(lastReport(updates).photos).toEqual(['after-2.jpg', 'after-1.jpg']);
    expect(lastReport([pic('before.jpg', '1')])).toBeNull();
    expect(lastReport([])).toBeNull();
    expect(lastReport(undefined)).toBeNull();
  });

  test('a picture is a fix report only when it moved the defect to waiting', () => {
    expect(reports([pic('a.jpg', '1', { new_status: 'closed' })])).toEqual([]);
    expect(beforePhotos([pic('a.jpg', '1', { new_status: 'closed' })])).toEqual([]);
  });
});

describe('the manager\'s fix review: a fix that was sent back before', () => {
  test('how many times, and what he asked for the last time', () => {
    const updates = [sentBack('2026-12-25T09:00:00', 'להשלים סיליקון'), sentBack('2026-12-23T09:00:00', 'עדיין נתקע'), proof('a.jpg', '2026-12-26T10:00:00')];
    expect(timesReturned(updates)).toBe(2);
    expect(lastAsked(updates)).toBe('להשלים סיליקון');
  });

  test('a fix that was never sent back', () => {
    expect(timesReturned([proof('a.jpg', '1'), { update_type: 'status_change', new_status: 'closed', content: 'x' }])).toBe(0);
    expect(lastAsked([proof('a.jpg', '1')])).toBe('');
    expect(timesReturned(null)).toBe(0);
    expect(lastAsked(null)).toBe('');
  });

  test('the reason is the manager\'s words, without the server\'s opening', () => {
    expect(lastAsked([{ update_type: 'status_change', new_status: 'returned_to_contractor', content: 'הוחזר לקבלן:   שורה אחת\nשורה שנייה  ', created_at: '1' }])).toBe('שורה אחת\nשורה שנייה');
    expect(lastAsked([{ update_type: 'status_change', new_status: 'returned_to_contractor', content: 'הוחזר לקבלן: ', created_at: '1' }])).toBe('');
    expect(lastAsked([{ update_type: 'status_change', new_status: 'returned_to_contractor', created_at: '1' }])).toBe('');
    expect(lastAsked([{ update_type: 'comment', new_status: 'returned_to_contractor', content: 'הוחזר לקבלן: לא', created_at: '1' }])).toBe('');
  });
});

describe('the manager\'s fix review: the decision on its way', () => {
  test('what went wrong with a decision', () => {
    expect(failureOf({ code: 'ECONNABORTED' })).toBe('timeout');
    expect(failureOf(new Error('timeout of 30000ms exceeded'))).toBe('timeout');
    expect(failureOf(new Error('Network Error'))).toBe('offline');
    expect(failureOf(undefined)).toBe('offline');
    expect(failureOf({ response: { status: 403, data: { detail: 'Only management team or PM can approve/reject tasks' } } })).toBe('forbidden');
    for (const status of [400, 404, 409, 422, 429, 500, 502]) expect(failureOf({ response: { status, data: { detail: 'x' } } })).toBe('server');
  });

  test('a decision whose answer was lost: the defect says whether it arrived', () => {
    expect(arrived('approve', task('closed'))).toBe('approved');
    expect(arrived('approve', task('approved'))).toBe('approved');
    expect(arrived('reject', task('returned_to_contractor'))).toBe('returned');
    expect(arrived('approve', task('returned_to_contractor'))).toBeNull();
    expect(arrived('reject', task('closed'))).toBeNull();
    expect(arrived('approve', task('pending_manager_approval'))).toBeNull();
    expect(arrived('reject', task('pending_manager_approval'))).toBeNull();
    expect(arrived('something', task('closed'))).toBeNull();
    expect(arrived('something', task('returned_to_contractor'))).toBeNull();
    expect(arrived('approve', null)).toBeNull();
  });

  test('the reason as it is sent', () => {
    expect(cleanReason('  עדיין נתקע \n')).toBe('עדיין נתקע');
    expect(cleanReason('   ')).toBe('');
    expect(cleanReason(null)).toBe('');
    expect(cleanReason(undefined)).toBe('');
    expect(cleanReason('א'.repeat(REASON_MAX + 20))).toHaveLength(REASON_MAX);
  });

  test('the address of the screen, and the list he goes on to', () => {
    expect(reviewAddress('t-22')).toBe('/tasks/t-22/review');
    expect(reviewAddress('a/b?c')).toBe('/tasks/a%2Fb%3Fc/review');
    expect(reviewAddress(7)).toBe('/tasks/7/review');
    expect(waitingList(task('closed'))).toBe('/projects/P1/tasks?statusChip=pending_manager_approval');
    expect(waitingList({ id: 't1' })).toBe('/projects');
    expect(waitingList(null)).toBe('/projects');
  });
});
