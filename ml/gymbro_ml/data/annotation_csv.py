"""Import an annotator's event marks from a two-column CSV.

In a blind pilot an annotator scrubs the video and records one row per mark:

    time_s,event
    0.0,coverage_start
    1.2,rep_start
    2.0,bottom
    2.9,rep_end
    ...
    12.0,coverage_end

An optional third column, `note`, is allowed when the header is
`time_s,event,note`. Rows are read with the csv module, so a note may contain
commas inside double quotes. A note is kept only on an `unknown_start` row,
where it becomes the unknown interval's reason (for example "bar occludes
elbow"). Text on any other row is rejected rather than dropped: there is no
field to keep it in, and silently discarding an annotator's words could hide
a doubt about that mark. Notes are limited to MAX_NOTE_CHARS and may not
contain control characters (tabs, line breaks), so one row stays one line.

This is easier to produce than hand-written JSON, but slips are common (a
forgotten bottom, a doubled mark, a typo), so the reader is a strict state
machine that names the physical line of the first slip instead of guessing.
A repetition's bottom must be marked explicitly, either `bottom` or
`bottom_unobservable`; it is never silently left unknown.

Recording ID, annotator ID, rubric, provenance and the blind/model-assisted
flags come only from the caller. Nothing is inferred from the file name, and
there are no defaults, so an annotator identity can never be made up here.
The result is re-checked by the strict JSON parser (parse_annotation).
"""
from __future__ import annotations

import csv
import math
import unicodedata
from dataclasses import dataclass
from pathlib import Path

from ..contracts import Annotation, ContractError, Interval, Provenance, Repetition
from .annotations import annotation_to_json, parse_annotation

HEADER = ("time_s", "event")
NOTE_HEADER = ("time_s", "event", "note")
MAX_NOTE_CHARS = 500
MAX_CSV_BYTES = 1024 * 1024

EVENTS: dict[str, str] = {
    "coverage_start": "first moment you watched and labeled (usually 0); exactly once, before every other mark",
    "coverage_end": "last moment you watched and labeled; exactly once, after every other mark",
    "rep_start": "you leave the rest position to begin a repetition",
    "bottom": "the turnaround of the open repetition, even when it is at the top (pull-up)",
    "bottom_unobservable": "use instead of bottom when the turnaround cannot be seen; its time is not used",
    "rep_end": "back at the rest position; needs a bottom or bottom_unobservable first",
    "unknown_start": "start of a span you cannot label (occluded, out of frame); not inside a repetition",
    "unknown_end": "end of that span",
}


@dataclass
class _Open:
    time: float
    line: int


def annotation_template_csv() -> str:
    """Header plus comment lines explaining each event, for an annotator to fill."""
    lines = [
        "# GymBro AI event marks. One mark per row: seconds on the video timeline, event name.",
        "# Times must never go backwards. Lines starting with # and blank lines are ignored.",
        "# Events:",
    ]
    lines += [f"# {name}: {meaning}" for name, meaning in EVENTS.items()]
    lines += [
        f"# note: optional; kept only on unknown_start rows as the reason (at most {MAX_NOTE_CHARS} characters).",
        '#   Put a note containing commas in double quotes. Leave it empty on every other row.',
        ",".join(NOTE_HEADER),
    ]
    return "\n".join(lines) + "\n"


def _cells(raw: str, line: int) -> list[str]:
    """Split one physical line as CSV. A quoted field cannot span lines, so an
    unclosed quote is reported on the line where it starts."""
    try:
        cells = next(csv.reader([raw], strict=True))
    except csv.Error as exc:
        raise ContractError(f"line {line}", f"cannot read the row as CSV ({exc}); check the quote marks") from None
    return [cell.strip() for cell in cells]


