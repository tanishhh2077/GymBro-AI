"""Gemini on Google Cloud Vertex AI behind the same ``CoachClient`` interface.

The features build their requests in the coach's message shape (``text``, ``tool_use``
and ``tool_result`` blocks; see client.py). This module turns that shape into Gemini's
(function calls and function responses) and turns the reply back, so chat, insight
and plan never deal with Gemini's types.

Two Gemini rules the conversion keeps:

- Gemini 3 signs its reasoning on a reply's parts (``thought_signature``) and wants the
  signature back on the same part in the next turn of a tool loop. The signature rides
  on the returned block, base64-encoded, and goes back with it.
- A function call may or may not carry an id. The block always gets one (the chat
  loop matches results by id); Gemini's own id, if any, is kept apart and is the only
  id sent back.
"""

import base64
import logging
import time
import uuid
from typing import Any

from google import genai
from google.genai import errors, types

from app.coach.client import FEATURES, CoachReply, CoachRequest
from app.coach.errors import CoachBadOutput, CoachRefused, CoachUnavailable

log = logging.getLogger(__name__)

DEFAULT_RETRIES = 1  # one retry unless the request says otherwise

THINKING_LEVELS = {"low": types.ThinkingLevel.LOW, "medium": types.ThinkingLevel.MEDIUM}

REFUSED = {
    types.FinishReason.SAFETY,
    types.FinishReason.PROHIBITED_CONTENT,
    types.FinishReason.BLOCKLIST,
    types.FinishReason.SPII,
    types.FinishReason.RECITATION,
    types.FinishReason.MODEL_ARMOR,
}
FINISHED = {types.FinishReason.STOP, types.FinishReason.FINISH_REASON_UNSPECIFIED, None}


def _encode(signature: bytes | None) -> str | None:
    return base64.b64encode(signature).decode("ascii") if signature else None


def _decode(signature: str | None) -> bytes | None:
    return base64.b64decode(signature) if signature else None


def to_contents(messages: list[dict[str, Any]]) -> list[types.Content]:
    """The coach's messages as Gemini contents."""
    names: dict[str, str] = {}  # tool_use id -> function name, for the results
    gemini_ids: dict[str, str | None] = {}  # tool_use id -> Gemini's own id
    contents: list[types.Content] = []
    for message in messages:
        role = "model" if message["role"] == "assistant" else "user"
        blocks = message["content"]
        if isinstance(blocks, str):
            blocks = [{"type": "text", "text": blocks}]
        parts: list[types.Part] = []
        for block in blocks:
            kind = block.get("type")
            signature = _decode(block.get("thought_signature"))
            if kind == "text":
                parts.append(types.Part(text=block["text"], thought_signature=signature))
            elif kind == "tool_use":
                names[block["id"]] = block["name"]
                gemini_ids[block["id"]] = block.get("gemini_id")
                call = types.FunctionCall(
                    id=block.get("gemini_id"), name=block["name"], args=block.get("input") or {}
                )
                parts.append(types.Part(function_call=call, thought_signature=signature))
            elif kind == "tool_result":
                use_id = block["tool_use_id"]
                key = "error" if block.get("is_error") else "output"
                response = types.FunctionResponse(
                    id=gemini_ids.get(use_id),
                    name=names.get(use_id, "unknown"),
                    response={key: block.get("content", "")},
                )
                parts.append(types.Part(function_response=response))
            # Other block kinds mean nothing to Gemini and are left out.
        # Gemini answers 400 ("Requests ending with a model turn are not supported") when
        # text follows a function response in one turn, as in the chat's last tool round.
        # The responses go in their own turn, right after the calls; the text follows.
        responses = [p for p in parts if p.function_response is not None]
        others = [p for p in parts if p.function_response is None]
        for group in (responses, others) if responses and others else (parts,):
            if group:
                contents.append(types.Content(role=role, parts=group))
    return contents


def to_tools(tools: list[dict[str, Any]]) -> list[types.Tool]:
    """The coach's tool definitions (name, description, input_schema) as one Gemini tool."""
    declarations = [
        types.FunctionDeclaration(
            name=tool["name"],
            description=tool.get("description", ""),
            parameters_json_schema=tool["input_schema"],
        )
        for tool in tools
    ]
    return [types.Tool(function_declarations=declarations)]


