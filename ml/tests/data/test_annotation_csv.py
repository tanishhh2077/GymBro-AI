"""CSV event-mark import tests. A blind pilot annotator records `time_s,event`
rows while scrubbing a video; each test feeds a realistic slip (a forgotten
bottom, a doubled mark, a typo) and expects an error naming the line."""
import json
import re
from pathlib import Path

import pytest

from gymbro_ml.contracts import ContractError, Interval, Provenance, Repetition
from gymbro_ml.data.annotation_csv import annotation_template_csv, csv_to_annotation, load_annotation_csv
from gymbro_ml.data.annotations import annotation_to_json, parse_annotation

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "data" / "csv"
META = dict(
    recording_id="syn-csv-r1",
    annotator_id="syn-annotator-csv",
    rubric_version="draft-synthetic-0",
    provenance=Provenance("synthetic", "hand-written fixture"),
    blind=True,
    model_assisted=False,
)


def parse(body: str, header: str = "time_s,event\n"):
    return csv_to_annotation(header + body, where="marks.csv", **META)


def rows(*pairs):
    return "".join(f"{t},{e}\n" for t, e in pairs)


def wrap(*pairs, start=0.0, end=10.0):
    return rows((start, "coverage_start"), *pairs, (end, "coverage_end"))


def test_fixture_matches_hand_written_expected_json():
    a = load_annotation_csv(FIXTURES / "syn-csv-r1.csv", **META)
    expected = json.loads((FIXTURES / "syn-csv-r1.expected.json").read_text(encoding="utf-8"))
    assert annotation_to_json(a) == expected
    assert parse_annotation(expected, "expected") == a


def test_simple_rep_and_round_trip_through_strict_parser():
    a = parse(wrap((1.0, "rep_start"), (1.5, "bottom"), (2.0, "rep_end"), (3.0, "unknown_start"), (4.0, "unknown_end")))
    assert a.repetitions == (Repetition(start=1.0, end=2.0, bottom=1.5),)
    assert a.unknown == (Interval(3.0, 4.0),)
    assert a.coverage == Interval(0.0, 10.0)
    assert parse_annotation(annotation_to_json(a), "rt") == a


def test_metadata_comes_only_from_the_caller(tmp_path):
    # File name looks like a recording and annotator; neither is used.
    p = tmp_path / "rec-999_annotator-zed.csv"
    p.write_text("time_s,event\n" + wrap(), encoding="utf-8")
    a = load_annotation_csv(p, **META)
    assert (a.recording_id, a.annotator_id) == ("syn-csv-r1", "syn-annotator-csv")
    with pytest.raises(TypeError):
        load_annotation_csv(p)  # no defaults: metadata is never invented


@pytest.mark.parametrize("bad", ["", "  "])
def test_empty_annotator_id_is_rejected(bad):
    with pytest.raises(ContractError, match="annotatorId"):
        csv_to_annotation("time_s,event\n" + wrap(), where="m", **{**META, "annotator_id": bad})


def test_bom_comments_blank_lines_and_crlf_are_accepted(tmp_path):
    p = tmp_path / "m.csv"
    text = "﻿# note\r\n\r\n time_s , event \r\n# inside\r\n0,coverage_start\r\n 1.0 , rep_start \r\n1.5,bottom\r\n2,rep_end\r\n\r\n10,coverage_end\r\n"
    p.write_bytes(text.encode("utf-8"))
    a = load_annotation_csv(p, **META)
    assert a.repetitions == (Repetition(start=1.0, end=2.0, bottom=1.5),)


