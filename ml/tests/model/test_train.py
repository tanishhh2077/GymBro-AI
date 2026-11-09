import copy
import dataclasses
import json
import time
from pathlib import Path

import pytest

torch = pytest.importorskip("torch")

from gymbro_ml.contracts import PHASE_LABELS, ContractError  # noqa: E402
from gymbro_ml.model.inputs import collate, encode_sequence, targets_for  # noqa: E402
from gymbro_ml.model.decode import load_decoder_params  # noqa: E402
from gymbro_ml.model.loss import masked_cross_entropy  # noqa: E402
from gymbro_ml.model.synthetic import SyntheticSpec, make_synthetic_items  # noqa: E402
from gymbro_ml.model.train import (  # noqa: E402
    load_checkpoint,
    load_config,
    parse_config,
    predict_phases,
    predict_repetitions,
    set_seed,
    train_model,
)

TINY = Path(__file__).resolve().parents[2] / "configs" / "tcn" / "tiny-v1.json"
DECODER_V1 = TINY.with_name("decoder-v1.json")
SHORT = SyntheticSpec(reps=2, lead_seconds=0.4, rest_seconds=0.4, eccentric_seconds=0.6, concentric_seconds=0.4,
                      missing_frame_rate=0.05)


def _config(**training):
    raw = copy.deepcopy(load_config(TINY).raw)
    raw["model"].update({"hiddenChannels": 16, "levels": 3})
    raw["training"].update({"epochs": 3, "batchSize": 3})
    raw["training"].update(training)
    return parse_config(raw)


@pytest.fixture(scope="module")
def data():
    return make_synthetic_items(6, seed=11, prefix="syn-train", spec=SHORT), make_synthetic_items(
        2, seed=12, prefix="syn-dev", spec=SHORT
    )


def test_committed_config_is_labeled_synthetic_mechanics_only():
    cfg = load_config(TINY)
    assert cfg.status == "synthetic-mechanics-only"
    assert cfg.spec.channels == ("elbow_angle_deg", "wrist_height", "elbow_height")
    assert cfg.build_model().parameter_count() < 50_000


def test_config_rejects_unknown_version_and_bad_values():
    raw = copy.deepcopy(load_config(TINY).raw)
    with pytest.raises(ContractError, match="unsupported"):
        parse_config({**raw, "version": 2})
    bad = copy.deepcopy(raw)
    bad["training"]["epochs"] = 0
    with pytest.raises(ContractError, match="epochs"):
        parse_config(bad)
    bad = copy.deepcopy(raw)
    del bad["model"]["levels"]
    with pytest.raises(ContractError, match="missing field 'levels'"):
        parse_config(bad)


def test_gradient_flows_and_one_step_changes_parameters(data):
    train, _ = data
    cfg = _config()
    set_seed(cfg.seed)
    model = cfg.build_model()
    x, y, lengths = collate([(encode_sequence(fs, cfg.spec)[0], targets_for(a, fs)) for fs, a in train[:2]])
    before = [p.detach().clone() for p in model.parameters()]
    loss, counted = masked_cross_entropy(model(x, lengths), y)
    assert counted > 0
    loss.backward()
    assert all(p.grad is not None and torch.isfinite(p.grad).all() for p in model.parameters())
    torch.optim.Adam(model.parameters(), lr=0.01).step()
    assert all(not torch.equal(b, p) for b, p in zip(before, model.parameters()))


def test_tiny_overfit_reduces_training_loss(data, tmp_path):
    train, dev = data
    cfg = _config(epochs=40, learningRate=0.01)
    started = time.perf_counter()
    result = train_model(cfg, train, dev, tmp_path)
    seconds = time.perf_counter() - started
    initial, final = result.metadata["initialTrainLoss"], result.metadata["finalTrain"]["loss"]
    print(f"tiny overfit: initial {initial:.4f} final {final:.4f} in {seconds:.2f}s")
    assert final < 0.5 * initial
    assert seconds < 20


