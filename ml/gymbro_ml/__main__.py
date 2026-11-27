"""Command line: run from the ml/ folder as `python -m gymbro_ml <command>`."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .contracts import ContractError, write_json


def _cmd_synth(args: argparse.Namespace) -> int:
    from .data.synthetic import generate_dataset

    manifest = generate_dataset(Path(args.out), seed=args.seed)
    print(f"synthetic dataset written: {manifest}")
    return 0


def _cmd_validate(args: argparse.Namespace) -> int:
    from .data.annotations import load_annotation
    from .data.manifest import load_manifest, resolve_path
    from .data.privacy import check_dataset_location, check_file_provenance
    from .data.splits import load_split, validate_split
    from .features.pose_trace import load_pose_trace

    manifest = load_manifest(Path(args.manifest), check_files=True)
    check_dataset_location(manifest, Path(args.manifest))
    for rec in manifest.recordings:
        trace = load_pose_trace(resolve_path(manifest, rec.pose_trace))
        check_file_provenance(rec, trace.provenance, rec.pose_trace)
        for rel in rec.annotations:
            check_file_provenance(rec, load_annotation(resolve_path(manifest, rel)).provenance, rel)
    if args.split:
        validate_split(load_split(args.split), manifest)
    print(f"valid: {len(manifest.recordings)} recordings in {manifest.dataset_id}"
          + (" with a separated split" if args.split else ""))
    return 0


def _cmd_pipeline(args: argparse.Namespace) -> int:
    from .pipeline import PipelineOptions, run_pipeline

    out = Path(args.out)
    if args.synthetic:
        from .data.synthetic import generate_dataset

        manifest = generate_dataset(out / "dataset", seed=args.seed)
    elif args.manifest:
        manifest = Path(args.manifest)
    else:
        raise ContractError("arguments", "give --manifest PATH or --synthetic")
    summary = run_pipeline(PipelineOptions(
        manifest=manifest, out_dir=out, reference_annotator=args.reference_annotator,
        split_seed=args.seed, tolerance_s=args.tolerance, anchor=args.anchor,
        allow_unknown_participants=args.allow_unknown_participants,
        split_file=Path(args.split) if args.split else None,
        evaluate_test=args.evaluate_test, train_tcn=args.tcn,
    ))
    digest = {
        "evaluation": {k: {key: v.get(key) for key in ("referenceCount", "predictedCount", "truePositives", "falsePositives",
                                         "falseNegatives", "sumAbsCountError", "matchedThroughUnobservedTime",
                                         "rates")}
                       for k, v in summary["evaluation"].items()},
        "split": {k: len(v) for k, v in summary["split"].items()},
        "evidenceNote": summary["evidenceNote"],
    }
    print(json.dumps(digest, indent=2, sort_keys=True))
    print(f"full reports written under {out}")
    return 0


def _cmd_agreement(args: argparse.Namespace) -> int:
    from .data.annotations import load_annotation
    from .data.privacy import check_output_location
    from .evaluation.agreement import annotation_agreement

    a, b = load_annotation(args.a), load_annotation(args.b)
    report = annotation_agreement(a, b, args.tolerance, anchor=args.anchor)
    if args.out:
        # Annotator timings of human recordings are personal data too.
        synthetic = a.provenance.kind == "synthetic" and b.provenance.kind == "synthetic"
        check_output_location(Path(args.out), synthetic)
        write_json(args.out, report)
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0


def _cmd_pilot(args: argparse.Namespace) -> int:
    from .experiments.pilot import DEFAULT_RULE_CONFIG, run_pilot

    report = run_pilot(args.in_dir, args.out, reference_annotator=args.reference_annotator,
                       exercise_table=args.exercises, rule_config=args.rule_config or DEFAULT_RULE_CONFIG,
                       checkpoint=args.checkpoint, tolerance_s=args.tolerance)
    found, scored = report["input"]["recordingsFound"], report["input"]["recordingsScored"]
    unreadable = report["input"]["unreadableFiles"]
    print(f"scored {scored} of {found} video(s); {unreadable} unreadable file(s) (reasons in the summary)")
    print(f"wrote {Path(args.out) / 'pilot-summary.md'} and pilot-report.json")
    return 0


def _cmd_pilot_progress(args: argparse.Namespace) -> int:
    from .experiments.pilot import pilot_progress, progress_markdown

    report = pilot_progress(args.in_dir, out_dir=args.out, reference_annotator=args.reference_annotator,
                            exercise_table=args.exercises)
    print(progress_markdown(report))
    if args.out:
        print(f"wrote {Path(args.out) / 'pilot-progress.md'}")
    return 0


def _cmd_rep_measures(args: argparse.Namespace) -> int:
    from .measurements.rep_measures import run_rep_measures

    report = run_rep_measures(args.in_dir, args.out, boundaries=args.boundaries,
                              reference_annotator=args.reference_annotator, exercise_table=args.exercises,
                              rule_config=args.rule_config)
    found, measured = report["input"]["recordingsFound"], report["input"]["recordingsMeasured"]
    print(f"measured {measured} of {found} video(s) with {args.boundaries} boundaries")
    print(f"wrote {Path(args.out) / 'rep-measures.json'}")
    return 0


def _cmd_annotation_csv(args: argparse.Namespace) -> int:
    from .contracts import Provenance
    from .data.annotation_csv import load_annotation_csv
    from .data.annotations import annotation_to_json
    from .data.privacy import check_output_location

    check_output_location(Path(args.out), args.provenance_kind == "synthetic")
    annotation = load_annotation_csv(
        args.csv, recording_id=args.recording_id, annotator_id=args.annotator_id,
        rubric_version=args.rubric_version,
        provenance=Provenance(args.provenance_kind, args.source, args.consent_ref, None),
        blind=args.blind, model_assisted=args.model_assisted,
    )
    write_json(args.out, annotation_to_json(annotation))
    print(f"annotation written: {args.out} ({len(annotation.repetitions)} repetitions, "
          f"{len(annotation.unknown)} unknown intervals)")
    return 0


def _cmd_sampling(args: argparse.Namespace) -> int:
    from .experiments.sampling import run_sampling_sensitivity

    report = run_sampling_sensitivity(
        Path(args.manifest), Path(args.out), rates=tuple(args.rates), tolerance_s=args.tolerance,
        anchor=args.anchor, reference_annotator=args.reference_annotator,
        split_path=Path(args.split) if args.split else None,
    )
    print(json.dumps({"conditions": len(report["conditions"]), "evidenceNote": report["evidenceNote"]}, indent=2))
    print(f"report written under {args.out}")
    return 0


def _cmd_compare(args: argparse.Namespace) -> int:
    from .experiments.model_comparison import run_model_comparison

    report = run_model_comparison(Path(args.manifest), Path(args.split), Path(args.out), Path(args.config))
    print(json.dumps({"decision": report["decision"], "status": report["status"]}, indent=2, sort_keys=True))
    print(f"report written: {Path(args.out) / 'model-comparison.json'}")
    return 0


def _cmd_extract_pose(args: argparse.Namespace) -> int:
    from .contracts import Provenance
    from .data.privacy import check_output_location
    from .extract.video import extract_pose_trace
    from .features.pose_trace import pose_trace_to_json

    source, out = Path(args.video), Path(args.out)
    check_output_location(out, args.provenance_kind == "synthetic")
    try:
        same_file = source.resolve() == out.resolve() or (out.exists() and source.exists() and source.samefile(out))
    except OSError as exc:
        raise ContractError("output", "cannot check whether output aliases the source video") from exc
    if same_file:
        raise ContractError("output", "must not overwrite the source video (including filesystem aliases)")
    trace = extract_pose_trace(
        args.video, recording_id=args.recording_id,
        provenance=Provenance(args.provenance_kind, args.source, args.consent_ref),
    )
    write_json(args.out, pose_trace_to_json(trace))
    print(f"pose trace written: {args.out} ({len(trace.frames)} observations)")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="gymbro_ml", description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("extract-pose", help="extract a local MP4 with the shipped pose model (optional CPU tooling)")
    p.add_argument("video")
    p.add_argument("--out", required=True)
    p.add_argument("--recording-id", required=True)
    p.add_argument("--provenance-kind", required=True, choices=("synthetic", "consented-private", "public-licensed", "public-unlicensed"))
    p.add_argument("--source", required=True)
    p.add_argument("--consent-ref", help="required for consented-private: the consent record identifier")
    p.set_defaults(func=_cmd_extract_pose)

    p = sub.add_parser("synth", help="write a deterministic synthetic dataset")
    p.add_argument("--out", required=True)
    p.add_argument("--seed", type=int, default=0)
    p.set_defaults(func=_cmd_synth)

    p = sub.add_parser("validate", help="validate a manifest, its traces/annotations and optional split")
    p.add_argument("--manifest", required=True)
    p.add_argument("--split")
    p.set_defaults(func=_cmd_validate)

    p = sub.add_parser("pipeline", help="validate, split, extract features, run baselines and write reports")
    p.add_argument("--out", required=True)
    p.add_argument("--manifest")
    p.add_argument("--synthetic", action="store_true", help="generate the synthetic dataset into OUT/dataset first")
    p.add_argument("--split", help="use this split file instead of creating one")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--reference-annotator", default="syn-annotator-a")
    p.add_argument("--tolerance", type=float, default=0.25, help="event matching tolerance in seconds")
    p.add_argument("--anchor", choices=("end", "bottom"), default="end")
    p.add_argument("--allow-unknown-participants", action="store_true")
    p.add_argument("--evaluate-test", action="store_true",
                   help="also score the locked test partition (do not use while tuning)")
    p.add_argument("--tcn", action="store_true", help="train the compact TCN on train and score it on dev (needs PyTorch)")
    p.set_defaults(func=_cmd_pipeline)

    p = sub.add_parser("agreement", help="compare two independently supplied annotation files")
    p.add_argument("a")
    p.add_argument("b")
    p.add_argument("--tolerance", type=float, default=0.25)
    p.add_argument("--anchor", choices=("end", "bottom"), default="end")
    p.add_argument("--out")
    p.set_defaults(func=_cmd_agreement)

    p = sub.add_parser("pilot", help="score the detectors on pose traces and labels saved from the app (see PILOT_GUIDE.md)")
    p.add_argument("--in", dest="in_dir", required=True, help="folder holding the saved app files (searched recursively)")
    p.add_argument("--out", required=True)
    p.add_argument("--reference-annotator", help="whose labels grade the detectors when a video has several")
    p.add_argument("--exercises", help="CSV with recording_id,exercise for videos saved without an exercise")
    p.add_argument("--rule-config", help="rule detector config (default: relative-state-machine-v2)")
    p.add_argument("--checkpoint", help="also score this saved network (needs PyTorch)")
    p.add_argument("--tolerance", type=float, default=0.5, help="rep-end matching tolerance in seconds")
    p.set_defaults(func=_cmd_pilot)

    p = sub.add_parser("pilot-progress", help="count pilot videos and labels per exercise without scoring (see PILOT_GUIDE.md)")
    p.add_argument("--in", dest="in_dir", required=True, help="folder holding the saved app files (searched recursively)")
    p.add_argument("--out", help="also write pilot-progress.md here")
    p.add_argument("--reference-annotator", help="report videos missing this annotator's usable labels")
    p.add_argument("--exercises", help="CSV with recording_id,exercise for videos saved without an exercise")
    p.set_defaults(func=_cmd_pilot_progress)

    p = sub.add_parser("rep-measures", help="offline per-rep phases, tempo and joint-angle range for saved app files")
    p.add_argument("--in", dest="in_dir", required=True, help="folder holding the saved app files (searched recursively)")
    p.add_argument("--out", required=True)
    p.add_argument("--boundaries", choices=("labels", "rule"), default="labels",
                   help="take rep start and end from the reference labels or from the rule detector")
    p.add_argument("--reference-annotator", help="whose labels to use when a video has several")
    p.add_argument("--exercises", help="CSV with recording_id,exercise for videos saved without an exercise")
    p.add_argument("--rule-config", help="rule detector config for --boundaries rule (default: v2)")
    p.set_defaults(func=_cmd_rep_measures)

    p = sub.add_parser("annotation-from-csv", help="convert an annotator's time_s,event[,note] marks to a validated annotation")
    p.add_argument("csv")
    p.add_argument("--out", required=True)
    p.add_argument("--recording-id", required=True)
    p.add_argument("--annotator-id", required=True, help="pseudonymous annotator ID")
    p.add_argument("--rubric-version", required=True)
    p.add_argument("--provenance-kind", required=True, choices=("synthetic", "consented-private", "public-licensed", "public-unlicensed"))
    p.add_argument("--source", required=True)
    p.add_argument("--consent-ref", help="required for consented-private: the consent record identifier")
    p.add_argument("--blind", action=argparse.BooleanOptionalAction, required=True)
    p.add_argument("--model-assisted", action=argparse.BooleanOptionalAction, required=True)
    p.set_defaults(func=_cmd_annotation_csv)

    p = sub.add_parser("sampling", help="measure how lower sampling rates shift baseline events (R07)")
    p.add_argument("--manifest", required=True)
    p.add_argument("--out", required=True)
    scope = p.add_mutually_exclusive_group(required=True)
    scope.add_argument("--split", help="score only this split's dev partition")
    scope.add_argument("--all-recordings", action="store_true",
                       help="score every recording, including any test partition (not while choosing settings)")
    p.add_argument("--rates", type=float, nargs="+", default=[30, 15, 10])
    p.add_argument("--reference-annotator", default="syn-annotator-a")
    p.add_argument("--tolerance", type=float, default=0.25)
    p.add_argument("--anchor", choices=("end", "bottom"), default="end")
    p.set_defaults(func=_cmd_sampling)

    p = sub.add_parser("compare", help="train the TCN over several seeds and compare it with baselines on dev (needs PyTorch)")
    p.add_argument("--manifest", required=True)
    p.add_argument("--split", required=True, help="split file, for example OUT/split.json from a pipeline run")
    p.add_argument("--out", required=True)
    p.add_argument("--config", default=str(Path(__file__).resolve().parent.parent / "configs" / "experiments" / "model-comparison-v2.json"))
    p.set_defaults(func=_cmd_compare)

    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except ContractError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
