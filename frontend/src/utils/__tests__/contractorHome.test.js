import { RETURNED, OPEN_STATUSES, isReturned, returnedFirst } from '../contractorHome';

const t = (id, status, more) => ({ id, status, ...more });

describe('the contractor\'s home: what waits for him', () => {
  test('a defect that was sent back waits for him, like every other open defect', () => {
    expect(RETURNED).toBe('returned_to_contractor');
    expect(OPEN_STATUSES).toEqual(['open', 'assigned', 'in_progress', 'pending_contractor_proof', 'returned_to_contractor', 'reopened', 'waiting_verify']);
    expect(new Set(OPEN_STATUSES).size).toBe(OPEN_STATUSES.length);
  });

  test('what is handled already does not wait for him', () => {
    for (const status of ['closed', 'approved', 'pending_manager_approval', 'something_new', '', undefined]) expect(OPEN_STATUSES.includes(status)).toBe(false);
  });

  test('which defect was sent back', () => {
    expect(isReturned(t(1, 'returned_to_contractor'))).toBe(true);
    for (const status of ['open', 'assigned', 'in_progress', 'pending_contractor_proof', 'reopened', 'waiting_verify', 'closed', 'pending_manager_approval', 'RETURNED_TO_CONTRACTOR', undefined]) expect(isReturned(t(1, status))).toBe(false);
    expect(isReturned(null)).toBe(false);
    expect(isReturned(undefined)).toBe(false);
  });

  test('a fix that was sent back comes first, and nothing else moves', () => {
    const list = [t('a', 'assigned'), t('b', 'returned_to_contractor'), t('c', 'in_progress'), t('d', 'returned_to_contractor'), t('e', 'open')];
    expect([...list].sort(returnedFirst).map((x) => x.id)).toEqual(['b', 'd', 'a', 'c', 'e']);
    expect(returnedFirst(t(1, 'returned_to_contractor'), t(2, 'assigned'))).toBeLessThan(0);
    expect(returnedFirst(t(1, 'assigned'), t(2, 'returned_to_contractor'))).toBeGreaterThan(0);
    expect(returnedFirst(t(1, 'assigned'), t(2, 'open'))).toBe(0);
    expect(returnedFirst(t(1, 'returned_to_contractor'), t(2, 'returned_to_contractor'))).toBe(0);
  });

  test('it comes before a critical defect too, when it is the first key of the list\'s order', () => {
    const order = { critical: 0, high: 1, medium: 2, low: 3 };
    const byNeed = (a, b) => returnedFirst(a, b) || (order[a.priority] - order[b.priority]);
    const list = [t('crit', 'assigned', { priority: 'critical' }), t('back-low', 'returned_to_contractor', { priority: 'low' }), t('high', 'open', { priority: 'high' }), t('back-crit', 'returned_to_contractor', { priority: 'critical' })];
    expect([...list].sort(byNeed).map((x) => x.id)).toEqual(['back-crit', 'back-low', 'crit', 'high']);
  });
});
