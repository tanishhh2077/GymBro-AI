import pytest

from gymbro_ml.contracts import (
    ANNOTATION_FORMAT,
    ContractError,
    check_header,
    load_json,
    phase_targets,
    write_json,
)


def test_load_json_rejects_nan_constant(tmp_path):
    p = tmp_path / "x.json"
    p.write_text('{"a": NaN}', encoding="utf-8")
    with pytest.raises(ContractError, match="NaN"):
        load_json(p)


def test_load_json_rejects_oversize_before_parsing(tmp_path):
    p = tmp_path / "big.json"
    p.write_text('{"a": "' + "x" * 100 + '"}', encoding="utf-8")
    with pytest.raises(ContractError, match="limit is 50"):
        load_json(p, max_bytes=50)


def test_load_json_reports_missing_file(tmp_path):
    with pytest.raises(ContractError, match="cannot read"):
        load_json(tmp_path / "absent.json")


def test_check_header_rejects_unknown_version():
    with pytest.raises(ContractError, match="unsupported gymbro.annotation version 2"):
        check_header({"format": ANNOTATION_FORMAT, "version": 2}, ANNOTATION_FORMAT, "a.json")


def test_check_header_rejects_wrong_format():
    with pytest.raises(ContractError, match="format must be"):
        check_header({"format": "other", "version": 1}, ANNOTATION_FORMAT, "a.json")


def test_write_json_is_deterministic(tmp_path):
    a, b = tmp_path / "a.json", tmp_path / "b.json"
    write_json(a, {"b": 1, "a": [1.5, None]})
    write_json(b, {"a": [1.5, None], "b": 1})
    assert a.read_bytes() == b.read_bytes()


def _annotation(reps, unknown=(), coverage=(0.0, 10.0)):
    from gymbro_ml.contracts import Annotation, Interval, Provenance

    return Annotation(
        recording_id="r", annotator_id="a", rubric_version="draft-0",
        provenance=Provenance("synthetic", "test"), blind=True, model_assisted=False,
        coverage=Interval(*coverage), repetitions=tuple(reps), unknown=tuple(unknown),
    )


def test_phase_targets_hand_checked():
    from gymbro_ml.contracts import Interval, Repetition

    ann = _annotation([Repetition(start=1.0, end=3.0, bottom=2.0), Repetition(start=4.0, end=6.0, bottom=None)],
                      unknown=[Interval(7.0, 8.0, "occluded")], coverage=(0.5, 9.0))
    times = [0.0, 0.5, 1.0, 1.9, 2.0, 2.9, 3.0, 4.5, 7.5, 8.0, 9.0]
    # outside, other, ecc, ecc, conc, conc, other(end exclusive), unobservable bottom,
    # unknown, other, outside(coverage end exclusive)
    assert phase_targets(ann, times) == [-1, 0, 1, 1, 2, 2, 0, -1, -1, 0, -1]


def test_phase_targets_rejects_nan_time():
    ann = _annotation([])
    with pytest.raises(ContractError, match="non-finite"):
        phase_targets(ann, [float("nan")])


def test_repetition_fields_must_be_named():
    # Fields are stored as (start, end, bottom) but every report reads
    # start, bottom, end; positional construction would silently swap them.
    from gymbro_ml.contracts import Repetition

    with pytest.raises(TypeError):
        Repetition(1.0, 1.5, 2.0)
    assert Repetition(start=1.0, bottom=1.5, end=2.0).end == 2.0


def test_public_unlicensed_footage_has_its_own_provenance_kind():
    # Public footage with no stated licence is neither synthetic, consented nor
    # licensed. It needs an honest label, and it is human data for the privacy guard.
    from gymbro_ml.data._fields import PROVENANCE_KINDS
    from gymbro_ml.features.pose_trace import parse_provenance

    assert "public-unlicensed" in PROVENANCE_KINDS
    p = parse_provenance({"kind": "public-unlicensed", "source": "RepCount via PoseRAC bundle"}, "t")
    assert p.kind == "public-unlicensed"
