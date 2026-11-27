"""Pilot scoring of files saved from the app (synthetic stand-ins only).

Each test lays out a folder the way pilot exports arrive: one subfolder per
phone, a pose trace, label JSON files and marks CSVs whose `#` header names
the exercise, as src/core/annotationMarks.ts writes it.
"""
import json
import shutil
from pathlib import Path

import pytest

from gymbro_ml.__main__ import main
from gymbro_ml.contracts import ContractError, load_json
from gymbro_ml.data.annotations import load_annotation
from gymbro_ml.data.synthetic import generate_dataset
from gymbro_ml.evaluation.baselines import load_baseline_config
from gymbro_ml.evaluation.relative import relative_state_machine
from gymbro_ml.exercises import EXERCISES
from gymbro_ml.experiments.exercise_eval import EXTRACTORS
from gymbro_ml.experiments.pilot import (
    DEFAULT_RULE_CONFIG, read_exercise_table, run_pilot, turnaround_timing, videos_for_lower_bound, wilson_interval,
)
from gymbro_ml.features.pose_trace import load_pose_trace


def test_wilson_interval_hand_checked():
    low, high = wilson_interval(10, 10)
    assert low == pytest.approx(0.72247, abs=1e-5) and high == pytest.approx(1.0)
    low, high = wilson_interval(5, 10)
    assert low == pytest.approx(0.2366, abs=1e-4) and high == pytest.approx(0.7634, abs=1e-4)
    assert wilson_interval(0, 4)[0] == 0.0
    assert wilson_interval(0, 0) is None


def test_videos_for_lower_bound_is_the_smallest_sufficient_count():
    n = videos_for_lower_bound(0.99)
    assert n == 381
    assert wilson_interval(n, n)[0] >= 0.99 > wilson_interval(n - 1, n - 1)[0]


@pytest.fixture(scope="module")
def dataset(tmp_path_factory):
    root = generate_dataset(tmp_path_factory.mktemp("syn") / "dataset", seed=0)
    return load_json(root)["recordings"], root.parent


def csv_header(recording_id, annotator, exercise):
    lines = ["# GymBro AI app labeling v1",
             f"# recordingId={recording_id} annotatorId={annotator} rubricVersion=draft-synthetic-0",
             "# blind=true modelAssisted=false"]
    if exercise:
        lines.append(f"# exerciseId={exercise}")
    return "\n".join(lines + ["time_s,event,note", "0,coverage_start,", ""])


def export_folder(dataset, dest: Path, *, annotators=("a", "b"), exercise="bench-press") -> Path:
    """Phone folders as the app saves them: the trace on every phone that
    processed the video, one label file and one marks CSV per annotator."""
    recordings, root = dataset
    for rec in recordings:
        rid = rec["recordingId"]
        for annotator in annotators:
            phone = dest / f"phone-{annotator}"
            phone.mkdir(parents=True, exist_ok=True)
            shutil.copy(root / rec["poseTrace"], phone / f"{rid}.pose-trace.json")
            shutil.copy(root / f"annotations/annotator-{annotator}/{rid}.json", phone / f"{rid}.annotation.json")
            (phone / f"{rid}.marks.csv").write_text(csv_header(rid, f"syn-annotator-{annotator}", exercise), encoding="utf-8")
    return dest


def edit_json(path: Path, change) -> None:
    obj = json.loads(path.read_text(encoding="utf-8"))
    change(obj)
    path.write_text(json.dumps(obj), encoding="utf-8")


