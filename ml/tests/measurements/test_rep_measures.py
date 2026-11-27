"""Offline per-rep measurements on synthetic angle sequences with known answers."""
import json
import math
import random

import pytest

from gymbro_ml.contracts import ContractError, FeatureSequence, Repetition
from gymbro_ml.exercises import EXERCISES
from gymbro_ml.features.feature_sets import BODY_ANGLES_2D_V1
from gymbro_ml.measurements.rep_measures import (
    _set_block, availability_summary, label_turnaround_timing, measure_recording, measure_rep, run_rep_measures,
)

SQUAT = EXERCISES["back-squat"]  # knee, turnaround at the minimum
PRESS = EXERCISES["overhead-press"]  # elbow, turnaround at the maximum
CHANNELS = BODY_ANGLES_2D_V1.channel_names


def sequence(times, knee=None, elbow=None):
    """A body-angles-2d sequence; None values are unobserved samples."""
    rows, masks = [], []
    for i, _ in enumerate(times):
        row = [None] * len(CHANNELS)
        if knee is not None:
            row[CHANNELS.index("knee_angle_deg")] = knee[i]
        if elbow is not None:
            row[CHANNELS.index("elbow_angle_deg")] = elbow[i]
        rows.append(tuple(row))
        masks.append(tuple(v is not None for v in row))
    return FeatureSequence("syn", "body-angles-2d", 1, "left", "explicit", CHANNELS, tuple(times),
                           tuple(None if i == 0 else times[i] - times[i - 1] for i in range(len(times))),
                           tuple(rows), tuple(masks))


def squat_wave(times, start, end, top=170.0, bottom=90.0, low_at=None):
    """Knee angle: top outside the rep, a cosine dip inside, lowest at `low_at`."""
    low_at = (start + end) / 2 if low_at is None else low_at
    out = []
    for t in times:
        if t <= start or t >= end:
            out.append(top)
        elif t <= low_at:
            out.append(top - (top - bottom) * (1 - math.cos(math.pi * (t - start) / (low_at - start))) / 2)
        else:
            out.append(bottom + (top - bottom) * (1 - math.cos(math.pi * (t - low_at) / (end - low_at))) / 2)
    return out


def grid(duration, fps):
    n = int(round(duration * fps))
    return [round(i / fps, 6) for i in range(n + 1)]


def d(rep, key):
    return rep["derived"][key]


def test_a_clean_rep_gives_phases_tempo_and_range_in_separate_groups():
    times = grid(4.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=1.8))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=3.0, bottom=1.85))
    assert rep["given"] == {"start": 1.0, "end": 3.0, "turnaround": 1.85}
    assert rep["observed"] == {"frames": 61, "observedFrames": 61, "share": 1.0}
    assert d(rep, "turnaround")["value"] == pytest.approx(1.8, abs=1 / 30)
    assert d(rep, "repSeconds")["value"] == pytest.approx(2.0)
    assert d(rep, "toTurnaroundSeconds")["value"] == pytest.approx(0.8, abs=1 / 30)
    assert d(rep, "returnSeconds")["value"] == pytest.approx(1.2, abs=1 / 30)
    assert d(rep, "angleAtStartDeg")["value"] == pytest.approx(170.0)
    assert d(rep, "angleAtStartDeg")["outsideRep"] is False
    assert d(rep, "angleAtTurnaroundDeg")["value"] == pytest.approx(90.0, abs=0.5)
    # signed: positive means the knee bent toward the catalog's minimum turnaround
    assert d(rep, "toTurnaroundExcursionDeg")["value"] == pytest.approx(80.0, abs=0.5)
    assert d(rep, "returnExcursionDeg")["value"] == pytest.approx(80.0, abs=0.5)
    assert all(v["unavailable"] is None for v in rep["derived"].values())


