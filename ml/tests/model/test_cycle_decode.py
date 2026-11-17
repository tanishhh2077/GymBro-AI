"""Cycle-phase targets and decoding (no PyTorch needed).

The phase of a frame is how far through its repetition it is, as an angle:
0 at the start, 2*pi at the end. Targets are (sin, cos) of that angle; the
decoder counts one repetition per full turn.
"""
import math

import pytest

from gymbro_ml.contracts import Annotation, ContractError, Interval, Provenance, Repetition
from gymbro_ml.model.cycle_decode import cycle_targets, decode_cycles

PARAMS = {"inside_threshold": 0.5, "min_phase_advance": 0.7, "max_gap_seconds": 0.25,
          "min_rep_seconds": 0.3, "max_rep_seconds": 20.0}


def annotation(reps, coverage=(0.0, 10.0), unknown=()):
    return Annotation(recording_id="r", annotator_id="a", rubric_version="x", provenance=Provenance("synthetic", "t"),
                      blind=False, model_assisted=False, coverage=Interval(*coverage),
                      repetitions=tuple(Repetition(start=s, end=e, bottom=None) for s, e in reps),
                      unknown=tuple(Interval(*u) for u in unknown))


def test_targets_are_progress_through_each_cycle():
    ann = annotation([(1.0, 3.0)], coverage=(0.5, 9.0), unknown=[(5.0, 6.0)])
    sin, cos, inside, known = cycle_targets(ann, [0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 5.5])
    assert known == [False, True, True, True, True, True, True, False]  # outside coverage / unknown interval
    assert inside == [0, 0, 1, 1, 1, 1, 0, 0]                            # the end frame belongs to no cycle
    # Progress 0, 1/4, 1/2, 3/4 of the 2 s cycle -> angles 0, 90, 180, 270 degrees.
    assert [round(v, 6) for v in sin[2:6]] == [0.0, 1.0, 0.0, -1.0]
    assert [round(v, 6) for v in cos[2:6]] == [1.0, 0.0, -1.0, 0.0]


def ideal(times, reps):
    """Perfect model outputs for the given cycles."""
    ann = annotation(reps, coverage=(0.0, times[-1] + 1))
    sin, cos, inside, _ = cycle_targets(ann, times)
    return sin, cos, [float(i) for i in inside]


def test_decodes_one_repetition_per_full_turn_with_boundaries_at_the_wraps():
    times = [round(i * 0.1, 6) for i in range(61)]
    sin, cos, inside = ideal(times, [(1.0, 3.0), (3.0, 5.0)])
    out = decode_cycles("r", times, sin, cos, inside, [True] * len(times), PARAMS)
    assert out.status == "ok"
    assert [(r.start, r.end, r.bottom) for r in out.repetitions] == [(1.0, 3.0, None), (3.0, 5.0, None)]
    assert out.method == "tcn-cycle-phase"


def test_a_partial_turn_is_not_a_repetition():
    times = [round(i * 0.1, 6) for i in range(41)]
    sin, cos, inside = ideal(times, [(1.0, 3.0)])
    # Keep only the first 40% of the cycle as "inside": the phase advances 0.4 turns.
    inside = [v if t < 1.8 else 0.0 for v, t in zip(inside, times)]
    out = decode_cycles("r", times, sin, cos, inside, [True] * len(times), PARAMS)
    assert out.repetitions == ()


def test_invalid_frames_break_a_cycle_and_are_reported_unavailable():
    times = [round(i * 0.1, 6) for i in range(61)]
    sin, cos, inside = ideal(times, [(1.0, 3.0), (3.0, 5.0)])
    valid = [not (1.5 <= t < 2.3) for t in times]  # input unobserved in the middle of the first cycle
    out = decode_cycles("r", times, sin, cos, inside, valid, PARAMS)
    assert [(r.start, r.end) for r in out.repetitions] == [(3.0, 5.0)]
    assert any(u.start <= 1.5 and u.end >= 2.2 for u in out.unavailable)


def test_phase_noise_that_steps_backwards_does_not_add_repetitions():
    times = [round(i * 0.1, 6) for i in range(41)]
    sin, cos, inside = ideal(times, [(1.0, 3.0)])
    # Swap two neighbouring frames' phases mid-cycle: a small backward step.
    sin[15], sin[16] = sin[16], sin[15]
    cos[15], cos[16] = cos[16], cos[15]
    out = decode_cycles("r", times, sin, cos, inside, [True] * len(times), PARAMS)
    assert len(out.repetitions) == 1


