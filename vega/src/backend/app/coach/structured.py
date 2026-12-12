"""Helpers for structured output, shared by the insight and the weekly plan.

- ``api_schema``: the JSON schema sent to the API, without the limits structured
  outputs don't accept (Pydantic still enforces them on the reply).
- ``schema_reasons``: fixed-template reasons for a Pydantic error, with no model text.
- ``round_half_up``: rounding as people expect it (8.25 -> 8.3).
"""

import copy
from collections.abc import Collection
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from pydantic import BaseModel, ValidationError

# The insight's output field names: kept in schema reasons, anything else becomes "?".
INSIGHT_FIELDS = frozenset(
    {
        "headline",
        "observations",
        "text",
        "metric_refs",
        "likely_cause",
        "suggestion",
        "confidence",
        "thin_data",
    }
)

_DROPPED_KEYS = ("maxLength", "maxItems")
_DROPPED_NUMBER_KEYS = ("minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum")


def round_half_up(x: float, decimals: int = 0) -> Decimal:
    """Half up, never Python's half to even: 8.25 -> 8.3, 64.5 -> 65."""
    exponent = Decimal(1).scaleb(-decimals)
    return Decimal(str(x)).quantize(exponent, rounding=ROUND_HALF_UP)


def api_schema(model: type[BaseModel]) -> dict[str, Any]:
    """The JSON schema sent to the API: limits it does not support removed, and every
    object closed. Pydantic still enforces the removed limits after the reply.

    Removed: ``maxLength``, ``maxItems``, ``minItems`` above 1, and numeric limits
    (``minimum``, ``maximum`` and the exclusive forms).
    """

    def walk(node: Any, in_properties: bool = False) -> Any:
        if isinstance(node, dict):
            out = {}
            for key, value in node.items():
                if not in_properties:
                    if key in _DROPPED_KEYS:
                        continue
                    if key == "minItems" and isinstance(value, int) and value > 1:
                        continue
                    if key in _DROPPED_NUMBER_KEYS and isinstance(value, int | float):
                        continue
                # The keys of "properties" (and "$defs") are names, not schema keywords.
                out[key] = walk(
                    value, in_properties=key in ("properties", "$defs") and not in_properties
                )
            if not in_properties and out.get("type") == "object":
                out["additionalProperties"] = False
            return out
        if isinstance(node, list):
            return [walk(item) for item in node]
        return node

    return walk(copy.deepcopy(model.model_json_schema()))


def schema_reasons(error: ValidationError, fields: Collection[str] = INSIGHT_FIELDS) -> list[str]:
    """Fixed-template reasons for a Pydantic error: no model text, ever.

    A ``loc`` part is kept only if it is an integer or one of ``fields`` (the output's
    own field names); anything else becomes ``?``.
    """
    reasons: list[str] = []
    for item in error.errors():
        if item["type"] == "extra_forbidden":
            reason = "schema: unexpected field"
        else:
            loc = ".".join(
                str(part) if isinstance(part, int) or part in fields else "?"
                for part in item["loc"]
            )
            reason = f"schema: {loc} {item['type']}"
        if reason not in reasons:
            reasons.append(reason)
    return reasons
