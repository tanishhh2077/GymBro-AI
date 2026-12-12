"""The signed-in athlete's own account: edit the profile, export all data, delete the account.

The settings screen uses these endpoints. /auth/me reads the profile.
"""

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request, Response, status
from fastapi.responses import StreamingResponse
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic_core import PydanticCustomError

from app.auth import CurrentUser, DbSession, SessionToken, end_session
from app.export import export_document
from app.models import Sex, User
from app.rate_limit import client_address, start_sign_in
from app.routers.auth import UserOut
from app.security import verify_password
from app.text import DisplayName, range_rule

router = APIRouter(prefix="/me", tags=["me"])

EARLIEST_BIRTH_YEAR = 1900
MINIMUM_AGE = 13  # the usual minimum age for an online account


def _birth_year_rule(year: int) -> int:
    latest = datetime.now(UTC).year - MINIMUM_AGE
    if not EARLIEST_BIRTH_YEAR <= year <= latest:
        raise PydanticCustomError(
            "out_of_range", f"Enter a birth year from {EARLIEST_BIRTH_YEAR} to {latest}"
        )
    return year


BirthYear = Annotated[int, AfterValidator(_birth_year_rule)]
# Used for heart-rate zones and training load instead of the 220 - age estimate.
MaxHeartRate = Annotated[int, range_rule("Enter a max heart rate from 100 to 230", 100, 230)]


class ProfileUpdate(BaseModel):
    """A partial edit: only the fields sent change, and null clears a field.

    Other fields, such as email or role, are ignored.
    """

    model_config = ConfigDict(use_enum_values=True)

    display_name: DisplayName | None = None
    sex: Sex | None = None
    birth_year: BirthYear | None = None
    max_hr: MaxHeartRate | None = None


class DeleteAccountRequest(BaseModel):
    password: str = Field(max_length=256)


@router.patch("", response_model=UserOut)
def edit_profile(body: ProfileUpdate, user: CurrentUser, db: DbSession) -> User:
    """Change the athlete's display name, sex, birth year or max heart rate."""
    for field, value in body.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    return user


@router.get("/export")
def export_data(user: CurrentUser, db: DbSession) -> StreamingResponse:
    """Download everything Vega stores about the athlete as one JSON file.

    The file is sent in pieces (see app/export.py), because the per-second samples
    of 12 weeks of activities can reach about 15 MB.
    """
    filename = f"vega-export-{datetime.now(UTC).date().isoformat()}.json"
    return StreamingResponse(
        export_document(db, user),
        media_type="application/json",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            # Personal data: no browser or proxy should keep a copy.
            "Cache-Control": "no-store",
        },
    )


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    body: DeleteAccountRequest,
    user: CurrentUser,
    db: DbSession,
    request: Request,
    response: Response,
    token: SessionToken = None,
) -> None:
    """Delete the account and all of the athlete's data, then sign out.

    The password is asked again, so a stolen session cookie, or a request forged by
    another site, cannot delete the account in one step. A wrong password answers
    403 and deletes nothing. Every table's foreign key to users has ON DELETE
    CASCADE, so deleting the user row deletes all of the athlete's rows.

    The password check counts toward the sign-in limits (app/rate_limit.py), shared
    with POST /auth/login: otherwise someone holding a stolen session could guess the
    password here without any limit. Above the limit the answer is 429, before the
    password is checked.
    """
    attempt = start_sign_in(user.email, client_address(request))
    if user.password_hash is None or not verify_password(user.password_hash, body.password):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Wrong password")
    attempt.succeeded()
    db.delete(user)
    db.commit()
    end_session(db, token, response)
