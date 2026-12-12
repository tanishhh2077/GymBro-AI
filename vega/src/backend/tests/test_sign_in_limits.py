"""Limits on sign-in and registration attempts (app/rate_limit.py).

A refused attempt gets 429 Too Many Requests and a Retry-After header, which tells the
client how many seconds to wait. The tests move a fake clock instead of sleeping.
"""

import threading

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker

from app import rate_limit
from app.db import Base, get_db
from app.main import app
from app.models import User
from app.routers import auth as auth_router

PASSWORD = "correct horse battery"
REFUSED = "Too many sign-in attempts. Try again in 15 minutes."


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
    """Counts the calls that sign-in makes to the (real) password check."""
    calls = []
    real = auth_router.verify_password

    def counting(password_hash, password):
        calls.append(password)
        return real(password_hash, password)

    monkeypatch.setattr(auth_router, "verify_password", counting)
    return calls


@pytest.fixture
def threaded_client(tmp_path):
    """An API client on a SQLite file, where each thread gets its own connection, so that
    requests can run at the same time. (The in-memory database of the ``client`` fixture
    shares one connection, which fails when two threads query it at once.)"""
    engine = create_engine(
        f"sqlite:///{tmp_path / 'vega.db'}", connect_args={"check_same_thread": False}
    )
    Base.metadata.create_all(engine)
    make_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _test_db():
        with make_session() as session:
            yield session

    app.dependency_overrides[get_db] = _test_db
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()
        engine.dispose()


def _from_address(address: str) -> TestClient:
    """A client whose requests come from another IP address."""
    return TestClient(app, client=(address, 50000))


def _register(client, email="sam@example.com"):
    res = client.post("/auth/register", json={"email": email, "password": PASSWORD})
    client.cookies.clear()
    return res


