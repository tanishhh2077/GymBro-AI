"""Compare the cycle-phase TCN with the relative state machine on one dataset.

Both methods are exercise-agnostic. The rule reads the main joint angle; the
TCN reads the feature set its config names, which carries the same angles. The
TCN is trained once per seed on the train partition only; both methods are
scored on the dev partition by the same `exercise_eval.score`. The test
partition is never read here, so it stays available for one final check.

No useful-improvement criterion has been accepted, so the report records
numbers and leaves the adoption decision pending. On a dataset whose split is
`recording-only`, the same person may appear in train and dev, which can
flatter a learned model; the report says so.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any, Mapping, Sequence

from ..contracts import ContractError, write_json
from ..evaluation.baselines import load_baseline_config
from ..evaluation.relative import DEFAULT_CONFIG_PATH, relative_state_machine
from ..exercises import Exercise
from .exercise_eval import UNOBSERVED_MAX_GAP_S, evidence_note, load_items, score

REPORT_FORMAT = "gymbro.cycle-experiment"
DEFAULT_TCN_CONFIG = Path(__file__).resolve().parent.parent.parent / "configs" / "tcn" / "cycle-v1.json"


def _scalars(result: dict[str, Any]) -> dict[str, Any]:
    overall = result["overall"]
    return {
        "normalizedCountError": overall["counts"]["normalizedCountError"],
        "offByOneAccuracy": overall["counts"]["offByOneAccuracy"],
        "eventF1": overall["events"]["rates"]["f1"],
        "matchedThroughUnobservedTime": overall["events"]["matchedThroughUnobservedTime"],
        "unavailableRecordings": overall["unavailableRecordings"],
        "perExercise": {eid: {"normalizedCountError": b["counts"]["normalizedCountError"],
                              "offByOneAccuracy": b["counts"]["offByOneAccuracy"],
                              "eventF1": b["events"]["rates"]["f1"], "recordings": b["counts"]["recordings"]}
                        for eid, b in result["perExercise"].items()},
    }


def _spread(values: Sequence[float | None]) -> dict[str, Any]:
    defined = [v for v in values if v is not None]
    return {"mean": sum(defined) / len(defined) if defined else None, "min": min(defined) if defined else None,
            "max": max(defined) if defined else None, "undefinedSeeds": len(values) - len(defined)}


def run_cycle_experiment(
    manifest_path: Path | str, split_path: Path | str, out_dir: Path | str, *, reference_annotator: str,
    tcn_config: Any = DEFAULT_TCN_CONFIG, baseline_config_path: Path | str = DEFAULT_CONFIG_PATH,
    seeds: Sequence[int] = (1, 2, 3), tolerance_s: float = 0.5,
    extra_exercises: Mapping[str, Exercise] | None = None, repo_root: Path | None = None,
) -> dict[str, Any]:
    # Imported here so the rest of the package works without PyTorch.
    from ..model.cycle_train import CycleConfig, load_cycle_config, predict_cycles, train_cycle_model

    if not seeds or len(set(seeds)) != len(seeds) or not all(isinstance(s, int) and not isinstance(s, bool) for s in seeds):
        raise ContractError("seeds", "need at least one distinct integer seed")
    config = tcn_config if isinstance(tcn_config, CycleConfig) else load_cycle_config(tcn_config)
    out = Path(out_dir)
    common = dict(reference_annotator=reference_annotator, extra_exercises=extra_exercises, repo_root=repo_root,
                  feature_set=config.spec.feature_set)
    manifest, split, train = load_items(manifest_path, split_path, "train", out_dir=out, **common)
    _, _, dev = load_items(manifest_path, split_path, "dev", **common)
    if not train or not dev:
        raise ContractError("split", "the experiment needs recordings in both train and dev")

    baseline_config = load_baseline_config(baseline_config_path)
    baseline = score(dev, {i.recording_id: relative_state_machine(i.features, i.entry, baseline_config) for i in dev},
                     tolerance_s)

    train_pairs = [(i.features, i.reference) for i in train]
    runs = []
    for seed in seeds:
        run = train_cycle_model(config, train_pairs, out / "tcn" / f"seed-{seed}", seed)
        identity = {"seed": seed, "trainRecordings": len(train_pairs)}
        result = score(dev, {i.recording_id: predict_cycles(run.model, config, i.features, identity) for i in dev}, tolerance_s)
        history = run.metadata["history"]
        runs.append({"seed": seed, "run": f"tcn/seed-{seed}", "initialTrainLoss": history[0]["trainLoss"],
                     "finalTrainLoss": history[-1]["trainLoss"], "scalars": _scalars(result), "result": result})

    keys = ("normalizedCountError", "offByOneAccuracy", "eventF1")
    report = {
        "format": REPORT_FORMAT, "version": 1,
        "dataset": {"datasetId": manifest.dataset_id, "synthetic": manifest.synthetic,
                    "participantSeparation": split["participantSeparation"], "referenceAnnotator": reference_annotator,
                    "trainRecordings": len(train), "devRecordings": len(dev), "scoredPartition": "dev",
                    "testPartitionRead": False},
        "configuration": {"toleranceSeconds": tolerance_s, "anchor": "end", "features": f"{config.spec.feature_set} v{config.spec.feature_version}",
                          "unobservedMaxGapSeconds": UNOBSERVED_MAX_GAP_S, "seeds": list(seeds),
                          "tcnConfig": config.raw, "baselineConfig": baseline_config},
        "baseline": {"method": baseline_config["method"], "scalars": _scalars(baseline), "result": baseline},
        "tcn": {"perSeed": runs, "acrossSeeds": {k: _spread([r["scalars"][k] for r in runs]) for k in keys}},
        "usefulImprovementCriterion": None,
        "decision": {"adoption": None, "status": "pending",
                     "note": "No useful-improvement criterion has been accepted, so these numbers cannot decide adoption."},
        "evidenceNote": evidence_note(manifest.synthetic, split["participantSeparation"]) + (
            "" if split["participantSeparation"] == "participant" else
            " The same person may appear in train and dev, which can favour a learned model over a fixed rule."),
    }
    write_json(out / "cycle-experiment.json", report)
    return report
