"""Small constructors for evaluation tests. Records are built directly from the
shared contract so these tests do not depend on another worker's parser."""
from gymbro_ml.contracts import Annotation, Interval, Provenance, RepPredictions, Repetition


def reps(*triples):
    """reps((start, bottom, end), ...) -> tuple of Repetition."""
    return tuple(Repetition(start=s, bottom=b, end=e) for s, b, e in triples)


def annotation(
    repetitions=(),
    coverage=(0.0, 20.0),
    unknown=(),
    recording_id="rec-1",
    annotator_id="annotator-a",
    rubric="draft-bench-reps-0",
    blind=True,
    model_assisted=False,
    kind="synthetic",
):
    return Annotation(
        recording_id=recording_id,
        annotator_id=annotator_id,
        rubric_version=rubric,
        provenance=Provenance(kind=kind, source="hand-built test case"),
        blind=blind,
        model_assisted=model_assisted,
        coverage=Interval(*coverage),
        repetitions=repetitions,
        unknown=tuple(Interval(s, e, "test") for s, e in unknown),
    )


def predictions(repetitions=(), unavailable=(), status="ok", reason=None, recording_id="rec-1", params=None):
    return RepPredictions(
        recording_id=recording_id,
        method="test-method",
        method_version="1",
        params=params if params is not None else {"k": 1},
        repetitions=repetitions,
        unavailable=tuple(Interval(s, e, "test") for s, e in unavailable),
        status=status,
        unavailable_reason=reason,
    )
