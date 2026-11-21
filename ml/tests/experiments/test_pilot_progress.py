"""Pilot collection progress: counts what has been recorded and labeled, never scores.

Uses the same synthetic phone folders as test_pilot.py.
"""
import pytest

from gymbro_ml.__main__ import main
from gymbro_ml.contracts import ContractError
from gymbro_ml.experiments import pilot
from gymbro_ml.experiments.pilot import ROUND_ONE, ROUND_TWO, pilot_progress
from tests.experiments.test_pilot import (  # noqa: F401 - dataset is a fixture
    csv_header, dataset, edit_json, export_folder, fake_repo, make_private,
)


def row(report, exercise):
    return report["perExercise"][exercise]


def test_counts_usable_and_double_labeled_videos_per_exercise(dataset, tmp_path):
    n = len(dataset[0])
    report = pilot_progress(export_folder(dataset, tmp_path / "in"))
    bench = row(report, "bench-press")
    assert bench == {"usable": n, "doubleLabeled": n, "modelAssistedOnly": 0,
                     "roundOne": {"videos": min(n, 10), "target": 10},
                     "roundTwo": {"videos": min(n, 30), "target": 30,
                                  "doubleLabeled": min(n, 10), "doubleLabeledTarget": 10}}
    assert report["totals"] == {"recordingsFound": n, "usable": n, "doubleLabeled": n, "leftOut": 0,
                                "unreadableFiles": 0, "ignoredFiles": 0}
    assert report["roundOne"] == {"exercisesWithTenVideos": int(n >= 10), "exercisesTarget": 6,
                                  "doubleLabeled": min(n, 10), "doubleLabeledTarget": 10}
    assert report["excluded"] == [] and report["synthetic"] is True


def test_targets_match_the_guide():
    assert ROUND_ONE == {"exercises": 6, "videosPerExercise": 10, "doubleLabeledTotal": 10}
    assert ROUND_TWO == {"videosPerExercise": 30, "doubleLabeledPerExercise": 10}


def test_model_assisted_and_dependent_labels_do_not_count_as_independent(dataset, tmp_path):
    ids = [r["recordingId"] for r in dataset[0]]
    folder = export_folder(dataset, tmp_path / "in")
    a, b = folder / "phone-a", folder / "phone-b"
    # 0: both label files model-assisted: not usable, counted separately.
    for phone in (a, b):
        edit_json(phone / f"{ids[0]}.annotation.json", lambda x: x.update(modelAssisted=True))
    # 1: second annotator saw the other's labels: usable, not double-labeled.
    edit_json(b / f"{ids[1]}.annotation.json", lambda x: x.update(blind=False))
    # 2: second annotator used a different rubric: usable, not double-labeled.
    edit_json(b / f"{ids[2]}.annotation.json", lambda x: x.update(rubricVersion="other-rubric"))
    report = pilot_progress(folder)
    bench = row(report, "bench-press")
    assert bench["modelAssistedOnly"] == 1
    assert bench["usable"] == len(ids) - 1
    assert bench["doubleLabeled"] == len(ids) - 3
    assert [e["recordingId"] for e in report["excluded"]] == [ids[0]]
    assert "made with the model visible" in report["excluded"][0]["reason"]


def test_several_annotators_need_no_reference_choice(dataset, tmp_path):
    # Scoring needs --reference-annotator here; counting progress does not.
    report = pilot_progress(export_folder(dataset, tmp_path / "in"))
    assert report["excluded"] == []
    # With a reference named, videos lacking that annotator are reported.
    ids = [r["recordingId"] for r in dataset[0]]
    folder = export_folder(dataset, tmp_path / "in2")
    (folder / "phone-a" / f"{ids[0]}.annotation.json").unlink()
    report = pilot_progress(folder, reference_annotator="syn-annotator-a")
    assert {e["recordingId"]: e["reason"] for e in report["excluded"]} == {
        ids[0]: "no labels by the reference annotator 'syn-annotator-a'"}


