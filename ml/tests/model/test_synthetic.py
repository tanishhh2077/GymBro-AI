import random

from gymbro_ml.contracts import IGNORE_INDEX, PHASE_LABELS, phase_targets
from gymbro_ml.model.synthetic import SyntheticSpec, make_synthetic_item, make_synthetic_items


def test_generator_is_labeled_synthetic_and_deterministic():
    a = make_synthetic_items(2, seed=7)
    b = make_synthetic_items(2, seed=7)
    assert a == b
    fs, ann = a[0]
    assert ann.provenance.kind == "synthetic"
    assert fs.dt[0] is None and all(d > 0 for d in fs.dt[1:])
    assert all(t1 > t0 for t0, t1 in zip(fs.times, fs.times[1:]))


def test_generator_angle_follows_phase_boundaries():
    spec = SyntheticSpec(reps=2, noise_deg=0.0)
    fs, ann = make_synthetic_item("syn-x", spec, random.Random(1))
    targets = phase_targets(ann, fs.times)
    angles = [row[0] for row in fs.values]
    ecc, con, other = (PHASE_LABELS.index(n) for n in ("eccentric", "concentric", "other"))
    # Between frames, the angle falls during eccentric and rises during concentric.
    for t in range(1, len(angles)):
        if targets[t] == targets[t - 1] == ecc:
            assert angles[t] < angles[t - 1]
        if targets[t] == targets[t - 1] == con:
            assert angles[t] > angles[t - 1]
        if targets[t] == other:
            assert angles[t] == spec.top_deg
    assert {ecc, con, other} <= set(targets)


def test_generator_marks_missing_values_and_unknown_time():
    spec = SyntheticSpec(missing_frame_rate=0.2, missing_channel_rate=0.1, unknown_interval=(1.0, 1.5))
    fs, ann = make_synthetic_item("syn-m", spec, random.Random(3))
    for row, m in zip(fs.values, fs.mask):
        assert all((v is None) == (not ok) for v, ok in zip(row, m))
    assert any(not any(m) for m in fs.mask)
    targets = phase_targets(ann, fs.times)
    assert all(tg == IGNORE_INDEX for t, tg in zip(fs.times, targets) if 1.0 <= t < 1.5)
