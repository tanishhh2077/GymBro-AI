"""Input readers reject unknown keys so a misspelt field is an error, not ignored."""
import copy
import json
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.features.pose_trace import parse_pose_trace
from gymbro_ml.features.serialize import parse_features

GOLDEN = json.loads((Path(__file__).resolve().parents[2] / "fixtures" / "golden" / "features-bench-side-2d-v1.json")
                    .read_text(encoding="utf-8"))


def _trace():
    return copy.deepcopy(GOLDEN["input"])


def test_golden_inputs_still_parse():
    parse_pose_trace(_trace(), "trace")
    parse_features(copy.deepcopy(GOLDEN["expected"]), "features")


@pytest.mark.parametrize("mutate, field", [
    (lambda t: t.update(frmaes=[]), "frmaes"),
    (lambda t: t["provenance"].update(consentref="c"), "consentref"),
    (lambda t: t["frames"][0].update(worldLandmarks=None), "worldLandmarks"),
])
def test_trace_rejects_unknown_keys(mutate, field):
    t = _trace()
    mutate(t)
    with pytest.raises(ContractError, match=field):
        parse_pose_trace(t, "trace")


def test_features_reject_unknown_keys():
    f = copy.deepcopy(GOLDEN["expected"])
    f["maks"] = f["mask"]
    with pytest.raises(ContractError, match="maks"):
        parse_features(f, "features")
