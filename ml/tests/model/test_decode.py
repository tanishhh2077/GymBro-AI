from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, Repetition
from gymbro_ml.model.decode import (
    METHOD,
    REASON_GAP,
    REASON_INCOMPLETE,
    REASON_START_UNOBSERVED,
    REASON_UNOBSERVED,
    load_decoder_params,
    phases_to_repetitions,
)

O, E, C, N = 0, 1, 2, None
PARAMS = {"min_run_frames": 2, "min_rep_seconds": 0.2, "max_rep_seconds": 5.0, "max_gap_seconds": 0.25}
DECODER_V1 = Path(__file__).resolve().parents[2] / "configs" / "tcn" / "decoder-v1.json"


def _times(n):
    return [round(i * 0.1, 6) for i in range(n)]


def _decode(phases, times=None, params=PARAMS):
    return phases_to_repetitions("syn-r", times or _times(len(phases)), phases, params)


def _spans(pred):
    return [(pytest.approx(iv.start), pytest.approx(iv.end), iv.reason) for iv in pred.unavailable]


def test_clean_two_rep_sequence():
    #        0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15
    pred = _decode([O, O, E, E, E, C, C, O, O, E, E, C, C, C, O, O])
    assert pred.status == "ok" and pred.method == METHOD and pred.unavailable == ()
    assert pred.repetitions == (Repetition(start=0.2, end=0.7, bottom=0.5), Repetition(start=0.9, end=1.4, bottom=1.1))
    assert pred.params == PARAMS and pred.params is not PARAMS


def test_flicker_frame_inside_eccentric_does_not_split_rep():
    pred = _decode([O, O, E, E, O, E, E, C, C, C, O, O])
    assert pred.repetitions == (Repetition(start=0.2, end=1.0, bottom=0.7),)


def test_unavailable_frames_mid_rep_abort_cycle_and_are_reported():
    #              0  1  2  3  4  5  6  7  8  9 10
    pred = _decode([O, O, E, E, E, N, N, C, C, O, O])
    # The aborted cycle [0.2, 0.5) and the hidden frames [0.5, 0.7) merge; the
    # concentric run after the hidden time has no eccentric run, so no rep.
    assert pred.repetitions == ()
    assert _spans(pred) == [(0.2, 0.7, f"{REASON_INCOMPLETE}; {REASON_UNOBSERVED}")]


def test_time_gap_aborts_cycle_and_is_reported():
    times = [0.0, 0.1, 0.2, 0.3, 0.4, 1.0, 1.1, 1.2, 1.3]
    pred = _decode([O, O, E, E, E, C, C, O, O], times=times)
    assert pred.repetitions == ()
    assert _spans(pred) == [(0.2, 1.0, f"{REASON_INCOMPLETE}; {REASON_GAP}")]


def test_gap_between_complete_reps_only_marks_the_gap():
    times = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 1.5, 1.6]
    pred = _decode([O, O, E, E, C, C, O, O, O, O], times=times)
    assert pred.repetitions == (Repetition(start=0.2, end=0.6, bottom=0.4),)
    assert _spans(pred) == [(0.7, 1.5, REASON_GAP)]


def test_concentric_without_eccentric_is_not_a_rep():
    pred = _decode([O, O, C, C, C, O, O])
    assert pred.status == "ok" and pred.repetitions == () and pred.unavailable == ()


def test_cycle_truncated_at_end_of_recording_is_incomplete_not_a_rep():
    pred = _decode([O, O, E, E, E, C, C])
    assert pred.repetitions == ()
    assert _spans(pred) == [(0.2, 0.7, REASON_INCOMPLETE)]


def test_rep_duration_limits_drop_implausible_cycles():
    short = dict(PARAMS, max_rep_seconds=0.3)
    assert _decode([O, O, E, E, E, C, C, O, O], params=short).repetitions == ()


def test_all_unavailable_frames_give_unavailable_status():
    pred = _decode([N, N, N])
    assert pred.status == "unavailable" and pred.unavailable_reason
    assert pred.repetitions == ()
    assert _spans(pred) == [(0.0, 0.3, REASON_UNOBSERVED)]


@pytest.mark.parametrize(
    "times, phases, params, message",
    [
        ([0.0, 0.1], [O], PARAMS, "equal non-zero lengths"),
        ([], [], PARAMS, "equal non-zero lengths"),
        ([0.0, 0.1, 0.1], [O, O, O], PARAMS, "strictly increasing"),
        ([0.0, 0.1], [O, 3], PARAMS, "expected None or 0..2"),
        ([0.0, 0.1], [O, True], PARAMS, "expected None or 0..2"),
        ([0.0, 0.1], [O, O], {"min_run_frames": 1}, "missing field"),
        ([0.0, 0.1], [O, O], dict(PARAMS, min_run_frames=0), "integer >= 1"),
        ([0.0, 0.1], [O, O], dict(PARAMS, max_rep_seconds=0.1), "min_rep_seconds < max_rep_seconds"),
    ],
)
def test_rejects_invalid_input(times, phases, params, message):
    with pytest.raises(ContractError, match=message):
        phases_to_repetitions("syn-r", times, phases, params)


