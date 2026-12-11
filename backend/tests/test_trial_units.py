import ast
import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from contractor_ops import declared_units, trial_units
from contractor_ops.trial_units import grow_in_trial

FUTURE = (datetime.now(timezone.utc) + timedelta(days=3)).isoformat()
PAST = (datetime.now(timezone.utc) - timedelta(days=3)).isoformat()
TRIAL = {'status': 'trialing', 'trial_end_at': FUTURE}
NOT_TRIAL = {
    'no subscription': None,
    'paying': {'status': 'active', 'paid_until': FUTURE},
    'paying, trial date still ahead': {'status': 'active', 'paid_until': FUTURE, 'trial_end_at': FUTURE},
    'founders plan': {'status': 'active', 'plan_id': 'founder_6m', 'paid_until': FUTURE},
    'trial ended': {'status': 'trialing', 'trial_end_at': PAST},
    'suspended in trial': {**TRIAL, 'manual_override': {'is_suspended': True}},
    'past due in grace': {'status': 'past_due', 'paid_until': PAST, 'grace_until': FUTURE},
    'payment expired': {'status': 'active', 'paid_until': PAST},
}
USER = {'id': 'user-1', 'full_name': 'PM'}
ORG = 'org-1'
PID = 'proj-1'
PB = 'pb-1'
ROUTER_FILE = Path(__file__).resolve().parents[1] / 'contractor_ops' / 'projects_router.py'
REFUSAL = "detail=f'חרגת מהכמות המוצהרת ({total_units} יחידות). בקשה להגדלת המכסה נשלחה לאדמין.'"


class FakeCollection:
    """The calls the helper makes, kept in a list of dicts: find_one by equality, update_one with $max / $set."""

    def __init__(self, docs=(), fail=()):
        self.docs = [dict(d) for d in docs]
        self.fail = fail
        self.updates = []

    def _find(self, query):
        for doc in self.docs:
            if all(doc.get(field) == want for field, want in query.items()):
                return doc
        return None

    async def find_one(self, query, projection=None):
        if 'find_one' in self.fail:
            raise RuntimeError('db down')
        doc = self._find(query)
        return dict(doc) if doc is not None else None

    async def update_one(self, query, update):
        if 'update_one' in self.fail:
            raise RuntimeError('db down')
        self.updates.append(update)
        doc = self._find(query)
        if doc is None:
            return
        for field, value in update.get('$max', {}).items():
            if doc.get(field) is None or doc[field] < value:
                doc[field] = value
        doc.update(update.get('$set', {}))


NO_ROW = object()


def world(monkeypatch, sub=TRIAL, total=24, stored=None, org_id=ORG, contracted=24, fail=()):
    """One project in one org. The three billing calls and the audit are recorders."""
    project_doc = {'id': PID, 'org_id': org_id, 'name': 'P', 'total_units': total if stored is None else stored}
    pbs = [] if contracted is NO_ROW else [{'id': PB, 'project_id': PID, 'org_id': org_id, 'contracted_units': contracted}]
    w = SimpleNamespace(sub_reads=[], billing_updates=[], recalcs=[], audits=[])
    w.db = SimpleNamespace(
        projects=FakeCollection([project_doc], fail=[c[9:] for c in fail if c.startswith('projects.')]),
        project_billing=FakeCollection(pbs, fail=['find_one'] if 'billing_find' in fail else ()),
    )
    w.project = lambda: w.db.projects.docs[0]
    w.before = dict(project_doc)

    async def get_subscription(org):
        w.sub_reads.append(org)
        if 'subscription' in fail:
            raise RuntimeError('db down')
        return sub

    async def update_project_billing(pb_id, updates, actor_id):
        if 'billing_update' in fail:
            raise ValueError('billing refused')
        w.billing_updates.append((pb_id, updates, actor_id))
        w.db.project_billing.docs[0].update(updates)

    async def recalc_org_total(org):
        if 'recalc' in fail:
            raise RuntimeError('recalc failed')
        w.recalcs.append(org)

    async def audit(entity_type, entity_id, action, actor_id, payload):
        if 'audit' in fail:
            raise RuntimeError('audit failed')
        w.audits.append((entity_type, entity_id, action, actor_id, payload))

    monkeypatch.setattr(trial_units, 'get_subscription', get_subscription)
    monkeypatch.setattr(trial_units, 'update_project_billing', update_project_billing)
    monkeypatch.setattr(trial_units, 'recalc_org_total', recalc_org_total)
    seen = {'total_units': total, 'org_id': org_id, 'name': 'P'}
    if org_id is NO_ROW:
        del seen['org_id']
    w.go = lambda needed: asyncio.run(grow_in_trial(w.db, PID, seen, needed, USER, audit))
    return w