def test_same_seed_gives_identical_metadata(data, tmp_path):
    train, dev = data
    a = train_model(_config(), train, dev, tmp_path / "a")
    b = train_model(_config(), train, dev, tmp_path / "b")
    assert a.metadata_path.read_bytes() == b.metadata_path.read_bytes()
    c = train_model(_config(seed=7), train, dev, tmp_path / "c")
    assert c.metadata["history"] != a.metadata["history"]


def test_metadata_records_provenance_versions_and_evidence_note(data, tmp_path):
    train, dev = data
    meta = json.loads(train_model(_config(), train, dev, tmp_path).metadata_path.read_text(encoding="utf-8"))
    assert meta["status"] == "synthetic-mechanics-only"
    assert "mechanics" in meta["evidenceNote"] and "not accuracy evidence" in meta["evidenceNote"]
    assert meta["data"]["train"]["provenanceKinds"] == ["synthetic"]
    assert meta["featureSet"] == "bench-side-2d" and meta["featureVersion"] == 1
    assert meta["phaseLabels"] == list(PHASE_LABELS)
    assert meta["optimizer"] == {"name": "adam", "learningRate": 0.01, "betas": [0.9, 0.999], "eps": 1e-08,
                                 "weightDecay": 0.0, "amsgrad": False}
    assert len(meta["history"]) == 3 and meta["history"][0]["devFrameAccuracy"] is not None
    assert "elapsed" not in json.dumps(meta)


def test_rejects_train_dev_overlap_and_unlabeled_training(data, tmp_path):
    train, _ = data
    with pytest.raises(ContractError, match="both train and dev"):
        train_model(_config(), train, train[:1], tmp_path)
    fs, ann = train[0]
    unlabeled = dataclasses.replace(ann, unknown=(dataclasses.replace(ann.coverage, reason="all unknown"),))
    with pytest.raises(ContractError, match="no labeled frames"):
        train_model(_config(), [(fs, unlabeled)], [], tmp_path)


def test_checkpoint_round_trip_reproduces_logits_and_predictions(data, tmp_path):
    train, dev = data
    result = train_model(_config(), train, dev, tmp_path)
    model, spec, cfg = load_checkpoint(result.checkpoint_path, expected_spec=result.spec)
    x = encode_sequence(dev[0][0], spec)[0][None]
    with torch.no_grad():
        assert torch.equal(model(x), result.model(x))
    preds = predict_phases(model, spec, dev[0][0])
    assert len(preds) == len(dev[0][0].times)
    assert all((p is None) == (not any(m)) for p, m in zip(preds, dev[0][0].mask))
    assert {p for p in preds if p is not None} <= set(range(len(PHASE_LABELS)))


def test_incompatible_checkpoint_and_features_are_rejected(data, tmp_path):
    train, dev = data
    result = train_model(_config(), train, dev, tmp_path)
    other = dataclasses.replace(result.spec, channels=("elbow_angle_deg", "elbow_height", "wrist_height"))
    with pytest.raises(ContractError, match="checkpoint expects"):
        load_checkpoint(result.checkpoint_path, expected_spec=other)
    with pytest.raises(ContractError, match="does not match the model"):
        predict_phases(result.model, result.spec, dataclasses.replace(dev[0][0], feature_version=2))

    payload = torch.load(result.checkpoint_path, weights_only=True)
    payload["contract"]["phaseLabels"] = ["other", "down", "up"]
    torch.save(payload, tmp_path / "labels.pt")
    with pytest.raises(ContractError, match="phase labels"):
        load_checkpoint(tmp_path / "labels.pt")

    payload = torch.load(result.checkpoint_path, weights_only=True)
    payload["config"]["model"]["hiddenChannels"] = 8
    payload["inputSpec"] = payload["config"]["input"]
    torch.save(payload, tmp_path / "shape.pt")
    with pytest.raises(ContractError, match="weights do not fit"):
        load_checkpoint(tmp_path / "shape.pt")

    (tmp_path / "junk.pt").write_bytes(b"not a checkpoint")
    with pytest.raises(ContractError, match="cannot read checkpoint"):
        load_checkpoint(tmp_path / "junk.pt")
    with pytest.raises(ContractError, match="not found"):
        load_checkpoint(tmp_path / "absent.pt")


