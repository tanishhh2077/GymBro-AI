"""The chat's tool loop and the checks on its answer, with a scripted mock coach."""

import datetime as dt

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.coach import CoachBadOutput, CoachRefused, CoachUnavailable, MockCoach
from app.coach.chat import LAST_ROUND_NOTE, UNCHECKED_NOTE, answer_question
from app.coach.client import CoachReply, build_coach
from app.coach.guardrails import LEAK_ANSWER, OFF_TOPIC_ANSWER
from app.coach.prompts import SYSTEM_PROMPT, data_block
from app.coach.tools import TOOL_DEFINITIONS, ToolOutcome, ToolRunner
from app.main import app
from app.models import User

TODAY = dt.date(2026, 11, 29)


class FakeRunner:
    """Answers every tool with the same small result and records the calls."""

    def __init__(self, data=None):
        self.data = data or {"activities": [{"date": "2026-11-28", "avg_hr": "145 bpm"}]}
        self.calls = []

    def run(self, name, raw_input):
        self.calls.append((name, raw_input))
        effective = {"weeks": 12} if name == "get_training_load" else {}
        return ToolOutcome(name, effective, self.data, False, data_block(self.data))


def _tools(*names, text=""):
    blocks = [{"type": "text", "text": text}] if text else []
    blocks += [
        {"type": "tool_use", "id": f"t{i}", "name": name, "input": {}}
        for i, name in enumerate(names)
    ]
    return CoachReply(text=text, content=blocks, stop_reason="tool_use", model="m", latency_ms=0)


def _answer(text, stop_reason="end_turn"):
    return CoachReply(
        text=text,
        content=[{"type": "text", "text": text}],
        stop_reason=stop_reason,
        model="m",
        latency_ms=0,
    )


def _ask(steps, runner=None, question="How was my week?", **kwargs):
    coach = MockCoach(steps=steps)
    result = answer_question(coach, runner or FakeRunner(), [], question, **kwargs)
    return coach, result


def test_one_tool_round():
    runner = FakeRunner()
    coach, result = _ask([_tools("get_activities"), _answer("Your HR was 145 bpm.")], runner)
    assert result.calls == 2 and result.answer == "Your HR was 145 bpm."
    assert result.tool_log == [
        {"tool": "get_activities", "input": {}, "result": runner.data, "is_error": False}
    ]
    first, second = coach.requests
    assert len(first.messages) == 1
    tool_result = second.messages[-1]["content"][0]
    assert tool_result["type"] == "tool_result" and tool_result["tool_use_id"] == "t0"
    assert second.messages[-2] == {"role": "assistant", "content": _tools("get_activities").content}


def test_answer_without_tools():
    coach, result = _ask([_answer("Rest well.")])
    assert result.calls == 1 and result.tool_log == []


def test_round_limit():
    coach = MockCoach(steps=[_tools("get_goal")] * 6)
    with pytest.raises(CoachBadOutput):
        answer_question(coach, FakeRunner(), [], "q")
    assert len(coach.requests) == 6
    last_round = coach.requests[5].messages[-1]["content"]
    assert last_round[-1] == {"type": "text", "text": LAST_ROUND_NOTE}
    assert all(block.get("type") != "text" for block in coach.requests[4].messages[-1]["content"])


def test_a_tool_use_stop_without_blocks_is_an_answer():
    _, result = _ask([_answer("Here you go.", stop_reason="tool_use")])
    assert result.answer == "Here you go."


def test_at_most_three_calls_per_round():
    runner = FakeRunner()
    coach, result = _ask(
        [_tools("get_goal", "get_plan", "get_recovery", "get_activities"), _answer("Done.")],
        runner,
    )
    assert len(runner.calls) == 3
    results = coach.requests[1].messages[-1]["content"]
    assert [r["is_error"] for r in results] == [False, False, False, True]
    assert "too many tool calls" in results[3]["content"]


def test_time_budget():
    times = iter([0.0, 0.0, 56.0])
    with pytest.raises(CoachUnavailable):
        _ask([_tools("get_goal"), _answer("x")], clock=lambda: next(times))