def _login(client, email="sam@example.com", password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def _fail(client, email="sam@example.com", times=1):
    for _ in range(times):
        assert _login(client, email, "wrong password").status_code == 401


# --- failed sign-ins per email address ------------------------------------------------


def test_five_failed_sign_ins_are_answered_and_the_sixth_attempt_is_refused(client, clock):
    _register(client)
    _fail(client, times=5)

    res = _login(client)  # even the right password is refused now

    assert res.status_code == 429
    assert res.json() == {"detail": REFUSED}
    assert res.headers["Retry-After"] == "900"
    assert "vega_session" not in res.cookies


def test_a_refused_attempt_never_reaches_the_password_check(client, clock, password_checks):
    _register(client)
    _fail(client, times=5)
    assert len(password_checks) == 5

    assert _login(client).status_code == 429
    assert len(password_checks) == 5


def test_the_email_counts_the_same_however_it_is_typed(client, clock):
    _register(client)
    for typed in ["Sam@Example.com", " SAM@example.com", "sam@EXAMPLE.COM ", "sam@example.com"]:
        _fail(client, email=typed)
    _fail(client, email="  sam@example.com  ")

    assert _login(client, email="SAM@example.com").status_code == 429


def test_failures_for_one_email_do_not_block_another(client, clock):
    _register(client, "sam@example.com")
    _register(client, "alex@example.com")
    _fail(client, email="sam@example.com", times=5)

    assert _login(client, email="alex@example.com").status_code == 200


def test_the_refusal_is_the_same_whether_or_not_the_email_has_an_account(client, clock):
    _register(client, "sam@example.com")
    _fail(client, email="sam@example.com", times=5)
    _fail(client, email="nobody@example.com", times=5)

    known = _login(client, email="sam@example.com")
    unknown = _login(client, email="nobody@example.com")

    assert known.status_code == unknown.status_code == 429
    assert known.json() == unknown.json()
    assert known.headers["Retry-After"] == unknown.headers["Retry-After"]


def test_failed_sign_ins_expire_after_15_minutes(client, clock):
    _register(client)
    _fail(client, times=5)

    clock.advance(15 * 60 - 1)
    almost = _login(client)
    assert almost.status_code == 429
    assert almost.json() == {"detail": "Too many sign-in attempts. Try again in 1 minute."}
    assert almost.headers["Retry-After"] == "1"

    clock.advance(1)
    assert _login(client).status_code == 200


def test_the_window_slides_so_each_failure_expires_on_its_own(client, clock):
    _register(client)
    _fail(client, times=3)
    clock.advance(10 * 60)
    _fail(client, times=2)

    # The three oldest failures leave the window 5 minutes from now.
    res = _login(client)
    assert res.status_code == 429
    assert res.headers["Retry-After"] == "300"
    assert res.json() == {"detail": "Too many sign-in attempts. Try again in 5 minutes."}

    clock.advance(5 * 60)
    _fail(client, times=3)  # two failures still count, so three more are allowed
    assert _login(client).status_code == 429


def test_a_successful_sign_in_clears_the_emails_failures(client, clock):
    _register(client)
    _fail(client, times=4)
    assert _login(client).status_code == 200
    client.cookies.clear()

    _fail(client, times=5)
    assert _login(client).status_code == 429


# --- failed sign-ins per client address -----------------------------------------------


def test_twenty_failures_from_one_address_block_every_email_from_that_address(client, clock):
    _register(client, "sam@example.com")
    for i in range(20):
        _fail(client, email=f"guess{i}@example.com")

    res = _login(client, email="sam@example.com")  # a fresh email with the right password
    assert res.status_code == 429
    assert res.json() == {"detail": REFUSED}

    # Another address is not affected, and neither is the email itself.
    assert _login(_from_address("203.0.113.7"), email="sam@example.com").status_code == 200


def test_a_successful_sign_in_does_not_clear_the_addresss_failures(client, clock):
    _register(client)
    for i in range(19):
        _fail(client, email=f"guess{i}@example.com")
    assert _login(client).status_code == 200  # the success itself is not a failure
    client.cookies.clear()

    _fail(client, email="guess19@example.com")  # the 20th failure is still answered
    assert _login(client, email="guess20@example.com").status_code == 429


def test_the_address_failures_expire_after_15_minutes(client, clock):
    for i in range(20):
        _fail(client, email=f"guess{i}@example.com")
    assert _login(client, email="guess20@example.com").status_code == 429

    clock.advance(15 * 60)

    assert _login(client, email="guess20@example.com", password="wrong").status_code == 401


def test_simultaneous_attempts_cannot_slip_past_the_limit(threaded_client, clock, monkeypatch):
    """Each attempt is counted before its password check, so ten requests sent at the
    same moment cannot all pass the check before the first failure is recorded."""
    _register(threaded_client)
    inside_check = threading.Semaphore(0)
    release = threading.Event()

    def slow_wrong_password(password_hash, password):
        inside_check.release()
        release.wait(timeout=10)
        return False

    monkeypatch.setattr(auth_router, "verify_password", slow_wrong_password)
    statuses = []
    answered = threading.Semaphore(0)

    def attempt():
        statuses.append(_login(TestClient(app), password="wrong password").status_code)
        answered.release()

    threads = [threading.Thread(target=attempt, daemon=True) for _ in range(10)]
    for thread in threads:
        thread.start()
    # Five attempts are let in and wait inside the password check, and the five others
    # are answered at once, while those five are still waiting.
    five_inside = all(inside_check.acquire(timeout=5) for _ in range(5))
    five_answered = all(answered.acquire(timeout=5) for _ in range(5))
    release.set()
    for thread in threads:
        thread.join(timeout=10)

    assert five_inside
    assert five_answered
    assert sorted(statuses) == [401] * 5 + [429] * 5


# --- registrations per client address -------------------------------------------------


def test_ten_registrations_per_address_per_hour(client, clock, db, monkeypatch):
    hashes = []
    real = auth_router.hash_password
    monkeypatch.setattr(auth_router, "hash_password", lambda p: hashes.append(p) or real(p))
    for i in range(10):
        assert _register(client, f"athlete{i}@example.com").status_code == 201

    res = _register(client, "athlete10@example.com")

    assert res.status_code == 429
    assert res.json() == {"detail": "Too many sign-up attempts. Try again in 60 minutes."}
    assert res.headers["Retry-After"] == "3600"
    assert len(hashes) == 10  # the refused registration hashed nothing
    assert db.scalar(select(func.count()).select_from(User)) == 10


def test_the_registration_limit_is_per_address_and_expires_after_an_hour(client, clock):
    for i in range(10):
        _register(client, f"athlete{i}@example.com")
    assert _register(client, "late@example.com").status_code == 429

    assert _register(_from_address("203.0.113.7"), "other@example.com").status_code == 201

    clock.advance(60 * 60)
    assert _register(client, "late@example.com").status_code == 201


def test_a_registration_with_a_taken_email_still_counts(client, clock):
    """Every registration hashes a password before the database reports a taken email,
    so a refused duplicate costs as much as a new account and counts the same."""
    _register(client, "sam@example.com")
    for _ in range(9):
        assert _register(client, "sam@example.com").status_code == 409

    assert _register(client, "new@example.com").status_code == 429


def test_registering_does_not_use_up_sign_in_attempts(client, clock):
    for i in range(10):
        _register(client, f"athlete{i}@example.com")

    assert _login(client, email="athlete0@example.com").status_code == 200


# --- the store stays small -----------------------------------------------------------


def test_expired_entries_are_dropped():
    log = rate_limit.AttemptLog(limit=5, window_s=60, max_keys=100)
    log.add("a@example.com", now=0)
    log.add("b@example.com", now=1)

    log.add("c@example.com", now=62)

    assert len(log) == 1


def test_the_number_of_keys_is_capped_by_dropping_the_least_recently_used():
    log = rate_limit.AttemptLog(limit=1, window_s=60, max_keys=3)
    for second, key in enumerate(["a", "b", "c", "d", "e"]):
        log.add(key, now=second)

    assert len(log) == 3
    assert log.wait_s("a", now=5) == 0  # forgotten
    assert log.wait_s("e", now=5) > 0  # remembered


def test_one_key_keeps_at_most_its_limit_of_times():
    log = rate_limit.AttemptLog(limit=5, window_s=60, max_keys=10)
    for second in range(50):
        log.add("a", now=second)

    assert log.size_of("a") == 5
    assert log.wait_s("a", now=50) == pytest.approx(45 + 60 - 50)
