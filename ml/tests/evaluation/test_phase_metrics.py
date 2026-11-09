"""Frame-level phase metrics (other / eccentric / concentric)."""
import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.evaluation.phase_metrics import (
    aggregate_phase_metrics,
    phase_frame_metrics,
    predicted_phase_labels,
)

from .helpers import annotation, predictions, reps

OTHER, ECC, CON = 0, 1, 2
# Ten frames at 0.0 .. 0.9 s. Reference rep [0.2, 0.7) with bottom 0.45:
# frames 0.2-0.4 eccentric, 0.5-0.6 concentric, the rest other.
TIMES = [round(0.1 * i, 10) for i in range(10)]
REF = annotation(reps((0.2, 0.45, 0.7)), coverage=(0.0, 1.0))
TARGETS = [OTHER, OTHER, ECC, ECC, ECC, CON, CON, OTHER, OTHER, OTHER]


def test_perfect_labels():
    m = phase_frame_metrics(REF, TIMES, TARGETS).to_json()
    assert m["scoredFrames"] == 10 and m["ignoredFrames"] == 0
    assert m["accuracy"] == 1.0
    for name in ("other", "eccentric", "concentric"):
        assert m["perClass"][name]["f1"] == 1.0


def test_per_class_precision_recall_and_abstention():
    # Predicted: frame 4 (true ECC) called CON; frame 6 (true CON) abstained.
    # eccentric: TP 2 (frames 2,3), FN 1 -> P 2/2 = 1, R 2/3.
    # concentric: TP 1 (frame 5), FP 1 (frame 4), FN 1 (frame 6, abstained)
    #   -> P 1/2, R 1/2.
    # accuracy counts abstention as wrong: 8 correct / 10 scored = 0.8;
    # on available frames: 8 / 9.
    pred = [OTHER, OTHER, ECC, ECC, CON, CON, None, OTHER, OTHER, OTHER]
    m = phase_frame_metrics(REF, TIMES, pred).to_json()
    assert m["abstainedFrames"] == 1
    assert m["accuracy"] == pytest.approx(0.8)
    assert m["accuracyOnAvailable"] == pytest.approx(8 / 9)
    assert m["perClass"]["eccentric"]["precision"] == 1.0
    assert m["perClass"]["eccentric"]["recall"] == pytest.approx(2 / 3)
    assert m["perClass"]["concentric"]["precision"] == pytest.approx(0.5)
    assert m["perClass"]["concentric"]["recall"] == pytest.approx(0.5)
    assert m["confusion"]["eccentric"]["concentric"] == 1
    assert m["confusion"]["concentric"]["abstained"] == 1


def test_ignore_index_frames_are_excluded():
    # Unknown [0.0, 0.2) makes frames 0 and 1 ignored; a wrong label there must
    # not change any metric.
    a = annotation(reps((0.2, 0.45, 0.7)), coverage=(0.0, 1.0), unknown=((0.0, 0.2),))
    pred = [CON, CON] + TARGETS[2:]
    m = phase_frame_metrics(a, TIMES, pred).to_json()
    assert m["ignoredFrames"] == 2 and m["scoredFrames"] == 8
    assert m["accuracy"] == 1.0


def test_class_absent_from_reference_and_predictions_is_undefined():
    a = annotation((), coverage=(0.0, 1.0))
    m = phase_frame_metrics(a, TIMES, [OTHER] * 10).to_json()
    ecc = m["perClass"]["eccentric"]
    assert ecc["precision"] is None and ecc["recall"] is None and ecc["f1"] is None
    assert ecc["undefinedReasons"]["f1"] == "no-reference-and-no-predictions"


def test_predicted_labels_from_repetitions():
    # Predicted rep [0.2, 0.7) bottom 0.5 -> frame 0.5 is concentric (t >= bottom).
    # Unavailable [0.8, 1.0) -> frames 0.8, 0.9 abstain. A rep without a bottom
    # cannot say which half a frame is in, so its frames abstain too.
    p = predictions(reps((0.2, 0.5, 0.7)), unavailable=((0.8, 1.0),))
    assert predicted_phase_labels(p, TIMES) == [OTHER, OTHER, ECC, ECC, ECC, CON, CON, OTHER, None, None]
    p = predictions(reps((0.2, None, 0.7)))
    assert predicted_phase_labels(p, TIMES)[2:7] == [None] * 5
    p = predictions((), status="unavailable", reason="no-observed-samples")
    assert predicted_phase_labels(p, TIMES) == [None] * 10


def test_aggregate_sums_confusion_counts():
    pred = [OTHER, OTHER, ECC, ECC, CON, CON, None, OTHER, OTHER, OTHER]
    one = phase_frame_metrics(REF, TIMES, TARGETS)
    two = phase_frame_metrics(REF, TIMES, pred)
    agg = aggregate_phase_metrics([one, two])
    # 20 scored frames, 18 correct.
    assert agg["scoredFrames"] == 20 and agg["accuracy"] == pytest.approx(0.9)


def test_rejects_bad_inputs():
    with pytest.raises(ContractError, match="length"):
        phase_frame_metrics(REF, TIMES, TARGETS[:-1])
    with pytest.raises(ContractError, match="label"):
        phase_frame_metrics(REF, TIMES, [3] + TARGETS[1:])
    with pytest.raises(ContractError):
        phase_frame_metrics(REF, [float("nan")] + TIMES[1:], TARGETS)