@pytest.mark.parametrize(
    "body,needle",
    [
        # Line numbers count every physical line; the header is line 1.
        (wrap((1.0, "rep_end")), r"line 3: rep_end without an open rep_start"),
        (wrap((1.0, "rep_start"), (1.2, "rep_start")), r"line 4: rep_start while the repetition from line 3 is still open"),
        (wrap((1.0, "rep_start"), (2.0, "rep_end")), r"line 4: rep_end .*no bottom or bottom_unobservable"),
        (wrap((1.0, "rep_start"), (1.5, "bottom"), (1.6, "bottom"), (2.0, "rep_end")), r"line 5: .*bottom was already marked on line 4"),
        (wrap((1.0, "rep_start"), (1.5, "bottom_unobservable"), (1.6, "bottom"), (2.0, "rep_end")), r"line 5: .*already marked on line 4"),
        (wrap((2.0, "rep_start"), (1.5, "bottom"), (3.0, "rep_end")), r"line 4: time 1.5 is earlier than 2.0 on line 3"),
        (wrap((1.0, "rep_start"), (1.0, "bottom"), (2.0, "rep_end")), r"line 4: bottom must be after rep_start"),
        (wrap((1.0, "rep_start"), (1.5, "bottom"), (1.5, "rep_end")), r"line 5: rep_end must be after"),
        (wrap((1.0, "rep_start"), (1.5, "unknown_start"), (1.8, "unknown_end"), (2.0, "bottom"), (3.0, "rep_end")),
         r"line 4: unknown_start inside the repetition opened on line 3"),
        (wrap((1.0, "unknown_start"), (1.5, "rep_start"), (2.0, "bottom"), (3.0, "rep_end"), (4.0, "unknown_end")),
         r"line 4: rep_start inside the unknown interval opened on line 3"),
        (wrap((1.0, "unknown_start"), (1.0, "unknown_end")), r"line 4: unknown_end must be after"),
        (wrap((1.0, "unknown_end")), r"line 3: unknown_end without an open unknown_start"),
        (wrap((1.0, "unknown_start"), (1.5, "unknown_start")), r"line 4: unknown_start while"),
        (rows((0, "coverage_start"), (1.0, "rep_start"), (1.5, "bottom")), r"line 3: repetition .*never closed"),
        (rows((0, "coverage_start"), (1.0, "unknown_start")), r"line 3: unknown interval .*never closed"),
        (rows((0, "coverage_start"), (1.0, "rep_start"), (1.5, "bottom"), (5, "coverage_end")), r"line 5: coverage_end while the repetition from line 3"),
        (rows((1.0, "rep_start")), r"line 2: rep_start before coverage_start"),
        (rows((0, "coverage_start"), (1, "rep_start"), (1.5, "bottom"), (2, "rep_end")), r"no coverage_end"),
        ("", r"no coverage_start"),
        (wrap() + rows((11, "rep_start")), r"line 4: rep_start after coverage_end on line 3"),
        (rows((0, "coverage_start"), (1, "coverage_start"), (5, "coverage_end")), r"line 3: coverage_start already marked on line 2"),
        (rows((3, "coverage_start"), (3, "coverage_end")), r"line 3: coverage_end must be after"),
        (wrap((1.0, "rep-start")), r"line 3: unknown event 'rep-start'"),
        (wrap((1.0, "Rep_Start")), r"line 3: unknown event 'Rep_Start'"),
        (wrap(("nan", "rep_start")), r"line 3: .*finite"),
        (wrap(("inf", "rep_start")), r"line 3: .*finite"),
        (wrap(("1,5", "rep_start")), r"line 3: expected 2 columns"),
        (wrap(("abc", "rep_start")), r"line 3: .*'abc'"),
        (wrap(("", "rep_start")), r"line 3: .*''"),
        (rows((-1, "coverage_start"), (5, "coverage_end")), r"line 2: .*negative"),
        (wrap((1.0, "")), r"line 3: unknown event ''"),
    ],
)
def test_annotator_slips_are_rejected_with_line_numbers(body, needle):
    with pytest.raises(ContractError, match=needle) as exc:
        parse(body)
    assert str(exc.value).startswith("marks.csv")


@pytest.mark.parametrize(
    "text,needle",
    [
        ("0,coverage_start\n5,coverage_end\n", "header"),
        ("time,event\n0,coverage_start\n", "header"),
        ("time_s,event,comment\n", "header"),  # only "note" is a known third column
        ("# only comments\n\n", "header"),
    ],
)
def test_header_is_required(text, needle):
    with pytest.raises(ContractError, match=needle):
        csv_to_annotation(text, where="marks.csv", **META)


