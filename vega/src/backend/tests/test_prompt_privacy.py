"""The athlete's email, display name and file names never reach the model (P3, P5).

Threat model T26, gap 6. An athlete whose email, display name and every file name are
marker strings gets an insight, a weekly plan and a chat answer that calls all six
tools. Every request the mock coach receives (system prompt, messages, tool results)
is searched for the markers.
"""

import datetime as dt
import json
from dataclasses import asdict

import pytest
from sqlalchemy import select

from app.coach import MockCoach, get_coach
from app.coach.client import CoachReply
from app.coach.mock_responses import respond
from app.main import app
from app.models import Activity
from app.routers import goals as goals_router
from tests.parser_samples import gpx_hr, gpx_point, make_gpx
from tests.review_data import sign_up

EMAIL_MARKER = "mkemail7f3a"
NAME_MARKER = "MkName7f3a"
FILE_MARKER = "mkfile7f3a"
MARKERS = (EMAIL_MARKER, NAME_MARKER, FILE_MARKER)
ALL_TOOLS = [
    "get_activities",
    "get_activity_detail",
    "get_training_load",
    "get_goal",
    "get_plan",
    "get_recovery",
]


@pytest.fixture(autouse=True)
def _today(monkeypatch):
    monkeypatch.setattr(goals_router, "today_utc", lambda: dt.date(2026, 12, 3))


@pytest.fixture
def coach(client):
    mock = MockCoach(responder=respond)
    app.dependency_overrides[get_coach] = lambda: mock
    return mock


def _gpx() -> bytes:
    start = dt.datetime(2026, 11, 30, 8, 0)
    points = ""
    for i, (lat, bpm) in enumerate([(43.0700, 140), (43.0709, 150), (43.0718, 160)]):
        time = (start + dt.timedelta(seconds=30 * i)).strftime("%Y-%m-%dT%H:%M:%SZ")
        points += gpx_point(time, lat=lat, lon=-89.4, extra=gpx_hr(bpm))
    return make_gpx(points, name=None, sport="running")


def _tool(call_id: str, name: str, tool_input: dict) -> dict:
    return {"type": "tool_use", "id": call_id, "name": name, "input": tool_input}


def _round(*calls: dict) -> CoachReply:
    return CoachReply(
        text="", content=list(calls), stop_reason="tool_use", model="mock", latency_ms=0
    )


def test_email_name_and_file_names_stay_out_of_every_prompt(client, db, coach):
    user_id = sign_up(client, f"{EMAIL_MARKER}@example.com", display_name=NAME_MARKER)
    assert client.post("/activities/import-sample", json={"athlete": "a"}).status_code == 200
    res = client.post(
        "/activities/import",
        files=[("files", (f"{FILE_MARKER}.gpx", _gpx(), "application/octet-stream"))],
    )
    assert res.json()["results"][0]["status"] == "imported", res.text
    # Every activity gets a marker file name, so any tool or fact that read it would show it.
    activities = list(db.scalars(select(Activity).where(Activity.user_id == user_id)))
    for activity in activities:
        activity.source_filename = f"{FILE_MARKER}-{activity.id}.gpx"
    db.commit()

    goal = {
        "sport": "run",
        "name": "City 10K",
        "days_per_week": 4,
        "available_days": ["mon", "tue", "thu", "sat", "sun"],
        "is_main": True,
    }
    assert client.post("/goals", json=goal).status_code == 201

    long_run = max(
        (a for a in activities if a.name == "Sunday long run"), key=lambda a: a.started_at
    )
    assert client.post(f"/activities/{long_run.id}/insight").status_code in (200, 201)
    assert client.post("/plans").status_code == 201

    coach._steps = iter(
        [
            _round(
                _tool(
                    "t1",
                    "get_activities",
                    {"sport": None, "from_date": None, "to_date": None, "limit": 20},
                ),
                _tool("t2", "get_activity_detail", {"activity_id": long_run.id}),
                _tool("t3", "get_training_load", {"weeks": 12}),
            ),
            _round(
                _tool("t4", "get_goal", {}),
                _tool("t5", "get_plan", {}),
                _tool("t6", "get_recovery", {"days": 28}),
            ),
            "Your long runs fade at the end.",
        ]
    )
    res = client.post("/coach/messages", json={"message": "Why do my long runs fade?"})
    assert res.status_code == 201, res.text
    tools = res.json()["answer"]["data_used"][0]["tools"]
    assert sorted(t["tool"] for t in tools) == sorted(ALL_TOOLS)
    assert not [t for t in tools if t["is_error"]], tools  # each tool returned data

    assert {r.feature for r in coach.requests} >= {"insight", "plan", "chat"}
    prompts = json.dumps([asdict(r) for r in coach.requests], default=str)
    assert "Sunday long run" in prompts  # the prompts do carry the athlete's data
    for marker in MARKERS:
        assert marker.lower() not in prompts.lower(), f"{marker} reached the model"
