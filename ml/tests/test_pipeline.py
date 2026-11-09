"""End-to-end checks of the integrated offline workflow on the synthetic dataset.

These verify that the modules fit together and that the run is reproducible
and leakage-guarded. The synthetic numbers are mechanics checks, not accuracy.
"""
import json
from pathlib import Path

import pytest

from gymbro_ml.__main__ import main
from gymbro_ml.contracts import ContractError, load_json, write_json
from gymbro_ml.data.manifest import load_manifest
from gymbro_ml.data.synthetic import generate_dataset
from gymbro_ml.pipeline import PipelineOptions, run_pipeline


@pytest.fixture(scope="module")
def dataset(tmp_path_factory) -> Path:
    return generate_dataset(tmp_path_factory.mktemp("ds") / "dataset", seed=0)


def _run(manifest: Path, out: Path, **kw) -> dict:
    return run_pipeline(PipelineOptions(manifest=manifest, out_dir=out, reference_annotator="syn-annotator-a", **kw))


def _tree(root: Path) -> dict[str, bytes]:
    return {p.relative_to(root).as_posix(): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}


def test_split_keeps_each_participant_in_one_partition(dataset, tmp_path):
    summary = _run(dataset, tmp_path / "run")
    manifest = load_manifest(dataset)
    owner = {r.recording_id: r.participant_id for r in manifest.recordings}
    seen: dict[str, str] = {}
    for partition, ids in summary["split"].items():
        for rid in ids:
            assert seen.setdefault(owner[rid], partition) == partition
    assert summary["dataset"]["participantSeparation"] == "participant"
    assert sorted(sum(summary["split"].values(), [])) == sorted(owner)


def test_test_partition_is_scored_only_on_request(dataset, tmp_path):
    default = _run(dataset, tmp_path / "default")
    assert default["evaluatedPartitions"] == ["dev"]
    assert not list((tmp_path / "default" / "evaluation").glob("*-test.json"))
    explicit = _run(dataset, tmp_path / "explicit", evaluate_test=True)
    assert explicit["evaluatedPartitions"] == ["dev", "test"]
    assert (tmp_path / "explicit" / "evaluation" / "state-machine-test.json").exists()


def test_reports_are_byte_identical_across_runs(dataset, tmp_path):
    _run(dataset, tmp_path / "a")
    _run(dataset, tmp_path / "b")
    a, b = _tree(tmp_path / "a"), _tree(tmp_path / "b")
    assert a.keys() == b.keys() and a == b


def test_reports_label_synthetic_evidence_and_unvalidated_configs(dataset, tmp_path):
    summary = _run(dataset, tmp_path / "run")
    assert "not real-lifter accuracy" in summary["evidenceNote"]
    report = load_json(tmp_path / "run" / "evaluation" / "state-machine-dev.json")
    assert report["configuration"]["params"]["status"] == "unvalidated-defaults"
    assert report["dataset"]["synthetic"] is True and report["complete"] is True


def test_partial_cycle_separates_raw_peaks_from_state_machine(dataset, tmp_path):
    # syn-p02-s1-r1 contains a lowered-then-returned partial cycle that is not a
    # repetition. The raw peak counter counts it; the state machine must not.
    _run(dataset, tmp_path / "run", evaluate_test=True)
    rid = "syn-p02-s1-r1"
    found = {}
    for method in ("peak-count", "state-machine"):
        for partition in ("dev", "test"):
            report = load_json(tmp_path / "run" / "evaluation" / f"{method}-{partition}.json")
            for rec in report["perRecording"]:
                if rec["recordingId"] == rid:
                    found[method] = rec
    assert found["peak-count"]["predictedCount"] == found["peak-count"]["referenceCount"] + 1
    # The state machine invents nothing; its only shortfall is the repetition it
    # abstained on during the missing-pose interval (see the next test).
    sm = found["state-machine"]
    assert sm["falsePositives"] == 0
    assert sm["predictedCount"] == sm["referenceCount"] - sm["missedInUnavailable"]


