"""Mechanics checks for the E7 comparison protocol on synthetic data only.
Nothing here measures accuracy or makes an adoption decision."""
import copy
import dataclasses
import shutil
from pathlib import Path
from types import SimpleNamespace

import pytest

torch = pytest.importorskip("torch")

from gymbro_ml.contracts import ContractError, load_json  # noqa: E402
from gymbro_ml.data.manifest import load_manifest  # noqa: E402
from gymbro_ml.data.synthetic import RecordingConfig, generate_dataset  # noqa: E402
from gymbro_ml.evaluation.baselines import load_baseline_config, state_machine_baseline  # noqa: E402
from gymbro_ml.evaluation.metrics import aggregate_results, evaluate_recording  # noqa: E402
from gymbro_ml.experiments.model_comparison import (  # noqa: E402
    REPORT_FILE,
    _apply_ablation,
    _encode,
    _load_items,
    load_comparison_config,
    participant_groups,
    run_model_comparison,
    train_tcn,
)
from gymbro_ml.model.synthetic import make_synthetic_items  # noqa: E402
from gymbro_ml.model.train import load_config, parse_config, train_model  # noqa: E402

ML = Path(__file__).resolve().parents[2]
CONFIG = ML / "configs" / "experiments" / "model-comparison-v1.json"
RECORDINGS = (
    RecordingConfig("syn-p01-s1-r1", "syn-p01", "syn-p01-s1", 3),
    RecordingConfig("syn-p02-s1-r1", "syn-p02", "syn-p02-s1", 3, missing_pose_in_rep=1),
    RecordingConfig("syn-p03-s1-r1", "syn-p03", "syn-p03-s1", 3),
    RecordingConfig("syn-p03-s1-r2", "syn-p03", "syn-p03-s1", 2, partial_after_rep=0),
    RecordingConfig("syn-p04-s1-r1", "syn-p04", "syn-p04-s1", 3, missing_pose_in_rep=1),
    RecordingConfig("syn-p05-s1-r1", "syn-p05", "syn-p05-s1", 2),
)
SPLIT = {
    "format": "gymbro.split", "version": 1, "datasetId": "synthetic-bench-v1", "groupBy": "participant", "seed": 0,
    "fractions": {"train": 0.4, "dev": 0.4, "test": 0.2}, "participantSeparation": "participant",
    "partitions": {
        "train": ["syn-p01-s1-r1", "syn-p02-s1-r1"],
        "dev": ["syn-p03-s1-r1", "syn-p03-s1-r2", "syn-p04-s1-r1"],
        "test": ["syn-p05-s1-r1"],
    },
}


def _config(**over):
    cfg = load_json(CONFIG)
    cfg.update({"seeds": [1, 2],
                "tcnOverrides": {"model": {"hiddenChannels": 8, "levels": 3}, "training": {"epochs": 15}}})
    cfg.update(over)
    return cfg


@pytest.fixture(scope="module")
def dataset(tmp_path_factory):
    return generate_dataset(tmp_path_factory.mktemp("ds") / "dataset", seed=0, recordings=RECORDINGS)


@pytest.fixture(scope="module")
def report(dataset, tmp_path_factory):
    out = tmp_path_factory.mktemp("run")
    return run_model_comparison(dataset, SPLIT, out, _config()), out


def test_committed_config_has_no_criterion_and_three_seeds():
    cfg = load_comparison_config(CONFIG)
    assert cfg["usefulImprovementCriterion"] is None and cfg["seeds"] == [1, 2, 3]
    assert cfg["ablations"] == ["no-mask-channels"]


