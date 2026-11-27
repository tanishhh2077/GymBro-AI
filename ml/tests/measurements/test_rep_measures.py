"""Offline per-rep measurements on synthetic angle sequences with known answers."""
import math

import pytest

from gymbro_ml.contracts import ContractError, FeatureSequence, Repetition
from gymbro_ml.exercises import EXERCISES
from gymbro_ml.features.feature_sets import BODY_ANGLES_2D_V1
from gymbro_ml.measurements.rep_measures import (
    availability_summary, label_turnaround_timing, measure_recording, measure_rep,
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


def test_a_clean_rep_gives_phases_tempo_and_range():
    times = grid(4.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=1.8))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=3.0))
    assert rep["turnaround"]["value"] == pytest.approx(1.8, abs=1 / 30)
    assert rep["repSeconds"]["value"] == pytest.approx(2.0)
    assert rep["toTurnaroundSeconds"]["value"] == pytest.approx(0.8, abs=1 / 30)
    assert rep["returnSeconds"]["value"] == pytest.approx(1.2, abs=1 / 30)
    assert rep["angleAtStartDeg"]["value"] == pytest.approx(170.0)
    assert rep["angleAtTurnaroundDeg"]["value"] == pytest.approx(90.0, abs=0.5)
    assert rep["angleAtEndDeg"]["value"] == pytest.approx(170.0)
    assert rep["toTurnaroundExcursionDeg"]["value"] == pytest.approx(80.0, abs=0.5)
    assert rep["returnExcursionDeg"]["value"] == pytest.approx(80.0, abs=0.5)
    assert rep["observedShare"] == pytest.approx(1.0)
    assert all(rep[k]["unavailable"] is None for k in rep if isinstance(rep[k], dict) and "unavailable" in rep[k])


def test_maximum_turnaround_exercises_use_the_largest_angle():
    times = grid(3.0, 30)
    elbow = [180.0 - v + 90.0 for v in squat_wave(times, 0.5, 2.5, top=180.0, bottom=90.0, low_at=1.5)]
    # elbow runs 90 -> 180 -> 90: smallest at rest, largest at lockout overhead
    rep = measure_rep(sequence(times, elbow=elbow), PRESS, Repetition(start=0.5, end=2.5))
    assert rep["turnaround"]["value"] == pytest.approx(1.5, abs=1 / 30)
    assert rep["angleAtTurnaroundDeg"]["value"] == pytest.approx(180.0, abs=0.5)


def test_variable_frame_rate_uses_the_timestamps():
    times = sorted(set(grid(4.0, 30)[::3] + grid(4.0, 30)[1:40]))  # dense early, sparse later
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=2.2))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=3.0))
    assert rep["turnaround"]["value"] == pytest.approx(2.2, abs=0.1)
    assert rep["toTurnaroundSeconds"]["value"] == pytest.approx(rep["turnaround"]["value"] - 1.0)


def test_a_gap_beside_the_turnaround_abstains_instead_of_guessing():
    times = grid(4.0, 30)
    knee = squat_wave(times, 1.0, 3.0, low_at=2.0)
    knee = [None if 1.7 < t < 2.1 else v for t, v in zip(times, knee)]  # 0.4 s hole over the bottom
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert rep["turnaround"] == {"value": None, "unavailable": "gap-beside-turnaround"}
    assert rep["toTurnaroundSeconds"]["unavailable"] == "gap-beside-turnaround"
    assert rep["angleAtTurnaroundDeg"]["value"] is None
    assert rep["repSeconds"]["value"] == pytest.approx(2.0)  # boundaries are given, so duration stays


def test_low_observation_abstains_on_every_angle_measurement():
    times = grid(4.0, 30)
    knee = [v if i % 3 == 0 else None for i, v in enumerate(squat_wave(times, 1.0, 3.0))]
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert rep["observedShare"] == pytest.approx(1 / 3, abs=0.02)
    for key in ("turnaround", "angleAtStartDeg", "angleAtTurnaroundDeg", "toTurnaroundExcursionDeg", "observedRangeDeg"):
        assert rep[key]["unavailable"] == "joint-observed-below-min-share", key


def test_a_rep_that_never_reverses_reports_the_turnaround_at_the_edge():
    times = grid(3.0, 30)
    knee = [170.0 - 30.0 * t for t in times]  # still bending when the rep "ends"
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=0.5, end=2.5))
    assert rep["turnaround"]["unavailable"] == "turnaround-at-rep-edge"


