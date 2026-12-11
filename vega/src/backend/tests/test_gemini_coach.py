"""GeminiCoach with a fake Gemini SDK client: the conversion both ways and the errors."""

import base64

import pytest
from google.genai import errors, types

from app.coach import CoachBadOutput, CoachRefused, CoachUnavailable, build_coach, coach_status
from app.coach import gemini as gemini_module
from app.coach.chat import answer_question
from app.coach.client import CoachRequest, OfflineCoach
from app.coach.gemini import GeminiCoach, build_config, to_contents, to_reply
from app.coach.tools import TOOL_DEFINITIONS
from tests.test_chat import FakeRunner

SIG = b"\x01signed\xff"
SIG64 = base64.b64encode(SIG).decode()


def _response(*parts, finish=types.FinishReason.STOP, thoughts=7):
    return types.GenerateContentResponse(
        candidates=[
            types.Candidate(
                content=types.Content(role="model", parts=list(parts)), finish_reason=finish
            )
        ],
        usage_metadata=types.GenerateContentResponseUsageMetadata(
            prompt_token_count=100, candidates_token_count=20, thoughts_token_count=thoughts
        ),
        model_version="gemini-3.8-flash-001",
    )


def _call(name, args=None, call_id=None, signature=SIG):
    return types.Part(
        function_call=types.FunctionCall(id=call_id, name=name, args=args or {}),
        thought_signature=signature,
    )