def untouched(w):
    return (w.project() == w.before and w.db.projects.updates == [] and w.billing_updates == []
            and w.recalcs == [] and w.audits == [])


@pytest.mark.parametrize('name', list(NOT_TRIAL))
def test_outside_a_trial_nothing_is_touched(monkeypatch, name):
    w = world(monkeypatch, sub=NOT_TRIAL[name])
    assert w.go(32) is False
    assert untouched(w) and w.sub_reads == [ORG]


@pytest.mark.parametrize('total,needed', [(24, 25), (24, 32), (1, 2), (24, 5000), (4999, 5000)])
def test_in_a_trial_the_declared_count_grows(monkeypatch, total, needed):
    w = world(monkeypatch, total=total, contracted=total)
    assert w.go(needed) is True
    assert w.project()['total_units'] == needed
    assert datetime.fromisoformat(w.project()['updated_at']).tzinfo is not None
    assert [sorted(u) for u in w.db.projects.updates] == [['$max', '$set']]
    assert w.db.projects.updates[0]['$max'] == {'total_units': needed}
    assert list(w.db.projects.updates[0]['$set']) == ['updated_at']


@pytest.mark.parametrize('needed', [5001, 6000, 1_000_000])
def test_above_the_ceiling_is_refused_even_in_a_trial(monkeypatch, needed):
    w = world(monkeypatch)
    assert w.go(needed) is False
    assert untouched(w) and w.sub_reads == []


@pytest.mark.parametrize('org_id', [NO_ROW, '', None])
def test_a_project_without_an_org_does_not_grow(monkeypatch, org_id):
    w = world(monkeypatch, org_id=org_id)
    assert w.go(32) is False
    assert untouched(w) and w.sub_reads == []


@pytest.mark.parametrize('stored,needed,expected', [(40, 30, 40), (40, 50, 50)])
def test_a_count_raised_meanwhile_is_never_lowered(monkeypatch, stored, needed, expected):
    w = world(monkeypatch, total=24, stored=stored, contracted=24)
    assert w.go(needed) is True
    assert w.project()['total_units'] == expected
    assert w.billing_updates == [(PB, {'contracted_units': expected}, 'user-1')]
    assert w.audits[0][4]['previous'] == 24 and w.audits[0][4]['new'] == expected


@pytest.mark.parametrize('contracted', [None, 0, 24])
def test_billing_follows_when_it_matched_the_declared_count(monkeypatch, contracted):
    w = world(monkeypatch, contracted=contracted)
    assert w.go(32) is True
    assert w.billing_updates == [(PB, {'contracted_units': 32}, 'user-1')] and w.recalcs == [ORG]
    assert w.audits[0][4]['billing_synced'] is True and w.audits[0][4]['contracted_units'] == 32


@pytest.mark.parametrize('contracted,reported', [(16, 16), (40, 40), (NO_ROW, None)])
def test_billing_set_apart_by_hand_is_left_alone(monkeypatch, contracted, reported):
    w = world(monkeypatch, contracted=contracted)
    assert w.go(32) is True
    assert w.project()['total_units'] == 32
    assert w.billing_updates == [] and w.recalcs == []
    assert w.audits[0][4]['billing_synced'] is False and w.audits[0][4]['contracted_units'] == reported


