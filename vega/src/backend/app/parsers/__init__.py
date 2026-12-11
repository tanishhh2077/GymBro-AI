"""Read uploaded activity files (.fit, .gpx, .tcx) into one common shape.

Call ``parse_activity_file(filename, data)``. It returns a ``ParsedActivity`` or raises
``ParseError`` whose message can be shown to the athlete as is.

Uploaded files are untrusted. XML formats are parsed with ``defusedxml`` and FIT with
``fitdecode``; any failure inside those libraries becomes a ``ParseError``.
"""

import os
from collections.abc import Callable

from app.parsers.common import ParsedActivity, ParseError
from app.parsers.fit import parse_fit
from app.parsers.gpx import parse_gpx
from app.parsers.tcx import parse_tcx

# Bigger than any real recording (a 24-hour run at one point per second is about
# 20-35 MB as GPX or TCX) but small enough that one upload cannot exhaust memory.
MAX_FILE_BYTES = 50 * 1024 * 1024

__all__ = ["MAX_FILE_BYTES", "ParseError", "ParsedActivity", "parse_activity_file"]

_PARSERS: dict[str, Callable[[bytes], ParsedActivity]] = {
    ".fit": parse_fit,
    ".gpx": parse_gpx,
    ".tcx": parse_tcx,
}


def parse_activity_file(filename: str, data: bytes) -> ParsedActivity:
    """Parse one uploaded file, choosing the format from the file name's extension.

    The extension is matched case-insensitively ("RUN.FIT" works). Raises ``ParseError``
    for an unknown extension, an empty or oversized file, or content that cannot be read.
    """
    extension = os.path.splitext(filename)[1].lower()
    parser = _PARSERS.get(extension)
    if parser is None:
        raise ParseError("Not an activity file")
    if not data:
        raise ParseError("The file is empty")
    if len(data) > MAX_FILE_BYTES:
        raise ParseError("The file is too large")
    return parser(data)
