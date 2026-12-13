"""#650-e - a payment made after a cancellation renews the subscription.

The helper (contractor_ops/cancel_mark.py) is pure. The PayPlus webhook is not run here: its hookup in
contractor_ops/billing_router.py is read as text (ast). No test needs a database or the network.
Run: cd backend && python3 -m pytest tests/test_cancel_mark.py -q
"""
import ast
import copy
import uuid
from pathlib import Path

import pytest

from contractor_ops import cancel_mark
from contractor_ops.cancel_mark import CANCEL_MARK_FIELDS, cancel_mark_unset, renewed_after_cancel_event

ROUTER_FILE = Path(__file__).resolve().parents[1] / 'contractor_ops' / 'billing_router.py'
SOURCE = ROUTER_FILE.read_text(encoding='utf-8')
TREE = ast.parse(SOURCE)

THREE = {'cancelled_at', 'cancelled_reason', 'expires_at'}
NOW = '2026-12-12T17:00:00+00:00'
OLD_END = '2027-01-12T23:59:59+00:00'
NEW_END = '2027-02-12T23:59:59+00:00'


def cancelled(**changes):
    """A subscription whose renewal was cancelled, as the cancel route leaves it. A new dict on every call."""
    sub = {
        'id': 'sub-1', 'org_id': 'org-1', 'plan_id': 'standard', 'status': 'active', 'auto_renew': False,
        'paid_until': OLD_END, 'cancelled_at': '2026-12-10T08:00:00+00:00', 'cancelled_reason': 'too expensive',
        'expires_at': OLD_END,
    }
    sub.update(changes)
    return sub


def ordinary():
    """The same subscription before it was cancelled."""
    sub = {k: v for k, v in cancelled().items() if k not in THREE}
    sub['auto_renew'] = True
    return sub


def text(node):
    """The lines of billing_router.py that `node` stands on, as they are written in the file."""
    return ast.get_source_segment(SOURCE, node)


def function(name):
    """The (async) function `name` of billing_router.py, as an ast node."""
    found = [n for n in ast.walk(TREE) if isinstance(n, (ast.AsyncFunctionDef, ast.FunctionDef)) and n.name == name]
    assert len(found) == 1, f'{name}: {len(found)} definitions'
    return found[0]


def update_calls(func, collection):
    """Every `db.<collection>.update_one(...)` call inside `func`, in the order of the file."""
    calls = [n for n in ast.walk(func)
             if isinstance(n, ast.Call) and ast.unparse(n.func) == f'db.{collection}.update_one']
    return sorted(calls, key=lambda n: n.lineno)


def dict_part(update, key):
    """The dict that stands under `key` ('$set' / '$unset') of an update document written as a dict display."""
    assert isinstance(update, ast.Dict)
    values = [v for k, v in zip(update.keys, update.values) if isinstance(k, ast.Constant) and k.value == key]
    assert len(values) == 1 and isinstance(values[0], ast.Dict), key
    return values[0]


def plain_keys(d):
    return [k.value for k in d.keys if isinstance(k, ast.Constant)]


def spreads(d):
    return [ast.unparse(v) for k, v in zip(d.keys, d.values) if k is None]


WEBHOOK = function('billing_webhook_payplus')


def payment_update():
    """The one update of the webhook that writes the payment into the subscription."""
    found = []
    for call in update_calls(WEBHOOK, 'subscriptions'):
        update = call.args[1]
        if isinstance(update, ast.Dict) and '$unset' in plain_keys(update):
            found.append(call)
    assert len(found) == 1, f'{len(found)} updates of the subscription with a $unset in the webhook'
    return found[0]


# ---------- the helper ----------

def test_the_cancel_mark_is_the_three_fields():
    assert CANCEL_MARK_FIELDS == ('cancelled_at', 'cancelled_reason', 'expires_at')
    assert isinstance(CANCEL_MARK_FIELDS, tuple)


def test_unset_part_names_the_three_fields_and_nothing_else():
    assert cancel_mark_unset() == {'cancelled_at': '', 'cancelled_reason': '', 'expires_at': ''}