def test_state_machine_abstains_through_the_dev_pose_gap(dataset, tmp_path):
    # syn-p02-s1-r1 (dev for split seed 0) has no pose for frames 255-269
    # (8.5-8.967 s) inside reference repetition index 3. The validity-aware
    # baseline must not bridge that hidden motion: it reports the time as
    # unavailable and the repetition as missed there, not as a guess.
    _run(dataset, tmp_path / "run")
    report = load_json(tmp_path / "run" / "evaluation" / "state-machine-dev.json")
    rec = next(r for r in report["perRecording"] if r["recordingId"] == "syn-p02-s1-r1")
    assert (rec["truePositives"], rec["falseNegatives"], rec["missedInUnavailable"]) == (4, 1, 1)
    assert rec["unmatchedReference"] == [3]
    preds = load_json(tmp_path / "run" / "predictions" / "state-machine" / "syn-p02-s1-r1.json")
    assert any(u["start"] <= 8.5 and u["end"] >= 8.966 for u in preds["unavailable"])


def test_agreement_reports_the_known_annotator_b_omission(dataset, tmp_path):
    _run(dataset, tmp_path / "run")
    agreement = load_json(tmp_path / "run" / "agreement.json")["recordings"]
    assert len(agreement) == 8
    report = agreement["syn-p02-s1-r2/syn-annotator-b"]
    # The generator omits annotator-a's repetition index 2 from annotator-b and
    # shifts B's times by +0.04 s (start), -0.03 s (bottom), +0.02 s (end).
    assert report["criteria"] is None
    assert (report["counts"], report["matched"], report["onlyInA"], report["onlyInB"]) == ({"a": 6, "b": 5}, 5, 1, 0)
    assert 2 not in [m["aIndex"] for m in report["matches"]]
    for event, offset in (("start", 0.04), ("bottom", -0.03), ("end", 0.02)):
        assert report["timing"][event]["median"] == pytest.approx(offset, abs=1e-9)


def test_a_non_synthetic_dataset_inside_the_repository_is_refused(tmp_path):
    manifest_path = Path(generate_dataset(tmp_path / "ds", seed=1))
    obj = load_json(manifest_path)
    obj["synthetic"] = False
    for rec in obj["recordings"]:
        rec["provenance"] = {"kind": "consented-private", "source": "test", "consentRef": "c-1"}
    write_json(manifest_path, obj)
    with pytest.raises(ContractError, match="ml/private"):
        _run(manifest_path, tmp_path / "out", repo_root=tmp_path)


def test_missing_reference_annotator_is_an_error(dataset, tmp_path):
    with pytest.raises(ContractError, match="reference annotator"):
        run_pipeline(PipelineOptions(manifest=dataset, out_dir=tmp_path / "x", reference_annotator="nobody"))


def test_cli_reports_contract_errors_with_exit_code_2(tmp_path, capsys):
    assert main(["validate", "--manifest", str(tmp_path / "absent.json")]) == 2
    assert "error:" in capsys.readouterr().err


def test_cli_validate_accepts_the_synthetic_dataset_and_its_split(dataset, tmp_path, capsys):
    _run(dataset, tmp_path / "run")
    assert main(["validate", "--manifest", str(dataset), "--split", str(tmp_path / "run" / "split.json")]) == 0
    assert "valid: 8 recordings" in capsys.readouterr().out


def test_tcn_is_trained_on_train_and_scored_on_dev_only(dataset, tmp_path):
    pytest.importorskip("torch")
    summary = _run(dataset, tmp_path / "run", train_tcn=True)
    assert "tcn/dev" in summary["evaluation"] and "tcn/test" not in summary["evaluation"]
    meta = load_json(tmp_path / "run" / "tcn" / "metadata.json")
    report = load_json(tmp_path / "run" / "evaluation" / "tcn-dev.json")
    trained_on = set(report["configuration"]["params"]["model"]["trainRecordings"])
    assert trained_on == set(summary["split"]["train"])
    assert trained_on.isdisjoint(summary["split"]["dev"]) and trained_on.isdisjoint(summary["split"]["test"])
    assert "synthetic" in json.dumps(meta).lower()


def test_cli_converts_annotator_csv_marks(tmp_path, capsys):
    marks = tmp_path / "marks.csv"
    marks.write_text("time_s,event,note\n0.0,coverage_start,\n1.0,rep_start,\n1.5,bottom,\n2.0,rep_end,\n"
                     "3.0,unknown_start,\"bar hides wrist, elbow\"\n3.5,unknown_end,\n4.0,coverage_end,\n", encoding="utf-8")
    out = tmp_path / "a.json"
    assert main(["annotation-from-csv", str(marks), "--out", str(out), "--recording-id", "syn-x",
                 "--annotator-id", "syn-annotator-z", "--rubric-version", "draft-synthetic-0",
                 "--provenance-kind", "synthetic", "--source", "test", "--blind", "--no-model-assisted"]) == 0
    obj = load_json(out)
    assert obj["repetitions"] == [{"start": 1.0, "bottom": 1.5, "end": 2.0}]
    assert obj["unknown"] == [{"start": 3.0, "end": 3.5, "reason": "bar hides wrist, elbow"}]


