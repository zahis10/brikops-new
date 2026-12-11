"""In a trial, building past the declared apartment count raises the count instead of refusing.

Called from projects_router._check_unit_quota at the moment a request would exceed
projects.total_units. Outside a trial it changes nothing and returns False, and the caller
refuses and files the admin quota request exactly as before.
"""
import logging
from datetime import datetime, timezone

from contractor_ops.billing import get_subscription, update_project_billing, recalc_org_total
from contractor_ops.declared_units import MAX_DECLARED_UNITS, is_trial_status, should_sync_billing

logger = logging.getLogger(__name__)

REASON = 'trial_auto_increase'


async def grow_in_trial(db, project_id: str, project: dict, needed_total: int, user: dict, audit) -> bool:
    """True: the declared count now covers needed_total. False: nothing was changed."""
    org_id = project.get('org_id')
    previous_total = project.get('total_units')
    actor_id = user.get('id')
    if not org_id or needed_total > MAX_DECLARED_UNITS:
        return False
    try:
        if not is_trial_status(await get_subscription(org_id)):
            return False
        await db.projects.update_one(
            {'id': project_id},
            {'$max': {'total_units': needed_total},
             '$set': {'updated_at': datetime.now(timezone.utc).isoformat()}},
        )
    except Exception as exc:
        logger.error("[TRIAL-UNITS] project=%s declared count not raised, refusing as before: %s",
                     project_id, exc)
        return False

    new_total = needed_total
    billing_synced = False
    contracted_units = None
    try:
        stored = await db.projects.find_one({'id': project_id}, {'_id': 0, 'total_units': 1})
        new_total = max(needed_total, (stored or {}).get('total_units') or 0)
        pb = await db.project_billing.find_one({'project_id': project_id}, {'_id': 0})
        if pb:
            contracted_units = pb.get('contracted_units')
            if should_sync_billing(contracted_units, previous_total):
                await update_project_billing(pb['id'], {'contracted_units': new_total}, actor_id)
                contracted_units = new_total
                await recalc_org_total(org_id)
                billing_synced = True
    except Exception as exc:
        logger.warning("Billing sync failed for project %s after total_units change: %s",
                       project_id, exc)
    try:
        await audit('project', project_id, 'total_units_changed', actor_id,
                    {'previous': previous_total, 'new': new_total,
                     'reason': REASON, 'org_id': org_id,
                     'billing_synced': billing_synced, 'contracted_units': contracted_units})
    except Exception as exc:
        logger.error("[TRIAL-UNITS] audit failed for project %s (%s -> %s): %s",
                     project_id, previous_total, new_total, exc)
    logger.info("[TRIAL-UNITS] project=%s org=%s %s -> %s (actor=%s, trial)",
                project_id, org_id, previous_total, new_total, actor_id)
    return True