@pytest.mark.parametrize('fail', ['billing_find', 'billing_update', 'recalc', 'projects.find_one'])
def test_a_billing_failure_does_not_block_the_growth(monkeypatch, fail):
    w = world(monkeypatch, fail=(fail,))
    assert w.go(32) is True
    assert w.project()['total_units'] == 32
    assert len(w.audits) == 1 and w.audits[0][4]['billing_synced'] is False and w.audits[0][4]['new'] == 32


def test_the_audit_record(monkeypatch):
    w = world(monkeypatch)
    assert w.go(32) is True
    assert w.audits == [('project', PID, 'total_units_changed', 'user-1', {
        'previous': 24, 'new': 32, 'reason': 'trial_auto_increase', 'org_id': ORG,
        'billing_synced': True, 'contracted_units': 32,
    })]


def test_an_audit_failure_does_not_block_the_growth(monkeypatch):
    w = world(monkeypatch, fail=('audit',))
    assert w.go(32) is True
    assert w.project()['total_units'] == 32 and w.audits == []


@pytest.mark.parametrize('fail', ['subscription', 'projects.update_one'])
def test_when_the_count_cannot_be_raised_the_old_refusal_stays(monkeypatch, fail):
    w = world(monkeypatch, fail=(fail,))
    assert w.go(32) is False
    assert untouched(w)


def test_the_ceiling_is_the_declared_ceiling():
    assert trial_units.MAX_DECLARED_UNITS is declared_units.MAX_DECLARED_UNITS == 5000


def quota_check():
    tree = ast.parse(ROUTER_FILE.read_text(encoding='utf-8'))
    function = next(n for n in tree.body if isinstance(n, ast.AsyncFunctionDef) and n.name == '_check_unit_quota')
    return tree, function


def calls(node, name):
    return [n for n in ast.walk(node) if isinstance(n, ast.Call) and getattr(n.func, 'id', None) == name]


def same(node, source):
    parsed = ast.parse(source).body[0]
    return ast.dump(node) == ast.dump(parsed.value if isinstance(parsed, ast.Expr) else parsed)


def test_the_quota_check_imports_the_helper():
    tree, _ = quota_check()
    imports = [n for n in tree.body if isinstance(n, ast.ImportFrom) and n.module == 'contractor_ops.trial_units']
    assert [[a.name for a in n.names] for n in imports] == [['grow_in_trial']]


def test_the_quota_check_tries_the_trial_before_it_refuses():
    _, function = quota_check()
    over = function.body[-1]
    assert isinstance(over, ast.If) and same(over.test, 'current_count + num_to_add > total_units')
    assert same(over.body[0], 'requested_total = current_count + num_to_add')
    tests = [n for n in ast.walk(function) if isinstance(n, ast.If) and isinstance(n.test, ast.Await)]
    assert tests == [over.body[1]] and len(calls(function, 'grow_in_trial')) == 1
    call = tests[0].test.value
    assert call.func.id == 'grow_in_trial' and call.keywords == []
    assert [a.id for a in call.args] == ['db', 'project_id', 'project', 'requested_total', 'requester_user', '_audit']
    assert len(tests[0].body) == 1 and isinstance(tests[0].body[0], ast.Return) and tests[0].body[0].value is None
    assert tests[0].orelse == []
    request = calls(function, '_create_or_update_quota_request')
    refusal = [n for n in ast.walk(function) if isinstance(n, ast.Raise)]
    assert len(request) == 1 and len(refusal) == 1
    assert tests[0].lineno < request[0].lineno < refusal[0].lineno


def test_the_refusal_and_its_callers_are_as_they_were():
    tree, function = quota_check()
    source = ROUTER_FILE.read_text(encoding='utf-8')
    assert source.count(REFUSAL) == 1
    assert len(calls(tree, '_check_unit_quota')) == 4 and len(calls(function, '_check_unit_quota')) == 0