def test_all_invalid_is_unavailable_and_bad_input_is_rejected():
    times = [0.0, 0.1, 0.2]
    out = decode_cycles("r", times, [0.0] * 3, [1.0] * 3, [1.0] * 3, [False] * 3, PARAMS)
    assert out.status == "unavailable"
    with pytest.raises(ContractError):
        decode_cycles("r", times, [0.0] * 2, [1.0] * 3, [1.0] * 3, [True] * 3, PARAMS)
    with pytest.raises(ContractError):
        decode_cycles("r", [0.0, 0.0, 0.1], [0.0] * 3, [1.0] * 3, [1.0] * 3, [True] * 3, PARAMS)
    with pytest.raises(ContractError):
        decode_cycles("r", times, [0.0] * 3, [1.0] * 3, [1.0] * 3, [True] * 3, {**PARAMS, "min_phase_advance": 1.5})
    assert math.isclose(PARAMS["min_phase_advance"], 0.7)


# Decoder version 2: optional tolerances for ordinary pose and network noise.
V2 = {**PARAMS, "max_unobserved_seconds": 0.25, "max_hole_seconds": 0.25, "min_phase_length": 0.3}


def test_version_one_parameters_keep_version_one_behaviour():
    times = [round(i * 0.1, 6) for i in range(41)]
    sin, cos, inside = ideal(times, [(1.0, 3.0)])
    assert decode_cycles("r", times, sin, cos, inside, [True] * len(times), PARAMS).method_version == "1"
    assert decode_cycles("r", times, sin, cos, inside, [True] * len(times), V2).method_version == "2"


def test_v2_bridges_a_short_unobserved_run_but_still_reports_it():
    # The pose detector often misses a single frame. Version 1 discards the whole
    # repetition around it; version 2 carries the cycle across a short miss.
    times = [round(i * 0.1, 6) for i in range(61)]
    sin, cos, inside = ideal(times, [(1.0, 3.0), (3.0, 5.0)])
    valid = [t != 1.8 for t in times]
    v1 = decode_cycles("r", times, sin, cos, inside, valid, PARAMS)
    assert [(r.start, r.end) for r in v1.repetitions] == [(3.0, 5.0)]
    v2 = decode_cycles("r", times, sin, cos, inside, valid, V2)
    assert [(r.start, r.end) for r in v2.repetitions] == [(1.0, 3.0), (3.0, 5.0)]
    assert any(u.start <= 1.8 < u.end for u in v2.unavailable)  # the miss is still declared


def test_v2_does_not_bridge_a_long_unobserved_run():
    times = [round(i * 0.1, 6) for i in range(61)]
    sin, cos, inside = ideal(times, [(1.0, 3.0), (3.0, 5.0)])
    valid = [not (1.5 <= t < 2.3) for t in times]
    out = decode_cycles("r", times, sin, cos, inside, valid, V2)
    assert [(r.start, r.end) for r in out.repetitions] == [(3.0, 5.0)]


def test_v2_fills_a_short_dip_of_the_inside_flag():
    times = [round(i * 0.1, 6) for i in range(41)]
    sin, cos, inside = ideal(times, [(1.0, 3.0)])
    inside[20] = 0.4  # one doubtful frame in the middle of the repetition
    valid = [True] * len(times)
    assert decode_cycles("r", times, sin, cos, inside, valid, PARAMS).repetitions == ()
    out = decode_cycles("r", times, sin, cos, inside, valid, V2)
    assert [(r.start, r.end) for r in out.repetitions] == [(1.0, 3.0)]


def test_v2_ignores_an_undecided_phase_instead_of_counting_its_noise():
    import random

    rng = random.Random(0)
    times = [round(i / 30, 6) for i in range(300)]
    sin = [rng.gauss(0, 0.05) for _ in times]
    cos = [rng.gauss(0, 0.05) for _ in times]
    inside, valid = [0.9] * len(times), [True] * len(times)
    assert len(decode_cycles("r", times, sin, cos, inside, valid, PARAMS).repetitions) > 0  # version 1 counts noise
    assert decode_cycles("r", times, sin, cos, inside, valid, V2).repetitions == ()


def test_v2_parameters_are_validated():
    times = [0.0, 0.1, 0.2]
    for bad in ({"max_unobserved_seconds": -1}, {"max_hole_seconds": float("nan")}, {"min_phase_length": 1.0}):
        with pytest.raises(ContractError):
            decode_cycles("r", times, [0.0] * 3, [1.0] * 3, [1.0] * 3, [True] * 3, {**PARAMS, **bad})
