"""Mock replies that pass the checks, for MODEL_PROVIDER=mock (local work, CI, demos).

``respond`` is the default ``MockCoach`` responder. It imports nothing from the
feature modules, so there is no import cycle with ``insight.py``.
"""

import json
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from app.coach.client import CoachRequest

OPEN_TAG = "<athlete_data>"
CLOSE_TAG = "</athlete_data>"


def respond(request: "CoachRequest") -> Any:
    """A reply for the request's feature, or None to fall back to the schema sample."""
    if request.feature == "insight":
        return _insight(request)
    if request.feature == "plan":
        return _plan(request)
    if request.feature == "chat":
        return _chat(request)
    return None


def _chat(request: "CoachRequest") -> Any:
    """One get_activities call, then an answer naming the newest session from its result."""
    from app.coach.client import CoachReply

    last = request.messages[-1] if request.messages else {}
    content = last.get("content")
    results = (
        [b for b in content if isinstance(b, dict) and b.get("type") == "tool_result"]
        if isinstance(content, list)
        else []
    )
    if not results:
        call = {
            "type": "tool_use",
            "id": "mock_1",
            "name": "get_activities",
            "input": {"sport": None, "from_date": None, "to_date": None, "limit": 3},
        }
        return CoachReply(
            text="", content=[call], stop_reason="tool_use", model="mock", latency_ms=0
        )
    try:
        data = json.loads(results[-1].get("content") or "")
    except ValueError:
        data = {}
    activities = data.get("activities") if isinstance(data, dict) else None
    if activities:
        newest = activities[0]
        text = f"Your latest session was a {newest['sport']} on {newest['date']}"
        text += f", {newest['distance']}." if newest.get("distance") else "."
    else:
        text = "I couldn't find any sessions yet."
    return CoachReply(
        text=text,
        content=[{"type": "text", "text": text}],
        stop_reason="end_turn",
        model="mock",
        latency_ms=0,
    )


def _athlete_data(request: "CoachRequest") -> dict[str, Any] | None:
    """The JSON in <athlete_data>: the text block of the first user message that starts
    with the tag (so a tag quoted inside another block is never read)."""
    first = next((m for m in request.messages if m.get("role") == "user"), None)
    if first is None:
        return None
    content = first.get("content")
    blocks = [{"type": "text", "text": content}] if isinstance(content, str) else content or []
    for block in blocks:
        text = block.get("text", "") if isinstance(block, dict) else ""
        end = text.rfind(CLOSE_TAG)
        if text.startswith(OPEN_TAG) and end > 0:
            try:
                data = json.loads(text[len(OPEN_TAG) : end])
            except ValueError:
                return None
            return data if isinstance(data, dict) else None
    return None


def _insight(request: "CoachRequest") -> dict[str, Any] | None:
    data = _athlete_data(request)
    if data is None:
        return None
    facts: dict[str, str] = data.get("facts") or {}
    keys = [key for key in facts if key.startswith("activity.")][:2]
    if not keys:
        keys = ["baseline.sessions"]
    observations = [{"text": f"{key}: {facts.get(key, '')}", "metric_refs": [key]} for key in keys]
    return {
        "headline": "Session summary",
        "observations": observations,
        "likely_cause": None,
        "suggestion": "Keep your next session easy.",
        "confidence": "low",
        "thin_data": bool(data.get("thin_data")),
    }


_TRIATHLON_ORDER = ("swim", "ride", "run")


def _plan(request: "CoachRequest") -> dict[str, Any] | None:
    """Equal easy sessions on the first allowed days that fit the cap; rest otherwise.

    Built only from the limits in <athlete_data>, so it passes the plan's checks
    without importing them.
    """
    data = _athlete_data(request)
    if data is None or "week" not in data:
        return None
    week = [entry.split()[-1] for entry in data["week"]]
    weekdays = [entry.split()[0].lower()[:3] for entry in data["week"]]
    allowed = set(data.get("allowed_days") or [])
    cap = float(data.get("cap") or 0)
    minutes = min(30, int(data.get("max_session_min") or 30))
    k = int(data.get("max_training_days") or 0)
    while k > 0 and round(k * minutes * 0.8, 1) > cap:
        k -= 1
    goal = data.get("goal_sport") or "general"
    training = [d for d, day in zip(week, weekdays, strict=True) if day in allowed][:k]
    workouts = []
    for date in week:
        if date in training:
            i = training.index(date)
            if goal in ("run", "ride", "swim"):
                sport = goal
            elif goal == "triathlon":
                sport = _TRIATHLON_ORDER[i % 3]
            else:
                sport = "run"
            workouts.append(
                {
                    "date": date,
                    "sport": sport,
                    "intensity": "easy",
                    "title": f"Easy {sport}",
                    "duration_min": minutes,
                    "details": "Easy effort.",
                    "reason": "Mock plan.",
                }
            )
        else:
            workouts.append(
                {
                    "date": date,
                    "sport": None,
                    "intensity": "rest",
                    "title": "Rest",
                    "duration_min": 0,
                    "details": "Rest.",
                    "reason": "Mock plan.",
                }
            )
    return {"summary": "Mock plan", "workouts": workouts}
