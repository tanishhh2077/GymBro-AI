"""The cap on the total size of a request (RequestSizeLimitMiddleware in app/middleware.py).

POST /activities/import may carry at most 200 MiB; every other request at most 1 MiB.
A Content-Length header over the limit is answered with 413 Content Too Large before
any of the body is read. A body sent without Content-Length (in chunks) is counted as
it arrives and stopped with 413 as soon as it passes the limit.
"""

import asyncio

import httpx
import pytest
from sqlalchemy import func, select

from app import middleware
from app.middleware import RequestSizeLimitMiddleware
from app.models import Activity
from tests.parser_samples import gpx_point, make_gpx

MiB = 1024 * 1024
JSON = {"Content-Type": "application/json"}
PASSWORD = "correct horse battery"


@pytest.fixture
def athlete(client):
    """The test client, signed in."""
    res = client.post("/auth/register", json={"email": "sam@example.com", "password": PASSWORD})
    assert res.status_code == 201
    return client


def _run_gpx() -> bytes:
    """A small run: three points about 100 m and 30 s apart."""
    return make_gpx(
        gpx_point("2026-11-29T08:00:00Z", lat=43.0700)
        + gpx_point("2026-11-29T08:00:30Z", lat=43.0709)
        + gpx_point("2026-11-29T08:01:00Z", lat=43.0718)
    )


def _login_body(size: int) -> bytes:
    """A sign-in request body of exactly ``size`` bytes, padded with a field that sign-in
    ignores."""
    start = b'{"email": "nobody@example.com", "password": "wrong password", "pad": "'
    end = b'"}'
    return start + b"x" * (size - len(start) - len(end)) + end


def _multipart(*files: tuple[str, bytes]) -> tuple[bytes, dict[str, str]]:
    """The body and Content-Type that a browser sends to upload these files."""
    request = httpx.Request(
        "POST",
        "http://testserver/activities/import",
        files=[("files", (name, data, "application/octet-stream")) for name, data in files],
    )
    return request.read(), {"Content-Type": request.headers["Content-Type"]}


def _activity_count(db) -> int:
    return db.scalar(select(func.count()).select_from(Activity))


def test_the_limits_are_200_mib_for_an_import_and_1_mib_for_anything_else():
    assert middleware.MAX_IMPORT_REQUEST_BYTES == 200 * 1024 * 1024
    assert middleware.MAX_REQUEST_BYTES == 1 * 1024 * 1024


# --- every request except an import: 1 MiB -------------------------------------------


def test_a_body_of_exactly_1_mib_is_read(client):
    res = client.post("/auth/login", content=_login_body(MiB), headers=JSON)

    assert res.request.headers["Content-Length"] == str(MiB)
    assert res.status_code == 401  # read and answered by sign-in as usual


def test_a_body_one_byte_over_1_mib_is_refused(client):
    res = client.post("/auth/login", content=_login_body(MiB + 1), headers=JSON)

    assert res.status_code == 413
    assert res.json() == {"detail": "The request is too large. The limit is 1 MiB."}


def test_a_body_without_content_length_is_counted_as_it_arrives(client):
    at_limit = client.post("/auth/login", content=iter([_login_body(MiB)]), headers=JSON)
    over = client.post("/auth/login", content=iter([_login_body(MiB + 1)]), headers=JSON)

    assert "Content-Length" not in over.request.headers  # sent in chunks
    assert at_limit.status_code == 401
    assert over.status_code == 413
    assert over.json() == {"detail": "The request is too large. The limit is 1 MiB."}


def test_a_content_length_over_the_limit_is_refused_without_reading_the_body(client):
    read = []

    def body():
        read.append(True)
        yield b"{}"

    res = client.post(
        "/auth/login", content=body(), headers={**JSON, "Content-Length": str(MiB + 1)}
    )

    assert res.status_code == 413
    assert read == []


def test_the_import_limit_is_only_for_posting_an_import(athlete):
    over_1_mib = b"x" * (MiB + 1)

    assert athlete.put("/activities/import", content=over_1_mib).status_code == 413
    assert athlete.post("/activities", content=over_1_mib).status_code == 413


# --- POST /activities/import: 200 MiB --------------------------------------------------


