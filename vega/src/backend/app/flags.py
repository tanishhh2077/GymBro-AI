"""Opening flags for the admin's review queue.

A flag (one row in ai_flags) asks the admin to look again at one coach message or one
plan. Two kinds of code open flags, both through ``open_flag``:

- POST /feedback (app/routers/feedback.py), when the athlete marks a coach answer or a
  plan "Not right": source "athlete", reason "not_right", and the athlete's comment.
- The coach's guardrails (app/coach/), when a safety rule in code stops or changes an
  answer: source "guardrail", the rule's name as the reason, and no comment.
"""

import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AiFlag, FlagSource, FlagStatus

MAX_COMMENT_LENGTH = 300  # ai_flags.comment
MAX_REASON_LENGTH = 64  # ai_flags.reason

# Unicode categories removed from free text: Cc are control characters (NUL, ESC, DEL)
# and Cf are invisible format characters (zero-width spaces, text-direction overrides)
# that can hide or reorder text on the admin's screen.
_HIDDEN_CATEGORIES = {"Cc", "Cf"}


def clean_text(raw: str | None) -> str | None:
    """Free text made safe to store and show: no control or invisible format characters,
    every run of whitespace (newlines included) turned into one space, and no spaces at
    either end. Returns None when nothing visible is left.

    The text stays untrusted: the screens must show it as plain text, never as HTML.
    """
    if raw is None:
        return None
    kept = (
        " " if char.isspace() else char
        for char in raw
        if char.isspace() or unicodedata.category(char) not in _HIDDEN_CATEGORIES
    )
    return " ".join("".join(kept).split()) or None


def open_flag(
    db: Session,
    user_id: int,
    *,
    message_id: int | None = None,
    plan_id: int | None = None,
    source: FlagSource | str,
    reason: str,
    comment: str | None = None,
) -> AiFlag:
    """Put one coach message or one plan of athlete ``user_id`` in the review queue.

    Give exactly one of ``message_id`` and ``plan_id``. ``source`` is "athlete" or
    "guardrail"; ``reason`` is "not_right" for the athlete, or the guardrail's rule name
    (at most 64 characters). ``comment`` is the athlete's text: it is cleaned with
    ``clean_text`` and may have at most 300 characters.

    There is at most one open flag per target, source and reason. When one is already
    open, no second flag is opened: the open flag gets the new comment (if one is
    given) and is returned. A flag that the admin has marked reviewed does not count,
    so the same answer can come back to the queue.

    The new flag is added and flushed (so it has an id) but not committed: the caller
    commits, together with the message it saved. The database refuses a message or plan
    that belongs to another athlete (IntegrityError at the flush), but callers should
    load the target filtered by the athlete's id first anyway. Raises ValueError for a
    malformed flag.
    """
    if (message_id is None) == (plan_id is None):
        raise ValueError("A flag names exactly one coach message or one plan")
    source = FlagSource(source)
    if not reason or len(reason) > MAX_REASON_LENGTH:
        raise ValueError(f"A flag's reason has 1 to {MAX_REASON_LENGTH} characters")
    comment = clean_text(comment)
    if comment is not None and len(comment) > MAX_COMMENT_LENGTH:
        raise ValueError(f"A flag's comment has at most {MAX_COMMENT_LENGTH} characters")

    flag = db.scalar(
        select(AiFlag).where(
            AiFlag.user_id == user_id,
            AiFlag.message_id == message_id,  # IS NULL when message_id is None
            AiFlag.plan_id == plan_id,
            AiFlag.source == source,
            AiFlag.reason == reason,
            AiFlag.status == FlagStatus.OPEN,
        )
    )
    if flag is None:
        flag = AiFlag(
            user_id=user_id,
            message_id=message_id,
            plan_id=plan_id,
            source=source,
            reason=reason,
            comment=comment,
        )
        db.add(flag)
    elif comment is not None:
        flag.comment = comment
    db.flush()
    return flag
