"""Safe XML loading and small lookup helpers shared by the GPX and TCX parsers.

Elements are matched by their local name (the tag without its ``{namespace}`` part), so
GPX 1.0 and 1.1, TCX v2 and the Garmin extension namespaces (TrackPointExtension v1/v2,
ActivityExtension v2) all work without listing every namespace URI.
"""

import codecs
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml import ElementTree as SafeElementTree

from app.parsers.common import ParseError


def load_xml(data: bytes, root_name: str) -> Element:
    """Parse untrusted XML bytes and return the root element, which must be ``root_name``.

    Uses defusedxml with every guard on: any DOCTYPE, entity declaration or external
    reference is refused before it is expanded or fetched. That blocks "billion laughs"
    entity expansion and external-entity (XXE) file reads. Real GPX and TCX files never
    need a DOCTYPE.
    """
    # Drop a UTF-8 byte order mark and leading whitespace: some exporters write blank
    # lines before "<?xml", which strict XML parsers refuse.
    if data.startswith(codecs.BOM_UTF8):
        data = data[len(codecs.BOM_UTF8) :]
    data = data.lstrip()
    if not data.startswith(b"<"):
        raise ParseError("Not an activity file")
    try:
        root = SafeElementTree.fromstring(
            data, forbid_dtd=True, forbid_entities=True, forbid_external=True
        )
    except DefusedXmlException as error:
        raise ParseError("Not an activity file") from error
    except (SafeElementTree.ParseError, LookupError) as error:
        # LookupError: the XML declaration names an encoding Python does not know.
        raise ParseError("The file is damaged or incomplete") from error
    if local_name(root) != root_name:
        raise ParseError("Not an activity file")
    return root


def local_name(element: Element) -> str:
    """Tag of ``element`` without its namespace, e.g. "trkpt"."""
    tag = element.tag
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def children(element: Element | None, name: str) -> list[Element]:
    """Direct children of ``element`` whose local name is ``name``."""
    if element is None:
        return []
    return [c for c in element if local_name(c) == name]


def child(element: Element | None, *path: str) -> Element | None:
    """First element found by following local names ``path`` down from ``element``."""
    for name in path:
        found = children(element, name)
        element = found[0] if found else None
    return element


def text(element: Element | None) -> str | None:
    """Stripped text of ``element``, or ``None`` when it is missing or empty."""
    if element is None or element.text is None:
        return None
    return element.text.strip() or None