def test_cli_sampling_runs_on_the_dev_split(dataset, tmp_path):
    _run(dataset, tmp_path / "run")
    assert main(["sampling", "--manifest", str(dataset), "--out", str(tmp_path / "s"), "--rates", "30", "10",
                 "--split", str(tmp_path / "run" / "split.json")]) == 0
    report = load_json(tmp_path / "s" / "sampling-sensitivity.json")
    assert sorted(report["dataset"]["recordingIds"]) == sorted(load_json(tmp_path / "run" / "split.json")["partitions"]["dev"])


def test_rerun_into_a_used_output_folder_is_refused(dataset, tmp_path):
    # Stale reports from an earlier split could otherwise sit beside new ones,
    # for example old *-test.json files after a run that only scored dev.
    _run(dataset, tmp_path / "run", evaluate_test=True)
    with pytest.raises(ContractError, match="already contains"):
        _run(dataset, tmp_path / "run", split_seed=1)
    assert load_json(tmp_path / "run" / "split.json")["seed"] == 0


def test_cli_compare_reports_a_pending_decision(dataset, tmp_path, capsys):
    pytest.importorskip("torch")
    _run(dataset, tmp_path / "run")
    config = load_json(Path(__file__).resolve().parent.parent / "configs" / "experiments" / "model-comparison-v2.json")
    config.update(seeds=[1], tcnOverrides={"training": {"epochs": 3}})
    write_json(tmp_path / "cfg.json", config)
    assert main(["compare", "--manifest", str(dataset), "--split", str(tmp_path / "run" / "split.json"),
                 "--out", str(tmp_path / "cmp"), "--config", str(tmp_path / "cfg.json")]) == 0
    report = load_json(tmp_path / "cmp" / "model-comparison.json")
    assert report["decision"]["status"] == "pending" and report["usefulImprovementCriterion"] is None
    # The comparison must expose matches credited through the dev pose gap
    # (peak counting bridges it), not merely rank the bridging method higher.
    text = json.dumps(report)
    assert '"matchedThroughUnobservedTime": 1' in text and '"matchedThroughUnobservedTime": 0' in text
    # Phase scoring leaves out syn-p02-s1-r1's unobserved interval, which runs
    # from the last observation before the gap (frame 254) to the first after
    # it: frames 254-269, 16 frames, for every method alike.
    assert '"phaseExcludedUnobservedFrames": 16' in text


def test_reports_count_matches_credited_through_unobserved_input(dataset, tmp_path):
    # syn-p02-s1-r1 has no pose for 8.5-8.967 s inside reference repetition 3.
    # The peak counter joins across that gap and is credited with the match;
    # the evaluator must say so. The state machine abstains, so it has none.
    _run(dataset, tmp_path / "run")
    def rec(method):
        report = load_json(tmp_path / "run" / "evaluation" / f"{method}-dev.json")
        return next(r for r in report["perRecording"] if r["recordingId"] == "syn-p02-s1-r1"), report
    peak, peak_report = rec("peak-count")
    sm, _ = rec("state-machine")
    assert peak_report["configuration"]["methodVersion"] == "2"
    assert peak["unobservedInput"] == "provided" and peak["referenceInUnobserved"] == 1
    assert peak["matchedThroughUnobservedTime"] == 1 and sm["matchedThroughUnobservedTime"] == 0
    assert "hidden" in peak_report["evidenceNote"]


def test_tcn_decoder_does_not_count_a_cycle_whose_start_was_hidden(dataset, tmp_path):
    # decoder-v1 counted a repetition starting at the first frame after the
    # 8.5-8.967 s pose gap in syn-p02-s1-r1, though its top was never observed.
    # decoder-v2 needs an observed top, so that time is unavailable instead.
    pytest.importorskip("torch")
    _run(dataset, tmp_path / "run", train_tcn=True)
    report = load_json(tmp_path / "run" / "evaluation" / "tcn-dev.json")
    assert report["configuration"]["methodVersion"] == "2"
    rec = next(r for r in report["perRecording"] if r["recordingId"] == "syn-p02-s1-r1")
    assert rec["matchedThroughUnobservedTime"] == 0 and rec["missedInUnavailable"] == 1


