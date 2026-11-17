"""Cycle-phase TCN training mechanics on small synthetic joint-angle sequences."""
import math

import pytest

torch = pytest.importorskip("torch")

from gymbro_ml.contracts import Annotation, ContractError, FeatureSequence, Interval, Provenance, Repetition  # noqa: E402
from gymbro_ml.model.cycle_train import (  # noqa: E402
    _batch, cycle_loss, encode_item, load_cycle_checkpoint, load_cycle_config, parse_cycle_config, predict_cycles,
    train_cycle_model,
)

CHANNELS = ("elbow_angle_deg", "shoulder_angle_deg", "hip_angle_deg", "knee_angle_deg", "ankle_angle_deg")
CONFIG_PATH = __import__("pathlib").Path(__file__).resolve().parents[2] / "configs" / "tcn" / "cycle-v1.json"


def small_config(epochs=60):
    raw = dict(load_cycle_config(CONFIG_PATH).raw)
    raw["model"] = {"hiddenChannels": 16, "levels": 4, "kernelSize": 3, "dropout": 0.0}
    raw["training"] = {"epochs": epochs, "batchSize": 4, "learningRate": 0.01, "phaseWeight": 1.0, "seed": 3}
    return parse_cycle_config(raw)


def item(rid, period, reps, lead=1.0, dt=0.1, channel=3, hidden=()):
    """A knee-angle cosine: 170 degrees at each cycle start, 80 at the middle.
    Cycles start at `lead` seconds and last `period` seconds each."""
    n = int(round((lead * 2 + period * reps) / dt)) + 1
    times = tuple(round(i * dt, 6) for i in range(n))
    values, mask = [], []
    for i, t in enumerate(times):
        inside = lead <= t < lead + period * reps
        angle = 125 + 45 * math.cos(2 * math.pi * (t - lead) / period) if inside else 170.0
        row = [None] * 5
        if i not in hidden:
            row[channel] = angle
        values.append(tuple(row))
        mask.append(tuple(v is not None for v in row))
    fs = FeatureSequence(recording_id=rid, feature_set="body-angles-2d", feature_version=1, side="left",
                         side_selection="explicit", channels=CHANNELS, times=times,
                         dt=tuple(None if i == 0 else dt for i in range(n)), values=tuple(values), mask=tuple(mask),
                         normalization={"scheme": "none"})
    ann = Annotation(recording_id=rid, annotator_id="a", rubric_version="x", provenance=Provenance("synthetic", "t"),
                     blind=False, model_assisted=False, coverage=Interval(0.0, times[-1] + dt),
                     repetitions=tuple(Repetition(start=round(lead + k * period, 6), end=round(lead + (k + 1) * period, 6),
                                                  bottom=None) for k in range(reps)))
    return fs, ann


def test_loss_ignores_unlabelled_unobserved_and_padded_frames():
    cfg = small_config()
    fs, ann = item("a", 2.0, 2, hidden=(5, 6))
    short = encode_item(*item("b", 1.0, 1), cfg.spec)
    batch = _batch([encode_item(fs, ann, cfg.spec), short])
    assert not batch["use"][0, 5] and not batch["use"][0, 6]          # no observed feature
    assert not batch["use"][1, short["x"].shape[1]:].any()            # padding
    out = torch.zeros(2, 3, batch["x"].shape[2])
    base, counted = cycle_loss(out, batch, 1.0)
    changed = out.clone()
    changed[0, :, 5:7] = 9.0
    changed[1, :, short["x"].shape[1]:] = -9.0
    assert float(cycle_loss(changed, batch, 1.0)[0]) == pytest.approx(float(base))
    assert counted == int(batch["use"].sum())


def test_training_reduces_loss_and_counts_cycles_on_a_held_out_sequence(tmp_path):
    cfg = small_config()
    train = [item(f"t{i}", period, reps) for i, (period, reps) in enumerate([(1.6, 3), (2.0, 4), (2.4, 3), (1.8, 5), (2.2, 2), (2.0, 3)])]
    run = train_cycle_model(cfg, train, tmp_path / "run", dev_items=[item("d", 2.1, 3)])
    history = run.metadata["history"]
    assert history[-1]["trainLoss"] < history[0]["trainLoss"] / 3
    assert history[-1]["devLoss"] is not None
    fs, ann = item("held-out", 1.9, 4)
    predicted = predict_cycles(run.model, cfg, fs)
    assert len(predicted.repetitions) == 4
    # Boundaries land within 0.2 s of the true cycle starts (1.0, 2.9, 4.8, 6.7).
    for rep, true in zip(predicted.repetitions, ann.repetitions):
        assert abs(rep.start - true.start) <= 0.2
    assert run.metadata["trainProvenanceKinds"] == ["synthetic"] and "mechanics" in run.metadata["evidenceNote"]


