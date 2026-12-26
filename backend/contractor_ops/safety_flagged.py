"""One safety list, the score (#678): the regular defects of a project that are marked "בטיחות" and are still open count in the safety score
too — in the same bucket as the safety area's own open defects (score_exports._compute_safety_score), each by its priority: a critical one
like a severe defect (10 points), a high one like a medium defect (5), a medium or low one like a light defect (2). The cap of the bucket
(40) is as it was.

Which defects: exactly the ones the safety page lists since #677 — the answer of GET /api/tasks with is_safety and these statuses to a manager
of the project (tasks_router.list_tasks): the same three conditions, and no other. Nothing is written here, and nothing is read but a count.
"""

# A regular defect that still needs handling: every status but the two closed ones (schemas.TaskStatus; in the app: utils/safetyFlagged.js).
OPEN_STATUSES = ('open', 'assigned', 'reopened', 'in_progress', 'pending_contractor_proof',
                 'pending_manager_approval', 'returned_to_contractor', 'waiting_verify')

# The priority of a regular defect -> the severity it counts as in the score.
COUNTS_AS = {'critical': 'sev3', 'high': 'sev2', 'medium': 'sev1', 'low': 'sev1'}
LOWEST = 'sev1'   # a defect whose priority is missing or unknown is still an open safety defect: it counts as the lightest


def tally(rows) -> dict:
    """[{'_id': <priority>, 'n': <how many>}, ...] (the $group below) -> {'sev3', 'sev2', 'sev1', 'total'}. What is not such a row is skipped."""
    out = {'sev3': 0, 'sev2': 0, 'sev1': 0}
    for row in rows if isinstance(rows, (list, tuple)) else ():
        if not isinstance(row, dict):
            continue
        n = row.get('n')
        if isinstance(n, bool) or not isinstance(n, int) or n <= 0:
            continue
        priority = row.get('_id')
        out[COUNTS_AS.get(priority, LOWEST) if isinstance(priority, str) else LOWEST] += n
    out['total'] = out['sev3'] + out['sev2'] + out['sev1']
    return out


def match_of(project_id: str) -> dict:
    """The three conditions of the list of #677."""
    return {'project_id': project_id, 'is_safety': True, 'status': {'$in': list(OPEN_STATUSES)}}


async def flagged_counts(db, project_id: str) -> dict:
    """How many open regular defects of the project are marked "בטיחות", by the severity each counts as."""
    rows = await db.tasks.aggregate([
        {'$match': match_of(project_id)},
        {'$group': {'_id': '$priority', 'n': {'$sum': 1}}},
    ]).to_list(length=50)
    return tally(rows)
