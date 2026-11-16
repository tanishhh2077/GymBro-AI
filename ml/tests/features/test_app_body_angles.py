"""Hand-derived shared goldens; synthetic mechanics, never accuracy evidence."""
import json
from pathlib import Path
import pytest
from gymbro_ml.features.body_angles import JOINT_TRIPLES, extract_body_angles, measure_angle
from gymbro_ml.features.pose_trace import parse_pose_trace

GOLDEN = json.loads((Path(__file__).resolve().parents[2] / "fixtures/app/body-angles-golden.json").read_text())


def test_app_body_angle_trace():
    trace = parse_pose_trace(GOLDEN["trace"], "synthetic")
    seq = extract_body_angles(trace, min_visibility=GOLDEN["minVisibility"])
    assert seq.side == GOLDEN["expectedSide"]
    for row, expected in zip(seq.values, GOLDEN["expectedValues"], strict=True):
        for got, want in zip(row, expected, strict=True):
            assert got is None if want is None else abs(got - want) <= 1e-9


@pytest.mark.parametrize("case", GOLDEN["directCases"], ids=lambda c: c["name"])
def test_app_body_angle_direct(case):
    got, reason = measure_angle(case["landmarks"], JOINT_TRIPLES[case["side"]][case["joint"]],
                                1000, 500, GOLDEN["minVisibility"])
    expected = case["expected"]
    assert reason == expected["reason"]
    assert got is None if expected["degrees"] is None else abs(got - expected["degrees"]) <= 1e-9
