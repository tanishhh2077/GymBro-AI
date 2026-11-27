"""Offline per-rep measurements: phases, tempo and range of the main joint angle.

Given one recording's joint angles (`body-angles-2d`), its catalog entry (main
joint and whether the turnaround is the smallest or largest angle) and rep
boundaries from labels or a detector, each rep gets:

- raw observation: the share of its frames where the main angle was observed;
- derived measurements: the turnaround time (the most extreme observed angle),
  the time to and from it, the rep duration, the angle near the start, at the
  turnaround and near the end, the excursion to and from the turnaround, and
  the observed angle range.

A measurement that the observations cannot support is reported as unavailable
with a reason instead of a guessed value. Nothing is smoothed or interpolated:
times come from the trace, so a variable frame rate is respected. Angles are
projected 2D image-plane estimates; there is no ground truth for them here, so
nothing in this module claims angle accuracy. This module is offline tooling
and is not imported by the app.
"""
from __future__ import annotations

import statistics
from pathlib import Path
from typing import Any, Mapping, Sequence

from ..contracts import ContractError, FeatureSequence, Repetition, finite, write_json
from ..evaluation.baselines import _channel_samples
from ..exercises import Exercise, primary_channel

REPORT_FORMAT = "gymbro.rep-measures"
DEFAULT_PARAMS = {
    # Below this share of observed frames inside a rep, no angle measurement is made.
    "minObservedShare": 0.6,
    # A gap between observations longer than this beside the extreme sample means
    # the true turnaround may lie in the gap.
    "maxGapSeconds": 0.25,
    # The angle "at" a boundary is the nearest observation within this distance.
    "eventToleranceSeconds": 0.1,
}
ANGLE_NOTE = ("Angles are projected 2D image-plane estimates of the main joint; they depend on camera position, "
              "are not anatomical range of motion, and have no ground truth here.")
MEASURES = ("turnaround", "repSeconds", "toTurnaroundSeconds", "returnSeconds", "angleAtStartDeg",
            "angleAtTurnaroundDeg", "angleAtEndDeg", "toTurnaroundExcursionDeg", "returnExcursionDeg",
            "observedRangeDeg")

LOW_SHARE = "joint-observed-below-min-share"
NO_FRAMES = "no-frames-in-rep"
EDGE = "turnaround-at-rep-edge"
GAP = "gap-beside-turnaround"


def _ok(value: float) -> dict[str, Any]:
    return {"value": value, "unavailable": None}


def _no(reason: str) -> dict[str, Any]:
    return {"value": None, "unavailable": reason}


def _params(params: Mapping[str, Any] | None) -> dict[str, float]:
    merged = {**DEFAULT_PARAMS, **(params or {})}
    for key, value in merged.items():
        if key not in DEFAULT_PARAMS:
            raise ContractError(f"params.{key}", "unknown parameter")
        if not finite(value) or value < 0 or (key == "minObservedShare" and value > 1):
            raise ContractError(f"params.{key}", f"must be a finite number in range, got {value!r}")
    return merged


def _angle_near(samples: Sequence[tuple[float, float | None]], t: float, tol: float) -> float | None:
    best: tuple[float, float] | None = None
    for time, value in samples:
        if value is None or abs(time - t) > tol:
            continue
        if best is None or abs(time - t) < best[0]:
            best = (abs(time - t), value)
    return None if best is None else best[1]


