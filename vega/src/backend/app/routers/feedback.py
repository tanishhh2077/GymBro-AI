"""The athlete's verdict on a coach answer or a plan: "Helpful" or "Not right".

"Not right" also puts the answer or plan in the admin's review queue (app/flags.py).
"""

from typing import Annotated, Self

from fastapi import APIRouter, HTTPException, status
from pydantic import AfterValidator, BaseModel, Field, model_validator
from sqlalchemy import select

from app.auth import CurrentUser, DbSession
from app.db import MAX_ROW_ID
from app.flags import MAX_COMMENT_LENGTH, clean_text, open_flag
from app.models import CoachMessage, Feedback, FlagSource, MessageRole, Plan

router = APIRouter(tags=["feedback"])

RowId = Annotated[int, Field(ge=1, le=MAX_ROW_ID)]

# Untrusted free text from the athlete, shown to the admin as plain text.
Comment = Annotated[str | None, Field(max_length=MAX_COMMENT_LENGTH), AfterValidator(clean_text)]


class FeedbackRequest(BaseModel):
    """Exactly one target: a coach message (insight, chat answer or weekly review) or a plan.

    Only these fields are read; anything else in the body (a user id, a flag status) is
    ignored.
    """

    message_id: RowId | None = None
    plan_id: RowId | None = None
    verdict: Feedback
    # Read only with "not_right": it becomes the flag's comment.
    comment: Comment = None

    @model_validator(mode="after")
    def _exactly_one_target(self) -> Self:
        if (self.message_id is None) == (self.plan_id is None):
            raise ValueError("Give exactly one of message_id and plan_id")
        return self


class FeedbackOut(BaseModel):
    message_id: int | None
    plan_id: int | None
    verdict: Feedback
    flagged: bool  # True when the answer or plan is now waiting in the review queue


@router.post("/feedback", response_model=FeedbackOut)
def give_feedback(body: FeedbackRequest, user: CurrentUser, db: DbSession) -> FeedbackOut:
    """Mark one of the signed-in athlete's coach answers or plans "Helpful" or "Not right".

    Another athlete's message or plan, and the athlete's own questions, answer 404.
    """
    # FOR UPDATE locks the target row until the commit (on Postgres), so two quick
    # clicks on "Not right" cannot both open a flag.
    if body.message_id is not None:
        message = db.scalar(
            select(CoachMessage)
            .where(
                CoachMessage.id == body.message_id,
                CoachMessage.user_id == user.id,
                CoachMessage.role == MessageRole.COACH,
            )
            .with_for_update()
        )
        if message is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found")
        message.feedback = body.verdict
    else:
        plan = db.scalar(
            select(Plan).where(Plan.id == body.plan_id, Plan.user_id == user.id).with_for_update()
        )
        if plan is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Plan not found")
        # plans has no feedback column, so "helpful" on a plan is answered but not stored.

    flagged = body.verdict == Feedback.NOT_RIGHT
    if flagged:
        open_flag(
            db,
            user.id,
            message_id=body.message_id,
            plan_id=body.plan_id,
            source=FlagSource.ATHLETE,
            reason=Feedback.NOT_RIGHT,
            comment=body.comment,
        )
    db.commit()
    return FeedbackOut(
        message_id=body.message_id, plan_id=body.plan_id, verdict=body.verdict, flagged=flagged
    )
