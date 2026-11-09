import pytest

from gymbro_ml.contracts import (
    ANNOTATION_FORMAT,
    ContractError,
    check_header,
    load_json,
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
