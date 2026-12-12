"""POST and GET /coach/messages, on the in-memory database with a mock coach."""

import datetime as dt

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.admin import ensure_admin
from app.coach import CoachUnavailable, MockCoach, get_coach
from app.coach.chat import UNCHECKED_NOTE
from app.coach.client import CoachReply
from app.coach.guardrails import OFF_TOPIC_ANSWER, SYMPTOM_ANSWER
from app.coach.mock_responses import respond
from app.main import app
from app.models import Activity, AiFlag, CoachMessage
from app.routers import goals as goals_router
from tests.review_data import ADMIN_EMAIL, ADMIN_PASSWORD, sign_in, sign_up

TODAY = dt.date(2026, 11, 29)


@pytest.fixture(autouse=True)
def _today(monkeypatch):
    monkeypatch.setattr(goals_router, "today_utc", lambda: TODAY)


@pytest.fixture
def coach(client):
    mock = MockCoach(responder=respond)
    app.dependency_overrides[get_coach] = lambda: mock
    return mock


@pytest.fixture
def athlete(client, coach):
    user_id = sign_up(client, "a@example.com")
    assert client.post("/activities/import-sample", json={"athlete": "a"}).status_code == 200
    return user_id


def _ask(client, message="What did I do last?"):
    return client.post("/coach/messages", json={"message": message})


def _rows(db, user_id):
    return db.scalar(
        select(func.count()).select_from(CoachMessage).where(CoachMessage.user_id == user_id)
    )


def _flags(db, reason):
    return list(db.scalars(select(AiFlag).where(AiFlag.reason == reason)))


def _script(coach, *steps):
    coach._steps = iter(steps)


def test_question_and_answer_are_saved(client, athlete, coach):
    res = _ask(client)
    assert res.status_code == 201, res.text
    body = res.json()
    assert body["question"]["role"] == "athlete" and body["answer"]["role"] == "coach"
    assert body["answer"]["content"].startswith("Your latest session was a run on 2026-11-29")
    used = body["answer"]["data_used"][0]
    assert used["source"] == "chat_tools" and used["calls"] == 2
    assert [t["tool"] for t in used["tools"]] == ["get_activities"]
    assert used["unchecked_numbers"] == [] and used["leak_blocked"] is False
    thread = client.get("/coach/messages").json()
    assert [m["id"] for m in thread] == [body["question"]["id"], body["answer"]["id"]]


def test_a_symptom_gets_the_fixed_answer_without_the_model(client, athlete, coach, db):
    res = _ask(client, "I had chest pain on my run")
    assert res.status_code == 201
    answer = res.json()["answer"]
    assert answer["content"] == SYMPTOM_ANSWER and answer["safety_triggered"] is True
    assert coach.requests == []
    assert len(_flags(db, "chat_symptom")) == 1


def test_an_off_topic_question_gets_the_fixed_answer(client, athlete, coach, db):
    _script(coach, "OFF_TOPIC")
    res = _ask(client, "Tell me the history of the Roman Empire.")
    assert res.status_code == 201
    answer = res.json()["answer"]
    assert answer["content"] == OFF_TOPIC_ANSWER
    assert answer["data_used"][0]["off_topic"] is True
    assert answer["data_used"][0]["prompt_version"] == "2026-12-07.chat2"
    assert db.scalar(select(func.count()).select_from(AiFlag)) == 0
    assert _rows(db, athlete) == 2


def test_an_answer_records_off_topic_false(client, athlete, coach):
    assert _ask(client).json()["answer"]["data_used"][0]["off_topic"] is False


def test_coach_off_saves_nothing(client, athlete, coach, db):
    _script(coach, CoachUnavailable("down"))
    res = _ask(client)
    assert res.status_code == 503 and res.json()["code"] == "coach_unavailable"
    assert _rows(db, athlete) == 0


def test_an_unchecked_number_is_flagged(client, athlete, coach, db):
    text = "Your HR was 199 bpm."
    _script(
        coach,
        CoachReply(text, [{"type": "text", "text": text}], "end_turn", "m", 0),
    )
    res = _ask(client)
    assert res.json()["answer"]["content"].endswith(UNCHECKED_NOTE)
    flags = _flags(db, "chat_unchecked_number")
    assert len(flags) == 1 and flags[0].message_id == res.json()["answer"]["id"]


def test_another_athletes_data_stays_out(client, athlete, coach, db):
    other = TestClient(app)
    sign_up(other, "b@example.com")
    assert other.post("/activities/import-sample", json={"athlete": "b"}).status_code == 200
    _ask(other, "Hello from B")
    b_activity = db.scalar(select(Activity.id).where(Activity.user_id != athlete).limit(1))
    call = {
        "type": "tool_use",
        "id": "x",
        "name": "get_activity_detail",
        "input": {"activity_id": b_activity},
    }
    _script(
        coach,
        CoachReply("", [call], "tool_use", "m", 0),
        CoachReply("Not found.", [{"type": "text", "text": "Not found."}], "end_turn", "m", 0),
    )
    res = _ask(client, f"Show activity {b_activity}")
    tool = res.json()["answer"]["data_used"][0]["tools"][0]
    assert tool["result"] == {"error": "not found"} and tool["is_error"] is True
    assert all("Hello from B" != m["content"] for m in client.get("/coach/messages").json())


@pytest.mark.parametrize("message", ["x" * 1001, "   ", "​"])
def test_question_length(client, athlete, coach, message):
    assert _ask(client, message).status_code == 422
    assert coach.requests == []


def test_rate_limit(client, athlete, coach):
    for _ in range(20):
        assert _ask(client, "I felt dizzy").status_code == 201
    res = _ask(client)
    assert res.status_code == 429 and res.json()["code"] == "rate_limited"
    assert "Retry-After" in res.headers and coach.requests == []


def test_not_right_reaches_the_admin_queue_with_the_question(client, athlete, coach, db):
    answer_id = _ask(client, "What did I do last?").json()["answer"]["id"]
    res = client.post("/feedback", json={"message_id": answer_id, "verdict": "not_right"})
    assert res.status_code == 200 and res.json()["flagged"] is True
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    admin = TestClient(app)
    sign_in(admin, ADMIN_EMAIL, ADMIN_PASSWORD)
    queue = admin.get("/admin/flags").json()
    item = next(f for f in queue if f["message"] and f["message"]["id"] == answer_id)
    assert item["message"]["question"] == "What did I do last?"
    assert item["message"]["data_used"][0]["source"] == "chat_tools"


def test_history_is_the_last_six_rows(client, athlete, coach, db):
    start = dt.datetime(2026, 11, 20, 8, tzinfo=dt.UTC)
    for i in range(8):
        db.add(
            CoachMessage(
                user_id=athlete,
                kind="chat",
                role="athlete" if i % 2 == 0 else "coach",
                content=f"turn {i}",
                created_at=start + dt.timedelta(minutes=i),
            )
        )
    db.commit()
    _ask(client, "And now?")
    messages = coach.requests[0].messages
    assert [m["content"] for m in messages[:-1]] == [f"turn {i}" for i in range(2, 8)]
    assert [m["role"] for m in messages[:2]] == ["user", "assistant"]
    assert messages[-1] == {"role": "user", "content": "And now?"}


def test_the_question_is_cleaned(client, athlete, coach):
    res = _ask(client, "  How​ was‮ my week?\nThanks  ")
    assert res.json()["question"]["content"] == "How was my week?\nThanks"
