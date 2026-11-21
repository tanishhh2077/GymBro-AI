"""Cross-runtime check for the app's labeling panel (src/core/annotationMarks.ts).

ml/fixtures/app/annotation-golden.json and annotation-golden.csv are written by
the TypeScript module from fixed, invented marks (see the "golden files shared
with ml/" test in src/core/annotationMarks.test.ts, which also says how to
regenerate them). They are synthetic: no real recording, person or consent
exists. The provenance kind is consented-private only because that is what the
app writes, and the consentRef "fixture-consent-not-real" exists only to
satisfy the parser's rule that consented data names a consent record.

If the app and the offline tools ever disagree about the format, this test or
the TypeScript test fails, instead of a labeling session producing files the
pipeline rejects.
"""
from pathlib import Path

from gymbro_ml.contracts import Interval, Repetition, load_json
from gymbro_ml.data.annotation_csv import load_annotation_csv
from gymbro_ml.data.annotations import annotation_to_json, load_annotation, parse_annotation

APP = Path(__file__).resolve().parents[2] / "fixtures" / "app"


def test_strict_parser_accepts_the_app_json_unchanged():
    raw = load_json(APP / "annotation-golden.json")
    a = parse_annotation(raw, "annotation-golden.json")
    # annotation_to_json writes the same keys and values the app wrote.
    assert annotation_to_json(a) == raw
    # Hand-read expectations from the committed file.
    assert (a.provenance.kind, a.provenance.source, a.provenance.consent_ref) == (
        "consented-private", "GymBro AI app labeling v1", "fixture-consent-not-real",
    )
    assert a.coverage == Interval(0.0, 12.5)
    assert a.repetitions == (
        Repetition(start=0.8, bottom=1.6, end=2.4),
        Repetition(start=2.4, bottom=None, end=3.9),
        Repetition(start=6.0, bottom=6.75, end=22 / 3),
    )
    assert a.unknown == (
        Interval(4.5, 5.0, 'bar hides the elbow, "briefly"'),
        Interval(5.2, 5.6, None),
    )


def test_app_csv_reads_back_to_the_same_annotation():
    expected = load_annotation(APP / "annotation-golden.json")
    from_csv = load_annotation_csv(
        APP / "annotation-golden.csv",
        recording_id=expected.recording_id,
        annotator_id=expected.annotator_id,
        rubric_version=expected.rubric_version,
        provenance=expected.provenance,
        blind=expected.blind,
        model_assisted=expected.model_assisted,
    )
    assert from_csv == expected


# marks-golden.csv and marks-golden-no-exercise.csv are the same marks as
# annotation-golden.csv, written with the `#` detail lines the app's panel saves
# (same TypeScript test). The pilot command reads the recording and exercise from
# those lines; nothing in ml/ parses the annotator, rubric or blind flags, so the
# header is checked line by line against the JSON the app wrote with it.
def _header(name: str) -> list[str]:
    lines = (APP / name).read_text(encoding="utf-8").splitlines()
    return [line for line in lines if line.startswith("#")]


def test_app_marks_csv_header_matches_the_app_json():
    a = load_annotation(APP / "annotation-golden.json")
    base = [
        "# GymBro AI app labeling v1",
        f"# recordingId={a.recording_id} annotatorId={a.annotator_id} rubricVersion={a.rubric_version}",
        f"# blind={str(a.blind).lower()} modelAssisted={str(a.model_assisted).lower()}",
    ]
    assert (a.recording_id, a.annotator_id, a.rubric_version, a.blind, a.model_assisted) == (
        "syn-app-r1", "syn-app-annotator", "draft-synthetic-0", True, False,
    )
    assert _header("marks-golden.csv") == base + ["# exerciseId=back-squat"]
    assert _header("marks-golden-no-exercise.csv") == base


def test_pilot_reads_recording_and_exercise_from_the_app_marks_csv(tmp_path):
    from gymbro_ml.experiments.pilot import _csv_header, collect

    assert _csv_header(APP / "marks-golden.csv") == ("syn-app-r1", "back-squat")
    assert _csv_header(APP / "marks-golden-no-exercise.csv") == ("syn-app-r1", None)
    for name in ("annotation-golden.json", "marks-golden.csv"):
        (tmp_path / name).write_bytes((APP / name).read_bytes())
    (tmp_path / "other").mkdir()
    (tmp_path / "other" / "marks-golden.csv").write_bytes((APP / "marks-golden-no-exercise.csv").read_bytes())
    collected = collect(tmp_path)
    assert collected.problems == [] and collected.ignored_files == 0
    rec = collected.recordings["syn-app-r1"]
    assert len(rec.annotations) == 1 and len(rec.marks) == 2
    assert rec.exercises == [("back-squat", "marks-golden.csv")]


def test_app_marks_csv_body_reads_back_to_the_same_annotation():
    # The offline CSV reader skips the detail lines and finds the same marks.
    expected = load_annotation(APP / "annotation-golden.json")
    for name in ("marks-golden.csv", "marks-golden-no-exercise.csv"):
        from_csv = load_annotation_csv(
            APP / name,
            recording_id=expected.recording_id,
            annotator_id=expected.annotator_id,
            rubric_version=expected.rubric_version,
            provenance=expected.provenance,
            blind=expected.blind,
            model_assisted=expected.model_assisted,
        )
        assert from_csv == expected
