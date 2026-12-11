"""Minimal FIT encoder that builds small synthetic .fit files for the parser tests.

A FIT file is a 14-byte header, a list of records and a 2-byte CRC (a checksum over
everything before it). Each record is either a *definition message*, which says which
fields a message type carries and how many bytes each takes, or a *data message*, which
holds the values in that layout. This encoder writes a fresh definition before every
data message: valid FIT, and it keeps the code short.

Only the messages and fields the parser reads are listed. Values are given in real
units (metres, seconds, degrees, aware datetimes) and scaled here the way the FIT
profile says, so the tests read naturally. ``None`` writes FIT's "invalid" marker, and
a tuple writes an array field (several values in one field), which FIT allows.
"""

import struct
from datetime import UTC, datetime

FIT_EPOCH = datetime(1989, 12, 31, tzinfo=UTC)

# Enum values from the FIT profile, named for readability in tests.
FILE_ACTIVITY, FILE_WORKOUT = 4, 5
RUNNING, CYCLING, SWIMMING, TRAINING, WALKING = 1, 2, 5, 10, 11
GENERIC, LAP_SWIMMING, STRENGTH_TRAINING = 0, 17, 20
LENGTH_IDLE, LENGTH_ACTIVE = 0, 1

# FIT base type name -> (base type id, struct format, invalid value)
_BASE_TYPES = {
    "enum": (0x00, "B", 0xFF),
    "uint8": (0x02, "B", 0xFF),
    "uint16": (0x84, "H", 0xFFFF),
    "sint32": (0x85, "i", 0x7FFFFFFF),
    "uint32": (0x86, "I", 0xFFFFFFFF),
}

# Message name -> (global message number, {field: (field number, type, scale, offset)}).
# "time" is a uint32 of seconds since FIT_EPOCH; "semicircles" is a sint32 angle.
_MESSAGES = {
    "file_id": (0, {"type": (0, "enum")}),
    "sport": (12, {"sport": (0, "enum"), "sub_sport": (1, "enum"), "name": (3, "string")}),
    "session": (18, {
        "start_time": (2, "time"),
        "sport": (5, "enum"),
        "sub_sport": (6, "enum"),
        "total_elapsed_time": (7, "uint32", 1000),
        "total_distance": (9, "uint32", 100),
        "pool_length": (44, "uint16", 100),
    }),
    "lap": (19, {
        "start_time": (2, "time"),
        "total_elapsed_time": (7, "uint32", 1000),
        "total_distance": (9, "uint32", 100),
        "total_cycles": (10, "uint32"),
        "sport": (25, "enum"),
    }),
    "record": (20, {
        "timestamp": (253, "time"),
        "position_lat": (0, "semicircles"),
        "position_long": (1, "semicircles"),
        "altitude": (2, "uint16", 5, 500),
        "heart_rate": (3, "uint8"),
        "cadence": (4, "uint8"),
        "distance": (5, "uint32", 100),
        "speed": (6, "uint16", 1000),
        "power": (7, "uint16"),
    }),
    "workout": (26, {"wkt_name": (8, "string")}),
    "length": (101, {
        "start_time": (2, "time"),
        "total_elapsed_time": (3, "uint32", 1000),
        "total_strokes": (5, "uint16"),
        "length_type": (12, "enum"),
    }),
}

_CRC_TABLE = (
    0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401,
    0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400,
)


def fit_crc(data: bytes) -> int:
    """CRC-16 as defined by the FIT SDK, computed four bits at a time."""
    crc = 0
    for byte in data:
        for nibble in (byte & 0xF, byte >> 4):
            tmp = _CRC_TABLE[crc & 0xF]
            crc = (crc >> 4) & 0x0FFF
            crc = crc ^ tmp ^ _CRC_TABLE[nibble]
    return crc


def build_fit(*messages: tuple[str, dict]) -> bytes:
    """Encode ``(message name, {field: value})`` pairs as a complete FIT file."""
    body = b"".join(_encode_message(name, values) for name, values in messages)
    header = struct.pack("<BBHI4s", 14, 0x20, 2132, len(body), b".FIT")
    header += struct.pack("<H", fit_crc(header))
    data = header + body
    return data + struct.pack("<H", fit_crc(data))


def at(hh_mm_ss: str) -> datetime:
    """A UTC time on 2026-11-25, the day of the synthetic test activities."""
    return datetime.fromisoformat(f"2026-11-25T{hh_mm_ss}+00:00")


def _encode_message(name: str, values: dict) -> bytes:
    global_number, fields = _MESSAGES[name]
    definitions, payload = [], b""
    for field_name, value in values.items():
        number, kind, *scaling = fields[field_name]
        base_type, raw = _encode_value(kind, value, scaling)
        definitions.append(struct.pack("<BBB", number, len(raw), base_type))
        payload += raw
    # Definition record: header 0x40 (definition, local type 0), reserved byte,
    # architecture 0 (little-endian), global message number, number of fields.
    definition = struct.pack("<BBBHB", 0x40, 0, 0, global_number, len(definitions))
    # Data record: header 0x00 (data, local type 0), then the values.
    return definition + b"".join(definitions) + b"\x00" + payload


def _encode_value(kind: str, value, scaling: list) -> tuple[int, bytes]:
    if kind == "string":
        return 0x07, value.encode("utf-8") + b"\x00"
    if isinstance(value, tuple):
        encoded = [_encode_value(kind, item, scaling) for item in value]
        return encoded[0][0], b"".join(raw for _, raw in encoded)
    if kind == "time":
        kind = "uint32"
        value = None if value is None else (value - FIT_EPOCH).total_seconds()
    elif kind == "semicircles":
        kind = "sint32"
        value = None if value is None else value * 2**31 / 180
    base_type, fmt, invalid = _BASE_TYPES[kind]
    scale, offset = (list(scaling) + [1, 0][len(scaling):])[:2]
    raw = invalid if value is None else round((value + offset) * scale)
    return base_type, struct.pack("<" + fmt, raw)