def test_committed_decoder_config_is_labeled_unvalidated():
    params = load_decoder_params(str(DECODER_V1))
    assert params["decoderConfig"] == {"name": "decoder-v1", "status": "unvalidated-defaults"}
    assert params["min_run_frames"] >= 1


# ---- method version 2: a cycle needs an observed top before it ---------------

V2 = dict(PARAMS, require_observed_top=True)
DECODER_V2 = DECODER_V1.with_name("decoder-v2.json")


def test_v2_normal_case_is_unchanged():
    phases = [O, O, E, E, E, C, C, O, O, E, E, C, C, C, O, O]
    v1, v2 = _decode(phases), _decode(phases, params=V2)
    assert v1.method_version == "1" and v2.method_version == "2"
    assert v2.repetitions == v1.repetitions == (Repetition(start=0.2, end=0.7, bottom=0.5), Repetition(start=0.9, end=1.4, bottom=1.1))
    assert v2.unavailable == ()


def test_v2_eccentric_at_recording_start_is_not_a_rep():
    #         0  1  2  3  4  5  6  7  8  9 10 11 12
    phases = [E, E, E, C, C, O, O, E, E, C, C, O, O]
    assert len(_decode(phases).repetitions) == 2  # v1 counts the unobserved start
    pred = _decode(phases, params=V2)
    assert pred.repetitions == (Repetition(start=0.7, end=1.1, bottom=0.9),)
    assert _spans(pred) == [(0.0, 0.5, REASON_START_UNOBSERVED)]


def test_v2_eccentric_after_unavailable_frames_is_not_a_rep():
    #         0  1  2  3  4  5  6  7  8  9 10 11
    phases = [O, O, E, E, N, N, E, E, C, C, O, O]
    assert _decode(phases).repetitions == (Repetition(start=0.6, end=1.0, bottom=0.8),)  # the v1 defect
    pred = _decode(phases, params=V2)
    assert pred.repetitions == ()
    assert _spans(pred) == [(0.2, 1.0, f"{REASON_INCOMPLETE}; {REASON_UNOBSERVED}; {REASON_START_UNOBSERVED}")]


def test_v2_eccentric_after_time_gap_is_not_a_rep():
    times = [0.0, 0.1, 0.2, 0.3, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5]
    phases = [O, O, O, O, E, E, C, C, O, O]
    assert _decode(phases, times=times).repetitions == (Repetition(start=1.0, end=1.4, bottom=1.2),)
    pred = _decode(phases, times=times, params=V2)
    assert pred.repetitions == ()
    assert _spans(pred) == [(0.3, 1.4, f"{REASON_GAP}; {REASON_START_UNOBSERVED}")]


def test_v2_back_to_back_cycle_without_top_is_not_a_rep():
    #         0  1  2  3  4  5  6  7  8  9 10 11
    phases = [O, O, E, E, C, C, E, E, C, C, O, O]
    pred = _decode(phases, params=V2)
    assert pred.repetitions == (Repetition(start=0.2, end=0.6, bottom=0.4),)
    assert _spans(pred) == [(0.6, 1.0, REASON_START_UNOBSERVED)]


def test_v2_unconfirmed_lowering_then_top_allows_next_cycle():
    #         0  1  2  3  4  5  6  7  8  9
    phases = [E, E, O, O, E, E, C, C, O, O]
    pred = _decode(phases, params=V2)
    assert pred.repetitions == (Repetition(start=0.4, end=0.8, bottom=0.6),)
    assert _spans(pred) == [(0.0, 0.2, REASON_START_UNOBSERVED)]


def test_committed_configs_keep_v1_and_enable_v2():
    v1, v2 = load_decoder_params(str(DECODER_V1)), load_decoder_params(str(DECODER_V2))
    assert "require_observed_top" not in v1 and v2["require_observed_top"] is True
    assert v2["decoderConfig"] == {"name": "decoder-v2", "status": "unvalidated-defaults"}
    assert {k: v for k, v in v2.items() if k not in ("require_observed_top", "decoderConfig")} == {
        k: v for k, v in v1.items() if k != "decoderConfig"}


def test_rejects_non_boolean_observed_top_flag():
    with pytest.raises(ContractError, match="true or false"):
        _decode([O, O], params=dict(PARAMS, require_observed_top="yes"))
