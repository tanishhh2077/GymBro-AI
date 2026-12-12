"""The coach client: the feature settings, the mock, the offline coach, choosing the
coach from settings, and how a CoachError reaches the athlete. No test touches the
network; GeminiCoach has its own tests (test_gemini_coach.py).
"""

from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.coach import (
    FEATURES,
    Coach,
    CoachBadOutput,
    CoachError,
    CoachRefused,
    CoachReply,
    CoachRequest,
    CoachUnavailable,
    MockCoach,
    OfflineCoach,
    build_coach,
    coach_status,
)
from app.coach.client import sample_from_schema
from app.coach.errors import OFFLINE_MESSAGE, coach_error_handler


def _req(feature: str = "insight", **kwargs: Any) -> CoachRequest:
    return CoachRequest(
        feature=feature,  # type: ignore[arg-type]
        system="You are the coach.",
        messages=[{"role": "user", "content": "How was my run?"}],
        **kwargs,
    )


# --- feature settings and replies -----------------------------------------------


@pytest.mark.parametrize(
    ("feature", "effort", "timeout"),
    [("insight", "low", 30), ("review", "low", 30), ("plan", "medium", 60), ("chat", "low", 60)],
)
def test_each_feature_has_its_effort_and_timeout(feature, effort, timeout):
    assert FEATURES[feature].effort == effort
    assert FEATURES[feature].timeout_s == timeout


def test_reply_that_is_not_json_is_bad_output():
    reply = CoachReply(
        text="not json",
        content=[{"type": "text", "text": "not json"}],
        stop_reason="end_turn",
        model="m",
        latency_ms=1,
    )
    with pytest.raises(CoachBadOutput):
        reply.json()


def test_tool_calls_are_the_tool_use_blocks():
    call = {"type": "tool_use", "id": "t1", "name": "get_goal", "input": {}}
    reply = CoachReply(
        text="", content=[{"type": "text", "text": "x"}, call], stop_reason="tool_use",
        model="m", latency_ms=1,
    )  # fmt: skip
    assert reply.tool_calls == [call]


# --- MockCoach and OfflineCoach -------------------------------------------------


def test_mock_plays_scripted_steps_in_order():
    mock = MockCoach(steps=[{"a": 1}, "plain text", CoachUnavailable("down")])
    assert mock.complete(_req()).json() == {"a": 1}
    assert mock.complete(_req()).text == "plain text"
    with pytest.raises(CoachUnavailable):
        mock.complete(_req())
    assert len(mock.requests) == 3


def test_mock_uses_responder_after_steps():
    mock = MockCoach(steps=["first"], responder=lambda r: f"about {r.feature}")
    assert mock.complete(_req()).text == "first"
    assert mock.complete(_req("plan")).text == "about plan"


def test_mock_returns_a_reply_object_as_is():
    reply = CoachReply(text="x", content=[], stop_reason="tool_use", model="m", latency_ms=1)
    assert MockCoach(steps=[reply]).complete(_req()) is reply


def test_mock_default_fits_the_output_schema():
    schema = {
        "type": "object",
        "properties": {
            "headline": {"type": "string", "maxLength": 120},
            "confidence": {"enum": ["low", "medium", "high"]},
            "observations": {
                "type": "array",
                "minItems": 1,
                "items": {
                    "type": "object",
                    "properties": {"text": {"type": "string"}, "refs": {"type": "array"}},
                    "required": ["text", "refs"],
                },
            },
            "thin_data": {"type": "boolean"},
            "duration_min": {"type": "integer", "minimum": 10},
            "note": {"anyOf": [{"type": "string"}, {"type": "null"}]},
        },
        "required": ["headline", "confidence", "observations", "thin_data", "duration_min"],
    }
    assert MockCoach().complete(_req(output_schema=schema)).json() == {
        "headline": "mock",
        "confidence": "low",
        "observations": [{"text": "mock", "refs": []}],
        "thin_data": False,
        "duration_min": 10,
    }


def test_mock_default_text_without_schema():
    assert "mock coach" in MockCoach().complete(_req("chat")).text


def test_sample_respects_short_max_length():
    assert sample_from_schema({"type": "string", "maxLength": 2}) == "mo"


def test_offline_coach_always_raises():
    with pytest.raises(CoachUnavailable):
        OfflineCoach().complete(_req())


# --- choosing the coach from settings -------------------------------------------


@pytest.mark.parametrize(
    ("provider", "kind", "status"),
    [
        ("mock", MockCoach, "mock"),
        ("off", OfflineCoach, "off"),
        ("gemini", OfflineCoach, "off"),  # no VERTEX_PROJECT_ID
        ("something-else", OfflineCoach, "off"),
    ],
)
def test_build_coach_from_settings(provider, kind, status):
    coach = build_coach(provider)
    assert isinstance(coach, kind)
    assert coach_status(coach) == status


def test_an_unknown_provider_is_offline_and_says_which():
    coach = build_coach("something-else")
    assert isinstance(coach, OfflineCoach) and "something-else" in coach.reason


# --- a CoachError that reaches a route ------------------------------------------


def _app_raising(error: CoachError) -> TestClient:
    app = FastAPI()
    app.add_exception_handler(CoachError, coach_error_handler)

    @app.get("/boom")
    def boom(coach: Coach) -> dict[str, str]:
        coach.complete(_req())
        return {}

    from app.coach import get_coach

    app.dependency_overrides[get_coach] = lambda: MockCoach(steps=[error])
    return TestClient(app)


def test_offline_reaches_the_athlete_as_503_with_a_message():
    res = _app_raising(CoachUnavailable("timeout after 30s")).get("/boom")
    assert res.status_code == 503
    assert res.json() == {"detail": OFFLINE_MESSAGE, "code": "coach_unavailable"}
    assert "timeout" not in res.text  # internal detail stays in the logs


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [(CoachRefused(), 422, "coach_refused"), (CoachBadOutput(), 502, "coach_bad_output")],
)
def test_other_coach_errors_have_their_own_status(error, status, code):
    res = _app_raising(error).get("/boom")
    assert res.status_code == status
    assert res.json()["code"] == code
