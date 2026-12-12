"""The one admin account, set up from ADMIN_EMAIL and ADMIN_PASSWORD at backend start.

The admin reads the review queue (app/routers/admin.py) and no other athlete data.
Nobody can become admin through the API: registering always makes an athlete.
Instead, every time the backend starts, ``ensure_admin`` makes the database match the
two settings:

- The account with ADMIN_EMAIL becomes an admin whose password is ADMIN_PASSWORD. The
  start-up creates the account if it does not exist. When the password in the settings
  has changed, the start-up saves the new password and deletes the admin's sessions,
  so every browser that signed in with the old password is signed out.
- If ADMIN_EMAIL already belongs to an athlete (for example someone registered that
  address first), the start-up leaves the athlete's account exactly as it is and sets
  up no admin; it logs an error that says what to do. Turning that account into the
  admin would hand the athlete's own activities, plans and messages to the admin, and
  a mistake in the settings would lock a real athlete out of their account.
- Every other admin account (the settings named a different email before, or name none
  now) loses its password and its sessions, so nobody can sign in to it any more. The
  account keeps the admin role, so naming its email in the settings again brings it
  back instead of being refused as an athlete's account.

Settings that cannot make a usable account (only one of the two set, an email that
sign-in would refuse, or a password shorter than the 8 characters registration asks
for) count as "no admin", with a warning in the log. The password is never logged.
"""

import logging

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import User, UserRole, UserSession
from app.routers.auth import _normalize_email
from app.security import hash_password, verify_password

logger = logging.getLogger(__name__)

MIN_PASSWORD_LENGTH = 8  # the same minimum as registration (app/routers/auth.py)


def ensure_admin(db: Session, email: str, password: str) -> User | None:
    """Make the database's admin account match the settings, and commit.

    Returns the admin account, or None when the settings set up no admin.
    """
    admin_email = _usable_admin_email(email, password)

    former_admins = select(User).where(User.role == UserRole.ADMIN)
    if admin_email is not None:
        former_admins = former_admins.where(User.email != admin_email)
    for former in db.scalars(former_admins).all():
        former.password_hash = None
        _end_all_sessions(db, former)

    admin = _admin_account(db, admin_email, password) if admin_email is not None else None
    db.commit()
    return admin


def _usable_admin_email(email: str, password: str) -> str | None:
    """The normalized admin email, or None (with a warning) when there is to be no admin."""
    if not email.strip() and not password:
        return None
    if not email.strip() or not password:
        logger.warning("Set both ADMIN_EMAIL and ADMIN_PASSWORD to have an admin account.")
        return None
    try:
        normalized = _normalize_email(email)
    except ValueError:
        logger.warning("ADMIN_EMAIL is not a valid email address, so there is no admin.")
        return None
    if len(password) < MIN_PASSWORD_LENGTH:
        logger.warning(
            "ADMIN_PASSWORD is shorter than %d characters, so there is no admin.",
            MIN_PASSWORD_LENGTH,
        )
        return None
    return normalized


def _admin_account(db: Session, email: str, password: str) -> User | None:
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email, password_hash=hash_password(password), role=UserRole.ADMIN)
        db.add(user)
        db.flush()
        return user
    if user.role != UserRole.ADMIN:
        logger.error(
            "ADMIN_EMAIL belongs to an athlete's account, so there is no admin. The "
            "athlete's account was left unchanged. Choose another ADMIN_EMAIL, or delete "
            "that account, and restart the backend."
        )
        return None
    if user.password_hash is None or not verify_password(user.password_hash, password):
        user.password_hash = hash_password(password)
        _end_all_sessions(db, user)
    return user


def _end_all_sessions(db: Session, user: User) -> None:
    """Sign the account out of every browser."""
    db.execute(delete(UserSession).where(UserSession.user_id == user.id))
