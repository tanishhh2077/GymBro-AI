"""Offline per-rep measurements: phases, tempo and range of the main joint angle.

Given one recording's joint angles (`body-angles-2d`), its catalog entry (main
joint and whether the turnaround is the smallest or largest angle) and rep
boundaries from labels or a detector, each rep is reported in three groups:

- `given`: the boundaries (and any labelled turnaround) supplied as input;
- `observed`: how many of the rep's frames saw the main angle;
- `derived`: the turnaround, its hold, the time to and from it, the rep
  duration, the angle near the start, at the turnaround and near the end, the
  signed excursions to and from the turnaround, and the observed angle range.

A derived value the observations cannot support is unavailable with a reason
instead of a guess. Nothing is smoothed or interpolated: times come from the
trace, so a variable frame rate is respected. Angles are projected 2D
image-plane estimates with no ground truth here, so nothing in this module
claims angle accuracy. This module is offline tooling, not imported by the app.

Turnaround convention: the extreme observed angle, extended to every
neighbouring observation within `holdToleranceDeg` of it (a pause at the
turnaround); the turnaround time is the middle of that hold. It counts only
when the angle moves away from the extreme by at least the prominence (the
larger of `minProminenceDeg` and `minProminenceShare` of the rep's observed
range) on BOTH sides, with at least `minSideSeconds` on each side. A real rep
reverses by far more than pose jitter (a degree or two), so a one-sample
wobble, a rep that never reverses or a rep cut just after the turnaround is
reported as "no clear turnaround".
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
    # A gap between observations longer than this beside the turnaround means
    # the true turnaround may lie in the gap.
    "maxGapSeconds": 0.25,
    # The angle "at" a boundary is the nearest observation within this distance;
    # labels may also overrun the last frame by this much.
    "eventToleranceSeconds": 0.1,
    # A turnaround must stand out on both sides by max(floor, share of range).
    "minProminenceDeg": 5.0,
    "minProminenceShare": 0.25,
    "minSideSeconds": 0.1,
    # Observations this close to the extreme belong to the hold (a pause).
    "holdToleranceDeg": 2.0,
}
ANGLE_NOTE = ("Angles are projected 2D image-plane estimates of the main joint; they depend on camera position, "
              "are not anatomical range of motion, and have no ground truth here. Excursions are signed: positive "
              "means the angle moved toward the catalog's turnaround direction.")
MEASURES = ("turnaround", "turnaroundHoldSeconds", "repSeconds", "toTurnaroundSeconds", "returnSeconds",
            "angleAtStartDeg", "angleAtTurnaroundDeg", "angleAtEndDeg", "toTurnaroundExcursionDeg",
            "returnExcursionDeg", "observedRangeDeg")
PERCENTILE_METHOD = "statistics.quantiles(method='inclusive'); p25/p75 only when at least 4 values"

LOW_SHARE = "joint-observed-below-min-share"
NO_FRAMES = "no-frames-in-rep"
EDGE = "turnaround-at-rep-edge"
NO_CLEAR = "no-clear-turnaround"
GAP = "gap-beside-turnaround"
_TURN_KEYS = ("turnaround", "turnaroundHoldSeconds", "toTurnaroundSeconds", "returnSeconds", "angleAtTurnaroundDeg")


def _ok(value: float) -> dict[str, Any]:
    return {"value": value, "unavailable": None}


def _no(reason: str) -> dict[str, Any]:
    return {"value": None, "unavailable": reason}


def _params(params: Mapping[str, Any] | None) -> dict[str, float]:
    merged = {**DEFAULT_PARAMS, **(params or {})}
    for key, value in merged.items():
        if key not in DEFAULT_PARAMS:
            raise ContractError(f"params.{key}", "unknown parameter")
        if not finite(value) or value < 0 or (key in ("minObservedShare", "minProminenceShare") and value > 1):
            raise ContractError(f"params.{key}", f"must be a finite number in range, got {value!r}")
    return merged


def _angle_near(samples: Sequence[tuple[float, float | None]], t: float, tol: float) -> tuple[float, float] | None:
    """(sample time, angle) of the observation nearest to `t` within `tol`."""
    best: tuple[float, float, float] | None = None
    for time, value in samples:
        if value is None or abs(time - t) > tol:
            continue
        if best is None or abs(time - t) < best[0]:
            best = (abs(time - t), time, value)
    return None if best is None else (best[1], best[2])


def _turnaround(observed: list[tuple[float, float]], entry: Exercise, rep: Repetition,
                p: Mapping[str, float]) -> tuple[str | None, float, float, float]:
    """(reason or None, turnaround time, extreme angle, hold seconds)."""
    values = [v for _, v in observed]
    extreme = min(values) if entry.turnaround == "min" else max(values)
    i0 = i1 = values.index(extreme)
    while i0 > 0 and abs(values[i0 - 1] - extreme) <= p["holdToleranceDeg"]:
        i0 -= 1
    while i1 < len(values) - 1 and abs(values[i1 + 1] - extreme) <= p["holdToleranceDeg"]:
        i1 += 1
    turn_t = (observed[i0][0] + observed[i1][0]) / 2
    result = (turn_t, extreme, observed[i1][0] - observed[i0][0])
    if i0 == 0 or i1 == len(observed) - 1:
        return (EDGE, *result)
    prominence = max(p["minProminenceDeg"], p["minProminenceShare"] * (max(values) - min(values)))
    before = max(abs(v - extreme) for v in values[:i0])
    after = max(abs(v - extreme) for v in values[i1 + 1:])
    if (before < prominence or after < prominence
            or turn_t - rep.start < p["minSideSeconds"] or rep.end - turn_t < p["minSideSeconds"]):
        return (NO_CLEAR, *result)
    times = [t for t, _ in observed[i0 - 1:i1 + 2]]
    if any(b - a > p["maxGapSeconds"] for a, b in zip(times, times[1:])):
        return (GAP, *result)
    return (None, *result)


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
    angle_reason = NO_FRAMES if share is None else LOW_SHARE if share < p["minObservedShare"] else None

    derived: dict[str, Any] = {"repSeconds": _ok(rep.end - rep.start)}
    turn_reason = angle_reason
    if turn_reason is None:
        turn_reason, turn_t, turn_v, hold = _turnaround(observed, entry, rep, p)  # type: ignore[arg-type]
    if turn_reason is None:
        derived.update(turnaround=_ok(turn_t), turnaroundHoldSeconds=_ok(hold),
                       toTurnaroundSeconds=_ok(turn_t - rep.start), returnSeconds=_ok(rep.end - turn_t),
                       angleAtTurnaroundDeg=_ok(turn_v))
    else:
        derived.update({key: _no(turn_reason) for key in _TURN_KEYS})

    edge_angles: dict[str, float] = {}
    for name, t in (("start", rep.start), ("end", rep.end)):
        key = f"angleAt{name.capitalize()}Deg"
        found = None if angle_reason else _angle_near(samples, t, p["eventToleranceSeconds"])
        if found is None:
            derived[key] = _no(angle_reason or f"joint-not-observed-near-{name}")
        else:
            time, value = found
            derived[key] = {**_ok(value), "sampleTime": time, "outsideRep": not rep.start <= time <= rep.end}
            edge_angles[name] = value

    # Positive = the angle moved toward the catalog's turnaround direction.
    sign = 1.0 if entry.turnaround == "min" else -1.0
    for key, edge in (("toTurnaroundExcursionDeg", "start"), ("returnExcursionDeg", "end")):
        edge_field = derived[f"angleAt{edge.capitalize()}Deg"]
        if turn_reason is not None:
            derived[key] = _no(turn_reason)
        elif edge_field["unavailable"] is not None:
            derived[key] = _no(edge_field["unavailable"])
        else:
            derived[key] = _ok(sign * (edge_angles[edge] - turn_v))

    if angle_reason is None:
        values = [v for _, v in observed]
        derived["observedRangeDeg"] = _ok(max(values) - min(values))
    else:
        derived["observedRangeDeg"] = _no(angle_reason)
    return {"given": {"start": rep.start, "end": rep.end, "turnaround": rep.bottom},
            "observed": {"frames": len(inside), "observedFrames": len(observed), "share": share},
            "derived": {key: derived[key] for key in MEASURES}}


def _set_block(values: list[float], unavailable: int) -> dict[str, Any]:
    s = sorted(values)
    quartiles = statistics.quantiles(s, n=4, method="inclusive") if len(s) >= 4 else None
    return {"available": len(s), "unavailable": unavailable,
            "median": statistics.median(s) if s else None,
            "p25": quartiles[0] if quartiles else None, "p75": quartiles[2] if quartiles else None,
            "min": s[0] if s else None, "max": s[-1] if s else None}


def measure_recording(features: FeatureSequence, entry: Exercise, reps: Sequence[Repetition],
                      params: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """Every rep plus per-set medians and spread over reps whose measurement is
    available; unavailable reps are counted, never averaged in."""
    p = _params(params)
    channel = primary_channel(entry)
    samples = _channel_samples(features, {"channel": channel})
    measured = [measure_rep(features, entry, rep, p, samples) for rep in reps]
    summary = {}
    for key in MEASURES:
        values = [m["derived"][key]["value"] for m in measured if m["derived"][key]["unavailable"] is None]
        missing = len(measured) - len(values)
        # A turnaround is a time in the clip, so its median says nothing about the set.
        summary[key] = ({"available": len(values), "unavailable": missing} if key == "turnaround"
                        else _set_block(values, missing))
    return {"exercise": entry.id, "channel": channel, "side": features.side, "turnaroundDirection": entry.turnaround,
            "smoothing": "none", "params": p, "percentileMethod": PERCENTILE_METHOD, "angleNote": ANGLE_NOTE,
            "reps": measured, "set": summary}


def availability_summary(results: Sequence[tuple[str, Mapping[str, Any]]]) -> dict[str, Any]:
    """Per exercise: how often each measurement was available, and why not."""
    per: dict[str, dict[str, Any]] = {}
    for exercise, result in results:
        bucket = per.setdefault(exercise, {"reps": 0, "measures": {k: {"available": 0, "reasons": {}} for k in MEASURES}})
        for rep in result["reps"]:
            bucket["reps"] += 1
            for key in MEASURES:
                reason = rep["derived"][key]["unavailable"]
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
            turnaround = measured["derived"]["turnaround"]
            for b in (bucket, everything):
                if rep.bottom is None:
                    b["label"] += 1
                elif turnaround["unavailable"] is not None:
                    b["measure"] += 1
                else:
                    b["errors"].append(turnaround["value"] - rep.bottom)

    def block(b: dict[str, Any]) -> dict[str, Any]:
        return {**_turnaround_block(b["errors"], b["label"]), "skippedNotMeasured": b["measure"]}

    return {"overall": block(everything) if cases else None, "perExercise": {k: block(v) for k, v in sorted(per.items())}}


def run_rep_measures(in_dir: Path | str, out_dir: Path | str, *, boundaries: str = "labels",
                     reference_annotator: str | None = None, exercise_table: Path | str | None = None,
                     rule_config: Path | str | None = None, params: Mapping[str, Any] | None = None,
                     repo_root: Path | None = None) -> dict[str, Any]:
    """Measure every usable recording in a folder of app-saved pilot files.
    Rep boundaries come from the reference labels or from the rule detector.
    The same location checks as `pilot` apply to the input and the output; a
    recording that cannot be measured is left out with its reason."""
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
            features = EXTRACTORS["body-angles-2d"](prep.trace)
            if config is None:
                reps: Sequence[Repetition] = prep.reference.repetitions
            else:
                reps = relative_state_machine(features, prep.entry, config).repetitions
            result = measure_recording(features, prep.entry, reps, p)
        except ContractError as exc:
            excluded.append({"recordingId": rid, "file": None, "reason": exc.detail})
            continue
        recordings.append({"recordingId": rid, "boundariesFrom": boundaries, **result})
        results.append((prep.entry.id, result))
        if boundaries == "labels":
            timing_cases.append((prep.entry.id, reps, result))
    if not recordings:
        reasons = "; ".join(f"{e['recordingId'] or e['file']}: {e['reason']}" for e in excluded) or "no pilot files found"
        raise ContractError(str(in_dir), f"no usable recording ({reasons})")
    report = {
        "format": REPORT_FORMAT, "version": 1,
        "input": {"synthetic": synthetic, "location": input_location, "outputLocation": output_location["location"],
                  "recordingsFound": len(collected.recordings), "recordingsMeasured": len(recordings),
                  "boundaries": boundaries, "referenceAnnotator": reference_annotator},
        "params": p, "smoothing": "none", "percentileMethod": PERCENTILE_METHOD, "angleNote": ANGLE_NOTE,
        "availability": availability_summary(results),
        "labelTurnaround": label_turnaround_timing(timing_cases) if timing_cases else None,
        "recordings": recordings, "excluded": excluded,
    }
    write_json(Path(out_dir) / "rep-measures.json", report)
    return report
