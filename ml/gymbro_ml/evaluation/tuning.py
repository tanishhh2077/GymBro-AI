"""Bounded grid tuning of a baseline on the development partition only
(gymbro.baseline-tuning v1).

Gate G3 allows tuning on development data and nothing else (R05/R06). This
harness enforces that rather than trusting the caller: if the features or
references it is given contain any recording from the split's test
partition, it refuses instead of quietly filtering, because a caller that
loaded test data into a tuning run has a pipeline bug worth stopping on.
Train recordings are ignored and listed.

Candidates are the Cartesian product of the grid (keys must already exist in
the base config's params, at most MAX_COMBINATIONS).

Objective. Without unobserved input it is micro F1. With `unobserved`
(per-recording intervals where the method's input was masked or had a long
gap, see observation.py) a match whose reference repetition overlaps
unobserved time is counted as a miss instead (TP - bridged, FN + bridged).
Otherwise a grid over, say, max_gap_s would favor joining observations across
hidden motion, which raises raw F1 whenever the guess lands near the truth.
This treats bridging and abstaining alike there, as the phase metrics do;
raw F1 and the bridged count are still reported per candidate.

Ranking: defined objective first, higher objective, fewer matches through
unobserved time, lower mean absolute end-boundary error, then the canonical
JSON of the candidate's params, so the choice never depends on dictionary or
grid order. No config is proposed when the best objective is None or 0.0.

Split validation. This module cannot check participant or session overlap
without the manifest. Pass `manifest` to run data.splits.validate_split
here; otherwise the caller must have validated the split, and the report
says it was not validated here. The chosen config is a new dict marked
"tuned-on-dev-unvalidated"; the result is a development result, not a test
result or a validated threshold.
"""
from __future__ import annotations

import copy
import itertools
import json
import math
from typing import Any, Callable, Mapping, Sequence

from ..contracts import (FORMAT_VERSION, Annotation, ContractError, DatasetManifest, FeatureSequence, Interval,
                         RepPredictions, finite)
from .metrics import ANCHORS, _check_unobserved, aggregate_results, evaluate_recording, rates

TUNING_REPORT_FORMAT = "gymbro.baseline-tuning"
MAX_COMBINATIONS = 500
OBJECTIVES = ("f1",)
TUNED_STATUS = "tuned-on-dev-unvalidated"
TUNING_NOTE = (
    "Parameters were selected on the development partition only. This is not a test result, a gate pass "
    "or a validated threshold; evaluate the chosen config once on the untouched test partition under a "
    "predeclared protocol before reporting it."
)

MethodFn = Callable[[FeatureSequence, dict[str, Any]], RepPredictions]


def _canonical(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, allow_nan=False)


def _partition(split: Any, name: str) -> list[str]:
    try:
        ids = split["partitions"][name]
    except (KeyError, TypeError) as exc:
        raise ContractError("split.partitions", f"missing partition {name!r}") from exc
    if not isinstance(ids, list) or not all(isinstance(i, str) and i for i in ids):
        raise ContractError(f"split.partitions.{name}", "must be a list of recording IDs")
    return ids


def _check_grid(grid: Any, base_params: dict[str, Any]) -> list[tuple[str, list[Any]]]:
    if not isinstance(grid, dict) or not grid:
        raise ContractError("grid", "must be a non-empty object of param name -> list of values")
    items = []
    total = 1
    for key in sorted(grid):
        if key not in base_params:
            raise ContractError(f"grid.{key}", f"unknown param {key!r}; base config params are {sorted(base_params)}")
        values = grid[key]
        if not isinstance(values, list):
            raise ContractError(f"grid.{key}", "values must be a list")
        if not values:
            raise ContractError(f"grid.{key}", "values list is empty")
        try:
            _canonical(values)
        except (TypeError, ValueError) as exc:
            raise ContractError(f"grid.{key}", f"values must be plain JSON data ({exc})") from exc
        total *= len(values)
        items.append((key, values))
    if total > MAX_COMBINATIONS:
        raise ContractError("grid", f"{total} combinations exceed the limit of {MAX_COMBINATIONS}")
    return items