def test_scores_every_recording_with_the_rule_and_reports_agreement(dataset, tmp_path):
    recordings, root = dataset
    folder = export_folder(dataset, tmp_path / "in")
    (folder / "notes.txt").write_text("not a pilot file", encoding="utf-8")
    report = run_pilot(folder, tmp_path / "out", reference_annotator="syn-annotator-a", tolerance_s=0.25)

    assert report["input"]["recordingsScored"] == len(recordings) and report["excluded"] == []
    assert report["input"]["ignoredFiles"] == 1 and report["input"]["synthetic"] is True
    rule = report["methods"]["rule"]
    assert rule["configuration"]["methodVersion"] == "2"
    assert list(rule["perExercise"]) == ["bench-press"]
    # Same predictions as running the detector directly on the same files.
    config = load_baseline_config(DEFAULT_RULE_CONFIG)
    for row in rule["perRecording"]:
        rec = next(r for r in recordings if r["recordingId"] == row["recordingId"])
        direct = relative_state_machine(EXTRACTORS["body-angles-2d"](load_pose_trace(root / rec["poseTrace"])),
                                        EXERCISES["bench-press"], config)
        assert row["predictedCount"] == len(direct.repetitions)
        assert row["referenceCount"] == len(load_annotation(root / rec["annotations"][0]).repetitions)
    block = rule["perExercise"]["bench-press"]
    n = block["counts"]["recordings"]
    assert block["intervals95"]["offByOne"] == wilson_interval(block["offByOneRecordings"], n)
    assert report["agreement"]["bench-press"]["pairs"] == len(recordings)
    assert all(r["otherAnnotators"] == ["syn-annotator-b"] for r in report["references"])
    summary = (tmp_path / "out" / "pilot-summary.md").read_text(encoding="utf-8")
    assert "| bench-press |" in summary and "Synthetic data" in summary and "381 videos" in summary
    assert load_json(tmp_path / "out" / "pilot-report.json")["format"] == "gymbro.pilot-eval"
    # Turnaround timing uses the same detector output and reference labels.
    cases = []
    for rec in recordings:
        trace = load_pose_trace(root / rec["poseTrace"])
        cases.append(("bench-press", load_annotation(root / rec["annotations"][0]),
                      relative_state_machine(EXTRACTORS["body-angles-2d"](trace), EXERCISES["bench-press"], config)))
    assert rule["turnaround"] == turnaround_timing(cases, 0.25)
    assert rule["turnaround"]["provided"] is True and rule["turnaround"]["perExercise"]["bench-press"]["pairs"] > 0
    assert report["agreementTurnaround"]["bench-press"]["pairs"] > 0
    assert "### rule: turnaround timing" in summary and "### Annotators: turnaround timing" in summary


def test_one_annotator_needs_no_reference_flag(dataset, tmp_path):
    folder = export_folder(dataset, tmp_path / "in", annotators=("a",))
    report = run_pilot(folder, tmp_path / "out")
    assert report["excluded"] == [] and report["agreement"] == {}
    assert "No video was labeled by a second person" in (tmp_path / "out" / "pilot-summary.md").read_text(encoding="utf-8")


def reasons(report):
    return {e["recordingId"]: e["reason"] for e in report["excluded"]}


def test_problem_recordings_are_left_out_with_a_reason(dataset, tmp_path):
    recordings, _ = dataset
    ids = [r["recordingId"] for r in recordings]
    folder = export_folder(dataset, tmp_path / "in")
    a, b = folder / "phone-a", folder / "phone-b"
    # 0: no exercise anywhere.
    for phone, who in ((a, "a"), (b, "b")):
        (phone / f"{ids[0]}.marks.csv").write_text(csv_header(ids[0], who, None), encoding="utf-8")
    # 1: phones disagree about the exercise.
    (b / f"{ids[1]}.marks.csv").write_text(csv_header(ids[1], "b", "back-squat"), encoding="utf-8")
    # 2: the two phones produced different traces.
    edit_json(b / f"{ids[2]}.pose-trace.json", lambda t: t.update(width=t["width"] + 2))
    # 3: the reference annotator's labels were made with the model visible.
    edit_json(a / f"{ids[3]}.annotation.json", lambda x: x.update(modelAssisted=True))
    # 4: labels longer than the video.
    edit_json(a / f"{ids[4]}.annotation.json", lambda x: x["coverage"].update(end=x["coverage"]["end"] + 5))
    (folder / "broken.json").write_text("{", encoding="utf-8")

    report = run_pilot(folder, tmp_path / "out", reference_annotator="syn-annotator-a")
    why = reasons(report)
    assert "no exercise" in why[ids[0]]
    assert "conflicting exercises ['back-squat', 'bench-press']" in why[ids[1]]
    assert "2 different pose traces" in why[ids[2]]
    assert "with the model visible" in why[ids[3]]
    assert "are they for the same video" in why[ids[4]]
    assert why[None] and report["excluded"][0]["file"] == "broken.json"
    assert report["input"]["recordingsScored"] == len(ids) - 5


def test_several_annotators_without_a_choice_and_mixed_consent_are_refused(dataset, tmp_path):
    recordings, _ = dataset
    ids = [r["recordingId"] for r in recordings]
    folder = export_folder(dataset, tmp_path / "in")
    for name, consent in ((f"phone-a/{ids[1]}.pose-trace.json", "self"), (f"phone-b/{ids[1]}.pose-trace.json", "self"),
                          (f"phone-a/{ids[1]}.annotation.json", "self"), (f"phone-b/{ids[1]}.annotation.json", "other")):
        edit_json(folder / name, lambda x: x.update(provenance={"kind": "consented-private", "source": "app",
                                                                "consentRef": consent}))
    (folder / "phone-b" / f"{ids[2]}.annotation.json").unlink()  # one annotator: usable without the flag
    report = run_pilot(folder, tmp_path / "out")
    why = reasons(report)
    assert "choose one with --reference-annotator" in why[ids[0]]
    assert "different consent references" in why[ids[1]]
    assert ids[2] not in why and report["input"]["recordingsScored"] == 1