def test_maximum_turnaround_exercises_use_the_largest_angle_and_sign_excursions_that_way():
    times = grid(3.0, 30)
    elbow = [270.0 - v for v in squat_wave(times, 0.5, 2.5, top=180.0, bottom=90.0, low_at=1.5)]  # 90 -> 180 -> 90
    rep = measure_rep(sequence(times, elbow=elbow), PRESS, Repetition(start=0.5, end=2.5))
    assert d(rep, "turnaround")["value"] == pytest.approx(1.5, abs=1 / 30)
    assert d(rep, "angleAtTurnaroundDeg")["value"] == pytest.approx(180.0, abs=0.5)
    assert d(rep, "toTurnaroundExcursionDeg")["value"] == pytest.approx(90.0, abs=0.5)


def test_variable_frame_rate_uses_the_timestamps():
    times = sorted(set(grid(4.0, 30)[::3] + grid(4.0, 30)[1:40]))  # dense early, sparse later
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=2.2))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=3.0))
    assert d(rep, "turnaround")["value"] == pytest.approx(2.2, abs=0.1)
    assert d(rep, "toTurnaroundSeconds")["value"] == pytest.approx(d(rep, "turnaround")["value"] - 1.0)


def test_a_gap_beside_the_turnaround_abstains_instead_of_guessing():
    times = grid(4.0, 30)
    knee = squat_wave(times, 1.0, 3.0, low_at=2.0)
    knee = [None if 1.7 < t < 2.1 else v for t, v in zip(times, knee)]  # 0.4 s hole over the bottom
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert d(rep, "turnaround") == {"value": None, "unavailable": "gap-beside-turnaround"}
    assert d(rep, "toTurnaroundSeconds")["unavailable"] == "gap-beside-turnaround"
    assert d(rep, "repSeconds")["value"] == pytest.approx(2.0)  # boundaries are given, so duration stays


def test_low_observation_abstains_on_every_angle_measurement():
    times = grid(4.0, 30)
    knee = [v if i % 3 == 0 else None for i, v in enumerate(squat_wave(times, 1.0, 3.0))]
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert rep["observed"]["share"] == pytest.approx(1 / 3, abs=0.02)
    for key in ("turnaround", "angleAtStartDeg", "angleAtTurnaroundDeg", "toTurnaroundExcursionDeg", "observedRangeDeg"):
        assert d(rep, key)["unavailable"] == "joint-observed-below-min-share", key


def test_a_rep_that_never_reverses_reports_the_turnaround_at_the_edge():
    times = grid(3.0, 30)
    knee = [170.0 - 30.0 * t for t in times]  # still bending when the rep "ends"
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=0.5, end=2.5))
    assert d(rep, "turnaround")["unavailable"] == "turnaround-at-rep-edge"


def test_noisy_never_reversing_reps_have_no_clear_turnaround():
    rng = random.Random(7)
    times = grid(3.0, 30)
    for _ in range(200):
        knee = [170.0 - 30.0 * t + rng.uniform(-1.5, 1.5) for t in times]
        rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=0.5, end=2.5))
        assert d(rep, "turnaround")["value"] is None
        assert d(rep, "returnSeconds")["value"] is None


def test_a_rep_cut_just_after_the_bottom_has_no_clear_turnaround():
    times = grid(4.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=2.0))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=2.0 + 1 / 30))
    # the near-bottom hold reaches the cut, so no reversal is seen inside the rep
    assert d(rep, "turnaround")["unavailable"] in ("no-clear-turnaround", "turnaround-at-rep-edge")
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=2.0 + 5 / 30))  # a little return, under the prominence
    assert d(rep, "turnaround")["unavailable"] == "no-clear-turnaround"
    assert d(rep, "returnExcursionDeg")["value"] is None


def test_genuine_noisy_reps_are_still_measured():
    rng = random.Random(3)
    times = grid(4.0, 30)
    for _ in range(50):
        knee = [v + rng.uniform(-1.5, 1.5) for v in squat_wave(times, 1.0, 3.0, low_at=2.0)]
        rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
        assert d(rep, "turnaround")["value"] == pytest.approx(2.0, abs=0.25)


