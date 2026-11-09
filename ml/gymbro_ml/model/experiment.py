"""E7 mechanics experiment: train the compact TCN and summarize dev results.

`run_synthetic_experiment` takes (FeatureSequence, Annotation) pairs so the
coordinator's pipeline can pass real participant-separated splits later. The
command-line entry generates its own clearly synthetic sinusoid sequences:

    python -m gymbro_ml.model.experiment --config configs/tcn/tiny-v1.json --out runs/tcn-synthetic

Every number it prints describes how well the model fits the generator. It is
not bench-press accuracy, not a comparison with the baseline and not a G4
decision.
"""
from __future__ import annotations

import argparse
from pathlib import Path
from typing import Any, Sequence

from ..contracts import write_json
from .synthetic import SyntheticSpec, make_synthetic_items
from .train import EVIDENCE_NOTE, Item, load_config, train_model

SUMMARY_FORMAT = "gymbro.tcn-experiment-summary"


def run_synthetic_experiment(items_train: Sequence[Item], items_dev: Sequence[Item], config_path: Path | str,
                             out_dir: Path | str) -> dict[str, Any]:
    """Train with the config, evaluate dev over non-ignored frames and write summary.json."""
    config = load_config(config_path)
    result = train_model(config, items_train, items_dev, out_dir)
    meta = result.metadata
    kinds = sorted({ann.provenance.kind for _, ann in [*items_train, *items_dev]})
    summary = {
        "format": SUMMARY_FORMAT,
        "version": 1,
        "status": meta["status"],
        "evidenceNote": EVIDENCE_NOTE,
        "provenanceKinds": kinds,
        "config": config.name,
        "seed": config.seed,
        "parameterCount": meta["parameterCount"],
        "receptiveFieldFrames": meta["receptiveFieldFrames"],
        "trainRecordings": len(items_train),
        "devRecordings": len(items_dev),
        "initialTrainLoss": meta["initialTrainLoss"],
        "finalTrainLoss": meta["finalTrain"]["loss"],
        "dev": meta["finalDev"],
        "metadata": result.metadata_path.name,
        "checkpoint": result.checkpoint_path.name,
    }
    write_json(Path(out_dir) / "summary.json", summary)
    return summary


def synthetic_split(train_count: int, dev_count: int, seed: int) -> tuple[list[Item], list[Item]]:
    """Separate generator seeds and ID prefixes keep train and dev recordings disjoint.
    Dev adds frame-time jitter, missing frames/channels and an unknown interval."""
    train = make_synthetic_items(train_count, seed, prefix="syn-train", spec=SyntheticSpec(missing_frame_rate=0.03))
    dev_spec = SyntheticSpec(frame_jitter=0.3, missing_frame_rate=0.08, missing_channel_rate=0.05,
                             unknown_interval=(0.2, 0.4))
    dev = make_synthetic_items(dev_count, seed + 1, prefix="syn-dev", spec=dev_spec)
    return train, dev


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--config", required=True, help="gymbro.tcn-config JSON file")
    parser.add_argument("--out", required=True, help="output folder (use ml/runs/, which Git ignores)")
    parser.add_argument("--train-count", type=int, default=16)
    parser.add_argument("--dev-count", type=int, default=4)
    parser.add_argument("--data-seed", type=int, default=1)
    args = parser.parse_args(argv)
    if args.train_count < 1 or args.dev_count < 0:
        parser.error("--train-count must be >= 1 and --dev-count >= 0")
    train, dev = synthetic_split(args.train_count, args.dev_count, args.data_seed)
    summary = run_synthetic_experiment(train, dev, args.config, args.out)
    print(f"SYNTHETIC DATA ONLY - {summary['evidenceNote']}")
    print(f"train loss {summary['initialTrainLoss']:.4f} -> {summary['finalTrainLoss']:.4f}")
    if summary["dev"] and summary["dev"]["countedFrames"]:
        recall = ", ".join(f"{k} {v:.3f}" if v is not None else f"{k} n/a" for k, v in summary["dev"]["perClassRecall"].items())
        acc = summary["dev"]["frameAccuracy"]
        print(f"synthetic dev frame accuracy {acc:.3f} over {summary['dev']['countedFrames']} frames; recall: {recall}")
    print(f"wrote {Path(args.out) / 'summary.json'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