def test_report_labels_and_protocol_fields(report):
    rep, out = report
    assert load_json(out / REPORT_FILE) == rep
    assert rep["format"] == "gymbro.model-comparison" and rep["version"] == 1
    assert rep["status"] == "synthetic-mechanics-only" and "not a G4 result" in rep["evidenceNote"]
    assert rep["usefulImprovementCriterion"] is None
    assert rep["decision"]["adoption"] is None and rep["decision"]["status"] == "pending"
    assert "No adoption decision" in rep["decision"]["note"]
    assert rep["scoredPartition"] == "dev" and rep["split"]["testPartitionRead"] is False
    assert rep["split"]["dev"] == sorted(SPLIT["partitions"]["dev"])
    assert set(rep["methods"]) == {"peak-count", "state-machine", "tcn", "tcn/no-mask-channels"}
    full, ablated = rep["methods"]["tcn"], rep["methods"]["tcn/no-mask-channels"]
    assert full["ablation"] is None and ablated["ablation"]["id"] == "no-mask-channels"
    assert ablated["ablation"]["version"] == 1 and "rows C..2C-1" in ablated["ablation"]["description"]
    assert full["inputSpec"] == ablated["inputSpec"] and full["parameterCount"] == ablated["parameterCount"]
    assert set(full["perSeed"]) == {"1", "2"} and full["seeds"] == ablated["seeds"] == [1, 2]
    stats = full["acrossSeeds"]["framePhaseAccuracy"]
    values = [full["perSeed"][s]["scalars"]["framePhaseAccuracy"] for s in ("1", "2")]
    assert stats["min"] == min(values) and stats["max"] == max(values) and stats["definedSeeds"] == 2
    assert stats["mean"] == pytest.approx(sum(values) / 2)
    f1 = full["acrossSeeds"]["f1"]
    assert f1["definedSeeds"] + f1["undefinedSeeds"] == 2
    for name in ("peak-count", "state-machine"):
        assert rep["methods"][name]["seedDependent"] is False
        assert rep["methods"][name]["scalars"]["framePhaseAccuracy"] is None


def test_per_participant_groups_match_manifest_and_scores(report, dataset):
    rep, _ = report
    assert rep["devParticipants"] == {
        "syn-p03": {"participantId": "syn-p03", "recordings": ["syn-p03-s1-r1", "syn-p03-s1-r2"]},
        "syn-p04": {"participantId": "syn-p04", "recordings": ["syn-p04-s1-r1"]},
    }
    # Recompute the state machine's per-participant scores independently.
    manifest = load_manifest(dataset)
    items = _load_items(manifest, SPLIT["partitions"]["dev"], "syn-annotator-a")
    cfg = load_baseline_config(ML / "configs" / "baselines" / "state-machine-v1.json")
    for pid, group in rep["devParticipants"].items():
        results = [evaluate_recording(items[r][1], state_machine_baseline(items[r][0], cfg), 0.25, "end")
                   for r in group["recordings"]]
        agg = aggregate_results(results)
        got = rep["methods"]["state-machine"]["perParticipant"][pid]
        assert got["f1"] == agg["rates"]["f1"] and got["meanAbsCountError"] == agg["meanAbsCountError"]
    tcn = rep["methods"]["tcn"]
    assert set(tcn["perParticipantAcrossSeeds"]) == {"syn-p03", "syn-p04"}
    assert set(tcn["perSeed"]["1"]["perParticipant"]) == {"syn-p03", "syn-p04"}


def test_unknown_participants_are_not_merged_or_invented():
    recs = [SimpleNamespace(recording_id="a", participant_id=None), SimpleNamespace(recording_id="b", participant_id=None),
            SimpleNamespace(recording_id="c", participant_id="p1")]
    groups = participant_groups(SimpleNamespace(recordings=recs), ["a", "b", "c"])
    assert groups == {
        "p1": {"participantId": "p1", "recordings": ["c"]},
        "unknown-participant:a": {"participantId": None, "recordings": ["a"]},
        "unknown-participant:b": {"participantId": None, "recordings": ["b"]},
    }


def test_same_config_gives_byte_identical_report(dataset, report, tmp_path):
    _, first = report
    run_model_comparison(dataset, SPLIT, tmp_path, _config())
    assert (tmp_path / REPORT_FILE).read_bytes() == (first / REPORT_FILE).read_bytes()