def test_unset_part_is_a_new_dict_on_every_call():
    first = cancel_mark_unset()
    first['paid_until'] = ''
    first.pop('cancelled_at')
    assert cancel_mark_unset() == {'cancelled_at': '', 'cancelled_reason': '', 'expires_at': ''}
    assert cancel_mark_unset() is not cancel_mark_unset()


def test_unset_part_never_touches_what_the_payment_writes():
    payment_fields = {'status', 'billing_cycle', 'paid_until', 'auto_renew', 'last_payment_at',
                      'last_payment_amount', 'payplus_last_transaction_uid', 'plan_id', 'org_id', 'id'}
    assert not payment_fields & set(cancel_mark_unset())


def test_the_three_fields_are_the_ones_the_cancel_route_writes():
    cancel = function('billing_cancel_subscription')
    calls = update_calls(cancel, 'subscriptions')
    assert len(calls) == 1
    written = set(plain_keys(dict_part(calls[0].args[1], '$set')))
    assert THREE <= written
    assert written == THREE | {'auto_renew', 'updated_at'}


def test_the_three_fields_are_the_ones_the_reactivate_route_removes():
    reactivate = function('billing_reactivate_subscription')
    calls = update_calls(reactivate, 'subscriptions')
    assert len(calls) == 1
    assert set(plain_keys(dict_part(calls[0].args[1], '$unset'))) == set(CANCEL_MARK_FIELDS)


def test_event_of_a_cancelled_subscription_key_for_key():
    event = renewed_after_cancel_event(cancelled(), 'org-1', NOW, NEW_END, 'tx-77')
    event_id = event.pop('id')
    assert str(uuid.UUID(event_id, version=4)) == event_id
    assert event == {
        'event_type': 'billing',
        'entity_type': 'organization',
        'entity_id': 'org-1',
        'action': 'subscription_renewed_after_cancel',
        'actor_id': 'payplus_webhook',
        'created_at': NOW,
        'payload': {
            'cancelled_at': '2026-12-10T08:00:00+00:00',
            'previous_expires_at': OLD_END,
            'new_paid_until': NEW_END,
            'transaction_uid': 'tx-77',
        },
    }


def test_event_has_the_keys_of_the_webhooks_own_paid_event():
    paid = [n for n in ast.walk(WEBHOOK) if isinstance(n, ast.Dict) and 'billing_mark_paid' in
            [v.value for v in n.values if isinstance(v, ast.Constant)]]
    assert len(paid) == 1
    event = renewed_after_cancel_event(cancelled(), 'org-1', NOW, NEW_END, 'tx-77')
    assert list(event) == plain_keys(paid[0])
    as_written = dict(zip(plain_keys(paid[0]), paid[0].values))
    for key in ('event_type', 'entity_type', 'actor_id'):
        assert event[key] == as_written[key].value


@pytest.mark.parametrize('sub', [
    ordinary(),
    cancelled(cancelled_at=None),
    cancelled(cancelled_at=''),
    {'org_id': 'org-1', 'expires_at': OLD_END, 'cancelled_reason': 'x'},
    {},
    None,
    'cancelled_at',
    ['cancelled_at'],
], ids=['not cancelled', 'cancelled_at None', 'cancelled_at empty', 'the two other fields alone', 'empty document',
        'no document', 'a string', 'a list'])
def test_no_event_without_a_cancel_mark(sub):
    assert renewed_after_cancel_event(sub, 'org-1', NOW, NEW_END, 'tx-77') is None


def test_event_of_a_mark_without_an_end_date():
    sub = cancelled()
    del sub['expires_at']
    event = renewed_after_cancel_event(sub, 'org-1', NOW, NEW_END, 'tx-77')
    assert event['payload']['previous_expires_at'] is None
    assert event['payload']['cancelled_at'] == '2026-12-10T08:00:00+00:00'


def test_event_takes_the_organization_the_time_and_the_new_date_from_the_call():
    sub = cancelled(org_id='another-org', id='sub-9', paid_until=OLD_END)
    event = renewed_after_cancel_event(sub, 'org-1', NOW, NEW_END, 'tx-77')
    assert event['entity_id'] == 'org-1'
    assert event['created_at'] == NOW
    assert event['payload']['new_paid_until'] == NEW_END
    assert event['payload']['transaction_uid'] == 'tx-77'
    assert 'another-org' not in repr(event) and 'sub-9' not in repr(event)