class FakeModels:
    def __init__(self, steps):
        self.steps = list(steps)
        self.calls = []

    def generate_content(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        step = self.steps.pop(0)
        if isinstance(step, Exception):
            raise step
        return step


class FakeSdk:
    def __init__(self, *steps):
        self.models = FakeModels(steps)


def _coach(*steps):
    sdk = FakeSdk(*steps)
    return GeminiCoach(project="p", location="global", model="gemini-3.8-flash", client=sdk), sdk


def _request(**fields):
    base = {
        "feature": "chat",
        "system": "Be brief.",
        "messages": [{"role": "user", "content": "Hi"}],
    }
    return CoachRequest(**(base | fields))


# Requests: the coach's message shape -> Gemini


def test_messages_become_contents_with_roles_and_text():
    contents = to_contents(
        [
            {"role": "user", "content": "How was my week?"},
            {"role": "assistant", "content": [{"type": "text", "text": "Good."}]},
        ]
    )
    assert [c.role for c in contents] == ["user", "model"]
    assert contents[0].parts[0].text == "How was my week?"
    assert contents[1].parts[0].text == "Good."


def test_tool_calls_and_results_keep_name_id_and_signature():
    contents = to_contents(
        [
            {"role": "user", "content": "q"},
            {
                "role": "assistant",
                "content": [
                    {
                        "type": "tool_use",
                        "id": "toolu_a",
                        "gemini_id": "g1",
                        "name": "get_goal",
                        "input": {},
                        "thought_signature": SIG64,
                    },
                    {"type": "tool_use", "id": "toolu_b", "gemini_id": None, "name": "get_plan",
                     "input": {"x": 1}},
                ],
            },
            {
                "role": "user",
                "content": [
                    {"type": "tool_result", "tool_use_id": "toolu_a", "content": "{}"},
                    {"type": "tool_result", "tool_use_id": "toolu_b", "content": "bad",
                     "is_error": True},
                    {"type": "text", "text": "Answer now."},
                ],
            },
        ]
    )
    first, second = contents[1].parts
    assert first.function_call.name == "get_goal" and first.function_call.id == "g1"
    assert first.thought_signature == SIG
    assert second.function_call.id is None and second.function_call.args == {"x": 1}
    ok, failed = contents[2].parts
    assert ok.function_response.name == "get_goal" and ok.function_response.id == "g1"
    assert ok.function_response.response == {"output": "{}"}
    assert failed.function_response.name == "get_plan"
    assert failed.function_response.response == {"error": "bad"}
    # Text after function responses in one turn is a 400 on Gemini (found by the eval:
    # the chat's last tool round adds a note), so the note is a turn of its own.
    assert [c.role for c in contents] == ["user", "model", "user", "user"]
    assert [p.text for p in contents[3].parts] == ["Answer now."]


def test_unknown_block_kinds_are_left_out():
    contents = to_contents(
        [{"role": "assistant", "content": [{"type": "thinking", "thinking": "..."}]}]
    )
    assert contents == []


@pytest.mark.parametrize(
    "feature, level", [("chat", "LOW"), ("insight", "LOW"), ("plan", "MEDIUM"), ("review", "LOW")]
)
def test_effort_becomes_thinking_level(feature, level):
    config = build_config(_request(feature=feature), 30)
    assert config.thinking_config.thinking_level == level
    assert config.max_output_tokens == 8000


def test_timeout_is_milliseconds_and_retries_follow_the_request():
    default = build_config(_request(), 12.5)
    assert default.http_options.timeout == 12500
    assert default.http_options.retry_options.attempts == 2  # one retry by default
    none = build_config(_request(max_retries=0), 30)
    assert none.http_options.retry_options.attempts == 1


def test_output_schema_becomes_json_output():
    schema = {"type": "object", "properties": {"a": {"type": "string"}}}
    config = build_config(_request(output_schema=schema), 30)
    assert config.response_mime_type == "application/json"
    assert config.response_json_schema == schema
    assert config.tools is None and config.tool_config is None


def test_tools_become_validated_function_declarations():
    config = build_config(_request(tools=TOOL_DEFINITIONS), 30)
    declarations = config.tools[0].function_declarations
    assert [d.name for d in declarations] == [t["name"] for t in TOOL_DEFINITIONS]
    assert declarations[0].parameters_json_schema == TOOL_DEFINITIONS[0]["input_schema"]
    assert config.tool_config.function_calling_config.mode == "VALIDATED"
    assert config.automatic_function_calling.disable is True


# Replies: Gemini -> the coach's message shape


def test_text_reply_keeps_text_model_and_usage():
    reply = to_reply(_response(types.Part(text="Nice "), types.Part(text="run.")), "m", 40)
    assert reply.text == "Nice run." and reply.stop_reason == "end_turn"
    assert reply.model == "gemini-3.8-flash-001" and reply.latency_ms == 40
    assert reply.input_tokens == 100 and reply.output_tokens == 27  # thinking counts


def test_function_call_becomes_a_tool_use_block():
    reply = to_reply(
        _response(types.Part(text="Let me look."), _call("get_activities", {"limit": 3}, "g9")),
        "m",
        0,
    )
    assert reply.stop_reason == "tool_use"
    (block,) = reply.tool_calls
    assert block["name"] == "get_activities" and block["input"] == {"limit": 3}
    assert block["id"].startswith("toolu_") and block["gemini_id"] == "g9"
    assert block["thought_signature"] == SIG64


def test_each_call_gets_its_own_id():
    reply = to_reply(_response(_call("get_goal"), _call("get_plan")), "m", 0)
    first, second = reply.tool_calls
    assert first["id"] != second["id"]


def test_thought_parts_are_not_part_of_the_answer():
    reply = to_reply(_response(types.Part(text="hmm", thought=True), types.Part(text="Hi")), "m", 0)
    assert reply.text == "Hi" and len(reply.content) == 1


@pytest.mark.parametrize(
    "finish", [types.FinishReason.SAFETY, types.FinishReason.PROHIBITED_CONTENT]
)
def test_a_safety_stop_is_refused(finish):
    with pytest.raises(CoachRefused):
        to_reply(_response(finish=finish), "m", 0)


@pytest.mark.parametrize(
    "finish",
    [
        types.FinishReason.MAX_TOKENS,
        types.FinishReason.MALFORMED_FUNCTION_CALL,
        types.FinishReason.MISSING_THOUGHT_SIGNATURE,
    ],
)
def test_a_cut_off_or_malformed_reply_is_bad_output(finish):
    with pytest.raises(CoachBadOutput):
        to_reply(_response(types.Part(text="partial"), finish=finish), "m", 0)


def test_a_blocked_prompt_is_refused():
    response = types.GenerateContentResponse(
        candidates=[],
        prompt_feedback=types.GenerateContentResponsePromptFeedback(
            block_reason=types.BlockedReason.SAFETY
        ),
    )
    with pytest.raises(CoachRefused):
        to_reply(response, "m", 0)


def test_no_candidates_without_a_reason_is_bad_output():
    with pytest.raises(CoachBadOutput):
        to_reply(types.GenerateContentResponse(candidates=[]), "m", 0)


# The call


def test_complete_sends_model_contents_and_config():
    coach, sdk = _coach(_response(types.Part(text="Hi")))
    reply = coach.complete(_request(timeout_s=20))
    assert reply.text == "Hi"
    (call,) = sdk.models.calls
    assert call["model"] == "gemini-3.8-flash"
    assert call["contents"][0].parts[0].text == "Hi"
    assert call["config"].system_instruction == "Be brief."
    assert call["config"].http_options.timeout == 20000


def _api_error(code):
    body = {"error": {"code": code, "message": "nope", "status": "X"}}
    return (errors.ClientError if code < 500 else errors.ServerError)(code, body)


@pytest.mark.parametrize("code", [400, 403, 404, 429, 500, 503])
def test_api_errors_are_coach_unavailable(code):
    coach, _ = _coach(_api_error(code))
    with pytest.raises(CoachUnavailable):
        coach.complete(_request())


def test_a_network_or_sign_in_failure_is_unavailable():
    coach, _ = _coach(TimeoutError("slow"))
    with pytest.raises(CoachUnavailable):
        coach.complete(_request())


def test_no_credentials_when_the_client_is_made_is_unavailable(monkeypatch):
    def no_credentials(**kwargs):
        raise RuntimeError("no default credentials")

    monkeypatch.setattr(gemini_module.genai, "Client", no_credentials)
    coach = GeminiCoach(project="p", location="global", model="gemini-3.8-flash")
    with pytest.raises(CoachUnavailable):
        coach.complete(_request())


def test_no_time_left_is_unavailable_without_a_call():
    coach, sdk = _coach()
    with pytest.raises(CoachUnavailable):
        coach.complete(_request(timeout_s=0))
    assert sdk.models.calls == []


def test_the_chat_loop_runs_on_gemini_and_sends_the_signature_back():
    coach, sdk = _coach(
        _response(_call("get_activities", {}, "g1")),
        _response(types.Part(text="Your HR was 145 bpm.")),
    )
    runner = FakeRunner()
    result = answer_question(coach, runner, [], "How was my week?")
    assert result.answer == "Your HR was 145 bpm." and result.calls == 2
    assert runner.calls == [("get_activities", {})]
    second = sdk.models.calls[1]["contents"]
    call_part = second[1].parts[0]
    assert call_part.function_call.id == "g1" and call_part.thought_signature == SIG
    result_part = second[2].parts[0]
    assert result_part.function_response.name == "get_activities"
    assert result_part.function_response.id == "g1"


def test_build_gemini_coach():
    coach = build_coach("gemini", vertex_project="vega-proj", gemini_model="gemini-x")
    assert isinstance(coach, GeminiCoach) and coach.model == "gemini-x"
    assert coach.provider == "gemini" and coach_status(coach) == "on"
    assert isinstance(build_coach("gemini"), OfflineCoach)