def test_the_same_annotator_twice_with_different_labels_is_refused(dataset, tmp_path):
    rid = dataset[0][0]["recordingId"]
    folder = export_folder(dataset, tmp_path / "in", annotators=("a",))
    copy = folder / "phone-a" / "copy" / f"{rid}.annotation.json"
    copy.parent.mkdir()
    shutil.copy(folder / "phone-a" / f"{rid}.annotation.json", copy)
    edit_json(copy, lambda x: x["repetitions"].pop())
    assert "two different label files" in reasons(run_pilot(folder, tmp_path / "out"))[rid]


def test_nothing_usable_is_an_error(dataset, tmp_path):
    folder = export_folder(dataset, tmp_path / "in", exercise=None)
    with pytest.raises(ContractError, match="no usable recording"):
        run_pilot(folder, tmp_path / "out")
    with pytest.raises(ContractError, match="does not exist"):
        run_pilot(tmp_path / "missing", tmp_path / "out")


def test_exercise_table_fills_in_and_must_not_contradict(dataset, tmp_path):
    ids = [r["recordingId"] for r in dataset[0]]
    folder = export_folder(dataset, tmp_path / "in", annotators=("a",), exercise=None)
    table = tmp_path / "exercises.csv"
    table.write_text("recording_id,exercise\n" + "".join(f"{rid},bench-press\n" for rid in ids) + "\nunknown-id,push-up\n",
                     encoding="utf-8")
    report = run_pilot(folder, tmp_path / "out", exercise_table=table)
    assert report["input"]["recordingsScored"] == len(ids)
    assert report["excluded"] == [{"recordingId": None, "file": "exercise table",
                                   "reason": "recording 'unknown-id' has no pose trace or labels in the folder"}]

    for bad, message in (("id,exercise\n", "first row"), ("recording_id,exercise\nx,push-up\nx,dip\n", "listed twice"),
                         ("recording_id,exercise\nx\n", "needs a recording ID")):
        table.write_text(bad, encoding="utf-8")
        with pytest.raises(ContractError, match=message):
            read_exercise_table(table)


def make_private(folder: Path) -> None:
    for path in folder.rglob("*.json"):
        edit_json(path, lambda x: x.update(provenance={"kind": "consented-private", "source": "app", "consentRef": "self"}))


def fake_repo(root: Path) -> Path:
    root.mkdir(parents=True)
    (root / ".git").write_text("gitdir: elsewhere\n", encoding="utf-8")
    (root / "ml").mkdir()
    (root / "ml" / ".gitignore").write_text("private/\nruns/\n", encoding="utf-8")
    return root


def test_private_files_or_results_inside_a_repository_are_refused(dataset, tmp_path):
    repo = fake_repo(tmp_path / "repo")
    inside = export_folder(dataset, repo / "pilot", annotators=("a",))
    make_private(inside)
    with pytest.raises(ContractError, match="non-synthetic input file"):
        run_pilot(inside, tmp_path / "out", repo_root=repo)

    outside = export_folder(dataset, tmp_path / "in", annotators=("a",))
    make_private(outside)
    with pytest.raises(ContractError, match="outputs from non-synthetic data"):
        run_pilot(outside, repo / "results", repo_root=repo)
    report = run_pilot(outside, repo / "ml" / "runs" / "pilot", repo_root=repo)
    assert report["input"]["synthetic"] is False and "Pilot recordings labeled in the app" in report["evidenceNote"]


def test_command_line(dataset, tmp_path, capsys):
    folder = export_folder(dataset, tmp_path / "in")
    code = main(["pilot", "--in", str(folder), "--out", str(tmp_path / "out"), "--reference-annotator", "syn-annotator-a"])
    assert code == 0
    assert "pilot-summary.md" in capsys.readouterr().out