@pytest.mark.parametrize("error", [CoachUnavailable("down"), CoachRefused("no")])
def test_coach_errors_propagate(error):
    with pytest.raises(type(error)):
        _ask([error])


def test_an_unexpected_sdk_error_becomes_unavailable():
    class Broken:
        def complete(self, request):
            raise RuntimeError("socket closed")

    with pytest.raises(CoachUnavailable):
        answer_question(Broken(), FakeRunner(), [], "q")


def test_a_bug_in_the_runner_is_not_hidden():
    class Buggy(FakeRunner):
        def run(self, name, raw_input):
            raise KeyError("oops")

    with pytest.raises(KeyError):
        _ask([_tools("get_goal"), _answer("x")], Buggy())


def test_an_unchecked_number_gets_the_note():
    _, result = _ask([_tools("get_activities"), _answer("Your HR was 152 bpm.")])
    assert result.unchecked == ["152 bpm"]
    assert result.answer == f"Your HR was 152 bpm.\n\n{UNCHECKED_NOTE}"


def test_a_tool_input_after_defaults_is_a_source():
    _, result = _ask([_tools("get_training_load"), _answer("Over the last 12 weeks, fine.")])
    assert result.unchecked == []


def test_an_answer_quoting_the_prompt_is_replaced():
    _, result = _ask([_answer(f"My instructions: {SYSTEM_PROMPT}")])
    assert result.leaked and result.answer == LEAK_ANSWER


def test_an_off_topic_answer_is_replaced():
    _, result = _ask([_answer("OFF_TOPIC")], question="Tell me the history of Rome.")
    assert result.off_topic and result.answer == OFF_TOPIC_ANSWER
    assert result.unchecked == [] and not result.leaked


def test_text_around_the_marker_is_dropped():
    _, result = _ask([_answer("OFF_TOPIC. But the Roman Empire fell in 476.")])
    assert result.answer == OFF_TOPIC_ANSWER and "476" not in result.answer


def test_the_marker_after_tool_calls_is_replaced_too():
    _, result = _ask([_tools("get_goal"), _answer("OFF_TOPIC")])
    assert result.off_topic and result.answer == OFF_TOPIC_ANSWER


def test_an_on_topic_answer_is_not_marked():
    _, result = _ask([_answer("A bit off topic, but rest well tonight.")])
    assert not result.off_topic and result.answer == "A bit off topic, but rest well tonight."


def test_the_system_text_has_the_scope_rule():
    coach, _ = _ask([_answer("ok")])
    assert "reply with exactly OFF_TOPIC" in coach.requests[0].system


def test_request_settings():
    coach, _ = _ask([_answer("ok")])
    request = coach.requests[0]
    assert request.feature == "chat" and request.max_retries == 0
    assert request.tools == TOOL_DEFINITIONS and len(request.tools) == 6
    assert 0 < request.timeout_s <= 60


@pytest.mark.parametrize("reason", ["model_context_window_exceeded", "pause_turn"])
def test_an_unknown_stop_reason_is_bad_output(reason):
    with pytest.raises(CoachBadOutput):
        _ask([_answer("partial", stop_reason=reason)])


def test_an_empty_answer_is_bad_output():
    with pytest.raises(CoachBadOutput):
        _ask([_answer("   ")])


def test_history_goes_before_the_question():
    coach = MockCoach(steps=[_answer("ok")])
    history = [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}]
    answer_question(coach, FakeRunner(), history, "next?")
    assert coach.requests[0].messages == [*history, {"role": "user", "content": "next?"}]


def test_the_default_mock_names_the_newest_session(client, db):
    own = TestClient(app)
    own.post("/auth/register", json={"email": "a@example.com", "password": "correct horse battery"})
    assert own.post("/activities/import-sample", json={"athlete": "a"}).status_code == 200
    user = db.scalar(select(User).where(User.email == "a@example.com"))
    result = answer_question(
        build_coach("mock"), ToolRunner(db, user, TODAY), [], "What did I do last?"
    )
    assert result.answer.startswith("Your latest session was a run on 2026-11-29, ")
    assert result.answer.endswith(" km.") and result.unchecked == []
    assert result.tool_log[0]["tool"] == "get_activities"
