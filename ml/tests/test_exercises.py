"""The exercise catalog drives one generic pipeline; these checks keep it usable."""
import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.exercises import EXERCISES, exercise, primary_channel
from gymbro_ml.features.body_angles import BODY_ANGLES_2D_V1


def test_catalog_covers_the_agreed_scope_with_unique_ids():
    assert 25 <= len(EXERCISES) <= 35
    assert len({e.id for e in EXERCISES.values()}) == len(EXERCISES)
    for required in ("bench-press", "back-squat", "deadlift", "pull-up", "lat-pulldown", "overhead-press",
                     "biceps-curl", "triceps-pushdown", "lateral-raise", "leg-press", "lunge", "hip-thrust"):
        assert required in EXERCISES
    assert {e.group for e in EXERCISES.values()} == {"chest", "back", "shoulders", "arms", "legs", "core"}


def test_every_entry_points_at_a_real_feature_channel_and_valid_choices():
    for e in EXERCISES.values():
        assert primary_channel(e) in BODY_ANGLES_2D_V1.channel_names, e.id
        assert e.view in ("side", "front"), e.id
        assert e.turnaround in ("min", "max"), e.id
        assert e.status == "unvalidated", e.id  # nothing is validated on real footage yet


def test_turnaround_direction_matches_the_movement():
    # Hand-checked examples: the main joint angle is smallest at the bottom of a
    # squat or bench press, and largest at the lockout of a pushdown or deadlift.
    assert (exercise("back-squat").primary_joint, exercise("back-squat").turnaround) == ("knee", "min")
    assert (exercise("bench-press").primary_joint, exercise("bench-press").turnaround) == ("elbow", "min")
    assert (exercise("triceps-pushdown").primary_joint, exercise("triceps-pushdown").turnaround) == ("elbow", "max")
    assert (exercise("deadlift").primary_joint, exercise("deadlift").turnaround) == ("hip", "max")
    assert (exercise("lateral-raise").primary_joint, exercise("lateral-raise").turnaround) == ("shoulder", "max")
    assert (exercise("calf-raise").primary_joint, exercise("calf-raise").turnaround) == ("ankle", "max")


def test_unknown_exercise_is_an_actionable_error():
    with pytest.raises(ContractError, match="unknown exercise 'bench'"):
        exercise("bench")
