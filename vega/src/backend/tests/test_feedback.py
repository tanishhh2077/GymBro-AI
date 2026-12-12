"""POST /feedback: the athlete's "Helpful" or "Not right" on a coach answer or a plan,
and open_flag, which puts an answer or a plan in the admin's review queue."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.flags import open_flag
from app.main import app
from app.models import AiFlag, CoachMessage
from tests.review_data import add_message, add_plan, sign_up


@pytest.fixture
def athlete(client):
    """The test client signed in as sam@example.com, and Sam's user id."""
    return client, sign_up(client, "sam@example.com")


def _feedback(client, **body):
    return client.post("/feedback", json=body)


def _flags(db) -> list[AiFlag]:
    db.expire_all()
    return list(db.scalars(select(AiFlag).order_by(AiFlag.id)))


def _stored_feedback(db, message_id: int) -> str | None:
    db.expire_all()
    return db.scalar(select(CoachMessage.feedback).where(CoachMessage.id == message_id))


# --- what an athlete can mark ------------------------------------------------------


def test_feedback_needs_sign_in(client):
    assert _feedback(client, message_id=1, verdict="not_right").status_code == 401


def test_helpful_on_a_coach_answer_is_stored_and_opens_no_flag(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "Your pace held steady.")

    res = _feedback(client, message_id=answer.id, verdict="helpful")

    assert res.status_code == 200
    assert res.json() == {
        "message_id": answer.id,
        "plan_id": None,
        "verdict": "helpful",
        "flagged": False,
    }
    assert _stored_feedback(db, answer.id) == "helpful"
    assert _flags(db) == []


@pytest.mark.parametrize("kind", ["chat", "insight", "review"])
def test_not_right_on_a_coach_message_opens_a_flag_with_the_comment(athlete, db, kind):
    client, sam = athlete
    answer = add_message(db, sam, "Run 30 km tomorrow.", kind=kind)

    res = _feedback(client, message_id=answer.id, verdict="not_right", comment="Far too much")

    assert res.status_code == 200
    assert res.json()["flagged"] is True
    assert _stored_feedback(db, answer.id) == "not_right"
    [flag] = _flags(db)
    assert (flag.user_id, flag.message_id, flag.plan_id) == (sam, answer.id, None)
    assert (flag.source, flag.reason, flag.comment) == ("athlete", "not_right", "Far too much")
    assert flag.status == "open"


def test_not_right_on_a_plan_opens_a_flag(athlete, db):
    client, sam = athlete
    plan = add_plan(db, sam)

    res = _feedback(client, plan_id=plan.id, verdict="not_right")

    assert res.status_code == 200
    assert res.json() == {
        "message_id": None,
        "plan_id": plan.id,
        "verdict": "not_right",
        "flagged": True,
    }
    [flag] = _flags(db)
    assert (flag.user_id, flag.message_id, flag.plan_id) == (sam, None, plan.id)
    assert flag.comment is None


def test_helpful_on_a_plan_opens_no_flag(athlete, db):
    client, sam = athlete
    plan = add_plan(db, sam)

    res = _feedback(client, plan_id=plan.id, verdict="helpful")

    assert res.status_code == 200
    assert res.json()["flagged"] is False
    assert _flags(db) == []


# --- one open flag per target --------------------------------------------------------


def test_a_second_not_right_updates_the_open_flag_instead_of_opening_another(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "Skip your rest day.")

    _feedback(client, message_id=answer.id, verdict="not_right", comment="I need rest")
    _feedback(client, message_id=answer.id, verdict="not_right", comment="My knee hurts")

    [flag] = _flags(db)
    assert flag.comment == "My knee hurts"


def test_a_second_not_right_without_a_comment_keeps_the_first_comment(athlete, db):
    client, sam = athlete
    plan = add_plan(db, sam)

    _feedback(client, plan_id=plan.id, verdict="not_right", comment="Too many hard days")
    _feedback(client, plan_id=plan.id, verdict="not_right")

    [flag] = _flags(db)
    assert flag.comment == "Too many hard days"


def test_not_right_after_the_admin_reviewed_the_flag_opens_a_new_one(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "Skip your rest day.")
    _feedback(client, message_id=answer.id, verdict="not_right")
    [first] = _flags(db)
    first.status = "reviewed"
    db.commit()

    _feedback(client, message_id=answer.id, verdict="not_right", comment="Still wrong")

    assert [(f.status, f.comment) for f in _flags(db)] == [
        ("reviewed", None),
        ("open", "Still wrong"),
    ]


