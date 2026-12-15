"""When the morning digest lets a manager rest (657).

The digest (reminder_service.send_pm_digest) went out every working morning to
every project manager with a phone - also to one who left the app months ago,
and also to one who switched "הודעות WhatsApp" off. From this batch the
AUTOMATIC digest skips both. Nothing is kept: the question is asked anew every
morning, so a manager who opens the app again gets the digest of the next
working morning.

"Used the app" is the later of the two times the server already keeps on a
user: last_seen_at (stamped on any request of a logged-in user, in the app or
on the site) and last_login_at (every kind of login). A user who never came is
counted from created_at - a new user gets his days. A user with no usable time
at all is not sent to.

Pure: nothing of the project is imported and nothing is opened; the user, the
time and the number of days are handed in.
"""
from datetime import datetime, timedelta, timezone


def _time(value):
    """An ISO text (or a datetime) as an aware time; None when it is not one."""
    if isinstance(value, datetime):
        ts = value
    elif isinstance(value, str) and value.strip():
        try:
            ts = datetime.fromisoformat(value.strip().replace('Z', '+00:00'))
        except ValueError:
            return None
    else:
        return None
    return ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)


def last_use(user):
    """When the user last used the app; for one who never came - when he was created. None when nothing is known."""
    user = user or {}
    used = [t for t in (_time(user.get('last_seen_at')), _time(user.get('last_login_at'))) if t]
    return max(used) if used else _time(user.get('created_at'))


def unused(user, now, days):
    """True when the user has not used the app for more than `days` days (or nothing is known of him)."""
    used = last_use(user)
    return used is None or used < now - timedelta(days=days)


def digest_rest(user, now, days):
    """Why the automatic digest does not go to this user this morning, or None when it does.

    'wa_disabled'  - he switched "הודעות WhatsApp" off (only an explicit False counts);
    'user_dormant' - he has not used the app for more than `days` days.
    The two words are those the contractor reminders already use for the same two reasons.
    """
    if (user or {}).get('whatsapp_notifications_enabled') is False:
        return 'wa_disabled'
    if unused(user, now, days):
        return 'user_dormant'
    return None