def test_same_seed_gives_the_same_run_and_checkpoint_reloads(tmp_path):
    cfg = small_config(epochs=5)
    train = [item("t0", 2.0, 3), item("t1", 1.6, 4)]
    a = train_cycle_model(cfg, train, tmp_path / "a")
    b = train_cycle_model(cfg, train, tmp_path / "b")
    assert (tmp_path / "a" / "metadata.json").read_bytes() == (tmp_path / "b" / "metadata.json").read_bytes()
    assert train_cycle_model(cfg, train, tmp_path / "c", seed=9).metadata["history"] != a.metadata["history"]
    model, loaded = load_cycle_checkpoint(a.checkpoint_path)
    fs, _ = item("x", 2.0, 2)
    assert predict_cycles(model, loaded, fs).repetitions == predict_cycles(b.model, cfg, fs).repetitions


def test_refuses_leaky_or_unusable_training_data_and_bad_files(tmp_path):
    cfg = small_config(epochs=1)
    one = item("same", 2.0, 2)
    with pytest.raises(ContractError, match="both train and dev"):
        train_cycle_model(cfg, [one], tmp_path / "x", dev_items=[one])
    with pytest.raises(ContractError, match="no training items"):
        train_cycle_model(cfg, [], tmp_path / "y")
    (tmp_path / "bad.pt").write_bytes(b"nope")
    with pytest.raises(ContractError):
        load_cycle_checkpoint(tmp_path / "bad.pt")
    wrong = item("w", 2.0, 2)[0]
    wrong = FeatureSequence(**{**wrong.__dict__, "feature_set": "bench-side-2d"})
    with pytest.raises(ContractError):
        predict_cycles(cfg.build_model(), cfg, wrong)


def _outputs_for(batch, turn_offset=0.0, scale=0.9, rate=1.0):
    """Network outputs whose phase is the target's, shifted by `turn_offset` turns
    and advancing `rate` times as fast."""
    angle = torch.atan2(batch["sin"], batch["cos"]) * rate + 2 * math.pi * turn_offset
    out = torch.zeros(batch["sin"].shape[0], 3, batch["sin"].shape[1])
    out[:, 0] = (batch["inside"] * 2 - 1) * 20          # a confident, correct inside flag
    out[:, 1] = torch.atanh(scale * torch.sin(angle))
    out[:, 2] = torch.atanh(scale * torch.cos(angle))
    return out


def test_rotation_invariant_loss_accepts_a_different_cycle_start_but_not_a_wrong_rate():
    # Labellers disagree on where a repetition starts (top or bottom of the
    # movement). The same motion labelled from the other end is the same phase
    # shifted by a constant; that must not be punished, a wrong speed must.
    cfg = small_config()
    batch = _batch([encode_item(*item("a", 2.0, 3), cfg.spec), encode_item(*item("b", 1.0, 2), cfg.spec)])
    same = float(cycle_loss(_outputs_for(batch), batch, 1.0, "rotation-invariant")[0])
    shifted = _outputs_for(batch, turn_offset=0.5)
    # Each recording gets its own best turn: shift only the second one.
    one_shifted = _outputs_for(batch)
    one_shifted[1] = shifted[1]
    assert float(cycle_loss(one_shifted, batch, 1.0, "rotation-invariant")[0]) == pytest.approx(same, abs=1e-4)
    assert float(cycle_loss(shifted, batch, 1.0, "rotation-invariant")[0]) == pytest.approx(same, abs=1e-4)
    assert float(cycle_loss(shifted, batch, 1.0)[0]) > same + 1.0             # the fixed-origin loss punishes it
    double_speed = _outputs_for(batch, rate=2.0)
    assert float(cycle_loss(double_speed, batch, 1.0, "rotation-invariant")[0]) > same + 0.5
    with pytest.raises(ContractError):
        cycle_loss(shifted, batch, 1.0, "something-else")


def test_phase_loss_choice_is_a_validated_config_field():
    raw = dict(small_config().raw)
    assert parse_cycle_config(raw).raw["training"].get("phaseLoss", "fixed-origin") == "fixed-origin"
    raw["training"] = {**raw["training"], "phaseLoss": "rotation-invariant"}
    assert parse_cycle_config(raw).raw["training"]["phaseLoss"] == "rotation-invariant"
    raw["training"] = {**raw["training"], "phaseLoss": "nope"}
    with pytest.raises(ContractError):
        parse_cycle_config(raw)