def _note(text: str, event: str, line: int) -> str | None:
    if not text:
        return None
    if event != "unknown_start":
        raise ContractError(
            f"line {line}", f"a note is only kept on unknown_start rows; remove it from this {event} row ({text!r})"
        )
    if len(text) > MAX_NOTE_CHARS:
        raise ContractError(f"line {line}", f"note is {len(text)} characters; limit is {MAX_NOTE_CHARS}")
    if any(unicodedata.category(ch) == "Cc" for ch in text):
        raise ContractError(f"line {line}", "note contains a control character (tab, line break or similar)")
    return text


def _time(text: str, line: int) -> float:
    try:
        value = float(text)
    except ValueError:
        raise ContractError(f"line {line}", f"time_s must be a number of seconds, got {text!r}") from None
    if not math.isfinite(value):
        raise ContractError(f"line {line}", f"time_s must be finite, got {text!r}")
    if value < 0:
        raise ContractError(f"line {line}", f"time_s must not be negative, got {text!r}")
    return value


def _parse_rows(text: str) -> tuple[Interval, list[Repetition], list[Interval]]:
    text = text.removeprefix("﻿")
    header: tuple[str, ...] | None = None
    cov_start: _Open | None = None
    cov_end: _Open | None = None
    rep: _Open | None = None
    bottom: _Open | None = None
    bottom_time: float | None = None
    unknown: _Open | None = None
    unknown_note: str | None = None
    last: _Open | None = None
    reps: list[Repetition] = []
    unknowns: list[Interval] = []

    for line, raw in enumerate(text.splitlines(), start=1):
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        cells = _cells(raw, line)
        if header is None:
            if tuple(cells) not in (HEADER, NOTE_HEADER):
                raise ContractError(
                    f"line {line}", f"expected the header 'time_s,event' or 'time_s,event,note', got {raw.strip()!r}"
                )
            header = tuple(cells)
            continue
        if header == HEADER and len(cells) != 2:
            raise ContractError(f"line {line}", f"expected 2 columns (time_s,event), got {len(cells)}: {raw.strip()!r}")
        if header == NOTE_HEADER and len(cells) not in (2, 3):
            raise ContractError(
                f"line {line}", f"expected 2 or 3 columns (time_s,event[,note]), got {len(cells)}: {raw.strip()!r}"
            )
        event = cells[1]
        if event not in EVENTS:
            raise ContractError(f"line {line}", f"unknown event {event!r}; expected one of {', '.join(EVENTS)}")
        t = _time(cells[0], line)
        note = _note(cells[2] if len(cells) == 3 else "", event, line)
        if last is not None and t < last.time:
            raise ContractError(f"line {line}", f"time {t} is earlier than {last.time} on line {last.line}; marks must not go backwards")
        last = _Open(t, line)
        here = f"line {line}"

        if event == "coverage_start":
            if cov_start is not None:
                raise ContractError(here, f"coverage_start already marked on line {cov_start.line}")
            cov_start = last
            continue
        if cov_start is None:
            raise ContractError(here, f"{event} before coverage_start")
        if cov_end is not None:
            raise ContractError(here, f"{event} after coverage_end on line {cov_end.line}")

        if event == "coverage_end":
            if rep is not None:
                raise ContractError(here, f"coverage_end while the repetition from line {rep.line} is still open")
            if unknown is not None:
                raise ContractError(here, f"coverage_end while the unknown interval from line {unknown.line} is still open")
            if not t > cov_start.time:
                raise ContractError(here, f"coverage_end must be after coverage_start ({cov_start.time}, line {cov_start.line})")
            cov_end = last
        elif event == "rep_start":
            if rep is not None:
                raise ContractError(here, f"rep_start while the repetition from line {rep.line} is still open")
            if unknown is not None:
                raise ContractError(here, f"rep_start inside the unknown interval opened on line {unknown.line}")
            rep, bottom, bottom_time = last, None, None
        elif event in ("bottom", "bottom_unobservable"):
            if rep is None:
                raise ContractError(here, f"{event} without an open rep_start")
            if bottom is not None:
                raise ContractError(here, f"{event}: the bottom was already marked on line {bottom.line}")
            if not t > rep.time:
                raise ContractError(here, f"{event} must be after rep_start ({rep.time}, line {rep.line})")
            bottom = last
            bottom_time = t if event == "bottom" else None
        elif event == "rep_end":
            if rep is None:
                raise ContractError(here, "rep_end without an open rep_start")
            if bottom is None:
                raise ContractError(
                    here, f"rep_end but the repetition from line {rep.line} has no bottom or bottom_unobservable mark"
                )
            if not t > bottom.time:
                raise ContractError(here, f"rep_end must be after the bottom mark ({bottom.time}, line {bottom.line})")
            reps.append(Repetition(start=rep.time, end=t, bottom=bottom_time))
            rep = bottom = None
        elif event == "unknown_start":
            if rep is not None:
                raise ContractError(here, f"unknown_start inside the repetition opened on line {rep.line}")
            if unknown is not None:
                raise ContractError(here, f"unknown_start while the unknown interval from line {unknown.line} is still open")
            unknown, unknown_note = last, note
        elif event == "unknown_end":
            if unknown is None:
                raise ContractError(here, "unknown_end without an open unknown_start")
            if not t > unknown.time:
                raise ContractError(here, f"unknown_end must be after unknown_start ({unknown.time}, line {unknown.line})")
            unknowns.append(Interval(unknown.time, t, unknown_note))
            unknown = None

    if header is None:
        raise ContractError("end of file", "no header line 'time_s,event' or 'time_s,event,note' found")
    if rep is not None:
        raise ContractError(f"line {rep.line}", "repetition opened here was never closed with rep_end")
    if unknown is not None:
        raise ContractError(f"line {unknown.line}", "unknown interval opened here was never closed with unknown_end")
    if cov_start is None:
        raise ContractError("end of file", "no coverage_start mark")
    if cov_end is None:
        raise ContractError("end of file", "no coverage_end mark")
    return Interval(cov_start.time, cov_end.time), reps, unknowns


