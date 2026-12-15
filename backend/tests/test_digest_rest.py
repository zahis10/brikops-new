"""657 - the automatic morning digest rests for a manager who left the app, and for one who switched WhatsApp off.

Two parts:
  1. the rule alone (contractor_ops/digest_rest.py) - no setting of any kind;
  2. the REAL reminder_service.send_pm_digest, with a stand-in for the database and for the sender:
     who gets the digest of a morning and who does not, that a manual send is as it was, and that
     a manager who comes back gets it again.

No server, no real database, no network, no WhatsApp. asyncio.run() is used, as in the other test files here.
"""
import asyncio
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from contractor_ops import reminder_service
from contractor_ops.digest_rest import _time, digest_rest, last_use, unused

NOW = datetime(2026, 12, 16, 6, 0, tzinfo=timezone.utc)      # a Wednesday, 08:00 in Israel


def ago(days=0, minutes=0):
    return (NOW - timedelta(days=days, minutes=minutes)).isoformat()


# ---------------------------------------------------------------------------
# 1. the rule alone
# ---------------------------------------------------------------------------

@pytest.mark.parametrize('user, rests', [
    ({'last_seen_at': ago(1)}, False),
    ({'last_seen_at': ago(44)}, False),
    ({'last_seen_at': ago(45, -1)}, False),                                   # a minute less than 45 days
    ({'last_seen_at': ago(45, 1)}, True),                                     # a minute more
    ({'last_seen_at': ago(200)}, True),
    ({'last_login_at': ago(3)}, False),
    ({'last_login_at': ago(46)}, True),
    ({'last_login_at': ago(100), 'last_seen_at': ago(2)}, False),             # logged in long ago, uses the app with an open session
    ({'last_login_at': ago(2), 'last_seen_at': ago(100)}, False),             # the later of the two decides
    ({'last_login_at': ago(60), 'last_seen_at': ago(50)}, True),
    ({'created_at': ago(3)}, False),                                          # a new user who never came: counted from the day he was added
    ({'created_at': ago(46)}, True),
    ({'created_at': ago(3), 'last_seen_at': ago(60)}, True),                  # a time of use, when there is one, decides - not the creation
    ({'created_at': ago(300), 'last_seen_at': ago(1)}, False),
    ({'last_seen_at': ago(-2)}, False),                                       # a clock that runs ahead
    ({}, True),                                                               # nothing is known
    (None, True),
])
def test_who_has_not_used_the_app_for_more_than_45_days(user, rests):
    assert unused(user, NOW, 45) is rests


@pytest.mark.parametrize('value', ['', '   ', 'yesterday', '2026-13-45', 0, 17, None, [], {}])
def test_a_time_that_is_not_a_time_is_no_time(value):
    assert _time(value) is None
    assert unused({'last_seen_at': value}, NOW, 45) is True
    assert unused({'last_seen_at': value, 'created_at': ago(2)}, NOW, 45) is False


def test_a_bad_time_does_not_hide_a_good_one():
    assert unused({'last_seen_at': 'x', 'last_login_at': ago(1)}, NOW, 45) is False
    assert unused({'last_seen_at': ago(1), 'last_login_at': 'x'}, NOW, 45) is False


def test_every_shape_of_a_time_the_server_writes_is_read():
    at = datetime(2026, 12, 15, 6, 0, tzinfo=timezone.utc)
    for value in ('2026-12-15T06:00:00+00:00', '2026-12-15T06:00:00Z', '2026-12-15T06:00:00', '2026-12-15T08:00:00+02:00',
                  ' 2026-12-15T06:00:00.000000+00:00 ', at, at.replace(tzinfo=None)):
        assert _time(value) == at, value


def test_last_use_is_the_later_of_the_two_times_and_the_creation_only_when_there_is_none():
    assert last_use({'last_seen_at': ago(5), 'last_login_at': ago(9), 'created_at': ago(1)}) == NOW - timedelta(days=5)
    assert last_use({'last_seen_at': ago(9), 'last_login_at': ago(5)}) == NOW - timedelta(days=5)
    assert last_use({'created_at': ago(7)}) == NOW - timedelta(days=7)
    assert last_use({}) is None and last_use(None) is None


