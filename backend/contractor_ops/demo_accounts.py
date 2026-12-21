"""The test accounts of development are not accounts of a real server (#672).

Development creates a few accounts whose e-mail addresses are at two made-up domains. Their passwords are written in the code, and some of them in the
published site as well. On a server where quick login is off (config.ENABLE_QUICK_LOGIN: every server but a developer's own) such an account is nobody:
  - router.get_current_user and router.get_current_user_allow_pending_deletion refuse it on every request, whatever way its token was got;
  - the password login by phone (onboarding_router.login_with_phone) answers it as it answers a wrong password, and gives no token.
The login by e-mail has refused these addresses since before this file (auth_router.login). Nothing is changed in the database: where quick login is on,
the accounts work as they always did.
"""
DOMAINS = ('contractor-ops.com', 'brikops.dev')


def is_test_account(user) -> bool:
    """True when the e-mail address of this user is at one of the test domains, however it is written (letter case, spaces around it or around the domain)."""
    email = user.get('email') if isinstance(user, dict) else None
    if not isinstance(email, str):
        return False
    return email.lower().rpartition('@')[2].strip() in DOMAINS


def blocked(user, quick_login=None) -> bool:
    """True when this user must not be identified on this server: a test account, where quick login is off."""
    if quick_login is None:
        from config import ENABLE_QUICK_LOGIN as quick_login
    return (not quick_login) and is_test_account(user)
