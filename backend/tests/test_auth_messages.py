"""#669: what a person is told when a password login is refused.

contractor_ops/auth_messages.py holds the texts; contractor_ops/auth_lockout.py raises them. The rule of the pause
itself (5 refusals within 15 minutes pause the login for 15 minutes) is not changed here; these tests pin it too.
Nothing here needs the server's settings or a database: the collection is a small stand-in kept in a dict.
"""
import asyncio
import os
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from contractor_ops import auth_lockout
from contractor_ops.auth_messages import WRONG, paused, refused

HERE = os.path.dirname(os.path.abspath(__file__))
OPS = os.path.join(os.path.dirname(HERE), 'contractor_ops')
WARN_2 = WRONG + ' נשארו עוד 2 ניסיונות לפני השהיה של 15 דקות.'
WARN_1 = WRONG + ' נשאר עוד ניסיון אחד לפני השהיה של 15 דקות.'
PAUSE_15 = 'ההתחברות מושהית בגלל ריבוי ניסיונות כושלים. אפשר לנסות שוב בעוד 15 דקות.'


class Attempts:
    """The few things auth_lockout.py asks of db.auth_failed_attempts."""

    def __init__(self):
        self.rows = {}

    async def find_one(self, query, projection=None):
        row = self.rows.get((query['identifier'], query['ip']))
        return dict(row) if row else None

    async def update_one(self, query, update, upsert=False):
        key = (query['identifier'], query['ip'])
        row = self.rows.get(key)
        if row is None:
            if not upsert:
                return
            row = self.rows[key] = dict(update.get('$setOnInsert', {}))
        for name, step in update.get('$inc', {}).items():
            row[name] = row.get(name, 0) + step
        row.update(update.get('$set', {}))
        for name in update.get('$unset', {}):
            row.pop(name, None)

    async def delete_one(self, query):
        self.rows.pop((query['identifier'], query['ip']), None)


class Db:
    def __init__(self):
        self.auth_failed_attempts = Attempts()


def fail(db, who='someone', ip='10.0.0.1'):
    """One refused login. Returns what the server raises."""
    with pytest.raises(HTTPException) as caught:
        asyncio.run(auth_lockout.record_auth_failure_and_raise(db, who, ip))
    return caught.value


def knock(db, who='someone', ip='10.0.0.1'):
    """The check that comes before the password is looked at. None = the login may go on."""
    try:
        asyncio.run(auth_lockout.check_lockout(db, who, ip))
    except HTTPException as refusal:
        return refusal
    return None


def a_quarter_of_an_hour_passes(db):
    then = datetime.now(timezone.utc) - timedelta(minutes=16)
    for row in db.auth_failed_attempts.rows.values():
        for name in ('first_failure', 'last_failure', 'lockout_until'):
            if name in row:
                row[name] = then


def read(name):
    with open(os.path.join(OPS, name), encoding='utf-8') as f:
        return f.read()


def test_the_text_of_a_refusal():
    assert WRONG == 'פרטי ההתחברות שגויים.'
    assert refused(4, 15) == WRONG
    assert refused(3, 15) == WRONG
    assert refused(2, 15) == WARN_2
    assert refused(1, 15) == WARN_1
    assert refused(0, 15) == WRONG
    assert refused(-2, 15) == WRONG


def test_the_text_of_the_pause():
    assert paused(900) == PAUSE_15
    assert paused(841) == PAUSE_15
    assert paused(541).endswith('אפשר לנסות שוב בעוד 10 דקות.')
    assert paused(61).endswith('אפשר לנסות שוב בעוד 2 דקות.')
    assert paused(60).endswith('אפשר לנסות שוב בעוד דקה.')
    assert paused(1).endswith('אפשר לנסות שוב בעוד דקה.')
    assert paused(0).endswith('אפשר לנסות שוב בעוד דקה.')


def test_five_refusals_in_a_row():
    db = Db()
    said = [fail(db) for _ in range(5)]
    assert [r.status_code for r in said] == [401] * 5
    assert [r.detail for r in said] == [WRONG, WRONG, WARN_2, WARN_1, PAUSE_15]