def test_event_does_not_carry_the_reason_the_customer_wrote():
    event = renewed_after_cancel_event(cancelled(), 'org-1', NOW, NEW_END, 'tx-77')
    assert 'too expensive' not in repr(event)


def test_every_event_has_its_own_id_and_the_rest_is_the_same():
    a = renewed_after_cancel_event(cancelled(), 'org-1', NOW, NEW_END, 'tx-77')
    b = renewed_after_cancel_event(cancelled(), 'org-1', NOW, NEW_END, 'tx-77')
    assert a['id'] != b['id']
    assert a['payload'] is not b['payload']
    a.pop('id'), b.pop('id')
    assert a == b


def test_the_helper_changes_nothing_it_is_given():
    sub = cancelled()
    as_given = copy.deepcopy(sub)
    renewed_after_cancel_event(sub, 'org-1', NOW, NEW_END, 'tx-77')
    cancel_mark_unset()
    assert sub == as_given
    assert set(sub) >= THREE and len(sub) == 9
    assert CANCEL_MARK_FIELDS == ('cancelled_at', 'cancelled_reason', 'expires_at')


def test_the_helper_imports_nothing_of_the_project():
    helper = ast.parse(Path(cancel_mark.__file__).read_text(encoding='utf-8'))
    imports = [ast.unparse(n) for n in ast.walk(helper) if isinstance(n, (ast.Import, ast.ImportFrom))]
    assert imports == ['import uuid']
    assert not [n for n in ast.walk(helper) if isinstance(n, (ast.AsyncFunctionDef, ast.Await))]


# ---------- the hookup in billing_router.py ----------

def test_router_imports_the_two_functions_once_at_the_top():
    line = 'from contractor_ops.cancel_mark import cancel_mark_unset, renewed_after_cancel_event'
    top = [ast.unparse(n) for n in TREE.body if isinstance(n, ast.ImportFrom)]
    assert top.count(line) == 1
    # the import (the module's name and one of the two names) and the one call of cancel_mark_unset
    assert SOURCE.count('cancel_mark') == 3


def test_the_payment_update_removes_the_cancel_mark():
    unset = dict_part(payment_update().args[1], '$unset')
    assert plain_keys(unset) == ['pending_plan_id', 'pending_cycle', 'payplus_page_request_uid',
                                 'payplus_payment_link', 'checkout_created_at']
    assert spreads(unset) == ['cancel_mark_unset()']
    assert unset.keys[-1] is None   # after the five fields of the checkout


def test_the_payment_update_still_writes_the_payment_as_before():
    call = payment_update()
    assert ast.unparse(call.args[0]) == "{'org_id': org_id}"
    update = call.args[1]
    assert plain_keys(update) == ['$set', '$unset'] and not spreads(update)
    written = dict_part(update, '$set')
    assert plain_keys(written) == ['status', 'billing_cycle', 'paid_until', 'auto_renew', 'last_payment_at',
                                   'last_payment_amount', 'payplus_last_transaction_uid']
    assert not spreads(written)
    as_written = {k: ast.unparse(v) for k, v in zip(plain_keys(written), written.values)}
    assert as_written['status'] == "'active'" and as_written['auto_renew'] == 'True'
    assert as_written['paid_until'] == 'paid_until'
    assert not THREE & set(as_written)


def test_the_cancel_mark_is_removed_in_one_place_of_the_webhook_only():
    calls = [n for n in ast.walk(TREE) if isinstance(n, ast.Call) and ast.unparse(n.func) == 'cancel_mark_unset']
    assert len(calls) == 1 and not calls[0].args and not calls[0].keywords
    inside = [n for n in ast.walk(WEBHOOK) if n is calls[0]]
    assert len(inside) == 1
    for name in THREE:
        assert name not in text(WEBHOOK)


def audit_try():
    found = [n for n in ast.walk(WEBHOOK) if isinstance(n, ast.Try) and 'renewed_after_cancel_event' in text(n)]
    assert len(found) == 1
    assert found[0] in WEBHOOK.body   # at the top level of the webhook, not inside a condition or another try
    return found[0]