def test_the_number_of_days_is_the_one_that_is_handed_in():
    user = {'last_seen_at': ago(10)}
    assert unused(user, NOW, 9) is True and unused(user, NOW, 11) is False


@pytest.mark.parametrize('user, reason', [
    ({'last_seen_at': ago(1)}, None),
    ({'last_seen_at': ago(1), 'whatsapp_notifications_enabled': True}, None),
    ({'last_seen_at': ago(1), 'whatsapp_notifications_enabled': None}, None),      # only an explicit False is "off"
    ({'last_seen_at': ago(1), 'whatsapp_notifications_enabled': 0}, None),
    ({'last_seen_at': ago(1), 'whatsapp_notifications_enabled': False}, 'wa_disabled'),
    ({'last_seen_at': ago(90), 'whatsapp_notifications_enabled': False}, 'wa_disabled'),
    ({'last_seen_at': ago(90)}, 'user_dormant'),
    ({'last_seen_at': ago(90), 'whatsapp_notifications_enabled': True}, 'user_dormant'),
    ({}, 'user_dormant'),
    (None, 'user_dormant'),
])
def test_why_the_digest_rests_or_none(user, reason):
    assert digest_rest(user, NOW, 45) == reason


# ---------------------------------------------------------------------------
# 2. the real send_pm_digest
# ---------------------------------------------------------------------------

def manager(uid, **more):
    return {'id': uid, 'name': 'מנהל ' + uid, 'phone_e164': '+972500000001', **more}


def run_digest(users, skip_preferences=False, weekday=3, now=NOW):
    """One run of the real send_pm_digest for a project whose managers are `users`. Returns (answer, who was sent to, the log)."""
    by_id = {u['id']: u for u in users}
    db = MagicMock()
    db.projects.find_one = AsyncMock(return_value={'name': 'מגרש 1', 'org_id': 'o1'})
    db.tasks.count_documents = AsyncMock(return_value=4)
    db.project_memberships.find.return_value.to_list = AsyncMock(return_value=[{'user_id': u['id'], 'role': 'project_manager'} for u in users])
    db.users.find_one = AsyncMock(side_effect=lambda query, projection=None: by_id.get(query['id']))
    db.reminder_log.insert_one = AsyncMock()
    send = AsyncMock(return_value={'provider_message_id': 'wamid.test'})
    before = reminder_service._db
    reminder_service._db = db
    try:
        with patch.object(reminder_service, '_send_wa_template', new=send), patch.object(reminder_service, '_now_dt', return_value=now), \
                patch.object(reminder_service, '_get_israel_weekday', return_value=weekday), patch.object(reminder_service, 'SEND_PACING_SECONDS', 0):
            answer = asyncio.run(reminder_service.send_pm_digest('p1', triggered_by='cron', skip_preferences=skip_preferences))
    finally:
        reminder_service._db = before
    sent_to = [next(p['text'] for p in call.args[2] if p['parameter_name'] == 'pm_name') for call in send.call_args_list]
    log = [call.args[0] for call in db.reminder_log.insert_one.call_args_list]
    return answer, sent_to, log


ACTIVE = manager('active', last_seen_at=ago(1), last_login_at=ago(80))
GONE = manager('gone', last_seen_at=ago(60), last_login_at=ago(90), created_at=ago(300))
SWITCHED_OFF = manager('off', last_seen_at=ago(1), whatsapp_notifications_enabled=False)
NO_DIGEST = manager('nodigest', last_seen_at=ago(1), reminder_preferences={'pm_digest': {'enabled': False}})
NEW = manager('new', created_at=ago(5))
NEVER_CAME = manager('never', created_at=ago(120))


def reasons(answer):
    return {r['user_id']: r.get('reason') or r['status'] for r in answer['results']}