def test_a_pause_at_the_bottom_is_a_hold_with_the_turnaround_at_its_middle():
    times = grid(5.0, 30)
    knee = [170.0 if t <= 1.0 or t >= 4.0 else 90.0 if 2.0 <= t <= 3.0
            else 170.0 - 80.0 * (t - 1.0) if t < 2.0 else 90.0 + 80.0 * (t - 3.0) for t in times]
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=4.0))
    assert d(rep, "turnaround")["value"] == pytest.approx(2.5, abs=1 / 30)
    assert d(rep, "turnaroundHoldSeconds")["value"] == pytest.approx(1.0, abs=2 / 30)


def test_missing_start_angle_only_blocks_what_needs_it():
    times = grid(4.0, 30)
    knee = squat_wave(times, 1.0, 3.0)
    knee = [None if 0.8 < t < 1.25 else v for t, v in zip(times, knee)]
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert d(rep, "angleAtStartDeg")["unavailable"] == "joint-not-observed-near-start"
    assert d(rep, "toTurnaroundExcursionDeg")["unavailable"] == "joint-not-observed-near-start"
    assert d(rep, "returnExcursionDeg")["value"] == pytest.approx(80.0, abs=0.5)


def test_a_boundary_angle_taken_from_outside_the_rep_is_marked():
    times = grid(4.0, 30)
    knee = squat_wave(times, 1.0, 3.0)
    knee = [None if 0.99 < t < 1.06 else v for t, v in zip(times, knee)]  # nearest start sample is before it
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert d(rep, "angleAtStartDeg")["outsideRep"] is True
    assert d(rep, "angleAtStartDeg")["sampleTime"] < 1.0


def test_invalid_boundaries_are_refused():
    times = grid(2.0, 30)
    fs = sequence(times, knee=[170.0] * len(times))
    with pytest.raises(ContractError, match="end"):
        measure_rep(fs, SQUAT, Repetition(start=1.5, end=1.0))
    with pytest.raises(ContractError, match="outside"):
        measure_rep(fs, SQUAT, Repetition(start=1.0, end=5.0))


def test_a_label_ending_one_frame_after_the_last_sample_is_measured():
    times = grid(4.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 4.0, low_at=2.5))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=4.033))
    assert d(rep, "repSeconds")["value"] == pytest.approx(3.033)
    assert d(rep, "angleAtEndDeg")["value"] == pytest.approx(170.0)


def test_set_percentiles_use_one_method_and_need_four_values():
    block = _set_block([float(v) for v in range(1, 9)], 0)
    assert (block["p25"], block["median"], block["p75"]) == (pytest.approx(2.75), 4.5, pytest.approx(6.25))
    small = _set_block([1.0, 2.0, 3.0], 1)
    assert small["p25"] is None and small["p75"] is None and small["median"] == 2.0


def test_set_summary_reports_medians_and_counts():
    times = grid(9.0, 30)
    knee = [170.0] * len(times)
    for start, end, low in ((1.0, 3.0, 1.8), (3.0, 5.0, 3.9), (5.0, 7.0, 6.0)):
        wave = squat_wave(times, start, end, low_at=low)
        knee = [w if start < t < end else k for t, k, w in zip(times, knee, wave)]
    knee = [None if 6.0 <= t <= 6.5 else v for t, v in zip(times, knee)]  # third rep loses its bottom
    reps = [Repetition(start=1.0, end=3.0), Repetition(start=3.0, end=5.0), Repetition(start=5.0, end=7.0)]
    result = measure_recording(sequence(times, knee=knee), SQUAT, reps)
    toward = result["set"]["toTurnaroundSeconds"]
    assert toward["available"] == 2 and toward["unavailable"] == 1
    assert toward["median"] == pytest.approx((0.8 + 0.9) / 2, abs=1 / 30)
    assert result["channel"] == "knee_angle_deg" and result["smoothing"] == "none"
    assert "projected 2D" in result["angleNote"]


