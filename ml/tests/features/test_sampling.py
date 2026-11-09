"""Hand-checked selection of existing observations at a lower sampling rate.

The source trace has 12 observations at 30 Hz (time i/30, i = 0..11) inside a
0.4 s recording. A 15 Hz grid point every 2/30 s therefore lands exactly on
every other source time, and a 10 Hz grid point every 3/30 s on every third.
An observation counts only when it is strictly closer than half the new
interval to a grid point, so a missing source frame is never replaced by a
neighbor that sits exactly half an interval away.
"""
import math

import pytest

from gymbro_ml.contracts import write_json
from gymbro_ml.features.extract import extract_features
from gymbro_ml.features.pose_trace import parse_pose_trace
from gymbro_ml.features.sampling import subsample_trace
from gymbro_ml.features.serialize import features_to_json, load_features

from .helpers import landmarks, trace_obj

W, H = 1280, 720


def arm_landmarks():
    # Left shoulder (400,360), elbow (400,480), wrist (490,480) in pixels: a 90
    # degree elbow, like frame A in test_extract.
    return landmarks({11: [400 / W, 360 / H, 0.0, 0.9], 13: [400 / W, 480 / H, 0.0, 0.9],
                      15: [490 / W, 480 / H, 0.0, 0.9]})


def source(skip=(), no_pose=()):
    frames = [{"index": i, "time": i / 30, "landmarks": None if i in no_pose else arm_landmarks()}
              for i in range(12) if i not in skip]
    return parse_pose_trace(trace_obj(frames, duration=0.4, targetFps=30), "src.json")


def indices(trace):
    return [f.index for f in trace.frames]


def test_30_to_15_selects_every_other_observation_and_keeps_real_times():
    out = subsample_trace(source(), 15)
    assert indices(out) == [0, 2, 4, 6, 8, 10]
    assert [f.time for f in out.frames] == [i / 30 for i in (0, 2, 4, 6, 8, 10)]
    assert out.target_fps == 15
    assert out.recording_id == "syn-test"
    assert (out.width, out.height, out.duration) == (1280, 720, 0.4)
    assert "subsampled to 15 Hz" in out.provenance.notes
    assert out.provenance.kind == "synthetic"


def test_30_to_10_selects_every_third_observation():
    # Grid 0, 0.1, 0.2, 0.3 lands on frames 0, 3, 6, 9. The last grid point,
    # 0.4 s (the duration), has no exact frame; frame 11 at 11/30 s is 1/30 s
    # away, strictly inside the 0.05 s half interval, so it is selected with its
    # real time 0.3667 s, not 0.4 s.
    out = subsample_trace(source(), 10)
    assert indices(out) == [0, 3, 6, 9, 11]
    assert out.frames[-1].time == 11 / 30


def test_missing_source_observation_stays_a_gap():
    # Frame 4 was never observed. Frames 3 and 5 are exactly 1/30 s (half the
    # 15 Hz interval) from the 4/30 grid point, so neither stands in for it.
    assert indices(subsample_trace(source(skip=(4,)), 15)) == [0, 2, 6, 8, 10]


def test_selected_pose_failure_is_kept_not_skipped():
    out = subsample_trace(source(no_pose=(2,)), 15)
    assert indices(out) == [0, 2, 4, 6, 8, 10]
    assert out.frames[1].landmarks is None


def test_phase_offset_shifts_the_grid():
    # Grid 1/30 + k/15 lands on the odd source frames up to 11/30 <= 0.4 s.
    assert indices(subsample_trace(source(), 15, phase_offset_s=1 / 30)) == [1, 3, 5, 7, 9, 11]


def test_equal_distance_tie_goes_to_the_earlier_observation():
    # 4 Hz grid at 0, 0.25, 0.5; half interval 0.125. Observations at 0.1875 and
    # 0.3125 are both exactly 0.0625 from 0.25 (exact binary fractions), so the
    # earlier wins; 0.3125 is 0.1875 from 0.5, too far for that grid point.
    frames = [{"index": i, "time": t, "landmarks": None} for i, t in enumerate((0.0, 0.1875, 0.3125))]
    trace = parse_pose_trace(trace_obj(frames, duration=0.5, targetFps=30), "tie.json")
    assert [f.time for f in subsample_trace(trace, 4).frames] == [0.0, 0.1875]


def test_extraction_on_subsampled_trace_uses_actual_gaps(tmp_path):
    seq = extract_features(subsample_trace(source(skip=(4,)), 15), side="left")
    assert seq.times == tuple(i / 30 for i in (0, 2, 6, 8, 10))
    assert seq.dt[0] is None
    assert seq.dt[1] == pytest.approx(2 / 30, abs=1e-12)   # 0.0666... s
    assert seq.dt[2] == pytest.approx(4 / 30, abs=1e-12)   # the gap stays visible
    assert all(seq.dt[i] == seq.times[i] - seq.times[i - 1] for i in range(1, len(seq.times)))
    assert seq.values[0][0] == pytest.approx(90.0, abs=1e-9)
    path = tmp_path / "f.json"
    write_json(path, features_to_json(seq))
    assert load_features(path) == seq


@pytest.mark.parametrize(
    ("fps", "offset", "message"),
    [(0, 0.0, "target_fps"), (-15, 0.0, "target_fps"), (math.nan, 0.0, "target_fps"),
     (math.inf, 0.0, "target_fps"), (True, 0.0, "target_fps"),
     (60, 0.0, "cannot exceed the trace's targetFps 30"),
     (15, math.nan, "phase_offset_s"), (15, math.inf, "phase_offset_s")],
)
def test_rejects_upsampling_and_invalid_parameters(fps, offset, message):
    with pytest.raises(ValueError, match=message):
        subsample_trace(source(), fps, phase_offset_s=offset)


def test_same_rate_keeps_every_observation():
    assert indices(subsample_trace(source(), 30)) == list(range(12))
