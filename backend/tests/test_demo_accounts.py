"""#672 — the test accounts of development (contractor_ops/demo_accounts.py): which user is one of them, and where one is refused.

No server and no database: the rule is two small functions. The addresses are put together here from their parts, so that no address is written in this file.
"""
import pytest

from contractor_ops import demo_accounts as D

REAL = ('example.test', 'brikops.com', 'gmail.test')


def user(name, domain):
    return {'id': 'u-1', 'name': 'somebody', 'email': name + '@' + domain}


def test_the_test_domains_are_the_two_of_development():
    assert D.DOMAINS == ('contractor-ops.com', 'brikops.dev')


@pytest.mark.parametrize('domain', D.DOMAINS)
@pytest.mark.parametrize('name', ['pm', 'contractor1', 'anybody.else', 'a+b'])
def test_an_address_at_a_test_domain_is_a_test_account(name, domain):
    assert D.is_test_account(user(name, domain)) is True


@pytest.mark.parametrize('domain', D.DOMAINS)
def test_letter_case_and_spaces_do_not_hide_a_test_account(domain):
    for written in (domain.upper(), domain.title(), domain + ' ', ' ' + domain, domain + '\n', domain.capitalize() + '  '):
        assert D.is_test_account({'email': 'Pm@' + written}) is True
        assert D.is_test_account({'email': '  pm@' + written}) is True


@pytest.mark.parametrize('domain', REAL + ('not-contractor-ops.com', 'mail.contractor-ops.com', 'contractor-ops.com.example.test', 'contractor-ops.co', 'brikops.dev.example.test',
                                            'xbrikops.dev', 'brikops.development'))
def test_a_real_domain_is_not_one_even_when_it_looks_alike(domain):
    assert D.is_test_account(user('pm', domain)) is False


def test_only_the_domain_counts_not_the_name_before_it():
    for domain in D.DOMAINS:
        assert D.is_test_account(user(domain, 'example.test')) is False
        assert D.is_test_account({'email': 'pm@' + domain + '@' + 'example.test'}) is False   # the domain is what stands after the LAST at-sign
        assert D.is_test_account({'email': 'pm@' + 'example.test' + '@' + domain}) is True


@pytest.mark.parametrize('value', [None, '', '   ', 0, 5, [], {}, b'pm', 'no-at-sign', '@', 'pm@'])
def test_a_user_with_no_usable_address_is_not_one(value):
    assert D.is_test_account({'id': 'u-1', 'email': value}) is False


@pytest.mark.parametrize('not_a_user', [None, '', 'a string', 7, [], ('email', 'x')])
def test_something_that_is_not_a_user_is_not_one(not_a_user):
    assert D.is_test_account(not_a_user) is False
    assert D.blocked(not_a_user, quick_login=False) is False


def test_a_user_with_no_email_field_at_all_is_not_one():
    assert D.is_test_account({'id': 'u-1', 'phone_e164': 'a phone'}) is False
    assert D.blocked({'id': 'u-1'}, quick_login=False) is False


@pytest.mark.parametrize('domain', D.DOMAINS)
def test_where_quick_login_is_off_a_test_account_is_blocked(domain):
    assert D.blocked(user('pm', domain), quick_login=False) is True
    assert D.blocked({'email': 'PM@' + domain.upper() + ' '}, quick_login=False) is True


@pytest.mark.parametrize('domain', D.DOMAINS)
def test_where_quick_login_is_on_nobody_is_blocked(domain):
    assert D.blocked(user('pm', domain), quick_login=True) is False


@pytest.mark.parametrize('domain', REAL)
@pytest.mark.parametrize('quick', [True, False])
def test_a_real_user_is_never_blocked(domain, quick):
    assert D.blocked(user('pm', domain), quick_login=quick) is False
    assert D.blocked({'id': 'u-1', 'email': None}, quick_login=quick) is False


def test_the_answer_is_always_a_plain_true_or_false():
    for u in (user('pm', D.DOMAINS[0]), user('pm', 'example.test'), None, {}):
        for quick in (True, False):
            assert D.blocked(u, quick_login=quick) in (True, False)
            assert isinstance(D.blocked(u, quick_login=quick), bool)
