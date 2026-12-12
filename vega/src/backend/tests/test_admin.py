"""The admin account and the review queue.

The admin account is set up at backend start from ADMIN_EMAIL and ADMIN_PASSWORD by
``ensure_admin``. The tests call ``ensure_admin`` directly, because the test client is
not used as a context manager and so the start-up code (the lifespan) does not run.
"""

import logging

import pytest
from fastapi.routing import iter_route_contexts
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from app import main as main_module
from app.admin import ensure_admin
from app.config import settings
from app.flags import open_flag
from app.main import app
from app.models import AiFlag, User, UserSession
from tests.review_data import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    PASSWORD,
    add_activity,
    add_message,
    add_plan,
    at,
    sign_in,
    sign_up,
)


def _login(client, email: str, password: str):
    return client.post("/auth/login", json={"email": email, "password": password})


def _admins(db) -> list[User]:
    db.expire_all()
    return list(db.scalars(select(User).where(User.role == "admin")))


def _session_count(db, user_id: int) -> int:
    return db.scalar(select(func.count()).where(UserSession.user_id == user_id))


# --- the admin account at backend start ------------------------------------------


def test_no_admin_is_set_up_when_the_settings_are_empty(db):
    assert ensure_admin(db, "", "") is None
    assert _admins(db) == []


def test_the_start_up_creates_the_admin_account(client, db):
    admin = ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)

    assert admin is not None
    assert admin.role == "admin"
    assert _login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 200
    assert client.get("/admin/flags").status_code == 200


def test_the_admin_password_is_stored_only_as_an_argon2_hash(db):
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)

    [admin] = _admins(db)
    assert ADMIN_PASSWORD not in admin.password_hash
    assert admin.password_hash.startswith("$argon2id$")


def test_the_admin_email_is_trimmed_and_lowercased(client, db):
    ensure_admin(db, "  Admin@Example.COM ", ADMIN_PASSWORD)

    assert _login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 200


def test_restarting_with_the_same_password_keeps_the_admin_signed_in(client, db):
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    sign_in(client, ADMIN_EMAIL, ADMIN_PASSWORD)

    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)

    assert client.get("/auth/me").status_code == 200
    assert len(_admins(db)) == 1


def test_a_new_admin_password_replaces_the_old_one_and_signs_the_admin_out(client, db):
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    sign_in(client, ADMIN_EMAIL, ADMIN_PASSWORD)

    ensure_admin(db, ADMIN_EMAIL, "a brand new admin password")

    assert client.get("/auth/me").status_code == 401
    assert _login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 401
    assert _login(client, ADMIN_EMAIL, "a brand new admin password").status_code == 200


def test_an_admin_password_shorter_than_8_characters_sets_up_no_admin(db, caplog):
    with caplog.at_level(logging.WARNING):
        assert ensure_admin(db, ADMIN_EMAIL, "s3cr3t!") is None

    assert _admins(db) == []
    assert "ADMIN_PASSWORD" in caplog.text
    assert "s3cr3t!" not in caplog.text  # the password is never logged


def test_an_admin_email_without_a_password_sets_up_no_admin(db, caplog):
    with caplog.at_level(logging.WARNING):
        assert ensure_admin(db, ADMIN_EMAIL, "") is None

    assert _admins(db) == []
    assert "ADMIN_PASSWORD" in caplog.text


def test_a_malformed_admin_email_sets_up_no_admin(db, caplog):
    with caplog.at_level(logging.WARNING):
        assert ensure_admin(db, "admin-at-example.com", ADMIN_PASSWORD) is None

    assert _admins(db) == []
    assert "ADMIN_EMAIL" in caplog.text


def test_an_athlete_who_registered_the_admin_email_first_stays_an_athlete(client, db, caplog):
    # Someone registers the admin's address before the backend is configured with it.
    athlete_id = sign_up(client, ADMIN_EMAIL)

    with caplog.at_level(logging.ERROR):
        assert ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD) is None

    athlete = db.get(User, athlete_id)
    db.refresh(athlete)
    assert athlete.role == "athlete"
    assert _admins(db) == []
    assert "ADMIN_EMAIL" in caplog.text
    # The athlete's own session and password give no admin rights...
    assert client.get("/admin/flags").status_code == 403
    client.cookies.clear()
    sign_in(client, ADMIN_EMAIL, PASSWORD)
    assert client.get("/admin/flags").status_code == 403
    # ...and the admin password does not open the athlete's account.
    client.cookies.clear()
    assert _login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 401


