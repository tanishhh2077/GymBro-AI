"""Who is signed in: the session cookie and the CurrentUser dependency.

Access control rule: every endpoint that reads or changes an athlete's data takes
`user: CurrentUser` and filters its queries by `user.id`. A request without a valid
session gets 401 before the endpoint runs.

    @router.get("/goals")
    def list_goals(user: CurrentUser, db: DbSession) -> list[Goal]:
        return db.scalars(select(Goal).where(Goal.user_id == user.id)).all()

The admin's endpoints (only the review queue in app/routers/admin.py) depend on
`require_admin` instead: 401 without a session, 403 "Admins only" for an athlete.
"""

from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, Response, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import User, UserRole, UserSession
from app.security import hash_session_token, new_session_token

SESSION_COOKIE = "vega_session"
SESSION_LIFETIME = timedelta(days=14)

DbSession = Annotated[Session, Depends(get_db)]
SessionToken = Annotated[str | None, Cookie(alias=SESSION_COOKIE)]


def _cookie_options() -> dict:
    # HttpOnly: page scripts cannot read the token. SameSite=Lax: other sites cannot
    # make the browser send it with their requests (protects against CSRF).
    return {
        "path": "/",
        "httponly": True,
        "samesite": "lax",
        "secure": settings.session_cookie_secure,
    }


def start_session(db: Session, user: User, response: Response) -> None:
    """Save a new session for the user and send its token to the browser as a cookie."""
    token = new_session_token()
    db.add(
        UserSession(
            user_id=user.id,
            token_hash=hash_session_token(token),
            expires_at=datetime.now(UTC) + SESSION_LIFETIME,
        )
    )
    db.commit()
    response.set_cookie(
        SESSION_COOKIE, token, max_age=int(SESSION_LIFETIME.total_seconds()), **_cookie_options()
    )


def end_session(db: Session, token: str | None, response: Response) -> None:
    """Delete the session on the server and tell the browser to drop the cookie."""
    if token:
        db.execute(delete(UserSession).where(UserSession.token_hash == hash_session_token(token)))
        db.commit()
    response.delete_cookie(SESSION_COOKIE, **_cookie_options())


def current_user(db: DbSession, token: SessionToken = None) -> User:
    """The signed-in athlete, or 401 if the cookie is missing, unknown or expired."""
    if token:
        user = db.scalar(
            select(User)
            .join(UserSession, UserSession.user_id == User.id)
            .where(
                UserSession.token_hash == hash_session_token(token),
                UserSession.expires_at > datetime.now(UTC),
            )
        )
        if user is not None:
            return user
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in")


CurrentUser = Annotated[User, Depends(current_user)]


def require_admin(user: CurrentUser) -> User:
    """The signed-in admin: 401 without a session (from CurrentUser), 403 for an athlete."""
    if user.role != UserRole.ADMIN:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Admins only")
    return user


AdminUser = Annotated[User, Depends(require_admin)]