def test_predict_repetitions_on_tiny_trained_model(data, tmp_path):
    train, _ = data
    clean_dev = make_synthetic_items(1, seed=13, prefix="syn-dev-clean", spec=dataclasses.replace(SHORT, missing_frame_rate=0.0))
    result = train_model(_config(epochs=40), train, clean_dev, tmp_path)
    fs, ann = clean_dev[0]
    params = load_decoder_params(str(DECODER_V1))
    pred = predict_repetitions(result.model, result.spec, fs, params, {"checkpoint": "checkpoint.pt", "config": "tiny-v1"})
    assert pred.status == "ok" and pred.method == "tcn-phase-decoder"
    assert pred.params["model"]["config"] == "tiny-v1" and pred.params["model"]["featureSet"] == "bench-side-2d"
    assert pred.params["decoderConfig"]["status"] == "unvalidated-defaults"
    # Mechanics check on generator data: the decoded cycles line up with the
    # generator's boundaries within a few frames. Not an accuracy result.
    assert len(pred.repetitions) == len(ann.repetitions)
    for got, want in zip(pred.repetitions, ann.repetitions):
        assert abs(got.start - want.start) < 0.15 and abs(got.end - want.end) < 0.15
    with pytest.raises(ContractError, match="reserved"):
        predict_repetitions(result.model, result.spec, fs, {**params, "model": {}})


def _zero_masks(x):
    y = x.clone()
    y[3:6] = 0.0
    return y


def test_input_transform_is_applied_in_training_and_prediction_and_recorded(data, tmp_path):
    train, dev = data
    calls = []

    def counted(x):
        calls.append(x.shape[1])
        return _zero_masks(x)

    plain = train_model(_config(), train, dev, tmp_path / "plain")
    assert plain.metadata["inputTransform"] is None
    result = train_model(_config(), train, dev, tmp_path / "t", counted, "no-mask-channels-v1")
    assert calls == [len(fs.times) for fs, _ in [*train, *dev]]
    assert result.metadata["inputTransform"] == "no-mask-channels-v1"
    assert result.metadata["history"] != plain.metadata["history"]

    fs = dev[0][0]
    x, valid = encode_sequence(fs, result.spec)
    with torch.no_grad():
        manual = result.model(_zero_masks(x)[None])[0].argmax(0).tolist()
    preds = predict_phases(result.model, result.spec, fs, _zero_masks)
    assert preds == [p if ok else None for p, ok in zip(manual, valid.tolist())]
    params = load_decoder_params(str(DECODER_V1))
    reps = predict_repetitions(result.model, result.spec, fs, params, None, _zero_masks, "no-mask-channels-v1")
    assert reps.params["model"]["inputTransform"] == "no-mask-channels-v1"
    assert predict_repetitions(plain.model, plain.spec, fs, params).params["model"]["inputTransform"] is None


def test_checkpoint_requires_the_training_transform_name(data, tmp_path):
    train, dev = data
    t = train_model(_config(), train, dev, tmp_path / "t", _zero_masks, "no-mask-channels-v1")
    with pytest.raises(ContractError, match="input transform 'no-mask-channels-v1'"):
        load_checkpoint(t.checkpoint_path)
    model, _, _ = load_checkpoint(t.checkpoint_path, expected_input_transform="no-mask-channels-v1")
    x = _zero_masks(encode_sequence(dev[0][0], t.spec)[0])[None]
    with torch.no_grad():
        assert torch.equal(model(x), t.model(x))
    plain = train_model(_config(), train, dev, tmp_path / "plain")
    with pytest.raises(ContractError, match="caller expects 'no-mask-channels-v1'"):
        load_checkpoint(plain.checkpoint_path, expected_input_transform="no-mask-channels-v1")


def test_rejects_unnamed_or_shape_changing_transforms(data, tmp_path):
    train, dev = data
    with pytest.raises(ContractError, match="together"):
        train_model(_config(), train, dev, tmp_path, _zero_masks)
    with pytest.raises(ContractError, match="together"):
        train_model(_config(), train, dev, tmp_path, None, "named-but-missing")
    with pytest.raises(ContractError, match="shape"):
        train_model(_config(), train, dev, tmp_path, lambda x: x[:3], "drops-channels")
