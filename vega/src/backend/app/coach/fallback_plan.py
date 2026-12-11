"""The rule-based weekly plan: deterministic, no model, always passes ``check_plan``.

Used when the coach is off or refuses, or when the model's plan failed the checks
twice. Every session is easy, so the load stays at or under 90% of the cap and no
two hard days can follow each other. See docs/plans/weekly-plan.md.
"""

import math

from app.coach.plan_checks import MIN_SESSION_MIN, PlanLimits, Workout, number

REASON = "Built by rules: an easy week within your load cap."
EASY_LOAD_PER_MIN = 0.8
BUDGET_SHARE = 0.9
LONG_FACTOR = 1.5
_TRIATHLON_ORDER = ("swim", "ride", "run")


def _spread(allowed: list, k: int) -> list:
    """``k`` of the allowed dates, spread out: every second one first, then the rest."""
    order = allowed[0::2] + allowed[1::2]
    return sorted(order[:k])


def _sports(goal_sport: str, k: int) -> list[str]:
    if goal_sport in ("run", "ride", "swim"):
        return [goal_sport] * k
    if goal_sport == "triathlon":
        return [_TRIATHLON_ORDER[i % 3] for i in range(k)]
    return ["run"] * k


def _minutes(budget: int, k: int, max_session: int) -> tuple[int, int]:
    """(S, L): the minutes of a normal session and of the long one (the last day)."""
    if k == 1:
        short = min(budget, max_session)
        return short, short
    short = math.floor(budget / (k - 1 + LONG_FACTOR))
    long = math.floor(LONG_FACTOR * short)
    return min(short, max_session), min(long, max_session)


def build_fallback(limits: PlanLimits) -> tuple[str, list[Workout]]:
    """The summary and the 7 workouts of the rule-based plan for ``limits``."""
    budget = math.floor(BUDGET_SHARE * limits.cap / EASY_LOAD_PER_MIN)
    picked = _spread(sorted(limits.allowed_dates), limits.max_training_days)
    short = long = 0
    while picked:
        short, long = _minutes(budget, len(picked), limits.max_session_min)
        if short >= MIN_SESSION_MIN:
            break
        picked.pop()  # drop the latest picked date and try with one session fewer

    sessions: dict = {}
    for i, (day, sport) in enumerate(
        zip(picked, _sports(limits.goal_sport, len(picked)), strict=True)
    ):
        is_long = len(picked) >= 2 and i == len(picked) - 1
        minutes = long if is_long else short
        title = f"Long easy {sport}" if is_long else f"Easy {sport}"
        sessions[day] = Workout(
            date=day,
            sport=sport,
            intensity="easy",
            title=title,
            duration_min=minutes,
            details=f"{minutes} minutes at an easy, conversational effort.",
            reason=REASON,
        )

    workouts = [
        sessions.get(day)
        or Workout(
            date=day,
            sport=None,
            intensity="rest",
            title="Rest",
            duration_min=0,
            details="Rest, or a short walk and some stretching.",
            reason=REASON,
        )
        for day in limits.dates
    ]
    summary = (
        "Built by rules because the coach's plan was not available. Every session is easy "
        f"and the week stays under your load cap of {number(limits.cap)}."
    )
    return summary, workouts
