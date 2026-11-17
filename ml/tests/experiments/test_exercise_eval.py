"""Per-exercise scoring of the generic detector."""
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, load_json, write_json
from gymbro_ml.data.manifest import load_manifest
from gymbro_ml.data.splits import make_split
from gymbro_ml.data.synthetic import generate_dataset
from gymbro_ml.experiments.exercise_eval import count_metrics, run_exercise_eval


def test_count_metrics_hand_checked():
    # (predicted, reference): errors 0/10, 2/10, 1/4 -> mean 0.15; within one: first and third -> 2/3.
    m = count_metrics([(10, 10), (8, 10), (5, 4)])
    assert m["normalizedCountError"] == pytest.approx((0 + 0.2 + 0.25) / 3)
    assert m["offByOneAccuracy"] == pytest.approx(2 / 3)
    assert m["exactCountAccuracy"] == pytest.approx(1 / 3)


def test_zero_reference_is_left_out_of_the_normalized_error_but_counted():
    m = count_metrics([(1, 0), (4, 4)])
    assert m["normalizedCountError"] == 0.0 and m["zeroReferenceRecordings"] == 1
    assert count_metrics([])["normalizedCountError"] is None


@pytest.fixture(scope="module")
def dataset(tmp_path_factory):
    root = tmp_path_factory.mktemp("ds")
    manifest_path = Path(generate_dataset(root / "dataset", seed=0))
    split = make_split(load_manifest(manifest_path), {"train": 0.5, "dev": 0.25, "test": 0.25}, 0)
    write_json(root / "split.json", split)
    return manifest_path, root / "split.json", split


def test_scores_the_dev_partition_per_exercise_on_synthetic_data(dataset, tmp_path):
    manifest_path, split_path, split = dataset
    report = run_exercise_eval(manifest_path, split_path, tmp_path / "out", reference_annotator="syn-annotator-a",
                               tolerance_s=0.25)
    assert report["dataset"]["partition"] == "dev"
    assert sorted(r["recordingId"] for r in report["perRecording"]) == sorted(split["partitions"]["dev"])
    assert list(report["perExercise"]) == ["bench-press"]
    bench = report["perExercise"]["bench-press"]
    # The synthetic dev clips hold 11 repetitions; one lies in a pose gap the detector must not bridge.
    assert bench["events"]["truePositives"] == 10 and bench["events"]["falsePositives"] == 0
    assert bench["events"]["matchedThroughUnobservedTime"] == 0
    assert bench["counts"]["offByOneAccuracy"] == 1.0
    assert "mechanics check" in report["evidenceNote"]
    assert load_json(tmp_path / "out" / "exercise-eval-dev.json") == report


def test_is_deterministic_and_needs_a_known_exercise(dataset, tmp_path):
    manifest_path, split_path, _ = dataset
    kw = dict(reference_annotator="syn-annotator-a")
    run_exercise_eval(manifest_path, split_path, tmp_path / "a", **kw)
    run_exercise_eval(manifest_path, split_path, tmp_path / "b", **kw)
    assert (tmp_path / "a" / "exercise-eval-dev.json").read_bytes() == (tmp_path / "b" / "exercise-eval-dev.json").read_bytes()
    with pytest.raises(ContractError, match="partition"):
        run_exercise_eval(manifest_path, split_path, tmp_path / "c", partition="all", **kw)
    obj = load_json(manifest_path)
    obj["recordings"][0]["exercise"] = "underwater-basket-weaving"
    odd = manifest_path.parent / "odd-manifest.json"
    write_json(odd, obj)
    with pytest.raises(ContractError, match="not in the catalog"):
        run_exercise_eval(odd, split_path, tmp_path / "d", partition="train", **kw)


def test_refuses_an_annotation_whose_provenance_disagrees_with_the_manifest(dataset, tmp_path):
    # Run metadata takes its "synthetic" label from annotations, so a mislabelled
    # annotation must stop the run rather than be scored.
    import json
    import shutil

    from gymbro_ml.contracts import ContractError
    from gymbro_ml.experiments.exercise_eval import load_items

    manifest_path, split_path, split = dataset
    copy = tmp_path / "dataset"
    shutil.copytree(manifest_path.parent, copy)
    manifest = json.loads((copy / manifest_path.name).read_text(encoding="utf-8"))
    wanted = split["partitions"]["dev"][0]
    record = next(r for r in manifest["recordings"] if r["recordingId"] == wanted)
    target = copy / record["annotations"][0]
    annotation = json.loads(target.read_text(encoding="utf-8"))
    annotator = annotation["annotatorId"]
    annotation["provenance"] = {"kind": "public-licensed", "source": "mislabelled"}
    target.write_text(json.dumps(annotation), encoding="utf-8")
    with pytest.raises(ContractError, match="provenance.kind"):
        load_items(copy / manifest_path.name, split_path, "dev", reference_annotator=annotator)


def test_items_can_carry_the_joint_position_feature_set_without_changing_the_rule(dataset):
    from gymbro_ml.evaluation.baselines import load_baseline_config
    from gymbro_ml.evaluation.relative import DEFAULT_CONFIG_PATH, relative_state_machine
    from gymbro_ml.experiments.exercise_eval import load_items, score

    manifest_path, split_path, _ = dataset
    annotator = load_json(load_manifest(manifest_path).base_dir / load_manifest(manifest_path).recordings[0].annotations[0])["annotatorId"]
    config = load_baseline_config(DEFAULT_CONFIG_PATH)
    results = {}
    for feature_set in ("body-angles-2d", "body-pose-2d"):
        _, _, items = load_items(manifest_path, split_path, "dev", reference_annotator=annotator, feature_set=feature_set)
        assert items and all(i.features.feature_set == feature_set for i in items)
        predictions = {i.recording_id: relative_state_machine(i.features, i.entry, config) for i in items}
        results[feature_set] = score(items, predictions, 0.5)["overall"]
    assert results["body-angles-2d"] == results["body-pose-2d"]   # same angles, same unobserved time
    with pytest.raises(ContractError):
        load_items(manifest_path, split_path, "dev", reference_annotator=annotator, feature_set="no-such-set")