def test_the_automatic_digest_goes_only_to_the_managers_who_use_the_app_and_want_it():
    answer, sent_to, log = run_digest([ACTIVE, GONE, SWITCHED_OFF, NO_DIGEST, NEW, NEVER_CAME])
    assert answer['status'] == 'completed'
    assert sent_to == ['מנהל active', 'מנהל new']
    assert reasons(answer) == {'active': 'sent', 'gone': 'user_dormant', 'off': 'wa_disabled', 'nodigest': 'user_disabled_pm_digest',
                               'new': 'sent', 'never': 'user_dormant'}


def test_only_what_was_sent_is_written_to_the_log():
    _, _, log = run_digest([ACTIVE, GONE, SWITCHED_OFF, NEVER_CAME])
    assert [(e['recipient_user_id'], e['type'], e['status'], e['triggered_by']) for e in log] == [('active', 'pm_digest', 'sent', 'cron')]


def test_a_manager_with_an_open_session_and_an_old_login_gets_it():
    answer, sent_to, _ = run_digest([manager('m', last_login_at=ago(200), last_seen_at=ago(0, 30))])
    assert sent_to == ['מנהל m'] and reasons(answer) == {'m': 'sent'}


def test_a_manager_who_comes_back_gets_the_digest_of_the_next_morning():
    gone = manager('m', last_seen_at=ago(60), created_at=ago(300))
    assert run_digest([gone])[1] == []
    back = dict(gone, last_seen_at=ago(0, 5))
    assert run_digest([back])[1] == ['מנהל m']


def test_the_day_a_manager_passes_45_days_the_digest_stops():
    m = manager('m', last_seen_at='2026-11-01T09:00:00+00:00')
    day = lambda d: datetime(2026, 12, d, 6, 0, tzinfo=timezone.utc)
    assert run_digest([m], now=day(15))[1] == ['מנהל m']          # 43 days and 21 hours
    assert run_digest([m], now=day(16))[1] == ['מנהל m']          # 44 days and 21 hours
    assert run_digest([m], now=day(17))[1] == []                  # 45 days and 21 hours


def test_a_send_by_hand_is_as_it_was_and_goes_to_every_manager():
    answer, sent_to, log = run_digest([ACTIVE, GONE, SWITCHED_OFF, NO_DIGEST, NEVER_CAME], skip_preferences=True)
    assert sent_to == ['מנהל active', 'מנהל gone', 'מנהל off', 'מנהל nodigest', 'מנהל never']
    assert set(reasons(answer).values()) == {'sent'} and len(log) == 5


def test_the_days_a_manager_chose_still_decide_for_one_who_uses_the_app():
    chose = manager('m', last_seen_at=ago(1), reminder_preferences={'pm_digest': {'days': [0, 1]}})
    assert run_digest([chose], weekday=1)[1] == ['מנהל m']
    answer, sent_to, _ = run_digest([chose], weekday=3)
    assert sent_to == [] and reasons(answer) == {'m': 'day_3_not_in_user_days'}


def test_the_reason_that_is_reported_comes_in_the_order_of_the_contractor_reminders():
    both = manager('m', last_seen_at=ago(1), whatsapp_notifications_enabled=False, reminder_preferences={'pm_digest': {'enabled': False}})
    gone = manager('g', last_seen_at=ago(90), reminder_preferences={'pm_digest': {'days': [0]}})
    answer, sent_to, _ = run_digest([both, gone])
    assert sent_to == [] and reasons(answer) == {'m': 'wa_disabled', 'g': 'user_dormant'}


def test_when_every_manager_rests_nothing_is_sent_and_nothing_fails():
    answer, sent_to, log = run_digest([GONE, SWITCHED_OFF, NEVER_CAME])
    assert answer['status'] == 'completed' and sent_to == [] and log == []
    assert reasons(answer) == {'gone': 'user_dormant', 'off': 'wa_disabled', 'never': 'user_dormant'}
