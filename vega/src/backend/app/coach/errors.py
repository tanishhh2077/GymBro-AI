"""What can go wrong when the coach calls the model, as errors the app can act on.

Feature code (insight, plan, chat) catches these; routes that let one escape get
the "coach offline" answer from ``coach_error_handler`` instead of a 500.
"""

from fastapi import Request
from fastapi.responses import JSONResponse

OFFLINE_MESSAGE = "The coach is offline right now. Your activities and charts still work."
REFUSED_MESSAGE = "The coach can't help with that one."
BAD_OUTPUT_MESSAGE = "The coach's answer didn't pass our checks. Please try again."


class CoachError(Exception):
    """Base class. ``code`` and ``message`` are what the athlete's screen gets."""

    code = "coach_error"
    message = OFFLINE_MESSAGE
    status_code = 503

    def __init__(self, detail: str = "") -> None:
        # ``detail`` is for logs only (it can name the exception); never shown.
        super().__init__(detail or self.code)
        self.detail = detail


class CoachUnavailable(CoachError):
    """No model to call: timeout, network error, 5xx, 429 after retry, no Google credentials,
    or coach off."""

    code = "coach_unavailable"
    message = OFFLINE_MESSAGE
    status_code = 503


class CoachRefused(CoachError):
    """The model declined: Gemini stopped for safety or blocked the prompt."""

    code = "coach_refused"
    message = REFUSED_MESSAGE
    status_code = 422


class CoachBadOutput(CoachError):
    """The reply was cut off (``max_tokens``) or did not match the schema."""

    code = "coach_bad_output"
    message = BAD_OUTPUT_MESSAGE
    status_code = 502


async def coach_error_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Turn a CoachError that reached a route into a message the frontend can show."""
    assert isinstance(exc, CoachError)
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.message, "code": exc.code},
    )
