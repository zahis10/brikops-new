"""The second half of asking for a code (656).

OTPService.request_otp makes a code and keeps it; it sends nothing. Whoever
asked has to schedule the SMS, with the plain code the answer carries under
'_code'. The address of an account deletion did only the first half: the user
was told "קוד אימות נשלח" and no SMS went out. This is the second half, in one
place.

It opens nothing and imports nothing: the background tasks of the request and
the code service are handed to it.
"""


def schedule_delivery(background_tasks, otp_svc, phone, result, platform='web'):
    """Schedule the SMS of the code that request_otp has just made.

    Returns True when an SMS was scheduled.

    The plain code is taken out of `result` here, always: whatever the caller
    answers with afterwards, the code is not in it.

    Nothing is scheduled when no new code was made: a refusal (a limit, a
    lock), or the answer "a code is already on its way" ('idempotent'), which
    brings no code of its own.
    """
    code = result.pop('_code', None)
    if not code or not result.get('success') or result.get('idempotent'):
        return False
    background_tasks.add_task(
        otp_svc.deliver_otp_background, phone, code, result.get('rid', ''), platform)
    return True
