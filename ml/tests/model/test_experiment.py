import json
from pathlib import Path

import pytest

pytest.importorskip("torch")

from gymbro_ml.contracts import PHASE_LABELS  # noqa: E402
from gymbro_ml.model.experiment import main, run_synthetic_experiment, synthetic_split  # noqa: E402

TINY = Path(__file__).resolve().parents[2] / "configs" / "tcn" / "tiny-v1.json"


def test_synthetic_split_is_disjoint_and_labeled():
    train, dev = synthetic_split(3, 2, seed=4)
    assert not {fs.recording_id for fs, _ in train} & {fs.recording_id for fs, _ in dev}
    assert {a.provenance.kind for _, a in [*train, *dev]} == {"synthetic"}


def test_run_synthetic_experiment_writes_labeled_summary(tmp_path):
    train, dev = synthetic_split(4, 2, seed=4)
    summary = run_synthetic_experiment(train, dev, TINY, tmp_path)
    on_disk = json.loads((tmp_path / "summary.json").read_text(encoding="utf-8"))
    assert on_disk == summary
    assert summary["status"] == "synthetic-mechanics-only" and summary["provenanceKinds"] == ["synthetic"]
    assert set(summary["dev"]["perClassRecall"]) == set(PHASE_LABELS)
    assert 0.0 <= summary["dev"]["frameAccuracy"] <= 1.0
    assert (tmp_path / "metadata.json").exists() and (tmp_path / "checkpoint.pt").exists()


def test_cli_runs_and_says_synthetic(tmp_path, capsys):
    assert main(["--config", str(TINY), "--out", str(tmp_path), "--train-count", "3", "--dev-count", "1"]) == 0
    out = capsys.readouterr().out
    assert out.startswith("SYNTHETIC DATA ONLY") and "synthetic dev frame accuracy" in out