def tune_baseline(
    method_fn: MethodFn,
    base_config: dict[str, Any],
    grid: dict[str, list[Any]],
    features: Mapping[str, FeatureSequence],
    references: Mapping[str, Annotation],
    split: dict[str, Any],
    tolerance_s: float,
    anchor: str = "end",
    objective: str = "f1",
    unobserved: Mapping[str, Sequence[Interval]] | None = None,
    manifest: DatasetManifest | None = None,
) -> dict[str, Any]:
    if objective not in OBJECTIVES:
        raise ContractError("objective", f"must be one of {OBJECTIVES}, got {objective!r}")
    if anchor not in ANCHORS:
        raise ContractError("anchor", f"must be one of {ANCHORS}, got {anchor!r}")
    if not finite(tolerance_s) or tolerance_s < 0:
        raise ContractError("tolerance", f"must be a finite number >= 0, got {tolerance_s!r}")
    if not isinstance(base_config, dict) or not isinstance(base_config.get("params"), dict):
        raise ContractError("base_config", "must be a baseline config with a params object")
    items = _check_grid(grid, base_config["params"])

    if manifest is not None:
        from ..data.splits import validate_split

        validate_split(split, manifest)
    dev, test = _partition(split, "dev"), _partition(split, "test")
    overlap = sorted(set(dev) & set(test))
    if overlap:
        raise ContractError("split", f"recordings in both dev and test partitions: {overlap}")
    leaked = sorted((set(features) | set(references) | set(unobserved or {})) & set(test))
    if leaked:
        raise ContractError("leakage", f"test-partition recordings were passed to tuning: {leaked}; "
                            "tuning must never see the test partition")
    dev_ids = sorted(set(dev) & (set(features) | set(references)))
    if not dev_ids:
        raise ContractError("dev", "features and references contain no dev-partition recordings")
    missing = sorted(set(dev_ids) - (set(features) & set(references)))
    if missing:
        raise ContractError("dev", f"dev recordings lack features or references: {missing}")
    for rid in dev_ids:
        if features[rid].recording_id != rid or references[rid].recording_id != rid:
            raise ContractError(f"dev[{rid!r}]", "mapping key does not match the record's recording ID")
    ignored = sorted((set(features) | set(references)) - set(dev_ids))
    if unobserved is not None:
        lacking = sorted(set(dev_ids) - set(unobserved))
        if lacking:
            raise ContractError("unobserved", f"dev recordings lack unobserved intervals: {lacking}; "
                                "pass an empty list for a recording with none")
        for rid in dev_ids:
            try:
                _check_unobserved(unobserved[rid])
            except ContractError as exc:
                raise ContractError(f"unobserved[{rid!r}]", exc.detail) from exc

    candidates = []
    for index, values in enumerate(itertools.product(*(v for _, v in items))):
        grid_values = {k: v for (k, _), v in zip(items, values)}
        config = copy.deepcopy(base_config)
        config["params"].update(copy.deepcopy(grid_values))
        entry: dict[str, Any] = {"index": index, "gridValues": grid_values, "params": config["params"]}
        try:
            results = [evaluate_recording(references[rid], method_fn(features[rid], config), tolerance_s, anchor,
                                          None if unobserved is None else unobserved[rid])
                       for rid in dev_ids]
        except ContractError as exc:
            entry.update(status="invalid", error=str(exc), objective=None, rawF1=None,
                         matchedThroughUnobservedTime=None, aggregate=None)
        else:
            agg = aggregate_results(results)
            bridged = agg["matchedThroughUnobservedTime"]
            if bridged is None:
                score = agg["rates"]["f1"]
            else:
                score = rates(agg["truePositives"] - bridged, agg["falsePositives"],
                              agg["falseNegatives"] + bridged)["f1"]
            entry.update(status="ok", objective=score, rawF1=agg["rates"]["f1"],
                         matchedThroughUnobservedTime=bridged, aggregate=agg)
        candidates.append(entry)

    def rank_key(c: dict[str, Any]) -> tuple:
        f1 = c["objective"]
        end_err = c["aggregate"]["timing"]["end"]["meanAbs"] if c["aggregate"] else None
        bridged = c["matchedThroughUnobservedTime"]
        return (
            f1 is None,
            -(f1 if f1 is not None else 0.0),
            bridged if bridged is not None else 0,
            end_err if end_err is not None else math.inf,
            _canonical(c["params"]),
        )

    for rank, c in enumerate(sorted(candidates, key=rank_key), start=1):
        c["rank"] = rank
    best = min(candidates, key=rank_key)
    if not best["objective"]:
        # None (no dev reference or prediction) or 0.0 (no match at all):
        # nothing worth proposing.
        chosen: dict[str, Any] = {"config": None, "candidateIndex": None,
                                  "reason": "no-candidate-with-positive-objective"}
    else:
        config = copy.deepcopy(base_config)
        config["params"] = copy.deepcopy(best["params"])
        config["methodVersion"] = f"{base_config.get('methodVersion')}-tuned-dev"
        config["status"] = TUNED_STATUS
        config["note"] = f"{base_config.get('note', '')} {TUNING_NOTE}".strip()
        chosen = {"config": config, "candidateIndex": best["index"], "reason": None}

    return {
        "format": TUNING_REPORT_FORMAT,
        "version": FORMAT_VERSION,
        "datasetId": split.get("datasetId"),
        "participantSeparation": split.get("participantSeparation"),
        "devRecordingIds": dev_ids,
        "ignoredNonDevRecordingIds": ignored,
        "baseConfig": copy.deepcopy(base_config),
        "grid": {k: v for k, v in items},
        "toleranceSeconds": tolerance_s,
        "anchor": anchor,
        "objective": objective,
        "objectiveDefinition": (
            "micro F1 with matches through unobserved input time counted as misses (TP' = TP - bridged, FN' = FN + bridged)"
            if unobserved is not None else "micro F1 (unobserved input not provided; bridged matches not identified)"),
        "unobservedInput": "provided" if unobserved is not None else "not-provided",
        "ranking": ("defined objective, then higher objective, then fewer matches through unobserved time, then lower "
                    "mean absolute end error, then canonical params JSON"),
        "splitValidatedAgainstManifest": manifest is not None,
        "splitValidationNote": (
            "validate_split ran against the given manifest" if manifest is not None else
            "no manifest given: participant/session overlap was not checked here; the caller must run "
            "data.splits.validate_split"),
        "candidates": candidates,
        "chosen": chosen,
        "note": TUNING_NOTE,
    }