def test_cli_sampling_requires_an_explicit_recording_scope(dataset, tmp_path):
    # Without --split it would silently score test-partition recordings.
    with pytest.raises(SystemExit):
        main(["sampling", "--manifest", str(dataset), "--out", str(tmp_path / "s")])
    assert main(["sampling", "--manifest", str(dataset), "--out", str(tmp_path / "s"), "--rates", "30",
                 "--all-recordings"]) == 0
    assert len(load_json(tmp_path / "s" / "sampling-sensitivity.json")["dataset"]["recordingIds"]) == 8


def test_cli_digest_shows_matches_credited_through_unobserved_input(dataset, tmp_path, capsys):
    assert main(["pipeline", "--manifest", str(dataset), "--out", str(tmp_path / "run")]) == 0
    out = capsys.readouterr().out
    digest = json.loads(out[:out.rindex("}") + 1])
    assert digest["evaluation"]["peak-count/dev"]["matchedThroughUnobservedTime"] == 1


def _relabel_as_human(manifest_path: Path, relabel_manifest: bool) -> None:
    root = manifest_path.parent
    human = {"kind": "consented-private", "source": "test", "consentRef": "test-consent"}
    for p in list((root / "traces").glob("*.json")) + list((root / "annotations").rglob("*.json")):
        obj = load_json(p)
        obj["provenance"] = human
        write_json(p, obj)
    if relabel_manifest:
        obj = load_json(manifest_path)
        obj["synthetic"] = False
        for rec in obj["recordings"]:
            rec["provenance"] = human
        write_json(manifest_path, obj)


def test_human_files_under_a_synthetic_manifest_are_refused(tmp_path):
    # Review repro: a synthetic manifest pointing at files labeled as human data
    # was processed and reported as synthetic.
    manifest = Path(generate_dataset(tmp_path / "ds", seed=2))
    _relabel_as_human(manifest, relabel_manifest=False)
    with pytest.raises(ContractError, match="does not match"):
        _run(manifest, tmp_path / "out")


def test_human_outputs_must_stay_in_ignored_or_outside_folders(tmp_path):
    # Review repro: a consented dataset correctly kept in ml/private could still
    # write derived pose features into a folder Git tracks.
    repo = tmp_path / "repo"
    (repo / ".git").mkdir(parents=True)
    (repo / "ml").mkdir()
    (repo / "ml" / ".gitignore").write_text("private/\nruns/\n", encoding="utf-8")
    manifest = Path(generate_dataset(repo / "ml" / "private" / "ds", seed=3))
    _relabel_as_human(manifest, relabel_manifest=True)
    with pytest.raises(ContractError, match="ml"):
        _run(manifest, repo / "results" / "x", repo_root=repo)
    summary = _run(manifest, repo / "ml" / "runs" / "x", repo_root=repo)
    assert summary["outputLocation"]["location"] == "runs-dir"
    assert summary["dataset"]["synthetic"] is False


def test_cli_agreement_refuses_human_report_in_a_tracked_folder(tmp_path, capsys):
    # The output check runs from this real checkout: a tracked folder such as
    # ml/gymbro_ml must not receive annotator timings from human recordings.
    ann = {"format": "gymbro.annotation", "version": 1, "recordingId": "r", "rubricVersion": "draft-0",
           "provenance": {"kind": "consented-private", "source": "t", "consentRef": "c"},
           "blind": True, "modelAssisted": False, "coverage": {"start": 0.0, "end": 5.0},
           "repetitions": [{"start": 1.0, "bottom": 1.5, "end": 2.0}]}
    for name in ("a", "b"):
        write_json(tmp_path / f"{name}.json", {**ann, "annotatorId": f"ann-{name}"})
    tracked = Path(__file__).resolve().parent.parent / "gymbro_ml" / "agreement-should-not-exist.json"
    assert main(["agreement", str(tmp_path / "a.json"), str(tmp_path / "b.json"), "--out", str(tracked)]) == 2
    assert not tracked.exists() and "error:" in capsys.readouterr().err