def measure_rep(features: FeatureSequence, entry: Exercise, rep: Repetition,
                params: Mapping[str, Any] | None = None,
                samples: Sequence[tuple[float, float | None]] | None = None) -> dict[str, Any]:
    p = _params(params)
    if samples is None:
        samples = _channel_samples(features, {"channel": primary_channel(entry)})
    if not (finite(rep.start) and finite(rep.end)) or rep.end <= rep.start:
        raise ContractError("rep", f"end must be after start, got {rep.start!r}-{rep.end!r}")
    # Labels may end up to a frame after the last sampled frame (video length
    # versus the last decoded frame); a larger overrun means a different video.
    slack = p["eventToleranceSeconds"]
    if not samples or rep.start < samples[0][0] - slack or rep.end > samples[-1][0] + slack:
        raise ContractError("rep", f"{rep.start:.3f}-{rep.end:.3f} s lies outside the trace")

    inside = [(t, v) for t, v in samples if rep.start <= t <= rep.end]
    observed = [(t, v) for t, v in inside if v is not None]
    share = len(observed) / len(inside) if inside else None
    out: dict[str, Any] = {"start": rep.start, "end": rep.end, "givenTurnaround": rep.bottom,
                           "observedShare": share, "repSeconds": _ok(rep.end - rep.start)}

    if share is None:
        angle_reason: str | None = NO_FRAMES
    elif share < p["minObservedShare"]:
        angle_reason = LOW_SHARE
    else:
        angle_reason = None

    turn_reason = angle_reason
    turn_t = turn_v = None
    if turn_reason is None:
        pick = min if entry.turnaround == "min" else max
        k = observed.index(pick(observed, key=lambda s: s[1]))  # ties: earliest
        turn_t, turn_v = observed[k]
        if k == 0 or k == len(observed) - 1:
            turn_reason = EDGE
        else:
            before, after = observed[k - 1][0], observed[k + 1][0]
            if turn_t - before > p["maxGapSeconds"] or after - turn_t > p["maxGapSeconds"]:
                turn_reason = GAP
    if turn_reason is None:
        out["turnaround"] = _ok(turn_t)
        out["toTurnaroundSeconds"] = _ok(turn_t - rep.start)
        out["returnSeconds"] = _ok(rep.end - turn_t)
        out["angleAtTurnaroundDeg"] = _ok(turn_v)
    else:
        for key in ("turnaround", "toTurnaroundSeconds", "returnSeconds", "angleAtTurnaroundDeg"):
            out[key] = _no(turn_reason)

    ends: dict[str, float | None] = {}
    for name, t in (("start", rep.start), ("end", rep.end)):
        key = f"angleAt{name.capitalize()}Deg"
        if angle_reason is not None:
            out[key], ends[name] = _no(angle_reason), None
            continue
        value = _angle_near(samples, t, p["eventToleranceSeconds"])
        ends[name] = value
        out[key] = _ok(value) if value is not None else _no(f"joint-not-observed-near-{name}")

    for key, edge in (("toTurnaroundExcursionDeg", "start"), ("returnExcursionDeg", "end")):
        edge_field = out[f"angleAt{edge.capitalize()}Deg"]
        if turn_reason is not None:
            out[key] = _no(turn_reason)
        elif edge_field["unavailable"] is not None:
            out[key] = _no(edge_field["unavailable"])
        else:
            out[key] = _ok(abs(turn_v - ends[edge]))

    if angle_reason is None:
        values = [v for _, v in observed]
        out["observedRangeDeg"] = _ok(max(values) - min(values))
    else:
        out["observedRangeDeg"] = _no(angle_reason)
    return out