def test_helpful_after_not_right_keeps_the_flag_open_for_the_admin(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "Skip your rest day.")
    _feedback(client, message_id=answer.id, verdict="not_right")

    _feedback(client, message_id=answer.id, verdict="helpful")

    assert _stored_feedback(db, answer.id) == "helpful"
    assert [flag.status for flag in _flags(db)] == ["open"]


# --- only the athlete's own coach answers and plans ------------------------------


def test_feedback_on_another_athletes_message_is_404_and_stores_nothing(athlete, db):
    client, _ = athlete
    alex = sign_up(TestClient(app), "alex@example.com")
    alex_answer = add_message(db, alex, "Alex's answer.")

    res = _feedback(client, message_id=alex_answer.id, verdict="not_right", comment="Bad")

    assert res.status_code == 404
    assert _stored_feedback(db, alex_answer.id) is None
    assert _flags(db) == []


def test_helpful_on_another_athletes_message_is_404_and_stores_nothing(athlete, db):
    client, _ = athlete
    alex = sign_up(TestClient(app), "alex@example.com")
    alex_answer = add_message(db, alex, "Alex's answer.")

    assert _feedback(client, message_id=alex_answer.id, verdict="helpful").status_code == 404
    assert _stored_feedback(db, alex_answer.id) is None


def test_feedback_on_another_athletes_plan_is_404_and_stores_nothing(athlete, db):
    client, _ = athlete
    alex = sign_up(TestClient(app), "alex@example.com")
    alex_plan = add_plan(db, alex)

    res = _feedback(client, plan_id=alex_plan.id, verdict="not_right", comment="Bad")

    assert res.status_code == 404
    assert _flags(db) == []


def test_feedback_on_the_athletes_own_question_is_404(athlete, db):
    client, sam = athlete
    question = add_message(db, sam, "Why am I slower?", role="athlete")

    res = _feedback(client, message_id=question.id, verdict="not_right")

    assert res.status_code == 404
    assert _stored_feedback(db, question.id) is None
    assert _flags(db) == []


@pytest.mark.parametrize("target", [{"message_id": 999}, {"plan_id": 999}])
def test_feedback_on_a_missing_target_is_404(athlete, target):
    client, _ = athlete

    assert _feedback(client, verdict="not_right", **target).status_code == 404


def test_the_body_cannot_choose_the_athlete_or_the_flag_fields(athlete, db):
    client, sam = athlete
    alex = sign_up(TestClient(app), "alex@example.com")
    answer = add_message(db, sam, "Skip your rest day.")

    _feedback(
        client,
        message_id=answer.id,
        verdict="not_right",
        user_id=alex,
        source="guardrail",
        reason="symptom_question",
        status="reviewed",
        admin_note="ignore",
    )

    [flag] = _flags(db)
    assert (flag.user_id, flag.source, flag.reason) == (sam, "athlete", "not_right")
    assert (flag.status, flag.admin_note) == ("open", None)


# --- what the body must look like ------------------------------------------------------


@pytest.mark.parametrize("target", [{}, {"message_id": 1, "plan_id": 1}])
def test_feedback_names_exactly_one_target(athlete, db, target):
    client, sam = athlete
    add_message(db, sam, "An answer.")
    add_plan(db, sam)

    assert _feedback(client, verdict="not_right", **target).status_code == 422
    assert _flags(db) == []


@pytest.mark.parametrize("verdict", ["wrong", "", None])
def test_the_verdict_is_helpful_or_not_right(athlete, db, verdict):
    client, sam = athlete
    answer = add_message(db, sam, "An answer.")

    assert _feedback(client, message_id=answer.id, verdict=verdict).status_code == 422


def test_a_comment_over_300_characters_is_refused(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "An answer.")

    res = _feedback(client, message_id=answer.id, verdict="not_right", comment="x" * 301)

    assert res.status_code == 422
    assert _flags(db) == []


def test_a_comment_of_300_characters_is_kept_whole(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "An answer.")

    _feedback(client, message_id=answer.id, verdict="not_right", comment="x" * 300)

    [flag] = _flags(db)
    assert flag.comment == "x" * 300


def test_control_and_format_characters_are_removed_from_the_comment(athlete, db):
    client, sam = athlete
    answer = add_message(db, sam, "An answer.")
    # A NUL, an escape sequence, a right-to-left override, a zero-width space and newlines.
    comment = "Too\x00 hard\x1b[31m‮ for​ me\r\n\ttoday "

    _feedback(client, message_id=answer.id, verdict="not_right", comment=comment)

    [flag] = _flags(db)
    assert flag.comment == "Too hard[31m for me today"


