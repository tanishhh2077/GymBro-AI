import dataclasses
import random

import pytest

torch = pytest.importorskip("torch")

from gymbro_ml.contracts import IGNORE_INDEX, Annotation, ContractError, FeatureSequence, Interval, Provenance, Repetition  # noqa: E402
from gymbro_ml.model.inputs import ModelInputSpec, collate, encode_sequence, targets_for  # noqa: E402
from gymbro_ml.model.synthetic import SyntheticSpec, make_synthetic_item  # noqa: E402

SPEC = ModelInputSpec(
    feature_set="bench-side-2d", feature_version=1,
    channels=("elbow_angle_deg", "wrist_height", "elbow_height"),
    offsets=(125.0, 0.0, 0.0), scales=(55.0, 1.0, 1.0), dt_max=0.5,
)


def _fs(values, mask, times=(0.0, 0.1, 0.4), dt=(None, 0.1, 0.3), **overrides):
    base = FeatureSequence(
        recording_id="syn-a", feature_set="bench-side-2d", feature_version=1, side="left",
        side_selection="synthetic", channels=SPEC.channels, times=tuple(times), dt=tuple(dt),
        values=tuple(tuple(r) for r in values), mask=tuple(tuple(m) for m in mask),
    )
    return dataclasses.replace(base, **overrides)


HAND = _fs(
    values=[(180.0, 0.5, None), (None, None, None), (70.0, -1.0, 0.25)],
    mask=[(True, True, False), (False, False, False), (True, True, True)],
    times=(0.0, 0.1, 1.2), dt=(None, 0.1, 1.1),
)


def test_encode_hand_checked_values_masks_and_dt():
    x, valid = encode_sequence(HAND, SPEC)
    assert x.shape == (7, 3) and x.dtype == torch.float32
    expected = torch.tensor([
        [1.0, 0.0, -1.0],      # (180-125)/55, missing, (70-125)/55
        [0.5, 0.0, -1.0],
        [0.0, 0.0, 0.25],
        [1.0, 0.0, 1.0],       # masks
        [1.0, 0.0, 1.0],
        [0.0, 0.0, 1.0],
        [0.0, 0.2, 1.0],       # dt: first frame 0, 0.1/0.5, clipped 1.1 -> 0.5 -> 1.0
    ])
    assert torch.allclose(x, expected)
    assert valid.tolist() == [True, False, True]


def test_masked_raw_value_does_not_change_encoding():
    altered = dataclasses.replace(HAND, values=((180.0, 0.5, 999.0), (-5.0, 3.0, 7.0), HAND.values[2]))
    assert torch.equal(encode_sequence(altered, SPEC)[0], encode_sequence(HAND, SPEC)[0])


@pytest.mark.parametrize(
    "overrides, message",
    [
        ({"feature_set": "other"}, "does not match the model"),
        ({"feature_version": 2}, "does not match the model"),
        ({"channels": ("wrist_height", "elbow_angle_deg", "elbow_height")}, "names and order"),
        ({"times": (0.0, 0.1)}, "inconsistent lengths"),
        ({"times": (), "dt": (), "values": (), "mask": ()}, "empty"),
        ({"dt": (0.0, 0.1, 1.1)}, "expected None"),
        ({"dt": (None, None, 1.1)}, "positive number"),
        ({"times": (0.0, 0.1, 0.1)}, "strictly increasing"),
        ({"values": ((None, 0.5, None), (None, None, None), (70.0, -1.0, 0.25))}, "finite number"),
        ({"values": ((float("nan"), 0.5, None), (None, None, None), (70.0, -1.0, 0.25))}, "finite number"),
    ],
)
def test_encode_rejects_contract_violations(overrides, message):
    with pytest.raises(ContractError, match=message):
        encode_sequence(dataclasses.replace(HAND, **overrides), SPEC)


def test_spec_round_trips_and_rejects_bad_constants():
    assert ModelInputSpec.from_dict(SPEC.to_dict()) == SPEC
    with pytest.raises(ContractError, match="scales"):
        dataclasses.replace(SPEC, scales=(55.0, 0.0, 1.0))
    with pytest.raises(ContractError, match="duplicate"):
        dataclasses.replace(SPEC, channels=("a", "a", "b"))
    with pytest.raises(ContractError, match="missing field"):
        ModelInputSpec.from_dict({"featureSet": "bench-side-2d", "featureVersion": 1, "channels": []})


def test_targets_follow_phase_targets_and_require_matching_recording():
    ann = Annotation(
        recording_id="syn-a", annotator_id="a", rubric_version="draft-0", provenance=Provenance("synthetic", "test"),
        blind=True, model_assisted=False, coverage=Interval(0.0, 1.0),
        repetitions=(Repetition(start=0.05, end=0.5, bottom=0.3),), unknown=(),
    )
    # times 0.0 (other), 0.1 (eccentric before bottom 0.3), 1.2 (outside coverage)
    assert targets_for(ann, HAND).tolist() == [0, 1, IGNORE_INDEX]
    with pytest.raises(ContractError, match="annotation is for"):
        targets_for(dataclasses.replace(ann, recording_id="other"), HAND)


def test_collate_pads_inputs_with_zero_and_targets_with_ignore_index():
    a = (torch.ones(7, 2), torch.tensor([0, 1]))
    b = (torch.full((7, 4), 2.0), torch.tensor([2, 2, 1, 0]))
    x, y, lengths = collate([a, b])
    assert x.shape == (2, 7, 4) and lengths.tolist() == [2, 4]
    assert torch.all(x[0, :, 2:] == 0.0) and torch.all(x[0, :, :2] == 1.0)
    assert y.tolist() == [[0, 1, IGNORE_INDEX, IGNORE_INDEX], [2, 2, 1, 0]]
    with pytest.raises(ContractError, match="empty"):
        collate([])
    with pytest.raises(ContractError, match="shape"):
        collate([a, (torch.ones(5, 2), torch.tensor([0, 1]))])


def test_encode_accepts_generator_output_with_missing_data():
    fs, ann = make_synthetic_item("syn-g", SyntheticSpec(missing_frame_rate=0.1, frame_jitter=0.3), random.Random(5))
    x, valid = encode_sequence(fs, SPEC)
    y = targets_for(ann, fs)
    assert x.shape == (7, len(fs.times)) and y.shape == (len(fs.times),)
    assert valid.tolist() == [any(m) for m in fs.mask]
