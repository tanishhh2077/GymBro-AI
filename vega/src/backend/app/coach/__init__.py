"""Everything that talks to the model. See client.py for the interface."""

from app.coach.client import (
    FEATURES,
    Coach,
    CoachClient,
    CoachReply,
    CoachRequest,
    MockCoach,
    OfflineCoach,
    build_coach,
    coach_status,
    get_coach,
)
from app.coach.errors import CoachBadOutput, CoachError, CoachRefused, CoachUnavailable

__all__ = [
    "FEATURES",
    "Coach",
    "CoachBadOutput",
    "CoachClient",
    "CoachError",
    "CoachRefused",
    "CoachReply",
    "CoachRequest",
    "CoachUnavailable",
    "MockCoach",
    "OfflineCoach",
    "build_coach",
    "coach_status",
    "get_coach",
]