def test_missing_start_angle_only_blocks_what_needs_it():
    times = grid(4.0, 30)
    knee = squat_wave(times, 1.0, 3.0)
    knee = [None if 0.8 < t < 1.25 else v for t, v in zip(times, knee)]
    rep = measure_rep(sequence(times, knee=knee), SQUAT, Repetition(start=1.0, end=3.0))
    assert rep["angleAtStartDeg"]["unavailable"] == "joint-not-observed-near-start"
    assert rep["toTurnaroundExcursionDeg"]["unavailable"] == "joint-not-observed-near-start"
    assert rep["returnExcursionDeg"]["value"] == pytest.approx(80.0, abs=0.5)
    assert rep["turnaround"]["value"] == pytest.approx(2.0, abs=1 / 30)


def test_invalid_boundaries_are_refused():
    times = grid(2.0, 30)
    fs = sequence(times, knee=[170.0] * len(times))
    with pytest.raises(ContractError, match="end"):
        measure_rep(fs, SQUAT, Repetition(start=1.5, end=1.0))
    with pytest.raises(ContractError, match="outside"):
        measure_rep(fs, SQUAT, Repetition(start=1.0, end=5.0))


def test_set_summary_reports_medians_spread_and_counts():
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
    assert result["set"]["repSeconds"]["available"] == 3
    assert result["channel"] == "knee_angle_deg" and result["smoothing"] == "none"
    assert "projected 2D" in result["angleNote"]


def test_availability_and_label_turnaround_timing():
    times = grid(5.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 3.0, low_at=2.0))
    labelled = [Repetition(start=1.0, end=3.0, bottom=2.1), Repetition(start=3.0, end=4.5, bottom=None)]
    result = measure_recording(fs, SQUAT, labelled)
    timing = label_turnaround_timing([("back-squat", labelled, result)])
    overall = timing["overall"]
    assert overall["pairs"] == 1 and overall["skippedUnobservableLabel"] == 1
    assert overall["medianSignedSeconds"] == pytest.approx(-0.1, abs=1 / 30)
    avail = availability_summary([("back-squat", result)])
    assert avail["back-squat"]["reps"] == 2
    assert avail["back-squat"]["measures"]["repSeconds"]["share"] == 1.0
    assert avail["back-squat"]["measures"]["turnaround"]["reasons"] == {"turnaround-at-rep-edge": 1}


def test_cli_measures_app_files_with_labels_or_rule_and_refuses_private_files_in_a_repo(tmp_path):
    from tests.experiments.test_pilot import export_folder, fake_repo, make_private
    from gymbro_ml.__main__ import main
    from gymbro_ml.contracts import load_json
    from gymbro_ml.data.synthetic import generate_dataset
    from gymbro_ml.measurements.rep_measures import run_rep_measures

    root = generate_dataset(tmp_path / "syn" / "dataset", seed=0)
    dataset = (load_json(root)["recordings"], root.parent)
    folder = export_folder(dataset, tmp_path / "pilot", annotators=("a",))
    for boundaries in ("labels", "rule"):
        out = tmp_path / f"out-{boundaries}"
        assert main(["rep-measures", "--in", str(folder), "--out", str(out), "--boundaries", boundaries]) == 0
        report = load_json(out / "rep-measures.json")
        assert report["input"]["boundaries"] == boundaries and report["recordings"]
        assert report["smoothing"] == "none"
        assert (report["labelTurnaround"] is None) == (boundaries == "rule")
        rep = report["recordings"][0]["reps"][0]
        assert set(rep) >= {"turnaround", "repSeconds", "observedShare", "angleAtTurnaroundDeg"}

    repo = fake_repo(tmp_path / "repo")
    inside = export_folder(dataset, repo / "pilot", annotators=("a",))
    make_private(inside)
    with pytest.raises(ContractError, match="non-synthetic input file"):
        run_rep_measures(inside, tmp_path / "elsewhere", repo_root=repo)


def test_a_label_ending_one_frame_after_the_last_sample_is_measured():
    times = grid(4.0, 30)
    fs = sequence(times, knee=squat_wave(times, 1.0, 4.0, low_at=2.5))
    rep = measure_rep(fs, SQUAT, Repetition(start=1.0, end=4.033))
    assert rep["repSeconds"]["value"] == pytest.approx(3.033)
    assert rep["angleAtEndDeg"]["value"] == pytest.approx(170.0)