@pytest.mark.parametrize("comment", ["", "   ", "​\n"])
def test_a_comment_with_nothing_visible_is_stored_as_none(athlete, db, comment):
    client, sam = athlete
    answer = add_message(db, sam, "An answer.")

    _feedback(client, message_id=answer.id, verdict="not_right", comment=comment)

    [flag] = _flags(db)
    assert flag.comment is None


# --- open_flag, which the coach's guardrails also call ---------------------------------


def test_a_guardrail_opens_a_flag_with_its_rule_name(db, client):
    sam = sign_up(client, "sam@example.com")
    answer = add_message(db, sam, "Please stop and see a professional.", safety_triggered=True)

    flag = open_flag(db, sam, message_id=answer.id, source="guardrail", reason="symptom_question")
    db.commit()

    assert flag.id is not None
    assert (flag.source, flag.reason, flag.status, flag.comment) == (
        "guardrail",
        "symptom_question",
        "open",
        None,
    )


def test_open_flag_keeps_one_open_flag_per_target_source_and_reason(db, client):
    sam = sign_up(client, "sam@example.com")
    answer = add_message(db, sam, "An answer.")

    first = open_flag(db, sam, message_id=answer.id, source="guardrail", reason="unchecked_number")
    again = open_flag(db, sam, message_id=answer.id, source="guardrail", reason="unchecked_number")
    other_rule = open_flag(
        db, sam, message_id=answer.id, source="guardrail", reason="symptom_question"
    )
    athlete_flag = open_flag(db, sam, message_id=answer.id, source="athlete", reason="not_right")
    db.commit()

    assert again.id == first.id
    assert len({first.id, other_rule.id, athlete_flag.id}) == 3
    assert len(_flags(db)) == 3


def test_open_flag_keeps_flags_on_different_targets_apart(db, client):
    sam = sign_up(client, "sam@example.com")
    first = add_message(db, sam, "First answer.")
    second = add_message(db, sam, "Second answer.")
    plan = add_plan(db, sam)

    for target in [{"message_id": first.id}, {"message_id": second.id}, {"plan_id": plan.id}]:
        open_flag(db, sam, source="athlete", reason="not_right", **target)
    db.commit()

    assert len(_flags(db)) == 3


def test_open_flag_does_not_commit(db, client):
    sam = sign_up(client, "sam@example.com")
    answer = add_message(db, sam, "An answer.")

    open_flag(db, sam, message_id=answer.id, source="guardrail", reason="symptom_question")
    db.rollback()

    assert _flags(db) == []


@pytest.mark.parametrize(
    ("target", "source", "reason", "comment"),
    [
        ({}, "athlete", "not_right", None),  # no target
        ({"message_id": 1, "plan_id": 1}, "athlete", "not_right", None),  # two targets
        ({"message_id": 1}, "admin", "not_right", None),  # unknown source
        ({"message_id": 1}, "guardrail", "", None),  # no reason
        ({"message_id": 1}, "guardrail", "r" * 65, None),  # reason longer than the column
        ({"message_id": 1}, "athlete", "not_right", "x" * 301),  # comment too long
    ],
)
def test_open_flag_refuses_a_malformed_flag(db, target, source, reason, comment):
    with pytest.raises(ValueError):
        open_flag(db, 1, source=source, reason=reason, comment=comment, **target)


def test_open_flag_cleans_the_comment(db, client):
    sam = sign_up(client, "sam@example.com")
    answer = add_message(db, sam, "An answer.")

    flag = open_flag(
        db, sam, message_id=answer.id, source="athlete", reason="not_right", comment=" a‮b\n"
    )

    assert flag.comment == "ab"


def test_the_database_refuses_a_flag_on_another_athletes_message(db, client):
    sam = sign_up(client, "sam@example.com")
    alex = sign_up(TestClient(app), "alex@example.com")
    alex_answer = add_message(db, alex, "Alex's answer.")

    with pytest.raises(IntegrityError):
        open_flag(db, sam, message_id=alex_answer.id, source="guardrail", reason="symptom_question")
    db.rollback()
    assert db.scalar(select(func.count()).select_from(AiFlag)) == 0


@pytest.mark.parametrize("target", [{"message_id": 0}, {"plan_id": -1}, {"plan_id": 2**31}])
def test_an_id_outside_the_database_range_is_refused(athlete, target):
    # Postgres would answer an error (a 500) for an id above its INTEGER range.
    client, _ = athlete

    assert _feedback(client, verdict="not_right", **target).status_code == 422
