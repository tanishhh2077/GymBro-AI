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