def test_an_admin_that_the_settings_no_longer_name_cannot_sign_in(client, db):
    ensure_admin(db, "old-admin@example.com", ADMIN_PASSWORD)
    sign_in(client, "old-admin@example.com", ADMIN_PASSWORD)
    old_admin_id = client.get("/auth/me").json()["id"]

    new_admin = ensure_admin(db, ADMIN_EMAIL, "the new admin password")

    assert client.get("/auth/me").status_code == 401
    assert _session_count(db, old_admin_id) == 0
    assert _login(client, "old-admin@example.com", ADMIN_PASSWORD).status_code == 401
    assert [admin.id for admin in _admins(db) if admin.password_hash] == [new_admin.id]


def test_emptying_the_admin_settings_signs_the_admin_out_for_good(client, db):
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    sign_in(client, ADMIN_EMAIL, ADMIN_PASSWORD)

    assert ensure_admin(db, "", "") is None

    assert client.get("/auth/me").status_code == 401
    assert _login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 401


def test_naming_a_former_admin_again_brings_the_account_back(client, db):
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    ensure_admin(db, "other-admin@example.com", ADMIN_PASSWORD)

    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)

    assert _login(client, ADMIN_EMAIL, ADMIN_PASSWORD).status_code == 200
    assert _login(client, "other-admin@example.com", ADMIN_PASSWORD).status_code == 401


def test_the_backend_start_sets_up_the_admin(engine, monkeypatch):
    monkeypatch.setattr(settings, "admin_email", ADMIN_EMAIL)
    monkeypatch.setattr(settings, "admin_password", ADMIN_PASSWORD)
    monkeypatch.setattr(main_module, "SessionLocal", sessionmaker(bind=engine))

    with TestClient(app):  # entering the client runs the start-up code (the lifespan)
        pass

    with sessionmaker(bind=engine)() as db:
        assert [admin.email for admin in _admins(db)] == [ADMIN_EMAIL]


# --- nobody becomes admin through the API ----------------------------------------


def test_a_role_sent_to_register_is_ignored(client, db):
    res = client.post(
        "/auth/register",
        json={"email": "sam@example.com", "password": PASSWORD, "role": "admin"},
    )

    assert res.status_code == 201
    assert db.scalar(select(User.role).where(User.email == "sam@example.com")) == "athlete"
    assert client.get("/admin/flags").status_code == 403


# --- who can reach /admin ------------------------------------------------------------

# Every route under /admin, found from the app itself (routes hidden from the API
# docs included), so a route added later is checked too.
ADMIN_ROUTES = sorted(
    (method, route.path)
    for route in iter_route_contexts(app.routes)
    if route.path and route.path.startswith("/admin")
    for method in route.methods or ()
)


def _call(client, method: str, path: str):
    body = {"status": "reviewed", "admin_note": "changed"} if method != "GET" else None
    return client.request(method, path.replace("{flag_id}", "1"), json=body)


def test_the_admin_api_is_only_the_review_queue():
    assert ADMIN_ROUTES == [("GET", "/admin/flags"), ("PATCH", "/admin/flags/{flag_id}")]


@pytest.mark.parametrize(("method", "path"), ADMIN_ROUTES)
def test_admin_paths_need_sign_in(client, method, path):
    res = _call(client, method, path)

    assert res.status_code == 401
    assert res.json() == {"detail": "Not signed in"}


@pytest.mark.parametrize(("method", "path"), ADMIN_ROUTES)
def test_athletes_get_403_on_admin_paths(client, db, method, path):
    flag_id = _one_flag(client, db)  # signs the client in as the athlete who owns the flag

    res = _call(client, method, path)

    assert res.status_code == 403
    assert res.json() == {"detail": "Admins only"}
    flag = db.get(AiFlag, flag_id)
    db.refresh(flag)
    assert (flag.status, flag.admin_note) == ("open", None)


# --- the review queue ----------------------------------------------------------------


@pytest.fixture
def admin(client, db):
    """A second test client, signed in as the admin; ``client`` stays free for an athlete."""
    ensure_admin(db, ADMIN_EMAIL, ADMIN_PASSWORD)
    admin_client = TestClient(app)
    sign_in(admin_client, ADMIN_EMAIL, ADMIN_PASSWORD)
    return admin_client