def test_while_paused_every_try_is_told_how_long_is_left():
    db = Db()
    for _ in range(5):
        fail(db)
    refusal = knock(db)
    assert refusal is not None and refusal.status_code == 401
    seconds = int(refusal.headers['Retry-After'])
    assert 840 < seconds <= 900
    assert refusal.detail == paused(seconds) == PAUSE_15
    row = db.auth_failed_attempts.rows[('someone', '10.0.0.1')]
    row['lockout_until'] = datetime.now(timezone.utc) + timedelta(seconds=200)
    assert knock(db).detail.endswith('אפשר לנסות שוב בעוד 4 דקות.')
    assert row['count'] == 5   # a try during the pause is not counted and does not make the pause longer


def test_the_text_does_not_depend_on_the_address():
    db = Db()
    one = [fail(db, 'an-address-that-is-registered').detail for _ in range(5)]
    two = [fail(db, 'an-address-nobody-has').detail for _ in range(5)]
    assert one == two == [WRONG, WRONG, WARN_2, WARN_1, PAUSE_15]
    assert knock(db, 'an-address-that-is-registered').detail == knock(db, 'an-address-nobody-has').detail


def test_the_count_is_per_address_and_per_network():
    db = Db()
    for _ in range(5):
        fail(db, 'someone', '10.0.0.1')
    assert knock(db, 'someone', '10.0.0.1') is not None
    assert knock(db, 'someone', '10.0.0.2') is None
    assert knock(db, 'another', '10.0.0.1') is None
    assert fail(db, 'someone', '10.0.0.2').detail == WRONG


def test_a_login_that_succeeds_starts_the_count_again():
    db = Db()
    for _ in range(3):
        fail(db)
    asyncio.run(auth_lockout.clear_auth_failures(db, 'someone', '10.0.0.1'))
    assert db.auth_failed_attempts.rows == {}
    assert fail(db).detail == WRONG


def test_refusals_that_are_spread_out_do_not_pause():
    db = Db()
    for _ in range(4):
        fail(db)
    a_quarter_of_an_hour_passes(db)
    refusal = fail(db)
    assert refusal.detail == WRONG
    row = db.auth_failed_attempts.rows[('someone', '10.0.0.1')]
    assert row['count'] == 1 and 'lockout_until' not in row
    assert knock(db) is None


def test_after_the_pause_the_login_is_open_again():
    db = Db()
    for _ in range(5):
        fail(db)
    assert knock(db) is not None
    a_quarter_of_an_hour_passes(db)
    assert knock(db) is None
    assert fail(db).detail == WRONG


def test_the_rule_of_the_pause_is_what_it_was():
    assert (auth_lockout.LOCKOUT_THRESHOLD, auth_lockout.LOCKOUT_WINDOW_MIN, auth_lockout.LOCKOUT_DURATION_MIN) == (5, 15, 15)


def test_the_lock_module_says_only_these_texts():
    text = read('auth_lockout.py')
    assert 'from contractor_ops.auth_messages import refused, paused' in text
    assert 'Authentication failed' not in text and 'GENERIC_AUTH_FAIL' not in text
    assert text.count('raise HTTPException(') == 4
    assert text.count('status_code=401') == 4
    assert text.count('detail=refused(') == 2 and text.count('detail=paused(') == 2
    assert text.count('headers={"Retry-After": str(retry_after_seconds)}') == 1


def test_both_logins_refuse_an_unknown_address_like_a_wrong_password():
    mail, phone = read('auth_router.py'), read('onboarding_router.py')
    for text, find in ((mail, "find_one({'email': credentials.email}"), (phone, "find_one({'phone_e164': req.phone_e164}")):
        start = text.index('await check_lockout(db, identifier, client_ip)')
        lookup = text.index(find, start)
        success = text.index('await clear_auth_failures(db, identifier, client_ip)', lookup)
        between = text[lookup:success]
        assert 'if not user:' in between
        assert between.count('await record_auth_failure_and_raise(db, identifier, client_ip)') >= 3
        assert 'raise HTTPException' not in between
    assert 'Authentication failed' not in mail and 'Authentication failed' not in phone