def test_a_saved_network_is_scored_on_the_same_videos(dataset, tmp_path):
    torch = pytest.importorskip("torch")  # noqa: F841 - PyTorch is optional
    from gymbro_ml.model.cycle_train import load_cycle_config, parse_cycle_config, predict_cycles, train_cycle_model

    recordings, root = dataset
    raw = dict(load_cycle_config(Path(__file__).resolve().parents[2] / "configs" / "tcn" / "cycle-v2.json").raw)
    raw["model"] = {"hiddenChannels": 8, "levels": 2, "kernelSize": 3, "dropout": 0.0}
    raw["training"] = {**raw["training"], "epochs": 2, "batchSize": 4}
    config = parse_cycle_config(raw)
    traces = {r["recordingId"]: load_pose_trace(root / r["poseTrace"]) for r in recordings}
    train = [(EXTRACTORS[config.spec.feature_set](traces[r["recordingId"]]), load_annotation(root / r["annotations"][0]))
             for r in recordings]
    run = train_cycle_model(config, train, tmp_path / "run", seed=1)

    folder = export_folder(dataset, tmp_path / "in", annotators=("a",))
    report = run_pilot(folder, tmp_path / "out", checkpoint=run.checkpoint_path)
    network = report["methods"]["network"]
    assert network["configuration"]["features"] == "body-pose-2d v1"
    assert network["configuration"]["methodVersion"] == "2"
    for row in network["perRecording"]:
        direct = predict_cycles(run.model, run.config, EXTRACTORS["body-pose-2d"](traces[row["recordingId"]]))
        assert row["predictedCount"] == len(direct.repetitions)
    summary = (tmp_path / "out" / "pilot-summary.md").read_text(encoding="utf-8")
    assert "## network" in summary
    # The cycle network decodes reps without a turnaround, so its timing is not scored.
    assert network["turnaround"]["provided"] is False
    assert "Not provided: this method does not report a turnaround" in summary


def test_labels_shorter_than_the_trace_are_refused(dataset, tmp_path):
    # A different, shorter video saved under the same recording ID.
    rid = dataset[0][0]["recordingId"]
    folder = export_folder(dataset, tmp_path / "in", annotators=("a",))
    edit_json(folder / "phone-a" / f"{rid}.annotation.json",
              lambda x: (x["coverage"].update(end=2.0), x.update(repetitions=[], unknown=[])))
    assert "are they for the same video" in reasons(run_pilot(folder, tmp_path / "out"))[rid]


def test_a_reference_annotator_missing_from_some_videos_leaves_only_those_out(dataset, tmp_path):
    ids = [r["recordingId"] for r in dataset[0]]
    folder = export_folder(dataset, tmp_path / "in")
    (folder / "phone-a" / f"{ids[0]}.annotation.json").unlink()
    report = run_pilot(folder, tmp_path / "out", reference_annotator="syn-annotator-a")
    assert reasons(report) == {ids[0]: "no labels by the reference annotator 'syn-annotator-a'"}
    assert report["input"]["recordingsScored"] == len(ids) - 1


def test_a_recording_known_only_from_a_marks_csv_says_so(dataset, tmp_path):
    folder = export_folder(dataset, tmp_path / "in", annotators=("a",))
    (folder / "phone-a" / "lonely.marks.csv").write_text(csv_header("lonely", "a", None), encoding="utf-8")
    assert "only a marks CSV" in reasons(run_pilot(folder, tmp_path / "out"))["lonely"]


def test_private_files_inside_a_repository_are_refused_even_when_they_cannot_be_scored(dataset, tmp_path):
    ids = [r["recordingId"] for r in dataset[0]]
    repo = fake_repo(tmp_path / "repo")
    folder = export_folder(dataset, repo / "pilot", annotators=("a",))
    # One private recording that would be left out (no exercise); the rest are synthetic.
    edit_json(folder / "phone-a" / f"{ids[0]}.pose-trace.json",
              lambda x: x.update(provenance={"kind": "consented-private", "source": "app", "consentRef": "self"}))
    (folder / "phone-a" / f"{ids[0]}.marks.csv").unlink()
    with pytest.raises(ContractError, match="non-synthetic input file"):
        run_pilot(folder, tmp_path / "out", repo_root=repo)
    assert not (tmp_path / "out").exists()

    # A file that cannot be read cannot prove it is synthetic either.
    clean = export_folder(dataset, repo / "pilot2", annotators=("a",))
    (clean / "broken.json").write_text("{", encoding="utf-8")
    with pytest.raises(ContractError, match="non-synthetic input file"):
        run_pilot(clean, tmp_path / "out2", repo_root=repo)


def test_the_app_written_golden_files_are_recognised(tmp_path):
    from gymbro_ml.experiments.pilot import collect

    app = Path(__file__).resolve().parents[2] / "fixtures" / "app"
    for name in ("pose-trace-golden.json", "annotation-golden.json", "annotation-golden.csv"):
        shutil.copy(app / name, tmp_path / name)
    collected = collect(tmp_path)
    assert collected.problems == []
    assert [len(r.traces) for r in collected.recordings.values() if r.traces] == [1]
    assert [len(r.annotations) for r in collected.recordings.values() if r.annotations] == [1]
