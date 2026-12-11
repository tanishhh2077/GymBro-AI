"""The one place Vega calls a model.

Every feature (insight, weekly review, plan, chat) builds a ``CoachRequest`` and
calls ``CoachClient.complete``. Three implementations sit behind that interface:

- ``GeminiCoach`` (``gemini.py``): the real model, Gemini on Google Cloud Vertex AI
  (``MODEL_PROVIDER=gemini``), signed in with the machine's Google credentials (the
  VM's service account, or ``gcloud auth application-default login`` on a laptop).
- ``MockCoach``: deterministic, no network (``MODEL_PROVIDER=mock``; tests, CI and
  local work without credentials).
- ``OfflineCoach``: always "coach offline" (``MODEL_PROVIDER=off``, an unknown provider,
  or gemini without ``VERTEX_PROJECT_ID``), to show and test the failure path.

Requests and replies use one message shape whatever the model: a list of turns whose
content is ``text``, ``tool_use`` and ``tool_result`` blocks. ``GeminiCoach`` converts it
to Gemini's contents and back.

Failures come back as the errors in ``app.coach.errors``, never as SDK exceptions,
so a route can always answer with a useful message instead of a 500.
"""

import json
import logging
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Annotated, Any, Literal, Protocol

from fastapi import Depends

from app.coach import mock_responses
from app.coach.errors import CoachBadOutput, CoachError, CoachUnavailable
from app.config import settings

log = logging.getLogger(__name__)

Feature = Literal["insight", "review", "plan", "chat"]


@dataclass(frozen=True, slots=True)
class FeatureSettings:
    effort: str  # "low" or "medium": Gemini's thinking level for the feature
    max_tokens: int
    # Per attempt: the SDK's one retry can double it. A feature that needs a hard
    # limit sets CoachRequest.max_retries=0 (the insight does).
    timeout_s: float


FEATURES: dict[str, FeatureSettings] = {
    "insight": FeatureSettings(effort="low", max_tokens=8000, timeout_s=30),
    "review": FeatureSettings(effort="low", max_tokens=8000, timeout_s=30),
    "plan": FeatureSettings(effort="medium", max_tokens=8000, timeout_s=60),
    "chat": FeatureSettings(effort="low", max_tokens=8000, timeout_s=60),
}


@dataclass(slots=True)
class CoachRequest:
    feature: Feature
    system: str
    messages: list[dict[str, Any]]
    # JSON schema for structured output. The reply's text is then JSON matching it;
    # the feature still validates it (Pydantic) and checks it in code.
    output_schema: dict[str, Any] | None = None
    # Tool definitions for the chat loop. Read-only tools only.
    tools: list[dict[str, Any]] | None = None
    # Seconds left for this call, when a loop shares one time budget.
    timeout_s: float | None = None
    # SDK retries for this call; None keeps the client's default (one retry).
    max_retries: int | None = None


@dataclass(slots=True)
class CoachReply:
    text: str  # the text blocks joined; JSON when the request had an output_schema
    content: list[dict[str, Any]]  # every block as sent back, to append in a tool loop
    stop_reason: str  # end_turn or tool_use (a refusal or a cut-off reply raises instead)
    model: str  # the model that answered
    latency_ms: int
    input_tokens: int = 0
    output_tokens: int = 0

    @property
    def tool_calls(self) -> list[dict[str, Any]]:
        return [block for block in self.content if block.get("type") == "tool_use"]

    def json(self) -> Any:
        """The text parsed as JSON, or CoachBadOutput."""
        try:
            return json.loads(self.text)
        except ValueError as exc:
            raise CoachBadOutput("reply is not JSON") from exc


class CoachClient(Protocol):
    provider: str  # "gemini", "mock" or "off"

    def complete(self, request: CoachRequest) -> CoachReply: ...


MockStep = CoachReply | CoachError | str | dict[str, Any] | list[Any]


