"""A payment made after a cancellation renews the subscription (#650-e).

The cancel route (POST /billing/org/{org_id}/cancel) marks a subscription with three fields: cancelled_at,
cancelled_reason and expires_at. The reactivate route removes the three. From #650-e on a payment that arrives
through the PayPlus webhook removes them too. That webhook already sets auto_renew to True, so the customer who
paid is subscribed again and is charged every month; with the mark left in place the billing page went on
telling him that his subscription is cancelled and that no further charge will be made.

Pure: no database, no network, nothing of the routers is imported. The webhook hands in what it holds.
"""
import uuid

# The cancel mark: the three fields the cancel route writes and the reactivate route removes.
CANCEL_MARK_FIELDS = ('cancelled_at', 'cancelled_reason', 'expires_at')

ACTION = 'subscription_renewed_after_cancel'
ACTOR = 'payplus_webhook'


def cancel_mark_unset():
    """The part of a $unset that removes the cancel mark from a subscription. A new dict on every call."""
    return {field: '' for field in CANCEL_MARK_FIELDS}


def renewed_after_cancel_event(sub, org_id, now_iso, paid_until, transaction_uid):
    """The audit event of a cancelled subscription that a payment renewed, or None.

    `sub` is the subscription document as it was BEFORE the payment was written. None comes back when it carries
    no cancel mark (cancelled_at is missing or empty): an ordinary payment writes no such event.
    The event has the shape of the webhook's own 'billing_mark_paid' event, and the same actor.
    """
    if not isinstance(sub, dict) or not sub.get('cancelled_at'):
        return None
    return {
        'id': str(uuid.uuid4()),
        'event_type': 'billing',
        'entity_type': 'organization',
        'entity_id': org_id,
        'action': ACTION,
        'actor_id': ACTOR,
        'created_at': now_iso,
        'payload': {
            'cancelled_at': sub.get('cancelled_at'),
            'previous_expires_at': sub.get('expires_at'),
            'new_paid_until': paid_until,
            'transaction_uid': transaction_uid,
        },
    }
