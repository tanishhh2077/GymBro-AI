"""Hand-built inputs for the insight tests: no metric rule is copied here.

Flags (drift, fast start, plateau, missed recovery) are set directly, so these tests
test the insight, and the real metrics are tested where they are built.
"""

import datetime as dt
from typing import Any

from app.coach.insight import ActivityInput, InsightFacts, InsightOutput, Observation

T0 = dt.datetime(2026, 10, 18, 8, 0, tzinfo=dt.UTC)


def run(days_before: float = 0, *, id: int | None = None, sport: str = "run", **fields: Any):
    """An activity ``days_before`` days before T0 (10 km in 55 min at 145 bpm by default)."""
    defaults: dict[str, Any] = {
        "distance_m": 10_000,
        "moving_s": 3300,
        "avg_hr": 145,
        "training_load": 80,
    }
    defaults.update(fields)
    return ActivityInput(
        id=id if id is not None else 1000 + int(days_before * 10),
        sport=sport,
        started_at=T0 - dt.timedelta(days=days_before),
        name=defaults.pop("name", "Run"),
        **defaults,
    )


def history(count: int = 4, **fields: Any) -> list[ActivityInput]:
    """``count`` runs, 3 days apart, all inside the 28-day baseline."""
    return [run(3 * (i + 1), **fields) for i in range(count)]


def facts(values: dict[str, str], *, thin: bool = False, name: str = "Run") -> InsightFacts:
    """Facts given directly, for the check tests."""
    return InsightFacts(
        facts={"baseline.sessions": "1" if thin else "4", **values},
        thin=thin,
        baseline_sessions=1 if thin else 4,
        activity_name=name,
        sport="run",
    )


def output(
    *observations: tuple[str, list[str]],
    headline: str = "Session summary",
    cause: str | None = None,
    suggestion: str = "Keep your next session easy.",
    confidence: str = "medium",
    thin_data: bool = False,
) -> InsightOutput:
    return InsightOutput(
        headline=headline,
        observations=[Observation(text=text, metric_refs=refs) for text, refs in observations],
        likely_cause=cause,
        suggestion=suggestion,
        confidence=confidence,  # type: ignore[arg-type]
        thin_data=thin_data,
    )


def output_json(
    *observations: tuple[str, list[str]],
    headline: str = "Session summary",
    cause: str | None = None,
    suggestion: str = "Keep your next session easy.",
    confidence: str = "medium",
    thin_data: bool = False,
) -> dict[str, Any]:
    """The same as ``output`` but as raw JSON, unvalidated (it may break the schema)."""
    return {
        "headline": headline,
        "observations": [{"text": text, "metric_refs": refs} for text, refs in observations],
        "likely_cause": cause,
        "suggestion": suggestion,
        "confidence": confidence,
        "thin_data": thin_data,
    }
