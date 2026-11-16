"""Small field validators shared by the data parsers. Each one names the exact
field path in its ContractError so a malformed file can be fixed by hand."""
from __future__ import annotations

from typing import Any

from ..contracts import ContractError, Provenance, finite

PROVENANCE_KINDS = ("synthetic", "consented-private", "public-licensed", "public-unlicensed")
_PROVENANCE_KEYS = {"kind", "source", "consentRef", "notes"}


def join(where: str, field: str) -> str:
    return f"{where}.{field}" if where else field


def check_keys(obj: dict[str, Any], required: set[str], optional: set[str], where: str) -> None:
    """Reject missing required keys and any unexpected key, so a misspelt field
    (for example "repetitons") fails instead of silently reading as absent."""
    missing = sorted(required - obj.keys())
    if missing:
        raise ContractError(join(where, missing[0]), "required field is missing")
    extra = sorted(obj.keys() - required - optional)
    if extra:
        raise ContractError(where or "<root>", f"unexpected field(s) {', '.join(map(repr, extra))}")


def require_object(value: Any, where: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ContractError(where, "expected a JSON object")
    return value


def require_list(value: Any, where: str) -> list[Any]:
    if not isinstance(value, list):
        raise ContractError(where, "expected a JSON array")
    return value


def require_id(value: Any, where: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ContractError(where, f"expected a non-empty string, got {value!r}")
    return value


def optional_str(value: Any, where: str) -> str | None:
    if value is None:
        return None
    return require_id(value, where)


def require_bool(value: Any, where: str) -> bool:
    if not isinstance(value, bool):
        raise ContractError(where, f"expected true or false, got {value!r}")
    return value


def require_time(value: Any, where: str) -> float:
    """A media time in seconds: a finite, non-negative JSON number (not a bool)."""
    if not finite(value):
        raise ContractError(where, f"expected a finite number of seconds, got {value!r}")
    if value < 0:
        raise ContractError(where, f"time must not be negative, got {value!r}")
    return float(value)


def parse_provenance(value: Any, where: str) -> Provenance:
    obj = require_object(value, where)
    check_keys(obj, {"kind", "source"}, _PROVENANCE_KEYS, where)
    kind = obj["kind"]
    if kind not in PROVENANCE_KINDS:
        raise ContractError(f"{where}.kind", f"must be one of {', '.join(PROVENANCE_KINDS)}; got {kind!r}")
    consent_ref = optional_str(obj.get("consentRef"), f"{where}.consentRef")
    if kind == "consented-private" and consent_ref is None:
        # Claiming consent without pointing at its record is not allowed (R11).
        raise ContractError(f"{where}.consentRef", "consented-private data must name its consent record")
    return Provenance(
        kind=kind,
        source=require_id(obj["source"], f"{where}.source"),
        consent_ref=consent_ref,
        notes=optional_str(obj.get("notes"), f"{where}.notes"),
    )


def provenance_to_json(p: Provenance) -> dict[str, Any]:
    out: dict[str, Any] = {"kind": p.kind, "source": p.source}
    if p.consent_ref is not None:
        out["consentRef"] = p.consent_ref
    if p.notes is not None:
        out["notes"] = p.notes
    return out


def prefixed(where: str, exc: ContractError) -> ContractError:
    """Re-root an error raised with a field-relative location under a file name."""
    return ContractError(f"{where}: {exc.where}", exc.detail)