def test_oversize_file_is_rejected_before_parsing(tmp_path):
    p = tmp_path / "big.csv"
    p.write_text("time_s,event\n" + "# padding\n" * 100, encoding="utf-8")
    with pytest.raises(ContractError, match="limit"):
        load_annotation_csv(p, max_bytes=100, **META)


def test_non_utf8_file_is_rejected(tmp_path):
    p = tmp_path / "latin.csv"
    p.write_bytes("time_s,event\n# caf\xe9\n".encode("latin-1"))
    with pytest.raises(ContractError, match="UTF-8"):
        load_annotation_csv(p, **META)


def test_template_explains_every_event_and_parses_once_filled():
    t = annotation_template_csv()
    for event in ("rep_start", "bottom", "bottom_unobservable", "rep_end",
                  "unknown_start", "unknown_end", "coverage_start", "coverage_end"):
        assert f"# {event}" in t
    lines = [ln for ln in t.splitlines() if ln.strip() and not ln.lstrip().startswith("#")]
    assert lines == ["time_s,event,note"]
    filled = t + wrap((1.0, "rep_start"), (1.4, "bottom"), (2.0, "rep_end"))
    assert len(csv_to_annotation(filled, where="t", **META).repetitions) == 1


def test_template_describes_events_for_any_exercise():
    # The rubric covers the whole exercise catalog, not only barbell lifts.
    assert not re.search(r"\bbar\b|lockout", annotation_template_csv(), re.IGNORECASE)


NOTE_HEADER = "time_s,event,note\n"


def test_note_on_unknown_start_becomes_the_reason_and_quoted_commas_work():
    body = (
        "0,coverage_start\n"
        '3.0,unknown_start,"bar occludes elbow, then wrist"\n'
        "4.0,unknown_end,\n"  # trailing empty note column, as spreadsheets export it
        "5.0,rep_start\n"  # note column may be omitted entirely
        "5.5,bottom,\n"
        "6.0,rep_end\n"
        "10,coverage_end\n"
    )
    a = parse(body, header=NOTE_HEADER)
    assert a.unknown == (Interval(3.0, 4.0, "bar occludes elbow, then wrist"),)
    assert parse_annotation(annotation_to_json(a), "rt") == a


def test_unknown_start_without_a_note_has_no_reason():
    a = parse(wrap((3.0, "unknown_start"), (4.0, "unknown_end")), header=NOTE_HEADER)
    assert a.unknown == (Interval(3.0, 4.0, None),)


@pytest.mark.parametrize(
    "row,needle",
    [
        # Text on any other row would be dropped, so it is refused instead.
        ('1.0,rep_start,"felt slow"', r"line 3: a note is only kept on unknown_start rows"),
        ("1.0,rep_start,   x", r"line 3: a note is only kept"),
        ('1.0,unknown_start,"' + "x" * 501 + '"', r"line 3: note is 501 characters; limit is 500"),
        ('1.0,unknown_start,"tab\there"', r"line 3: note contains a control character"),
        ('1.0,unknown_start,"unterminated', r"line 3: .*quote"),
        ("1.0,unknown_start,a,b", r"line 3: expected 2 or 3 columns"),
    ],
)
def test_bad_notes_are_rejected(row, needle):
    body = "0,coverage_start\n" + row + "\n10,coverage_end\n"
    with pytest.raises(ContractError, match=needle):
        parse(body, header=NOTE_HEADER)


def test_note_at_exactly_the_limit_is_kept():
    note = "y" * 500
    a = parse(wrap((1.0, f'unknown_start,"{note}"'), (2.0, "unknown_end")), header=NOTE_HEADER)
    assert a.unknown[0].reason == note


def test_note_column_needs_the_three_column_header():
    with pytest.raises(ContractError, match="line 3: expected 2 columns"):
        parse(wrap((1.0, "unknown_start,occluded"), (2.0, "unknown_end")))


def test_template_documents_the_note_column():
    t = annotation_template_csv()
    assert "time_s,event,note" in t.splitlines()
    assert "# note:" in t
