# Plan: changing a planned workout

Status: revision 1, Mon Dec 7, 2026. Author: a teammate. Owner: to agree in the team
(`weekly-plan.md` proposed Tanish; I built it so it wasn't held up, and the
merge request asks Tanish and the coach's owner to review it). Not Goldfish-tested.

Spec sections: API (`PATCH /planned-workouts/{id}`), Acceptance criteria ("Weekly plan":
"Done, Skip and Move persist after a reload. An edit that breaks a check shows a warning
and saves only after Confirm."), Screens (5, Weekly plan).

## Problem

The weekly plan is the coach's decision about the athlete's next week. Requirement T8.6
says a person must be able to see why and override it. The plan screen already shows
why (the checks and a "Why" line per workout) and has Done, Skip and Move buttons, but
the endpoint behind them, `PATCH /planned-workouts/{id}`, doesn't exist, so the buttons
only say "not available yet". Until it exists, the acceptance criterion is only partly
met.

## Technical plan

One endpoint, `PATCH /planned-workouts/{workout_id}`, for the signed-in athlete's own
workouts. It changes one workout and returns the whole plan (`PlanOut`, 200), which is
what the plan screen shows.

Body (`extra="forbid"`; at least one of the first four fields, else 422):

| Field | Meaning |
|---|---|
| `status` | `planned`, `done` or `skipped`. Records what happened. Not a change to the plan, so no checks run and it is never refused. Not allowed on a rest day (422). |
| `date` | Move the workout to another day of the same week. Every day of a plan has one row (rest days too), so the workout **swaps** with the one on that day. A day outside the week is 422; the same day changes nothing. |
| `duration_min` | 1–300 minutes, training days only (422 on a rest day). |
| `intensity` | `easy`, `moderate` or `hard`, training days only. Turning a day into rest is "skip"; turning rest into training is a move. |
| `confirm` | `false` by default. See below. |

`planned_load` of the workout is recomputed by code (`Workout.planned_load`: minutes ×
the intensity's factor), and the plan's `planned_load` is the new sum.

`moved_from` keeps the **original** planned day: on a move, a workout with no
`moved_from` gets its old date; one already moved keeps its first one; a workout that
lands back on its `moved_from` day gets `null`. The same rule applies to the workout it
swapped with.

**Checks.** For a move or an edit, code builds the 7 workouts before and after the
change and runs `check_plan` on both with the plan's limits. A **warning** is a check
that fails after the change and passed before it. With warnings and no `confirm`, the
answer is **409** `{"detail": "This change breaks a safety check.", "code":
"check_failed", "warnings": [{name, passed, detail}, ...]}`, and nothing is saved. With
`confirm: true` (the screen's "Save anyway"), the change is saved. `plans.checks` always
stores the checks after the change, so the screen shows what now fails. A check that was
already failing doesn't need a new confirm for every later edit.

**Limits.** `plan_limits` is rebuilt as `POST /plans` built it: same goal fields, loads
and recent sessions as of the plan's creation day (`plans.created_at`, UTC), and the cap
is the stored `plans.load_cap`, so the cap can't drift after new imports. The goal is the
plan's goal; if it was deleted, the athlete's main goal; with no goal at all, a move or an
edit is 409 `no_goal` (a status change still works). A goal edited after the plan was
made (other training days) is checked with its new values: that is what the athlete
wants now.

The limits code moves out of `create_plan` into `plans.limits_for(db, user_id, goal,
today, week_start)`, used by both, so the two can't diverge.

**Access.** The workout is looked up joined to its plan with `Plan.user_id == user.id`;
another athlete's workout, or a missing one, is 404 "Workout not found". No model call,
no rate limit (nothing costs money), no flag (the athlete overriding a plan isn't an AI
failure).

## Alternatives

- **A move that leaves two workouts on one day.** Rejected: the checks, the screen and
  the coach's facts all assume one row per day; a swap keeps that true.
- **Re-checking a status change.** Rejected: done or skipped records what happened; a
  skipped run doesn't make next week's plan unsafe, and a warning there would only teach
  the athlete to click "Save anyway".
- **Warn on every failing check, not only newly broken ones.** Rejected: after one
  confirmed override, every later change would ask again.
- **Recompute the limits with today's data.** Rejected: the cap would change under a plan
  the athlete already accepted. The stored `load_cap` is what the screen shows.
- **A guardrail flag on a confirmed override.** Rejected: the review queue is for the AI's
  mistakes; this is the athlete's choice, and the failing check stays visible on the plan.

## Critique (what could go wrong)

- **The goal's training days changed since the plan was made.** A harmless move can then
  "newly" break `available_days` only if the moved workout lands on a day no longer
  available, which is correct. But an unchanged plan may already fail; those failures are
  shown and never need a confirm, as above.
- **Two tabs.** Two moves at once could both swap from the same old state. Each request
  runs in one transaction and reads the rows fresh, and a swap always leaves 7 rows on 7
  days, so the worst case is an unexpected order, not a broken plan.
- **Old plans.** Editing a plan of a past week is allowed (it is the athlete's own
  history). A replaced plan of the same week can still be edited by id but isn't shown;
  harmless.
- **Edits the screen doesn't offer.** `duration_min` and `intensity` are in the API (the
  spec row lists them) but not on the screen yet.

## Files

- `src/backend/app/routers/plans.py`: `limits_for` extracted from `create_plan`.
- `src/backend/app/routers/planned_workouts.py`: the endpoint (new module, so it doesn't
  touch lines the chat branch changes).
- `src/backend/app/main.py`: include the router.
- `src/backend/tests/test_planned_workouts.py`.
- `docs/spec.md`, `README.md`: the endpoint is built.

## Tests

With the mock coach's plan (four easy 30-minute runs, three rest days):

| Case | Expect |
|---|---|
| Done, then a reload | 200; `GET /plans/current` shows `done`; no check run |
| Skip, then Undo (`planned`) | 200 each |
| Status on a rest day | 422 |
| Move a run onto a rest day | 200; the two swap; both `moved_from` set; checks all pass |
| Move it back | `moved_from` both `null` |
| Move twice | `moved_from` keeps the first day |
| Move outside the week | 422 |
| Two adjacent hard days, no confirm | 409 `check_failed`, warning `hard_back_to_back`, nothing saved |
| The same with `confirm` | 200; `plans.checks` has the failed check; `planned_load` recomputed |
| A later harmless change after a confirmed failure | 200 without confirm |
| A duration over the longest allowed session | 409 `max_session` |
| A move onto a day the goal doesn't allow | 409 `available_days` |
| `duration_min` or `intensity` on a rest day | 422 |
| Empty body, unknown field, `duration_min` 0 | 422 |
| Another athlete's workout | 404 |
| Signed out | 401 |
| No goal left (deleted) and a move | 409 `no_goal`; a status change still 200 |
| `limits_for` | `POST /plans` still passes its tests (the refactor changes nothing) |

## Open questions

None for the build. Team: who owns this from here.