def _nearest_rank(sorted_values: list[float], percent: float) -> float:
    k = max(1, -(-int(percent * len(sorted_values)) // 100))
    return sorted_values[min(k, len(sorted_values)) - 1]


def _set_block(values: list[float], unavailable: int) -> dict[str, Any]:
    s = sorted(values)
    return {"available": len(s), "unavailable": unavailable,
            "median": statistics.median(s) if s else None,
            "p25": _nearest_rank(s, 25) if s else None, "p75": _nearest_rank(s, 75) if s else None,
            "min": s[0] if s else None, "max": s[-1] if s else None}


def measure_recording(features: FeatureSequence, entry: Exercise, reps: Sequence[Repetition],
                      params: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """Every rep plus per-set medians and spread (p25-p75) over reps whose
    measurement is available; unavailable reps are counted, never averaged in."""
    p = _params(params)
    channel = primary_channel(entry)
    samples = _channel_samples(features, {"channel": channel})
    measured = [measure_rep(features, entry, rep, p, samples) for rep in reps]
    summary = {}
    for key in MEASURES:
        values = [m[key]["value"] for m in measured if m[key]["unavailable"] is None]
        missing = len(measured) - len(values)
        # A turnaround is a time in the clip, so its median says nothing about the set.
        summary[key] = ({"available": len(values), "unavailable": missing} if key == "turnaround"
                        else _set_block(values, missing))
    return {"exercise": entry.id, "channel": channel, "side": features.side, "turnaroundDirection": entry.turnaround,
            "smoothing": "none", "params": p, "angleNote": ANGLE_NOTE, "reps": measured, "set": summary}


def availability_summary(results: Sequence[tuple[str, Mapping[str, Any]]]) -> dict[str, Any]:
    """Per exercise: how often each measurement was available, and why not."""
    per: dict[str, dict[str, Any]] = {}
    for exercise, result in results:
        bucket = per.setdefault(exercise, {"reps": 0, "measures": {k: {"available": 0, "reasons": {}} for k in MEASURES}})
        for rep in result["reps"]:
            bucket["reps"] += 1
            for key in MEASURES:
                reason = rep[key]["unavailable"]
                if reason is None:
                    bucket["measures"][key]["available"] += 1
                else:
                    reasons = bucket["measures"][key]["reasons"]
                    reasons[reason] = reasons.get(reason, 0) + 1
    for bucket in per.values():
        for m in bucket["measures"].values():
            m["share"] = m["available"] / bucket["reps"] if bucket["reps"] else None
    return dict(sorted(per.items()))


def label_turnaround_timing(cases: Sequence[tuple[str, Sequence[Repetition], Mapping[str, Any]]]) -> dict[str, Any]:
    """Measured turnaround minus the labelled Bottom on the SAME labelled rep
    (boundaries taken from the labels), per exercise. Labels marked not visible
    and reps whose turnaround could not be measured are skipped and counted."""
    from ..experiments.pilot import _turnaround_block

    per: dict[str, dict[str, Any]] = {}
    everything: dict[str, Any] = {"errors": [], "label": 0, "measure": 0}
    for exercise, reps, result in cases:
        bucket = per.setdefault(exercise, {"errors": [], "label": 0, "measure": 0})
        for rep, measured in zip(reps, result["reps"], strict=True):
            for b in (bucket, everything):
                if rep.bottom is None:
                    b["label"] += 1
                elif measured["turnaround"]["unavailable"] is not None:
                    b["measure"] += 1
                else:
                    b["errors"].append(measured["turnaround"]["value"] - rep.bottom)

    def block(b: dict[str, Any]) -> dict[str, Any]:
        return {**_turnaround_block(b["errors"], b["label"]), "skippedNotMeasured": b["measure"]}

    return {"overall": block(everything) if cases else None, "perExercise": {k: block(v) for k, v in sorted(per.items())}}


def run_rep_measures(in_dir: Path | str, out_dir: Path | str, *, boundaries: str = "labels",
                     reference_annotator: str | None = None, exercise_table: Path | str | None = None,
                     rule_config: Path | str | None = None, params: Mapping[str, Any] | None = None,
                     repo_root: Path | None = None) -> dict[str, Any]:
    """Measure every usable recording in a folder of app-saved pilot files.
    Rep boundaries come from the reference labels or from the rule detector.
    The same location checks as `pilot` apply to the input and the output."""
    from ..data.privacy import check_output_location
    from ..evaluation.baselines import load_baseline_config
    from ..evaluation.relative import relative_state_machine
    from ..experiments.exercise_eval import EXTRACTORS
    from ..experiments.pilot import DEFAULT_RULE_CONFIG, _gather, prepare

    if boundaries not in ("labels", "rule"):
        raise ContractError("boundaries", f"must be 'labels' or 'rule', got {boundaries!r}")
    p = _params(params)
    collected, synthetic, input_location = _gather(in_dir, exercise_table, repo_root)
    output_location = check_output_location(Path(out_dir), synthetic, repo_root)
    excluded = [{"recordingId": None, **x} for x in collected.problems]
    config = load_baseline_config(rule_config or DEFAULT_RULE_CONFIG) if boundaries == "rule" else None
    recordings, results, timing_cases = [], [], []
    for rid in sorted(collected.recordings):
        try:
            prep = prepare(rid, collected.recordings[rid], reference_annotator)
        except ContractError as exc:
            excluded.append({"recordingId": rid, "file": None, "reason": exc.detail})
            continue
        features = EXTRACTORS["body-angles-2d"](prep.trace)
        if config is None:
            reps: Sequence[Repetition] = prep.reference.repetitions
        else:
            prediction = relative_state_machine(features, prep.entry, config)
            reps = prediction.repetitions
        result = measure_recording(features, prep.entry, reps, p)
        recordings.append({"recordingId": rid, "boundariesFrom": boundaries, **result})
        results.append((prep.entry.id, result))
        if boundaries == "labels":
            timing_cases.append((prep.entry.id, reps, result))
    if not recordings:
        raise ContractError(str(in_dir), "no usable recording")
    report = {
        "format": REPORT_FORMAT, "version": 1,
        "input": {"synthetic": synthetic, "location": input_location, "outputLocation": output_location["location"],
                  "recordingsFound": len(collected.recordings), "recordingsMeasured": len(recordings),
                  "boundaries": boundaries, "referenceAnnotator": reference_annotator},
        "params": p, "smoothing": "none", "angleNote": ANGLE_NOTE,
        "availability": availability_summary(results),
        "labelTurnaround": label_turnaround_timing(timing_cases) if timing_cases else None,
        "recordings": recordings, "excluded": excluded,
    }
    write_json(Path(out_dir) / "rep-measures.json", report)
    return report
