"""Password hashing and session tokens.

Passwords are hashed with Argon2id (the first choice in the OWASP Password Storage
Cheat Sheet), using argon2-cffi's default parameters. Session tokens are 256-bit
random strings; the database stores only their SHA-256 hash.

Argon2id is slow and memory-hungry on purpose: with argon2-cffi's defaults every hash
and every check uses 64 MiB of memory. FastAPI runs sign-in requests in a pool of about
40 threads, so a burst of sign-ins could use about 2.5 GiB and stop a small VM. A
bounded semaphore (a counter that lets at most N callers in at once while the rest
wait) therefore lets at most ``settings.password_hash_concurrency`` hashes and checks
run at the same time, which keeps their memory at that number times 64 MiB.
"""

import hashlib
import secrets
import threading

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.config import settings

_hasher = PasswordHasher()


def _new_hash_slots() -> threading.BoundedSemaphore:
    """The semaphore that hash_password and verify_password share, sized by the
    PASSWORD_HASH_CONCURRENCY setting."""
    return threading.BoundedSemaphore(settings.password_hash_concurrency)


_hash_slots = _new_hash_slots()


def hash_password(password: str) -> str:
    with _hash_slots:  # waits while every slot is in use
        return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    with _hash_slots:  # waits while every slot is in use
        try:
            return _hasher.verify(password_hash, password)
        except (VerificationError, InvalidHashError):
            return False


def new_session_token() -> str:
    """A random token for the session cookie (43 URL-safe characters, 256 bits)."""
    return secrets.token_urlsafe(32)


def hash_session_token(token: str) -> str:
    """What the sessions table stores instead of the token itself."""
    return hashlib.sha256(token.encode()).hexdigest()
