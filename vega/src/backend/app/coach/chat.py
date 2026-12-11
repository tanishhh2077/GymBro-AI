"""Ask your coach: the tool loop and the checks on its answer (docs/plans/chat.md).

Code computes, the model interprets, code checks. The model calls read-only tools
(``tools.ToolRunner``, scoped to the signed-in athlete) for at most 5 rounds, then
answers. Code then replaces an off-topic answer (the ``OFF_TOPIC`` marker) with a fixed
message, replaces an answer that copies the system prompt, and notes any number it can't
find in the tool results or the question.
"""

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.coach import guardrails
from app.coach.client import CoachClient, CoachRequest
from app.coach.errors import CoachBadOutput, CoachRefused, CoachUnavailable
from app.coach.prompts import chat_messages, data_block
from app.coach.tools import TOOL_DEFINITIONS, ToolOutcome, ToolRunner, number_sources
from app.models import CoachMessage, MessageKind, MessageRole

log = logging.getLogger(__name__)

MAX_TOOL_ROUNDS = 5
MAX_CALLS_PER_ROUND = 3
TOTAL_TIMEOUT_S = 60.0
MIN_CALL_S = 5.0
HISTORY_TURNS = 6
MAX_QUESTION_CHARS = 1000
UNCHECKED_NOTE = "Some numbers could not be checked against your data."
LAST_ROUND_NOTE = "That was the last round of tool calls. Answer now with what you have."
TOO_MANY_CALLS = {"error": "too many tool calls in one turn"}
ANSWER_STOPS = {"end_turn", "stop_sequence", "tool_use"}


@dataclass(slots=True)
class ChatResult:
    answer: str
    tool_log: list[dict[str, Any]] = field(default_factory=list)
    unchecked: list[str] = field(default_factory=list)
    leaked: bool = False
    off_topic: bool = False
    calls: int = 0
    model: str = ""


def load_history(db: Session, user_id: int) -> list[dict[str, Any]]:
    """The athlete's last 6 chat rows as API messages, oldest first, starting with the
    athlete (a leading coach row is dropped) and alternating (same-role rows merged)."""
    rows = list(
        db.scalars(
            select(CoachMessage)
            .where(CoachMessage.user_id == user_id, CoachMessage.kind == MessageKind.CHAT)
            .order_by(CoachMessage.created_at.desc(), CoachMessage.id.desc())
            .limit(HISTORY_TURNS)
        )
    )
    rows.reverse()
    if rows and rows[0].role == MessageRole.COACH:
        rows = rows[1:]
    messages: list[dict[str, Any]] = []
    for row in rows:
        role = "user" if row.role == MessageRole.ATHLETE else "assistant"
        if messages and messages[-1]["role"] == role:
            messages[-1]["content"] += "\n\n" + row.content
        else:
            messages.append({"role": role, "content": row.content})
    return messages


def _call(coach: CoachClient, request: CoachRequest) -> Any:
    try:
        return coach.complete(request)
    except (CoachUnavailable, CoachRefused, CoachBadOutput):
        raise
    except Exception as exc:  # the SDK or the network, never our own code below
        log.warning("chat call failed with %s", type(exc).__name__)
        raise CoachUnavailable(f"unexpected {type(exc).__name__}") from exc


def answer_question(
    coach: CoachClient,
    runner: ToolRunner,
    history: list[dict[str, Any]],
    question: str,
    *,
    clock: Callable[[], float] = time.monotonic,
) -> ChatResult:
    """Run the tool loop and check the answer. Raises CoachUnavailable, CoachRefused or
    CoachBadOutput; nothing is saved here."""
    deadline = clock() + TOTAL_TIMEOUT_S
    system, messages = chat_messages(history, question)
    outcomes: list[ToolOutcome] = []
    calls = 0
    answer = ""
    model = ""

    for round_index in range(MAX_TOOL_ROUNDS + 1):
        left = deadline - clock()
        if left < MIN_CALL_S:
            raise CoachUnavailable("chat time budget used up")
        reply = _call(
            coach,
            CoachRequest(
                feature="chat",
                system=system,
                messages=list(messages),
                tools=TOOL_DEFINITIONS,
                timeout_s=left,
                max_retries=0,
            ),
        )
        calls += 1
        model = reply.model
        tool_calls = reply.tool_calls
        if not tool_calls:
            if reply.stop_reason not in ANSWER_STOPS:
                raise CoachBadOutput(f"stop_reason {reply.stop_reason}")
            answer = reply.text.strip()
            if not answer:
                raise CoachBadOutput("empty answer")
            break
        if round_index == MAX_TOOL_ROUNDS:
            raise CoachBadOutput("tool loop did not finish")

        messages.append({"role": "assistant", "content": reply.content})
        results: list[dict[str, Any]] = []
        for i, block in enumerate(tool_calls):
            if i < MAX_CALLS_PER_ROUND:
                outcome = runner.run(block.get("name", ""), block.get("input"))
                outcomes.append(outcome)
                text, is_error = outcome.text, outcome.is_error
            else:
                text, is_error = data_block(TOO_MANY_CALLS), True
            results.append(
                {
                    "type": "tool_result",
                    "tool_use_id": block.get("id"),
                    "content": text,
                    "is_error": is_error,
                }
            )
        if round_index == MAX_TOOL_ROUNDS - 1:
            results.append({"type": "text", "text": LAST_ROUND_NOTE})
        messages.append({"role": "user", "content": results})

    result = ChatResult(
        answer=answer,
        tool_log=[
            {"tool": o.name, "input": o.input, "result": o.data, "is_error": o.is_error}
            for o in outcomes
        ],
        calls=calls,
        model=model,
    )
    if guardrails.is_off_topic(answer):
        result.answer = guardrails.OFF_TOPIC_ANSWER
        result.off_topic = True
        return result
    if guardrails.leaks_prompt(answer, system):
        result.answer = guardrails.LEAK_ANSWER
        result.leaked = True
        return result

    sources = [question]
    for o in outcomes:
        if o.is_error:
            continue
        sources += number_sources(o.data)
        sources += [str(v) for k, v in o.input.items() if k in ("weeks", "days", "limit")]
    result.unchecked = guardrails.unchecked_numbers(answer, sources)
    if result.unchecked:
        result.answer = f"{answer}\n\n{UNCHECKED_NOTE}"
    return result
