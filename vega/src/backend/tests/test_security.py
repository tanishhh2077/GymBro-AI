"""Password hashing: at most PASSWORD_HASH_CONCURRENCY hashes or checks run at once.

Argon2id (the password hashing method) uses 64 MiB of memory for every hash and every
check, so the number that run at the same time decides how much memory a burst of
sign-ins can take.
"""

import threading
import time

import pytest
from argon2.exceptions import VerificationError
from pydantic import ValidationError

from app import security
from app.config import Settings, settings


class _SlowHasher:
    """Stands in for argon2's PasswordHasher. Every call takes a moment and records how
    many calls were running at the same time."""

    def __init__(self, seconds: float = 0.05, fail: bool = False) -> None:
        self.seconds = seconds
        self.fail = fail
        self.running = 0
        self.most_at_once = 0
        self._lock = threading.Lock()

    def _work(self) -> None:
        with self._lock:
            self.running += 1
            self.most_at_once = max(self.most_at_once, self.running)
        time.sleep(self.seconds)
        with self._lock:
            self.running -= 1
        if self.fail:
            raise VerificationError("wrong password")

    def hash(self, password: str) -> str:
        self._work()
        return "fake-hash"

    def verify(self, password_hash: str, password: str) -> bool:
        self._work()
        return True


def _run_together(*calls) -> None:
    """Start every call in its own thread at the same moment and wait for all of them."""
    start = threading.Barrier(len(calls))

    def run(call):
        start.wait()
        call()

    # Daemon threads: a call stuck waiting for a slot fails the test instead of hanging pytest.
    threads = [threading.Thread(target=run, args=(call,), daemon=True) for call in calls]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
        assert not thread.is_alive(), "a password hash never finished"


def _limit_hashing_to(monkeypatch, slots: int) -> None:
    monkeypatch.setattr(settings, "password_hash_concurrency", slots)
    monkeypatch.setattr(security, "_hash_slots", security._new_hash_slots())


def _four_mixed_calls():
    return (
        lambda: security.hash_password("one password"),
        lambda: security.verify_password("stored", "two password"),
        lambda: security.hash_password("three password"),
        lambda: security.verify_password("stored", "four password"),
    )


def test_with_one_slot_two_password_checks_never_overlap(monkeypatch):
    _limit_hashing_to(monkeypatch, 1)
    hasher = _SlowHasher()
    monkeypatch.setattr(security, "_hasher", hasher)

    _run_together(
        lambda: security.verify_password("stored", "first guess"),
        lambda: security.verify_password("stored", "second guess"),
    )

    assert hasher.most_at_once == 1


def test_hashing_and_checking_share_the_same_slots(monkeypatch):
    _limit_hashing_to(monkeypatch, 1)
    hasher = _SlowHasher()
    monkeypatch.setattr(security, "_hasher", hasher)

    _run_together(*_four_mixed_calls())

    assert hasher.most_at_once == 1


def test_the_default_of_two_slots_lets_two_run_at_once_but_never_more(monkeypatch):
    hasher = _SlowHasher(seconds=0.1)
    monkeypatch.setattr(security, "_hasher", hasher)

    _run_together(*_four_mixed_calls())

    assert hasher.most_at_once == 2


def test_a_failed_check_gives_its_slot_back(monkeypatch):
    _limit_hashing_to(monkeypatch, 1)
    monkeypatch.setattr(security, "_hasher", _SlowHasher(seconds=0, fail=True))
    assert security.verify_password("stored", "wrong password") is False

    # If the failed check had kept the only slot, this call would wait forever.
    monkeypatch.setattr(security, "_hasher", _SlowHasher(seconds=0))
    _run_together(lambda: security.verify_password("stored", "right password"))


def test_the_setting_defaults_to_two_and_must_be_at_least_one(monkeypatch):
    monkeypatch.delenv("PASSWORD_HASH_CONCURRENCY", raising=False)

    assert Settings(_env_file=None).password_hash_concurrency == 2
    with pytest.raises(ValidationError):
        Settings(_env_file=None, password_hash_concurrency=0)


def test_real_argon2_still_hashes_and_checks_through_the_slots():
    stored = security.hash_password("correct horse battery")

    assert stored.startswith("$argon2id$")
    assert security.verify_password(stored, "correct horse battery") is True
    assert security.verify_password(stored, "wrong horse battery") is False
