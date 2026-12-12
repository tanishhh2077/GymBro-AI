"""Register, sign in, sign out, and who is signed in."""

import re
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.auth import CurrentUser, DbSession, SessionToken, end_session, start_session
from app.models import User
from app.rate_limit import client_address, start_registration, start_sign_in
from app.security import hash_password, verify_password
from app.text import DisplayName

router = APIRouter(prefix="/auth", tags=["auth"])

# Something@something.something, with no spaces. Deliverability is not checked.
_EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


def _normalize_email(value: str) -> str:
    email = value.strip().lower()
    if not _EMAIL_PATTERN.fullmatch(email):
        raise ValueError("Enter a valid email address")
    return email


Email = Annotated[str, Field(max_length=320), AfterValidator(_normalize_email)]


class RegisterRequest(BaseModel):
    email: Email
    # At least 8 characters (NIST SP 800-63B); the upper bound keeps hashing cheap.
    password: str = Field(min_length=8, max_length=256)
    # Cleaned of control and format characters; 1 to 120 characters once cleaned.
    display_name: DisplayName | None = None
    # Any other field, such as "role", is ignored: registering always makes an athlete.


class LoginRequest(BaseModel):
    email: Email
    password: str = Field(max_length=256)


class UserOut(BaseModel):
    """The signed-in user, as /auth/register, /auth/login, /auth/me and PATCH /me return it.

    The settings screen shows the profile fields; role ("athlete" or "admin") tells
    the frontend whether to show the link to the review queue.
    """

    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    display_name: str | None
    sex: str | None  # "female", "male" or None
    birth_year: int | None
    max_hr: int | None
    role: str


@router.post("/register", status_code=status.HTTP_201_CREATED, response_model=UserOut)
def register(body: RegisterRequest, db: DbSession, request: Request, response: Response) -> User:
    """Create an account and sign it in."""
    start_registration(client_address(request))  # 429 before any password hashing
    user = User(
        email=body.email,
        password_hash=hash_password(body.password),
        display_name=body.display_name,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "An account with this email already exists"
        ) from None
    start_session(db, user, response)
    return user


@router.post("/login", response_model=UserOut)
def login(body: LoginRequest, db: DbSession, request: Request, response: Response) -> User:
    """Sign in. A wrong password and an unknown email get the same answer."""
    # Counted as a failure until the password is right; 429 before any lookup or hashing.
    attempt = start_sign_in(body.email, client_address(request))
    user = db.scalar(select(User).where(User.email == body.email))
    if (
        user is None
        or user.password_hash is None
        or not verify_password(user.password_hash, body.password)
    ):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong email or password")
    attempt.succeeded()
    start_session(db, user, response)
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(db: DbSession, response: Response, token: SessionToken = None) -> None:
    """Sign out: end the session on the server and drop the cookie."""
    end_session(db, token, response)


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    """The signed-in athlete. The frontend calls this to know whether to show sign-in."""
    return user