def test_availability_and_label_turnaround_timing():
    times = grid(5.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=2.0))
    labelled = [Repetition(start=1.0, end=3.0, bottom=2.1), Repetition(start=3.0, end=4.5, bottom=None)]
    result = measure_recording(fs, SQUAT, labelled)
    overall = label_turnaround_timing([("back-squat", labelled, result)])["overall"]
    assert overall["pairs"] == 1 and overall["skippedUnobservableLabel"] == 1
    assert overall["medianSignedSeconds"] == pytest.approx(-0.1, abs=1 / 30)
    avail = availability_summary([("back-squat", result)])
    assert avail["back-squat"]["reps"] == 2
    assert avail["back-squat"]["measures"]["repSeconds"]["share"] == 1.0
    assert avail["back-squat"]["measures"]["turnaround"]["reasons"] == {"turnaround-at-rep-edge": 1}


@pytest.fixture()
def pilot_files(tmp_path):
    from gymbro_ml.contracts import load_json
    from gymbro_ml.data.synthetic import generate_dataset
    from tests.experiments.test_pilot import export_folder

    root = generate_dataset(tmp_path / "syn" / "dataset", seed=0)
    dataset = (load_json(root)["recordings"], root.parent)
    return dataset, export_folder(dataset, tmp_path / "pilot", annotators=("a",))


def test_cli_label_boundaries(pilot_files, tmp_path):
    from gymbro_ml.__main__ import main
    from gymbro_ml.contracts import load_json

    out = tmp_path / "out"
    assert main(["rep-measures", "--in", str(pilot_files[1]), "--out", str(out)]) == 0
    report = load_json(out / "rep-measures.json")
    assert report["input"]["boundaries"] == "labels" and report["recordings"] and report["labelTurnaround"]
    assert set(report["recordings"][0]["reps"][0]) == {"given", "observed", "derived"}


def test_rule_boundaries_are_the_rule_detectors_reps(pilot_files, tmp_path):
    from gymbro_ml.evaluation.baselines import load_baseline_config
    from gymbro_ml.evaluation.relative import relative_state_machine
    from gymbro_ml.experiments.exercise_eval import EXTRACTORS
    from gymbro_ml.experiments.pilot import DEFAULT_RULE_CONFIG
    from gymbro_ml.features.pose_trace import load_pose_trace

    folder = pilot_files[1]
    report = run_rep_measures(folder, tmp_path / "out", boundaries="rule")
    assert report["labelTurnaround"] is None
    first = report["recordings"][0]
    trace = load_pose_trace(next(folder.rglob(f"{first['recordingId']}.pose-trace.json")))
    expected = relative_state_machine(EXTRACTORS["body-angles-2d"](trace), EXERCISES[first["exercise"]],
                                      load_baseline_config(DEFAULT_RULE_CONFIG)).repetitions
    assert [(r["given"]["start"], r["given"]["end"]) for r in first["reps"]] == [(r.start, r.end) for r in expected]
    assert expected


def test_a_recording_with_an_unmeasurable_rep_is_left_out_not_fatal(pilot_files, tmp_path):
    folder = pilot_files[1]
    labels = sorted(folder.rglob("*.annotation.json"))
    bad = json.loads(labels[0].read_text(encoding="utf-8"))
    over = bad["coverage"]["end"] + 0.3  # past the last frame by more than the 0.1 s slack, within pilot's 0.5 s
    bad["repetitions"][-1]["end"] = over
    bad["coverage"]["end"] = over
    labels[0].write_text(json.dumps(bad), encoding="utf-8")
    report = run_rep_measures(folder, tmp_path / "out")
    left_out = [e for e in report["excluded"] if e["recordingId"] == bad["recordingId"]]
    assert left_out and "outside the trace" in left_out[0]["reason"]
    assert report["recordings"]


def test_private_input_or_output_inside_a_repository_is_refused(pilot_files, tmp_path):
    from tests.experiments.test_pilot import export_folder, fake_repo, make_private

    dataset, outside = pilot_files
    repo = fake_repo(tmp_path / "repo")
    inside = export_folder(dataset, repo / "pilot", annotators=("a",))
    make_private(inside)
    with pytest.raises(ContractError, match="non-synthetic input file"):
        run_rep_measures(inside, tmp_path / "elsewhere", repo_root=repo)
    make_private(outside)
    with pytest.raises(ContractError, match="outputs from non-synthetic data"):
        run_rep_measures(outside, repo / "results", repo_root=repo)
