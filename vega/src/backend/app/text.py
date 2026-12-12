"""Cleaning the free text that athletes type: goal names, targets, notes and display names.

The text is untrusted. It is stored, shown back in the browser, and some of it (goal
notes) is given to the coach as data. Cleaning removes two Unicode categories:

- Cc, control characters, such as NUL (which Postgres refuses to store) or the bell.
- Cf, format characters, which change how text looks without being visible, such as
  the zero-width space or U+202E, which makes the text after it display backwards.

Line breaks and tabs are also control characters. Cleaning turns them into a space,
so that "Spring\\n10K" becomes "Spring 10K" rather than "Spring10K". A field that
allows several lines (goal notes) keeps its line breaks as "\\n".

``text_rule`` turns these rules into a Pydantic validator, a function that Pydantic
runs on a request field after reading it. The length limits count characters after
cleaning.
"""

import unicodedata
from typing import Annotated

from pydantic import AfterValidator
from pydantic_core import PydanticCustomError

_REMOVED_CATEGORIES = ("Cc", "Cf")


def clean_text(value: str, *, multiline: bool = False) -> str:
    """The text without control and format characters, trimmed at both ends."""
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    kept = []
    for char in value:
        if char == "\n" and multiline:
            kept.append(char)
        elif unicodedata.category(char) in _REMOVED_CATEGORIES:
            if char.isspace():  # a tab, line break or other spacing control character
                kept.append(" ")
        else:
            kept.append(char)
    return "".join(kept).strip()


def text_rule(
    message: str, *, max_length: int, required: bool, multiline: bool = False
) -> AfterValidator:
    """A Pydantic validator that cleans a text field and checks its length.

    ``message`` is the error the athlete sees when the cleaned text is too long, or
    empty although ``required``. An optional field that is empty after cleaning is
    stored as None, so "no value" has one form only.
    """

    def check(value: str) -> str | None:
        cleaned = clean_text(value, multiline=multiline)
        if not cleaned and not required:
            return None
        if not cleaned or len(cleaned) > max_length:
            raise PydanticCustomError("text_length", message)
        return cleaned

    return AfterValidator(check)


def range_rule(message: str, low: int, high: int) -> AfterValidator:
    """A Pydantic validator that refuses a whole number outside ``low``..``high``.

    Pydantic's own ``Field(ge=..., le=...)`` would answer "Input should be greater
    than or equal to 1"; this rule answers with ``message`` instead.
    """

    def check(value: int) -> int:
        if not low <= value <= high:
            raise PydanticCustomError("out_of_range", message)
        return value

    return AfterValidator(check)


# The name shown in the app, set at registration (POST /auth/register) and on the
# settings screen (PATCH /me). Null means no display name.
DisplayName = Annotated[
    str, text_rule("Enter a display name of 1 to 120 characters", max_length=120, required=True)
]