def test_an_import_may_be_larger_than_1_mib(athlete):
    files = [("run.gpx", _run_gpx()), ("notes.txt", b"x" * (2 * MiB))]
    res = athlete.post(
        "/activities/import",
        files=[("files", (name, data, "application/octet-stream")) for name, data in files],
    )

    assert res.status_code == 200
    assert [r["status"] for r in res.json()["results"]] == ["imported", "failed"]


@pytest.mark.parametrize("chunked", [False, True], ids=["content-length", "chunked"])
def test_an_import_of_exactly_its_limit_is_read(athlete, db, monkeypatch, chunked):
    body, headers = _multipart(("run.gpx", _run_gpx()))
    monkeypatch.setattr(middleware, "MAX_IMPORT_REQUEST_BYTES", len(body))

    res = athlete.post(
        "/activities/import", content=iter([body]) if chunked else body, headers=headers
    )

    assert res.status_code == 200
    assert _activity_count(db) == 1


@pytest.mark.parametrize("chunked", [False, True], ids=["content-length", "chunked"])
def test_an_import_one_byte_over_its_limit_is_refused_and_nothing_is_stored(
    athlete, db, monkeypatch, chunked
):
    # Without Content-Length the limit is reached while the endpoint parses the form;
    # the answer must still be a 413, not a 500 Internal Server Error.
    body, headers = _multipart(("run.gpx", _run_gpx()))
    monkeypatch.setattr(middleware, "MAX_IMPORT_REQUEST_BYTES", len(body) - 1)

    res = athlete.post(
        "/activities/import", content=iter([body]) if chunked else body, headers=headers
    )

    assert res.status_code == 413
    assert res.json()["detail"].startswith("The request is too large.")
    assert _activity_count(db) == 0
    # The athlete can import the same file afterwards: nothing was half stored.
    monkeypatch.setattr(middleware, "MAX_IMPORT_REQUEST_BYTES", len(body))
    assert athlete.post("/activities/import", content=body, headers=headers).status_code == 200
    assert _activity_count(db) == 1


# --- at the ASGI level, where the body arrives in pieces -------------------------------


def _call(scope_extra: dict, chunks: list[bytes], headers=()) -> tuple[list, list, list]:
    """Send ``chunks`` through the middleware to an app that reads the whole body and
    answers 200. Returns the chunks pulled, the messages sent and the app's calls."""
    pulled, sent, app_calls = [], [], []

    async def app(scope, receive, send):
        app_calls.append(scope["path"])
        while (await receive()).get("more_body"):
            pass
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    async def receive():
        chunk = chunks[len(pulled)]
        pulled.append(chunk)
        return {"type": "http.request", "body": chunk, "more_body": len(pulled) < len(chunks)}

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http",
        "method": "POST",
        "path": "/auth/login",
        "root_path": "",
        "headers": list(headers),
        **scope_extra,
    }
    asyncio.run(RequestSizeLimitMiddleware(app)(scope, receive, send))
    return pulled, sent, app_calls


def test_a_body_in_pieces_is_stopped_as_soon_as_it_passes_the_limit(monkeypatch):
    monkeypatch.setattr(middleware, "MAX_REQUEST_BYTES", 250)

    pulled, sent, _ = _call({}, [b"x" * 100] * 10)

    assert len(pulled) == 3  # 100, 200, then 300 bytes: stop
    assert sent[0]["status"] == 413


def test_a_body_in_pieces_of_exactly_the_limit_passes(monkeypatch):
    monkeypatch.setattr(middleware, "MAX_REQUEST_BYTES", 250)

    pulled, sent, _ = _call({}, [b"x" * 100, b"x" * 100, b"x" * 50])

    assert len(pulled) == 3
    assert sent[0]["status"] == 200


def test_a_content_length_over_the_limit_is_answered_before_the_app_runs(monkeypatch):
    monkeypatch.setattr(middleware, "MAX_REQUEST_BYTES", 250)

    pulled, sent, app_calls = _call({}, [b"x"], headers=[(b"content-length", b"251")])

    assert sent[0]["status"] == 413
    assert pulled == []
    assert app_calls == []


def test_the_import_limit_applies_when_the_app_is_served_under_a_path_prefix(monkeypatch):
    monkeypatch.setattr(middleware, "MAX_REQUEST_BYTES", 100)
    monkeypatch.setattr(middleware, "MAX_IMPORT_REQUEST_BYTES", 250)

    _, sent, _ = _call(
        {"path": "/api/activities/import", "root_path": "/api"}, [b"x" * 100, b"x" * 100]
    )

    assert sent[0]["status"] == 200
