import copy
import json

import pytest

from gymbro_ml.contracts import ContractError, FeatureSequence, write_json
from gymbro_ml.features.serialize import features_to_json, load_features, parse_features


def seq(**kw):
    base = dict(
        recording_id="syn-test", feature_set="bench-side-2d", feature_version=1,
        side="left", side_selection="explicit",
        channels=("elbow_angle_deg", "wrist_height", "elbow_height"),
        times=(0.0, 0.25, 0.75), dt=(None, 0.25, 0.5),
        values=((90.0, -0.5, None), (None, None, None), (180.0, 1.0, 0.5)),
        mask=((True, True, False), (False, False, False), (True, True, True)),
        normalization={"scheme": "per-recording-median-arm-length", "status": "ok", "armLengthPx": 210.0},
    )
    base.update(kw)
    return FeatureSequence(**base)


def test_round_trip_is_byte_identical(tmp_path):
    a, b = tmp_path / "a.json", tmp_path / "b.json"
    write_json(a, features_to_json(seq()))
    parsed = load_features(a)
    assert parsed == seq()
    write_json(b, features_to_json(parsed))
    assert a.read_bytes() == b.read_bytes()
    obj = json.loads(a.read_text(encoding="utf-8"))
    assert obj["units"] == ["degrees", "arm-lengths", "arm-lengths"]


def _obj():
    return copy.deepcopy(features_to_json(seq()))


def _mutate(path, value):
    obj = _obj()
    target = obj
    for key in path[:-1]:
        target = target[key]
    target[path[-1]] = value
    return obj


@pytest.mark.parametrize(
    ("path", "value", "message"),
    [
        (("version",), 2, "unsupported gymbro.features version 2"),
        (("featureSet",), "bench-side-3d", "unknown feature set 'bench-side-3d'"),
        (("featureVersion",), 2, "unknown feature set 'bench-side-2d' version 2"),
        (("channels",), ["wrist_height", "elbow_angle_deg", "elbow_height"], "channels must be"),
        (("channels",), ["elbow_angle_deg", "wrist_height"], "channels must be"),
        (("units",), ["radians", "arm-lengths", "arm-lengths"], "units must be"),
        (("side",), "auto", "side must be"),
        (("dt",), [None, 0.25], "dt has 2 entries but times has 3"),
        (("values",), [[90.0, -0.5, None]], "values has 1 entries"),
        (("mask",), [[True, True, False]] * 2, "mask has 2 entries"),
        (("times", 1), 0.0, "times must strictly increase"),
        (("dt", 0), 0.0, "must be null"),
        # 1/30 s is the nominal frame gap, not the recorded one.
        (("dt", 2), 1 / 30, "must equal times[2] - times[1] = 0.5"),
        (("values", 0, 2), 0.3, "elbow_height has value 0.3 but its mask is false"),
        (("values", 0, 0), None, "elbow_angle_deg is null but its mask is true"),
        (("values", 2, 1), "1.0", "wrist_height must be a finite number"),
        (("values", 2, 1), float("inf"), "wrist_height must be a finite number"),
        (("values", 2), [180.0, 1.0], "expected a list of 3 channel values"),
        (("mask", 2), [1, 1, 1], "expected a list of 3 booleans"),
        (("normalization",), None, "normalization must be an object"),
    ],
)
def test_rejects_inconsistent_files(path, value, message):
    with pytest.raises(ContractError) as info:
        parse_features(_mutate(path, value), "f.json")
    assert message in str(info.value)


def test_writer_refuses_an_unknown_feature_set_or_inconsistent_record():
    with pytest.raises(ContractError, match="unknown feature set"):
        features_to_json(seq(feature_version=2))
    # A value kept while the mask says "unavailable" would be silently ignored
    # by one consumer and used by another.
    with pytest.raises(ContractError, match="mask is false"):
        features_to_json(seq(values=((90.0, -0.5, None), (None, None, 0.1), (180.0, 1.0, 0.5))))
