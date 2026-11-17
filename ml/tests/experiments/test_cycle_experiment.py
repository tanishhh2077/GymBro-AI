"""TCN-versus-rule comparison mechanics on the synthetic dataset."""
from pathlib import Path

import pytest

pytest.importorskip("torch")

from gymbro_ml.contracts import ContractError, load_json, write_json  # noqa: E402
from gymbro_ml.data.manifest import load_manifest  # noqa: E402
from gymbro_ml.data.splits import make_split  # noqa: E402
from gymbro_ml.data.synthetic import generate_dataset  # noqa: E402
from gymbro_ml.experiments.cycle_experiment import DEFAULT_TCN_CONFIG, run_cycle_experiment  # noqa: E402
from gymbro_ml.model.cycle_train import load_cycle_config, parse_cycle_config  # noqa: E402


@pytest.fixture(scope="module")
def setup(tmp_path_factory):
    root = tmp_path_factory.mktemp("ds")
    manifest_path = Path(generate_dataset(root / "dataset", seed=0))
    split = make_split(load_manifest(manifest_path), {"train": 0.5, "dev": 0.25, "test": 0.25}, 0)
    write_json(root / "split.json", split)
    raw = dict(load_cycle_config(DEFAULT_TCN_CONFIG).raw)
    raw["model"] = {"hiddenChannels": 8, "levels": 3, "kernelSize": 3, "dropout": 0.0}
    raw["training"] = {"epochs": 3, "batchSize": 4, "learningRate": 0.01, "phaseWeight": 1.0, "seed": 1}
    return manifest_path, root / "split.json", split, parse_cycle_config(raw)


def test_trains_on_train_scores_both_methods_on_dev_and_leaves_the_decision_pending(setup, tmp_path):
    manifest_path, split_path, split, config = setup
    # Corrupt the test recordings' traces: the experiment must never open them.
    for rid in split["partitions"]["test"]:
        (manifest_path.parent / "traces" / f"{rid}.json").write_text("not json", encoding="utf-8")
    report = run_cycle_experiment(manifest_path, split_path, tmp_path / "out", reference_annotator="syn-annotator-a",
                                  tcn_config=config, seeds=(1, 2), tolerance_s=0.25)
    assert report["dataset"]["testPartitionRead"] is False and report["dataset"]["scoredPartition"] == "dev"
    assert report["dataset"]["trainRecordings"] == len(split["partitions"]["train"])
    assert [r["seed"] for r in report["tcn"]["perSeed"]] == [1, 2]
    dev_ids = sorted(split["partitions"]["dev"])
    for result in [report["baseline"]["result"]] + [r["result"] for r in report["tcn"]["perSeed"]]:
        assert sorted(x["recordingId"] for x in result["perRecording"]) == dev_ids
    assert report["baseline"]["scalars"]["eventF1"] == pytest.approx(20 / 21)  # 10 of 11 found, none invented
    assert report["decision"]["status"] == "pending" and report["usefulImprovementCriterion"] is None
    assert (tmp_path / "out" / "tcn" / "seed-1" / "checkpoint.pt").exists()
    assert load_json(tmp_path / "out" / "cycle-experiment.json") == report


def test_rejects_bad_seeds(setup, tmp_path):
    manifest_path, split_path, _, config = setup
    with pytest.raises(ContractError, match="seed"):
        run_cycle_experiment(manifest_path, split_path, tmp_path / "x", reference_annotator="syn-annotator-a",
                             tcn_config=config, seeds=(1, 1))


def test_version_two_configs_run_end_to_end_on_joint_positions(setup, tmp_path):
    manifest_path, split_path, _, _ = setup
    raw = dict(load_cycle_config(DEFAULT_TCN_CONFIG.with_name("cycle-v2.json")).raw)
    assert raw["input"]["featureSet"] == "body-pose-2d" and len(raw["input"]["channels"]) == 17
    assert raw["status"] == "experimental-unvalidated"
    raw["model"] = {"hiddenChannels": 8, "levels": 3, "kernelSize": 3, "dropout": 0.0}
    raw["training"] = {**raw["training"], "epochs": 2, "batchSize": 4}
    rule_v2 = Path(__file__).resolve().parents[2] / "configs" / "baselines" / "relative-state-machine-v2.json"
    report = run_cycle_experiment(manifest_path, split_path, tmp_path / "out", reference_annotator="syn-annotator-a",
                                  tcn_config=parse_cycle_config(raw), baseline_config_path=rule_v2, seeds=(1,))
    assert report["configuration"]["features"] == "body-pose-2d v1"
    assert report["configuration"]["baselineConfig"]["methodVersion"] == "2"
    assert report["configuration"]["tcnConfig"]["decoder"]["max_unobserved_seconds"] == 0.5
    assert report["tcn"]["perSeed"][0]["result"]["overall"]["counts"]["recordings"] == report["dataset"]["devRecordings"]
