"""DELETE /me checks the password, so its wrong passwords count toward the sign-in limits.

Without this, someone holding a stolen session could guess the account's password at
DELETE /me with no limit, and then use it on other sites where it was reused (threat
model T41). The deletion shares the sign-in counts (app/rate_limit.py): 5 wrong
passwords per email address and 20 per client address in any 15 minutes, counted
together with failed sign-ins.
"""

import pytest
from fastapi.testclient import TestClient

from app import rate_limit
from app.main import app
from app.routers import me as me_router

PASSWORD = "correct horse battery"
WINDOW_S = 15 * 60


class FakeClock:
    """A clock that moves only when a test calls advance()."""

    def __init__(self, now: float = 10_000.0) -> None:
        self.now = now

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


@pytest.fixture
def clock(monkeypatch):
    fake = FakeClock()
    monkeypatch.setattr(rate_limit, "clock", fake)
    return fake


@pytest.fixture
def password_checks(monkeypatch):
    """Counts the calls that DELETE /me makes to the (real) password check."""
    calls = []
    real = me_router.verify_password

    def counting(password_hash, password):
        calls.append(password)
        return real(password_hash, password)

    monkeypatch.setattr(me_router, "verify_password", counting)
    return calls


def _sign_up(client, email="sam@example.com"):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    assert res.status_code == 201
    return client


@pytest.fixture
def sam(client):
    """The test client, signed in as sam@example.com."""
    return _sign_up(client)


def _delete(client, password=PASSWORD):
    return client.request("DELETE", "/me", json={"password": password})


def _wrong_deletes(client, times):
    for _ in range(times):
        assert _delete(client, password="not my password").status_code == 403


def _login(email="sam@example.com", password=PASSWORD):
    return TestClient(app).post("/auth/login", json={"email": email, "password": password})


def test_after_five_wrong_passwords_even_the_right_one_is_refused(sam, clock):
    _wrong_deletes(sam, 5)

    res = _delete(sam)

    assert res.status_code == 429
    assert res.headers["Retry-After"] == str(WINDOW_S)
    assert sam.get("/auth/me").status_code == 200  # the account is still there


def test_a_refused_deletion_never_reaches_the_password_check(sam, clock, password_checks):
    _wrong_deletes(sam, 5)
    assert len(password_checks) == 5

    assert _delete(sam).status_code == 429
    assert len(password_checks) == 5


def test_wrong_passwords_at_deletion_block_signing_in(sam, clock):
    _wrong_deletes(sam, 5)

    assert _login().status_code == 429


def test_failed_sign_ins_block_deleting_the_account(sam, clock):
    for _ in range(5):
        assert _login(password="not my password").status_code == 401

    assert _delete(sam).status_code == 429
    assert sam.get("/auth/me").status_code == 200


def test_the_right_password_before_the_limit_still_deletes(sam, clock):
    _wrong_deletes(sam, 4)

    assert _delete(sam).status_code == 204


def test_deleting_is_possible_again_after_15_minutes(sam, clock):
    _wrong_deletes(sam, 5)
    clock.advance(WINDOW_S)

    assert _delete(sam).status_code == 204


def test_wrong_passwords_at_deletion_count_toward_the_addresss_limit(sam, clock):
    # Four accounts from one address, five wrong passwords each: 20 failures in all.
    _wrong_deletes(sam, 5)
    for email in ["alex@example.com", "kim@example.com", "lee@example.com"]:
        _wrong_deletes(_sign_up(TestClient(app), email), 5)
    _sign_up(TestClient(app), "pat@example.com")

    # A fifth account from the same address has no failures of its own, and is refused.
    assert _login(email="pat@example.com").status_code == 429


def test_a_deleted_accounts_failures_do_not_pass_to_a_new_account_with_its_email(sam, clock):
    _wrong_deletes(sam, 4)
    assert _delete(sam).status_code == 204  # the right password clears the email's failures

    _sign_up(TestClient(app))  # someone registers sam@example.com again

    assert _login(password="not my password").status_code == 401  # 401, not 429
