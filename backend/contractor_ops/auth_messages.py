"""What a person is told when a password login is refused. auth_lockout.py raises these texts.

The text depends on one thing only: how many refusals this address already has from this network (the counter that
auth_lockout.py keeps). It never depends on whether the address is registered, nor on what exactly was wrong, so an
unknown address and a wrong password read the same and nobody learns from the text who has an account.
"""

WRONG = 'פרטי ההתחברות שגויים.'
WARN_FROM = 2   # the warning is added when this many tries, or fewer, are left before the pause


def refused(left, pause_minutes):
    """The text after a refusal that did not start a pause. `left` = how many tries are left before the pause."""
    if left < 1 or left > WARN_FROM:
        return WRONG
    if left == 1:
        return f'{WRONG} נשאר עוד ניסיון אחד לפני השהיה של {pause_minutes} דקות.'
    return f'{WRONG} נשארו עוד {left} ניסיונות לפני השהיה של {pause_minutes} דקות.'


def paused(seconds_left):
    """The text of the pause: at the refusal that starts it, and at every try while it lasts."""
    minutes = max(1, -(-int(seconds_left) // 60))   # rounded up: 61 seconds are "2 minutes", never "0"
    when = 'בעוד דקה' if minutes == 1 else f'בעוד {minutes} דקות'
    return f'ההתחברות מושהית בגלל ריבוי ניסיונות כושלים. אפשר לנסות שוב {when}.'
