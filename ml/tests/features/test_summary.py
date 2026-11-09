import json

from gymbro_ml.contracts import FeatureSequence
from gymbro_ml.features.summary import feature_mask_summary

CHANNELS = ("elbow_angle_deg", "wrist_height", "elbow_height")


def seq(times, mask):
    values = tuple(tuple(1.0 if m else None for m in row) for row in mask)
    dt = tuple(None if i == 0 else times[i] - times[i - 1] for i in range(len(times)))
    return FeatureSequence(
        recording_id="r", feature_set="bench-side-2d", feature_version=1, side="left",
        side_selection="explicit", channels=CHANNELS, times=tuple(times), dt=dt,
        values=values, mask=tuple(tuple(r) for r in mask),
    )


def test_hand_checked_summary():
    # Same pattern as test_extract's five frames (times 0, 0.25, 0.5, 1.0, 1.125):
    # elbow and wrist are observed in frames 0-2; elbow_height also in frame 4.
    s = seq((0.0, 0.25, 0.5, 1.0, 1.125), [
        (True, True, True), (True, True, True), (True, True, True),
        (False, False, False), (False, False, True),
    ])
    assert feature_mask_summary(s) == {
        "recordingId": "r", "featureSet": "bench-side-2d", "featureVersion": 1, "observations": 5,
        "channels": {
            # Masked run is frames 3-4: two observations spanning 1.125 - 1.0 s.
            # Observed values are 0.25 s apart; the trailing run has no observed
            # value after it, so it does not count as a gap between observed values.
            "elbow_angle_deg": {"observed": 3, "observedFraction": 0.6, "longestMaskedRun": 2,
                                "longestMaskedRunSpanS": 0.125, "longestGapBetweenObservedS": 0.25},
            "wrist_height": {"observed": 3, "observedFraction": 0.6, "longestMaskedRun": 2,
                             "longestMaskedRunSpanS": 0.125, "longestGapBetweenObservedS": 0.25},
            # One masked frame (span 0 s) between observations at 0.5 and 1.125 s.
            "elbow_height": {"observed": 4, "observedFraction": 0.8, "longestMaskedRun": 1,
                             "longestMaskedRunSpanS": 0.0, "longestGapBetweenObservedS": 0.625},
        },
    }


def test_fully_masked_and_empty_sequences_say_unavailable_not_zero():
    s = feature_mask_summary(seq((0.0, 0.5), [(False, False, False)] * 2))
    assert s["channels"]["wrist_height"] == {
        "observed": 0, "observedFraction": 0.0, "longestMaskedRun": 2,
        "longestMaskedRunSpanS": 0.5, "longestGapBetweenObservedS": None,
    }
    empty = feature_mask_summary(seq((), []))
    assert empty["observations"] == 0
    assert empty["channels"]["elbow_angle_deg"] == {
        "observed": 0, "observedFraction": None, "longestMaskedRun": 0,
        "longestMaskedRunSpanS": None, "longestGapBetweenObservedS": None,
    }
    json.dumps(empty, allow_nan=False)  # report-ready