def test_left_out_recordings_and_unreadable_files_keep_the_scoring_reasons(dataset, tmp_path):
    ids = [r["recordingId"] for r in dataset[0]]
    folder = export_folder(dataset, tmp_path / "in")
    for phone, who in ((folder / "phone-a", "a"), (folder / "phone-b", "b")):
        (phone / f"{ids[0]}.marks.csv").write_text(csv_header(ids[0], who, None), encoding="utf-8")
    (folder / "phone-a" / "lonely.marks.csv").write_text(csv_header("lonely", "a", "back-squat"), encoding="utf-8")
    (folder / "broken.json").write_text("{", encoding="utf-8")
    (folder / "notes.txt").write_text("x", encoding="utf-8")
    report = pilot_progress(folder)
    why = {e["recordingId"]: e["reason"] for e in report["excluded"] if e["recordingId"]}
    assert "no exercise" in why[ids[0]] and "only a marks CSV" in why["lonely"]
    assert report["totals"]["unreadableFiles"] == 1 and report["totals"]["ignoredFiles"] == 1
    assert report["synthetic"] is False  # an unreadable file cannot prove it is synthetic
    assert row(report, "bench-press")["usable"] == len(ids) - 1


def test_nothing_usable_is_still_a_report(dataset, tmp_path):
    folder = export_folder(dataset, tmp_path / "in", annotators=("a",), exercise=None)
    report = pilot_progress(folder)
    assert report["perExercise"] == {} and report["totals"]["usable"] == 0
    assert len(report["excluded"]) == len(dataset[0])


def test_no_detector_or_scoring_runs(dataset, tmp_path, monkeypatch):
    def forbidden(*_args, **_kwargs):
        raise AssertionError("progress must not run detectors or scoring")

    for name in ("relative_state_machine", "score", "annotation_agreement", "load_baseline_config", "_network"):
        monkeypatch.setattr(pilot, name, forbidden)
    report = pilot_progress(export_folder(dataset, tmp_path / "in"))
    assert report["totals"]["usable"] == len(dataset[0])
    text = pilot.progress_markdown(report)
    for word in ("accuracy", "F1", "Count within", "predicted"):
        assert word not in text


def test_private_files_inside_a_repository_are_refused(dataset, tmp_path):
    repo = fake_repo(tmp_path / "repo")
    inside = export_folder(dataset, repo / "pilot", annotators=("a",))
    make_private(inside)
    with pytest.raises(ContractError, match="non-synthetic input file"):
        pilot_progress(inside, repo_root=repo)

    outside = export_folder(dataset, tmp_path / "in", annotators=("a",))
    make_private(outside)
    with pytest.raises(ContractError, match="outputs from non-synthetic data"):
        pilot_progress(outside, out_dir=repo / "results", repo_root=repo)
    report = pilot_progress(outside, out_dir=repo / "ml" / "runs" / "progress", repo_root=repo)
    assert report["synthetic"] is False
    assert (repo / "ml" / "runs" / "progress" / "pilot-progress.md").is_file()


def test_empty_folder_is_an_error(tmp_path):
    (tmp_path / "in").mkdir()
    with pytest.raises(ContractError, match="no files found"):
        pilot_progress(tmp_path / "in")


def test_command_line_prints_and_writes_only_when_asked(dataset, tmp_path, capsys):
    folder = export_folder(dataset, tmp_path / "in")
    assert main(["pilot-progress", "--in", str(folder)]) == 0
    out = capsys.readouterr().out
    assert "| bench-press |" in out and "Round one" in out and "Round two" in out
    assert list(tmp_path.iterdir()) == [folder]

    assert main(["pilot-progress", "--in", str(folder), "--out", str(tmp_path / "out")]) == 0
    assert "pilot-progress.md" in capsys.readouterr().out
    assert (tmp_path / "out" / "pilot-progress.md").read_text(encoding="utf-8").startswith("# Pilot progress")
