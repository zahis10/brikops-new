// The contractor's home, the list "דורשים טיפול": which defects wait for him, and which of them come first. No React here.

// the manager did not accept the fix and sent the defect back to the contractor (tasks_router.py, manager_decision "reject")
export const RETURNED = 'returned_to_contractor';

// A defect waits for the contractor in these states. A defect that was sent back was missing from this list: it showed on no list of his home,
// and only the bell told him about it.
export const OPEN_STATUSES = ['open', 'assigned', 'in_progress', 'pending_contractor_proof', RETURNED, 'reopened', 'waiting_verify'];

export const isReturned = (task) => !!task && task.status === RETURNED;

// a fix that was sent back comes before every other defect; among themselves, and among the others, the order the list already has
export const returnedFirst = (a, b) => Number(isReturned(b)) - Number(isReturned(a));
