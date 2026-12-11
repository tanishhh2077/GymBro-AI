"""Limits on sign-in and registration attempts.

Rate limiting means counting a client's attempts and refusing further attempts above a
threshold. Vega counts two things:

- Sign-in (POST /auth/login): at most 5 failed attempts per email address and at most
  20 failed attempts per client IP address in any 15 minutes. A successful sign-in
  clears the failures of its email address, but not those of its client address.
- Registration (POST /auth/register): at most 10 attempts per client IP address in any
  hour. Every registration hashes a password, even one that then finds its email taken,
  so every attempt counts.
- Post-activity insight (POST /activities/{id}/insight): at most 10 attempts per athlete
  in any hour. Each attempt is a paid model call, so every one counts, including those
  whose answer then fails the checks.
- Weekly plan (POST /plans): at most 10 attempts per athlete in any hour, counted the
  same way, the rule-based plan included.
- Ask your coach (POST /coach/messages): at most 20 questions per athlete in any hour,
  symptom questions (answered without the model) included.

A refused attempt gets 429 Too Many Requests with a Retry-After header (the number of
seconds to wait) before the endpoint looks up the account or hashes a password, so a
refusal costs almost nothing and reads the same whether or not the email has an account.

The windows slide: each attempt stops counting exactly one window after it was made.

The counts live in this process's memory. That is enough because the VM runs a single
backend process. With several worker processes each one would keep its own counts, and
the limits would multiply by the number of processes. The counts also start again from
zero when the backend restarts.
"""

import math
import threading
import time
from collections import OrderedDict

from fastapi import HTTPException, Request, status

SIGN_IN_WINDOW_S = 15 * 60
MAX_FAILED_SIGN_INS_PER_EMAIL = 5
MAX_FAILED_SIGN_INS_PER_ADDRESS = 20
REGISTRATION_WINDOW_S = 60 * 60
MAX_REGISTRATIONS_PER_ADDRESS = 10
INSIGHT_WINDOW_S = 60 * 60
MAX_INSIGHTS_PER_USER = 10
PLAN_WINDOW_S = 60 * 60
MAX_PLANS_PER_USER = 10
CHAT_WINDOW_S = 60 * 60
MAX_CHATS_PER_USER = 20

# How many email addresses or client addresses each log remembers. An attacker who
# sends attempts for millions of made-up emails cannot fill the memory: past this
# number the log forgets the keys that were updated longest ago. Measured with the
# longest keys (320-character emails, IPv6 addresses) and every key at its limit, the
# three full logs together take about 20 MiB.
MAX_KEYS = 10_000

# Where the time comes from: seconds that only ever increase. Tests replace this
# function to move time forward without sleeping.
clock = time.monotonic


class AttemptLog:
    """When each recent attempt was made, per key (an email address or a client address).

    Only attempts made less than ``window_s`` seconds ago count. The log keeps at most
    ``limit`` times per key (older ones cannot change the answer) and at most
    ``max_keys`` keys. The log does no locking of its own; callers hold ``_lock``.
    """

    def __init__(self, limit: int, window_s: float, max_keys: int = MAX_KEYS) -> None:
        self.limit = limit
        self.window_s = window_s
        self.max_keys = max_keys
        # Ordered from the key added to longest ago to the key added to most recently.
        self._times: OrderedDict[str, list[float]] = OrderedDict()

    def __len__(self) -> int:
        return len(self._times)

    def size_of(self, key: str) -> int:
        """How many times the log keeps for the key."""
        return len(self._times.get(key, ()))

    def wait_s(self, key: str, now: float) -> float:
        """Seconds until the key is under its limit again; 0 when it is under it now."""
        times = self._recent(key, now)
        if len(times) < self.limit:
            return 0.0
        # The key is under the limit again when the oldest of its last `limit`
        # attempts leaves the window.
        return times[-self.limit] + self.window_s - now

    def add(self, key: str, now: float) -> None:
        """Record an attempt by the key at time ``now``."""
        times = self._recent(key, now)
        times.append(now)
        del times[: -self.limit]
        self._times[key] = times
        self._times.move_to_end(key)
        self._drop_old(now)

    def remove(self, key: str, when: float) -> None:
        """Take back the attempt that ``add(key, when)`` recorded, if the log still has it."""
        times = self._times.get(key)
        if times and when in times:
            times.remove(when)
            if not times:
                del self._times[key]

    def forget(self, key: str) -> None:
        self._times.pop(key, None)

    def clear(self) -> None:
        self._times.clear()

    def _recent(self, key: str, now: float) -> list[float]:
        """The key's attempts that still count; drops the key's expired ones."""
        cutoff = now - self.window_s
        times = [t for t in self._times.get(key, ()) if t > cutoff]
        if times:
            self._times[key] = times
        else:
            self._times.pop(key, None)
        return times

    def _drop_old(self, now: float) -> None:
        """Drop keys whose attempts have all expired, then, while the log holds more than
        ``max_keys`` keys, the keys that were added to longest ago. Both kinds of key sit at
        the front of the ordered dictionary, so this stops at the first key it keeps."""
        cutoff = now - self.window_s
        while self._times:
            key, times = next(iter(self._times.items()))
            if times[-1] > cutoff and len(self._times) <= self.max_keys:
                break
            del self._times[key]