def _one_flag(client, db, content: str = "An answer.") -> int:
    """Sign ``client`` up as sam@example.com and flag one of Sam's coach answers."""
    sam = sign_up(client, "sam@example.com")
    answer = add_message(db, sam, content)
    flag = open_flag(db, sam, message_id=answer.id, source="athlete", reason="not_right")
    db.commit()
    return flag.id


def _queue(admin, **params) -> list[dict]:
    res = admin.get("/admin/flags", params=params)
    assert res.status_code == 200, res.text
    return res.json()


def test_the_admin_sees_flags_from_two_athletes_without_their_emails_or_names(client, db, admin):
    sam = sign_up(client, "sam@example.com", "Sam Rivera")
    alex_client = TestClient(app)
    alex = sign_up(alex_client, "alex@example.com", "Alex Chen")
    sam_answer = add_message(db, sam, "Run 30 km tomorrow.")
    alex_plan = add_plan(db, alex)
    client.post(
        "/feedback", json={"message_id": sam_answer.id, "verdict": "not_right", "comment": "No"}
    )
    alex_client.post("/feedback", json={"plan_id": alex_plan.id, "verdict": "not_right"})

    res = admin.get("/admin/flags")

    assert res.status_code == 200
    assert {item["athlete"] for item in res.json()} == {f"Athlete #{sam}", f"Athlete #{alex}"}
    for private in ["sam@example.com", "alex@example.com", "Sam Rivera", "Alex Chen", "@"]:
        assert private not in res.text


def test_each_queue_item_has_the_flag_fields_and_its_target(client, db, admin):
    _one_flag(client, db)

    [item] = _queue(admin)

    assert set(item) == {
        "id",
        "athlete",
        "source",
        "reason",
        "comment",
        "status",
        "admin_note",
        "created_at",
        "reviewed_at",
        "message",
        "plan",
    }
    assert item["plan"] is None
    assert set(item["message"]) == {
        "id",
        "kind",
        "content",
        "data_used",
        "safety_triggered",
        "created_at",
        "question",
        "activity",
    }


