"""Exercise catalog: what one generic pipeline needs to know about each exercise.

The pipeline measures the same joint angles for every exercise
(`features.body_angles`). An entry says which angle moves most (`primary_joint`),
which camera view shows it (`view`), and whether that angle is at its smallest
or largest at the turnaround of a repetition (`turnaround`). In annotations the
turnaround is the `bottom` event, whatever direction the weight moves.

Every entry is an engineering starting point chosen from how the movement
looks, not a measured result: `status` stays "unvalidated" until the exercise
is checked on real footage, and `note` records known doubts about seeing it
with one phone camera.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from .contracts import ContractError

Joint = Literal["elbow", "shoulder", "hip", "knee", "ankle"]


@dataclass(frozen=True)
class Exercise:
    id: str
    name: str
    group: Literal["chest", "back", "shoulders", "arms", "legs", "core"]
    primary_joint: Joint
    view: Literal["side", "front"]
    turnaround: Literal["min", "max"]
    note: str = ""
    status: Literal["unvalidated"] = "unvalidated"


def _e(id: str, name: str, group: str, joint: str, view: str, turnaround: str, note: str = "") -> Exercise:
    return Exercise(id, name, group, joint, view, turnaround, note)  # type: ignore[arg-type]


_MACHINE = "Machine parts may hide the joints."
_ALL = (
    # Chest: the elbow bends as the weight comes down.
    _e("bench-press", "Bench press", "chest", "elbow", "side", "min", "The bar and bench can hide the far arm."),
    _e("incline-bench-press", "Incline bench press", "chest", "elbow", "side", "min"),
    _e("dumbbell-bench-press", "Dumbbell bench press", "chest", "elbow", "side", "min"),
    _e("machine-chest-press", "Machine chest press", "chest", "elbow", "side", "min", _MACHINE),
    _e("push-up", "Push-up", "chest", "elbow", "side", "min"),
    _e("chest-fly", "Chest fly", "chest", "shoulder", "front", "min",
       "The arms move toward the camera, so a 2D angle may show little change."),
    # Back: pulling bends the elbow; the deadlift is a hip movement.
    _e("pull-up", "Pull-up or chin-up", "back", "elbow", "front", "min"),
    _e("lat-pulldown", "Lat pulldown", "back", "elbow", "front", "min", _MACHINE),
    _e("barbell-row", "Barbell row", "back", "elbow", "side", "min"),
    _e("seated-cable-row", "Seated cable row", "back", "elbow", "side", "min"),
    _e("dumbbell-row", "Dumbbell row", "back", "elbow", "side", "min"),
    _e("deadlift", "Deadlift", "back", "hip", "side", "max"),
    # Shoulders.
    _e("overhead-press", "Overhead press", "shoulders", "elbow", "side", "max"),
    _e("dumbbell-shoulder-press", "Dumbbell shoulder press", "shoulders", "elbow", "front", "max"),
    _e("lateral-raise", "Lateral raise", "shoulders", "shoulder", "front", "max"),
    _e("face-pull", "Face pull", "shoulders", "elbow", "side", "min"),
    # Arms.
    _e("biceps-curl", "Biceps curl", "arms", "elbow", "side", "min"),
    _e("hammer-curl", "Hammer curl", "arms", "elbow", "side", "min"),
    _e("triceps-pushdown", "Triceps pushdown", "arms", "elbow", "side", "max"),
    _e("overhead-triceps-extension", "Overhead triceps extension", "arms", "elbow", "side", "max"),
    _e("dip", "Dip", "arms", "elbow", "side", "min"),
    # Legs.
    _e("back-squat", "Back squat", "legs", "knee", "side", "min"),
    _e("leg-press", "Leg press", "legs", "knee", "side", "min", _MACHINE),
    _e("lunge", "Lunge", "legs", "knee", "side", "min", "Legs alternate, so the tracked side may not be the working one."),
    _e("romanian-deadlift", "Romanian deadlift", "legs", "hip", "side", "min"),
    _e("leg-extension", "Leg extension", "legs", "knee", "side", "max", _MACHINE),
    _e("leg-curl", "Leg curl", "legs", "knee", "side", "min", _MACHINE),
    _e("hip-thrust", "Hip thrust", "legs", "hip", "side", "max"),
    _e("calf-raise", "Calf raise", "legs", "ankle", "side", "max", "The movement is small and may be near the noise level."),
    # Core.
    _e("sit-up", "Sit-up or crunch", "core", "hip", "side", "min"),
    _e("hanging-leg-raise", "Hanging leg raise", "core", "hip", "side", "min"),
)
EXERCISES: dict[str, Exercise] = {e.id: e for e in _ALL}


def exercise(exercise_id: str) -> Exercise:
    try:
        return EXERCISES[exercise_id]
    except KeyError:
        raise ContractError("exercise", f"unknown exercise {exercise_id!r}; known: {sorted(EXERCISES)}") from None


def primary_channel(entry: Exercise) -> str:
    """The body-angles-2d channel holding this exercise's main angle."""
    return f"{entry.primary_joint}_angle_deg"