# One lock for all the logs, so that checking a limit and recording the attempt
# happen as one step even when many requests arrive at the same moment.
_lock = threading.Lock()
_failed_sign_ins_by_email = AttemptLog(MAX_FAILED_SIGN_INS_PER_EMAIL, SIGN_IN_WINDOW_S)
_failed_sign_ins_by_address = AttemptLog(MAX_FAILED_SIGN_INS_PER_ADDRESS, SIGN_IN_WINDOW_S)
_registrations_by_address = AttemptLog(MAX_REGISTRATIONS_PER_ADDRESS, REGISTRATION_WINDOW_S)
_insights_by_user = AttemptLog(MAX_INSIGHTS_PER_USER, INSIGHT_WINDOW_S)
_plans_by_user = AttemptLog(MAX_PLANS_PER_USER, PLAN_WINDOW_S)
_chats_by_user = AttemptLog(MAX_CHATS_PER_USER, CHAT_WINDOW_S)


def client_address(request: Request) -> str:
    """The IP address of the client that sent the request.

    In production uvicorn runs with --proxy-headers behind the Caddy web proxy, so
    ``request.client.host`` is already the athlete's address and not the proxy's. This
    function must not read X-Forwarded-For itself: any client can write that header.
    """
    return request.client.host if request.client else "unknown"


class SignInAttempt:
    """A sign-in attempt that has been counted as a failure until it succeeds."""

    def __init__(self, email: str, address: str, started_at: float) -> None:
        self.email = email
        self.address = address
        self.started_at = started_at

    def succeeded(self) -> None:
        """Clear the email's failures and take back this attempt from the address's count.

        The address keeps its other failures, so signing in to one's own account between
        guesses does not reset the per-address limit.
        """
        with _lock:
            _failed_sign_ins_by_email.forget(self.email)
            _failed_sign_ins_by_address.remove(self.address, self.started_at)


def start_sign_in(email: str, address: str) -> SignInAttempt:
    """Count a sign-in attempt before its password is checked, or raise 429.

    ``email`` must already be normalized (trimmed and lowercased, as ``LoginRequest``
    does). The attempt counts as a failure from the start, so many requests sent at the
    same moment cannot all pass this check before the first failure is recorded; the
    caller calls ``succeeded()`` when the password is right.
    """
    with _lock:
        now = clock()
        wait = max(
            _failed_sign_ins_by_email.wait_s(email, now),
            _failed_sign_ins_by_address.wait_s(address, now),
        )
        if wait > 0:
            raise _too_many("Too many sign-in attempts", wait)
        _failed_sign_ins_by_email.add(email, now)
        _failed_sign_ins_by_address.add(address, now)
    return SignInAttempt(email, address, now)


def start_registration(address: str) -> None:
    """Count a registration attempt before its password is hashed, or raise 429."""
    with _lock:
        now = clock()
        wait = _registrations_by_address.wait_s(address, now)
        if wait > 0:
            raise _too_many("Too many sign-up attempts", wait)
        _registrations_by_address.add(address, now)


def start_insight(user_id: int) -> float:
    """Count an insight attempt before the model is called.

    Returns 0 when the attempt may go ahead (and records it), or the seconds to wait
    when the athlete is at the limit (and records nothing). The route answers 429 itself,
    because the coach's errors carry a ``code`` the screen reads.
    """
    key = str(user_id)
    with _lock:
        now = clock()
        wait = _insights_by_user.wait_s(key, now)
        if wait > 0:
            return wait
        _insights_by_user.add(key, now)
        return 0.0


def start_plan(user_id: int) -> float:
    """Count a weekly-plan attempt, like ``start_insight``: 0 to go ahead, else seconds."""
    key = str(user_id)
    with _lock:
        now = clock()
        wait = _plans_by_user.wait_s(key, now)
        if wait > 0:
            return wait
        _plans_by_user.add(key, now)
        return 0.0


def start_chat(user_id: int) -> float:
    """Count a chat question, like ``start_insight``: 0 to go ahead, else seconds."""
    key = str(user_id)
    with _lock:
        now = clock()
        wait = _chats_by_user.wait_s(key, now)
        if wait > 0:
            return wait
        _chats_by_user.add(key, now)
        return 0.0


def reset() -> None:
    """Forget every attempt (used by the tests)."""
    with _lock:
        _failed_sign_ins_by_email.clear()
        _failed_sign_ins_by_address.clear()
        _registrations_by_address.clear()
        _insights_by_user.clear()
        _plans_by_user.clear()
        _chats_by_user.clear()


def _too_many(what: str, wait_s: float) -> HTTPException:
    minutes = max(1, math.ceil(wait_s / 60))
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        f"{what}. Try again in {minutes} minute{'' if minutes == 1 else 's'}.",
        headers={"Retry-After": str(max(1, math.ceil(wait_s)))},
    )