def test_a_flagged_chat_answer_shows_the_question_the_answer_and_the_data_used(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    alex = sign_up(TestClient(app), "alex@example.com")
    add_message(db, sam, "An older question", role="athlete", created_at=at(1, 8))
    add_message(db, sam, "Why am I slower?", role="athlete", created_at=at(1, 8, 59))
    add_message(db, alex, "Alex asks something", role="athlete", created_at=at(1, 9, 0))
    data_used = [
        {"tool": "get_activities", "input": {"limit": 5}, "result": [{"id": 3, "load": 88}]}
    ]
    answer = add_message(
        db, sam, "Your long runs drifted.", created_at=at(1, 9, 1), data_used=data_used
    )
    add_message(db, sam, "And my heart rate?", role="athlete", created_at=at(1, 9, 5))
    client.post(
        "/feedback",
        json={"message_id": answer.id, "verdict": "not_right", "comment": "Wrong week"},
    )

    [item] = _queue(admin)

    assert (item["source"], item["reason"], item["comment"], item["status"]) == (
        "athlete",
        "not_right",
        "Wrong week",
        "open",
    )
    message = item["message"]
    assert (message["id"], message["kind"], message["content"]) == (
        answer.id,
        "chat",
        "Your long runs drifted.",
    )
    assert message["question"] == "Why am I slower?"
    assert message["data_used"] == data_used
    assert message["safety_triggered"] is False
    assert message["activity"] is None
    assert message["created_at"].startswith("2026-12-01T09:01:00")


def test_a_guardrail_flag_shows_the_rule_and_the_safety_message(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    add_message(db, sam, "My chest hurts on runs", role="athlete", created_at=at(2, 9))
    answer = add_message(
        db, sam, "Please stop and see a doctor.", safety_triggered=True, created_at=at(2, 9, 1)
    )
    open_flag(db, sam, message_id=answer.id, source="guardrail", reason="symptom_question")
    db.commit()

    [item] = _queue(admin)

    assert (item["source"], item["reason"], item["comment"]) == (
        "guardrail",
        "symptom_question",
        None,
    )
    assert item["message"]["safety_triggered"] is True
    assert item["message"]["question"] == "My chest hurts on runs"


def test_a_flagged_insight_shows_its_activity(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    activity = add_activity(db, sam, "Sunday long run")
    insight = add_message(
        db, sam, '{"headline": "Even pacing"}', kind="insight", activity_id=activity.id
    )
    client.post("/feedback", json={"message_id": insight.id, "verdict": "not_right"})

    [item] = _queue(admin)

    shown = item["message"]["activity"]
    assert (shown["id"], shown["sport"], shown["name"]) == (activity.id, "run", "Sunday long run")
    assert shown["started_at"].startswith("2026-12-01T08:00:00")
    assert item["message"]["question"] is None


def test_an_insight_never_shows_another_athletes_activity(client, db, admin):
    # The database does not stop an insight from pointing at another athlete's
    # activity (threat-model T11), so the queue checks the owner itself.
    sam = sign_up(client, "sam@example.com")
    alex = sign_up(TestClient(app), "alex@example.com")
    alex_activity = add_activity(db, alex, "Alex's secret route")
    insight = add_message(db, sam, "Insight", kind="insight", activity_id=alex_activity.id)
    open_flag(db, sam, message_id=insight.id, source="athlete", reason="not_right")
    db.commit()

    res = admin.get("/admin/flags")

    assert res.json()[0]["message"]["activity"] is None
    assert "Alex's secret route" not in res.text


def test_a_flagged_plan_shows_its_summary_checks_and_workouts(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    plan = add_plan(db, sam, summary="Build toward the spring 10K")
    client.post(
        "/feedback", json={"plan_id": plan.id, "verdict": "not_right", "comment": "No long run"}
    )

    [item] = _queue(admin)

    assert item["message"] is None
    shown = item["plan"]
    assert shown["id"] == plan.id
    assert shown["week_start"] == "2026-12-07"
    assert (shown["summary"], shown["source"]) == ("Build toward the spring 10K", "coach")
    assert (shown["planned_load"], shown["load_cap"]) == (350, 398)
    assert shown["checks"] == [{"name": "load_cap", "passed": True, "detail": "350 of 398"}]
    # In date order, although the rest day was saved second.
    assert shown["workouts"] == [
        {
            "date": "2026-12-07",
            "moved_from": None,
            "sport": None,
            "intensity": "rest",
            "title": "Rest",
            "details": None,
            "reason": None,
            "duration_min": 0,
            "planned_load": 0,
            "status": "planned",
        },
        {
            "date": "2026-12-08",
            "moved_from": None,
            "sport": "run",
            "intensity": "easy",
            "title": "Easy run, 40 min",
            "details": None,
            "reason": "Keeps the week under the cap",
            "duration_min": 0,
            "planned_load": 32,
            "status": "planned",
        },
    ]


def test_the_queue_is_newest_first(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    for content, created_at in [("Answer A", at(3)), ("Answer B", at(1)), ("Answer C", at(2))]:
        answer = add_message(db, sam, content)
        flag = open_flag(db, sam, message_id=answer.id, source="athlete", reason="not_right")
        flag.created_at = created_at
    db.commit()

    queue = _queue(admin)

    assert [item["message"]["content"] for item in queue] == ["Answer A", "Answer C", "Answer B"]


def test_the_queue_shows_open_flags_unless_asked_for_reviewed_or_all(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    for content in ["Still open", "Already reviewed"]:
        answer = add_message(db, sam, content)
        flag = open_flag(db, sam, message_id=answer.id, source="athlete", reason="not_right")
    flag.status = "reviewed"
    db.commit()

    def contents(**params) -> list[str]:
        return sorted(item["message"]["content"] for item in _queue(admin, **params))

    assert contents() == ["Still open"]
    assert contents(status="open") == ["Still open"]
    assert contents(status="reviewed") == ["Already reviewed"]
    assert contents(status="all") == ["Already reviewed", "Still open"]
    assert admin.get("/admin/flags", params={"status": "closed"}).status_code == 422


def test_the_queue_pages_with_limit_and_offset(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    for i in range(5):
        answer = add_message(db, sam, f"Answer {i}")
        open_flag(db, sam, message_id=answer.id, source="athlete", reason="not_right")
    db.commit()

    pages = [_queue(admin, limit=2, offset=offset) for offset in (0, 2, 4)]

    assert [len(page) for page in pages] == [2, 2, 1]
    assert len({item["id"] for page in pages for item in page}) == 5
    for params in [{"limit": 0}, {"limit": 201}, {"offset": -1}]:
        assert admin.get("/admin/flags", params=params).status_code == 422


def test_the_admin_cannot_read_an_athletes_activities(client, db, admin):
    sam = sign_up(client, "sam@example.com")
    activity = add_activity(db, sam)

    assert admin.get("/activities").json() == []
    assert admin.get(f"/activities/{activity.id}").status_code == 404


# --- marking a flag reviewed -----------------------------------------------------------


def test_the_admin_marks_a_flag_reviewed_with_a_note(client, db, admin):
    flag_id = _one_flag(client, db)

    res = admin.patch(
        f"/admin/flags/{flag_id}",
        json={"status": "reviewed", "admin_note": "The coach ignored the cap."},
    )

    assert res.status_code == 200
    item = res.json()
    assert (item["id"], item["status"]) == (flag_id, "reviewed")
    assert item["admin_note"] == "The coach ignored the cap."
    assert item["reviewed_at"] is not None
    assert item["message"]["content"] == "An answer."
    assert _queue(admin) == []
    assert [item["id"] for item in _queue(admin, status="reviewed")] == [flag_id]


def test_reopening_a_flag_clears_the_review_time_and_keeps_the_note(client, db, admin):
    flag_id = _one_flag(client, db)
    admin.patch(f"/admin/flags/{flag_id}", json={"status": "reviewed", "admin_note": "Fine"})

    res = admin.patch(f"/admin/flags/{flag_id}", json={"status": "open"})

    assert res.status_code == 200
    assert (res.json()["status"], res.json()["reviewed_at"]) == ("open", None)
    assert res.json()["admin_note"] == "Fine"  # a note left out of the body stays as it was
    assert [item["id"] for item in _queue(admin)] == [flag_id]


def test_editing_the_note_of_a_reviewed_flag_keeps_the_first_review_time(client, db, admin):
    flag_id = _one_flag(client, db)
    flag = db.get(AiFlag, flag_id)
    flag.status, flag.reviewed_at = "reviewed", at(2, 10)
    db.commit()

    res = admin.patch(f"/admin/flags/{flag_id}", json={"status": "reviewed", "admin_note": "More"})

    assert res.json()["reviewed_at"].startswith("2026-12-02T10:00:00")
    assert res.json()["admin_note"] == "More"


def test_an_empty_note_clears_the_note(client, db, admin):
    flag_id = _one_flag(client, db)
    admin.patch(f"/admin/flags/{flag_id}", json={"status": "reviewed", "admin_note": "Fine"})

    res = admin.patch(f"/admin/flags/{flag_id}", json={"status": "reviewed", "admin_note": " "})

    assert res.json()["admin_note"] is None


def test_an_admin_note_has_at_most_1000_characters(client, db, admin):
    flag_id = _one_flag(client, db)

    too_long = admin.patch(
        f"/admin/flags/{flag_id}", json={"status": "reviewed", "admin_note": "x" * 1001}
    )
    assert too_long.status_code == 422
    assert [item["id"] for item in _queue(admin)] == [flag_id]  # still open

    longest = admin.patch(
        f"/admin/flags/{flag_id}", json={"status": "reviewed", "admin_note": "x" * 1000}
    )
    assert longest.status_code == 200
    assert longest.json()["admin_note"] == "x" * 1000


@pytest.mark.parametrize("body", [{"status": "closed"}, {"admin_note": "No status"}, {}])
def test_the_new_status_is_open_or_reviewed(client, db, admin, body):
    flag_id = _one_flag(client, db)

    assert admin.patch(f"/admin/flags/{flag_id}", json=body).status_code == 422


def test_an_unknown_flag_is_404(admin):
    res = admin.patch("/admin/flags/999", json={"status": "reviewed"})

    assert res.status_code == 404
    assert res.json() == {"detail": "Flag not found"}


@pytest.mark.parametrize("flag_id", [0, 2**31])
def test_a_flag_id_outside_the_database_range_is_refused(admin, flag_id):
    assert admin.patch(f"/admin/flags/{flag_id}", json={"status": "reviewed"}).status_code == 422