def csv_to_annotation(
    csv_text: str,
    *,
    recording_id: str,
    annotator_id: str,
    rubric_version: str,
    provenance: Provenance,
    blind: bool,
    model_assisted: bool,
    where: str,
) -> Annotation:
    """Convert event-mark CSV text into a strictly validated Annotation."""
    try:
        coverage, reps, unknowns = _parse_rows(csv_text)
    except ContractError as exc:
        raise ContractError(f"{where}: {exc.where}", exc.detail) from None
    draft = Annotation(
        recording_id=recording_id,
        annotator_id=annotator_id,
        rubric_version=rubric_version,
        provenance=provenance,
        blind=blind,
        model_assisted=model_assisted,
        coverage=coverage,
        repetitions=tuple(reps),
        unknown=tuple(unknowns),
    )
    # The strict JSON parser re-checks metadata (non-empty IDs, provenance
    # kind, boolean flags) and every interval rule in one place.
    return parse_annotation(annotation_to_json(draft), where)


def load_annotation_csv(
    path: Path | str,
    *,
    recording_id: str,
    annotator_id: str,
    rubric_version: str,
    provenance: Provenance,
    blind: bool,
    model_assisted: bool,
    max_bytes: int = MAX_CSV_BYTES,
) -> Annotation:
    """Read a bounded UTF-8 CSV file (a leading byte-order mark is allowed)."""
    p = Path(path)
    try:
        size = p.stat().st_size
    except OSError as exc:
        raise ContractError(str(p), f"cannot read file ({exc.strerror})") from exc
    if size > max_bytes:
        raise ContractError(str(p), f"file is {size} bytes; limit is {max_bytes}")
    try:
        text = p.read_bytes().decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ContractError(str(p), "file is not UTF-8 text") from exc
    return csv_to_annotation(
        text,
        recording_id=recording_id,
        annotator_id=annotator_id,
        rubric_version=rubric_version,
        provenance=provenance,
        blind=blind,
        model_assisted=model_assisted,
        where=str(p),
    )