def test_the_audit_event_is_built_from_the_document_read_before_the_payment():
    node = audit_try()
    assert ast.unparse(node.body[0]) == ('renewed_event = renewed_after_cancel_event(sub, org_id, now_iso, '
                                         'paid_until, transaction_uid)')
    calls = [n for n in ast.walk(TREE)
             if isinstance(n, ast.Call) and ast.unparse(n.func) == 'renewed_after_cancel_event']
    assert len(calls) == 1
    rebinds = [n for n in ast.walk(WEBHOOK) if isinstance(n, ast.Assign) and ast.unparse(n.targets[0]) == 'sub'
               and n.lineno > payment_update().lineno]
    assert not rebinds   # `sub` is still the document as it was read


def test_the_audit_event_is_written_only_when_there_is_one():
    node = audit_try()
    assert len(node.body) == 2 and isinstance(node.body[1], ast.If)
    branch = node.body[1]
    assert ast.unparse(branch.test) == 'renewed_event' and not branch.orelse
    assert ast.unparse(branch.body[0]) == 'await db.audit_events.insert_one(renewed_event)'
    inserts = [n for n in ast.walk(node) if isinstance(n, ast.Call) and ast.unparse(n.func).endswith('insert_one')]
    assert len(inserts) == 1


def test_a_failure_of_the_audit_event_never_blocks_the_payment():
    node = audit_try()
    assert len(node.handlers) == 1 and ast.unparse(node.handlers[0].type) == 'Exception'
    assert not node.finalbody and not node.orelse
    handler = node.handlers[0]
    assert not [n for n in ast.walk(handler) if isinstance(n, (ast.Raise, ast.Return))]
    assert not [n for n in ast.walk(node) if isinstance(n, (ast.Raise, ast.Return))]
    assert 'logger.warning(' in text(handler)


def test_the_audit_event_stands_after_the_payment_is_written_and_before_the_invoice():
    node = audit_try()
    body = WEBHOOK.body
    at = body.index(node)
    paid = [i for i, n in enumerate(body) if 'billing_mark_paid' in text(n)]
    invoice = [i for i, n in enumerate(body) if isinstance(n, ast.Try) and 'generate_invoice' in text(n)]
    update = [i for i, n in enumerate(body) if any(c is payment_update() for c in ast.walk(n))]
    assert len(paid) == 1 and len(invoice) == 1 and len(update) == 1
    assert update[0] < paid[0] == at - 1 and invoice[0] == at + 1


def test_the_webhook_answers_as_before():
    last = WEBHOOK.body[-1]
    assert isinstance(last, ast.Return) and ast.unparse(last) == "return {'status': 'ok'}"
    assert 'success' in text(WEBHOOK.body[-2]) and 'payplus_webhook_log.update_one' in text(WEBHOOK.body[-2])
    assert text(WEBHOOK).count("'result': 'success',") == 1


def test_cancel_and_reactivate_routes_are_as_they_were():
    cancel = function('billing_cancel_subscription')
    assert ast.unparse(update_calls(cancel, 'subscriptions')[0].args[1]) == (
        "{'$set': {'auto_renew': False, 'cancelled_at': now_iso, 'cancelled_reason': reason or None, "
        "'expires_at': paid_until, 'updated_at': now_iso}}")
    assert "if sub.get('cancelled_at'):" in text(cancel)
    reactivate = function('billing_reactivate_subscription')
    assert ast.unparse(update_calls(reactivate, 'subscriptions')[0].args[1]) == (
        "{'$set': {'auto_renew': True, 'updated_at': now_iso}, "
        "'$unset': {'cancelled_at': '', 'cancelled_reason': '', 'expires_at': ''}}")
    for route in (cancel, reactivate):
        assert 'cancel_mark' not in text(route) and 'renewed_after_cancel_event' not in text(route)


def test_the_renewal_job_still_takes_only_subscriptions_that_renew_by_themselves():
    assert SOURCE.count("{'status': {'$in': ['active', 'past_due']}, 'auto_renew': True},") == 1
    job = function('billing_run_renewals_internal')
    assert 'cancel_mark' not in text(job) and 'cancelled_at' not in text(job)