def build_config(request: CoachRequest, timeout_s: float) -> types.GenerateContentConfig:
    feature = FEATURES[request.feature]
    retries = request.max_retries if request.max_retries is not None else DEFAULT_RETRIES
    config: dict[str, Any] = {
        "system_instruction": request.system,
        "max_output_tokens": feature.max_tokens,
        "thinking_config": types.ThinkingConfig(thinking_level=THINKING_LEVELS[feature.effort]),
        "http_options": types.HttpOptions(
            timeout=round(timeout_s * 1000),  # milliseconds
            retry_options=types.HttpRetryOptions(attempts=1 + retries),
        ),
    }
    if request.output_schema is not None:
        config["response_mime_type"] = "application/json"
        config["response_json_schema"] = request.output_schema
    if request.tools:
        config["tools"] = to_tools(request.tools)
        # VALIDATED: every function call must match its declared schema.
        config["tool_config"] = types.ToolConfig(
            function_calling_config=types.FunctionCallingConfig(
                mode=types.FunctionCallingConfigMode.VALIDATED
            )
        )
        config["automatic_function_calling"] = types.AutomaticFunctionCallingConfig(disable=True)
    return types.GenerateContentConfig(**config)


def to_reply(response: types.GenerateContentResponse, model: str, latency_ms: int) -> CoachReply:
    """Gemini's reply as the coach's blocks, or the matching CoachError."""
    if not response.candidates:
        blocked = response.prompt_feedback.block_reason if response.prompt_feedback else None
        if blocked:
            raise CoachRefused(f"prompt blocked ({blocked})")
        raise CoachBadOutput("no candidates in the reply")
    candidate = response.candidates[0]
    finish = candidate.finish_reason
    if finish in REFUSED:
        raise CoachRefused(f"refusal ({finish})")
    if finish == types.FinishReason.MAX_TOKENS:
        raise CoachBadOutput("reply cut off at max_tokens")
    if finish not in FINISHED:
        raise CoachBadOutput(f"finish_reason {finish}")

    content: list[dict[str, Any]] = []
    parts = candidate.content.parts if candidate.content and candidate.content.parts else []
    for part in parts:
        if part.thought:  # a thought summary, never part of the answer
            continue
        signature = _encode(part.thought_signature)
        if part.function_call is not None:
            call = part.function_call
            block: dict[str, Any] = {
                "type": "tool_use",
                "id": f"toolu_{uuid.uuid4().hex[:16]}",
                "gemini_id": call.id,
                "name": call.name or "",
                "input": dict(call.args or {}),
            }
        elif part.text is not None:
            block = {"type": "text", "text": part.text}
        else:
            continue
        if signature:
            block["thought_signature"] = signature
        content.append(block)

    usage = response.usage_metadata or types.GenerateContentResponseUsageMetadata()
    return CoachReply(
        text="".join(b["text"] for b in content if b["type"] == "text"),
        content=content,
        stop_reason="tool_use" if any(b["type"] == "tool_use" for b in content) else "end_turn",
        model=response.model_version or model,
        latency_ms=latency_ms,
        input_tokens=usage.prompt_token_count or 0,
        # Thinking tokens are billed as output.
        output_tokens=(usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0),
    )


class GeminiCoach:
    """Gemini through Vertex AI, signed in with Google's Application Default Credentials
    (the VM's service account, or ``gcloud auth application-default login``)."""

    provider = "gemini"

    def __init__(self, project: str, location: str, model: str, client: Any | None = None):
        self.project = project
        self.location = location
        self.model = model
        self._client = client  # made on the first call, inside the error handling

    def _sdk(self) -> Any:
        if self._client is None:
            self._client = genai.Client(
                vertexai=True, project=self.project, location=self.location
            )
        return self._client

    def complete(self, request: CoachRequest) -> CoachReply:
        feature = FEATURES[request.feature]
        timeout = request.timeout_s if request.timeout_s is not None else feature.timeout_s
        if timeout <= 0:
            raise CoachUnavailable("no time left for this call")

        started = time.monotonic()
        try:
            response = self._sdk().models.generate_content(
                model=self.model,
                contents=to_contents(request.messages),
                config=build_config(request, timeout),
            )
        except errors.APIError as exc:
            if exc.code in (401, 403):
                log.error("coach credentials rejected: %s", exc.message)
                raise CoachUnavailable("credentials rejected") from exc
            if exc.code == 429:
                raise CoachUnavailable("rate limited after retry") from exc
            # A 4xx other than those is our bug (bad schema or parameter).
            log.error("coach call failed: %s %s", exc.code, exc.message)
            raise CoachUnavailable(f"API status {exc.code}") from exc
        except Exception as exc:
            # Timeouts, the network, or Google's sign-in (no credentials on the machine).
            log.error("coach call failed: %s", type(exc).__name__)
            raise CoachUnavailable(type(exc).__name__) from exc
        latency_ms = round((time.monotonic() - started) * 1000)
        return to_reply(response, self.model, latency_ms)