@dataclass
class MockCoach:
    """A model stand-in with no network and the same interface.

    Give it ``steps`` to script the replies in order: a ``CoachReply`` as is, a
    ``CoachError`` to raise, a ``str`` as the reply's text, or a ``dict``/``list``
    sent back as JSON text. Or give it a ``responder`` that builds a reply from the
    request. With neither, it answers deterministically: a sample object for an
    output schema, otherwise a short fixed text. ``requests`` records every call.
    """

    steps: Iterable[MockStep] = ()
    responder: Callable[[CoachRequest], MockStep] | None = None
    requests: list[CoachRequest] = field(default_factory=list)
    provider: str = "mock"

    def __post_init__(self) -> None:
        self._steps = iter(list(self.steps))

    def complete(self, request: CoachRequest) -> CoachReply:
        self.requests.append(request)
        step = next(self._steps, None)
        if step is None and self.responder is not None:
            step = self.responder(request)
        if step is None:
            step = (
                sample_from_schema(request.output_schema)
                if request.output_schema is not None
                else "This is the mock coach. Set MODEL_PROVIDER=gemini for real answers."
            )
        if isinstance(step, CoachError):
            raise step
        if isinstance(step, CoachReply):
            return step
        text = step if isinstance(step, str) else json.dumps(step)
        return CoachReply(
            text=text,
            content=[{"type": "text", "text": text}],
            stop_reason="end_turn",
            model="mock",
            latency_ms=0,
        )


class OfflineCoach:
    provider = "off"

    def __init__(self, reason: str = "coach is off") -> None:
        self.reason = reason

    def complete(self, request: CoachRequest) -> CoachReply:
        raise CoachUnavailable(self.reason)


def sample_from_schema(schema: dict[str, Any]) -> Any:
    """A small value that fits a JSON schema: enough for the mock to stay schema-valid."""
    if "enum" in schema:
        return schema["enum"][0]
    if "const" in schema:
        return schema["const"]
    for key in ("anyOf", "oneOf"):
        if key in schema:
            return sample_from_schema(schema[key][0])
    kind = schema.get("type")
    if isinstance(kind, list):
        kind = next((k for k in kind if k != "null"), "null")
    if kind == "object":
        properties = schema.get("properties", {})
        return {name: sample_from_schema(properties[name]) for name in schema.get("required", [])}
    if kind == "array":
        item = schema.get("items", {})
        return [sample_from_schema(item) for _ in range(schema.get("minItems", 0))]
    if kind == "string":
        return "mock"[: schema.get("maxLength", 4)] or "m"
    if kind == "integer":
        return int(schema.get("minimum", 0))
    if kind == "number":
        return float(schema.get("minimum", 0))
    if kind == "boolean":
        return False
    return None


def build_coach(
    provider: str,
    *,
    vertex_project: str = "",
    vertex_region: str = "global",
    gemini_model: str = "gemini-3.8-flash",
) -> CoachClient:
    if provider == "mock":
        return MockCoach(responder=mock_responses.respond)
    if provider == "gemini":
        if not vertex_project:
            return OfflineCoach("MODEL_PROVIDER=gemini but VERTEX_PROJECT_ID is empty")
        from app.coach.gemini import GeminiCoach  # imports this module, so not at the top

        # Google's Application Default Credentials: the VM's service account, or
        # `gcloud auth application-default login` on a laptop.
        return GeminiCoach(project=vertex_project, location=vertex_region, model=gemini_model)
    if provider != "off":
        log.warning("unknown MODEL_PROVIDER %r: the coach is offline", provider)
    return OfflineCoach(f"MODEL_PROVIDER={provider!r}")


@lru_cache(maxsize=1)
def get_coach() -> CoachClient:
    """FastAPI dependency. Tests override it with a MockCoach of their own."""
    return build_coach(
        settings.model_provider,
        vertex_project=settings.vertex_project_id,
        vertex_region=settings.vertex_region,
        gemini_model=settings.gemini_model,
    )


def coach_status(coach: CoachClient) -> str:
    """For /health: "on" (real model), "mock" or "off"."""
    return {"gemini": "on", "mock": "mock"}.get(coach.provider, "off")


Coach = Annotated[CoachClient, Depends(get_coach)]