def test_each_seed_is_reproducible_and_seeds_differ(report):
    rep, _ = report
    seeds = rep["methods"]["tcn"]["perSeed"]
    assert seeds["1"]["finalTrainLoss"] != seeds["2"]["finalTrainLoss"]


def test_comparison_training_matches_train_model_for_each_seed(tmp_path):
    items = make_synthetic_items(3, seed=5, prefix="syn-eq")
    raw = copy.deepcopy(load_config(ML / "configs" / "tcn" / "tiny-v1.json").raw)
    raw["model"].update({"hiddenChannels": 8, "levels": 2})
    raw["training"].update({"epochs": 3, "batchSize": 2})
    cfg = parse_config(raw)
    x = _encode(items[:1], cfg.spec, None)[0][0][None]
    for seed in (1, 2):
        ours, _ = train_tcn(cfg, _encode(items, cfg.spec, None), seed)
        reference = train_model(dataclasses.replace(cfg, seed=seed), items, [], tmp_path / str(seed)).model
        with torch.no_grad():
            assert torch.equal(ours(x), reference(x))


def test_ablation_zeroes_exactly_the_mask_channels():
    spec = load_config(ML / "configs" / "tcn" / "tiny-v1.json").spec
    x = torch.arange(7 * 4, dtype=torch.float32).reshape(7, 4) + 1
    y = _apply_ablation(x, spec, "no-mask-channels")
    assert torch.all(y[3:6] == 0) and torch.equal(y[:3], x[:3]) and torch.equal(y[6], x[6])
    assert torch.equal(_apply_ablation(x, spec, None), x)


def test_test_partition_files_are_never_read(dataset, tmp_path):
    copy_dir = tmp_path / "ds"
    shutil.copytree(dataset.parent, copy_dir)
    (copy_dir / "traces" / "syn-p05-s1-r1.json").write_text("not json", encoding="utf-8")
    for annotator in ("a", "b"):
        (copy_dir / "annotations" / f"annotator-{annotator}" / "syn-p05-s1-r1.json").write_text("x", encoding="utf-8")
    rep = run_model_comparison(copy_dir / "manifest.json", SPLIT, tmp_path / "run", _config(seeds=[1], ablations=[]))
    assert rep["split"]["testRecordings"] == 1


def _split_with(**partitions):
    split = copy.deepcopy(SPLIT)
    split["partitions"].update(partitions)
    return split


@pytest.mark.parametrize(
    "split, message",
    [
        (_split_with(dev=["syn-p03-s1-r1", "syn-p03-s1-r2", "syn-p04-s1-r1", "syn-p05-s1-r1"]), "test recordings also appear"),
        (_split_with(train=["syn-p01-s1-r1", "syn-p02-s1-r1", "syn-p05-s1-r1"]), "test recordings also appear"),
        (_split_with(train=["syn-p01-s1-r1", "syn-p02-s1-r1", "syn-p03-s1-r2"], dev=["syn-p03-s1-r1", "syn-p04-s1-r1"]),
         "participant 'syn-p03' appears in more than one partition"),
    ],
)
def test_refuses_leaky_splits(dataset, tmp_path, split, message):
    with pytest.raises(ContractError, match=message):
        run_model_comparison(dataset, split, tmp_path, _config())
    assert not (tmp_path / REPORT_FILE).exists()


@pytest.mark.parametrize(
    "over, message",
    [
        ({"usefulImprovementCriterion": {"minF1Gain": 0.05}}, "supports only null"),
        ({"ablations": ["no-dt"]}, "unknown ablations"),
        ({"seeds": []}, "distinct integers"),
        ({"seeds": [1, 1]}, "distinct integers"),
        ({"version": 2}, "unsupported"),
    ],
)
def test_refuses_invalid_config(over, message):
    with pytest.raises(ContractError, match=message):
        load_comparison_config(_config(**over))
