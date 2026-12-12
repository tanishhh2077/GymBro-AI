"""Checks that run on every request before any endpoint, written as pure ASGI middleware.

ASGI is the interface between the web server (uvicorn) and the application: the server
calls the application with the request's details (the "scope"), a ``receive`` function
that hands over the request body piece by piece, and a ``send`` function for the answer.
A middleware is an application that wraps another one and can answer by itself. Pure
ASGI middleware (rather than Starlette's BaseHTTPMiddleware) sees the body as it arrives,
which the request size limit needs.
"""

from collections.abc import Iterable

from fastapi import HTTPException, status
from starlette.datastructures import Headers
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

MIB = 1024 * 1024  # one mebibyte, as MAX_FILE_BYTES in app/parsers counts it

# The most that POST /activities/import may send in all. An import may carry 50 files of
# up to 50 MiB each (2.5 GiB), and Starlette writes every uploaded file to a temporary
# file before the endpoint reads it, so without this limit one request could fill the
# disk. 200 MiB holds four files at the per-file limit, or dozens of ordinary
# recordings (a long run is a few MiB).
MAX_IMPORT_REQUEST_BYTES = 200 * MIB
# The most that any other request may send. Every other endpoint takes a small JSON
# body; registering, the largest today, is well under 1 KiB.
MAX_REQUEST_BYTES = 1 * MIB
IMPORT_PATH = "/activities/import"

# Methods that only read. Every other method (POST, PUT, PATCH, DELETE, ...) may change
# data, so the Origin check applies to it.
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


class OriginCheckMiddleware:
    """Refuse a request that changes data when another website started it (CSRF).

    Cross-site request forgery (CSRF) is when another website makes the athlete's
    browser send a request to Vega; the browser attaches Vega's session cookie, so the
    request would run as the athlete. Browsers name the site that started a request in
    the ``Origin`` header and send it on every cross-site POST, and they mark such a
    request with ``Sec-Fetch-Site: cross-site``. Pages cannot change either header.

    A request whose method may change data is refused with 403 when its Origin is not
    one of ``allowed_origins`` (the CORS_ORIGINS setting) or when it is marked
    cross-site. A request without an Origin header passes: it did not come from another
    site in a browser (curl, scripts and the tests send none). GET, HEAD and OPTIONS
    always pass, so reading and the CORS preflight keep working.
    """

    def __init__(self, app: ASGIApp, allowed_origins: Iterable[str]) -> None:
        self.app = app
        self.allowed_origins = frozenset(allowed_origins)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in SAFE_METHODS:
            headers = Headers(scope=scope)
            origin = headers.get("origin")
            cross_site = headers.get("sec-fetch-site", "").lower() == "cross-site"
            if cross_site or (origin is not None and origin not in self.allowed_origins):
                response = JSONResponse({"detail": "Request from another site refused"}, 403)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


class RequestTooLarge(HTTPException):
    """Raised while the body is read, when the bytes received pass the request's limit.

    The exception is an HTTPException, so FastAPI's exception handling (which sits inside
    this middleware) answers 413 with the usual ``{"detail": ...}`` body even when the
    limit is passed while an endpoint parses an upload.
    """

    def __init__(self, limit: int) -> None:
        super().__init__(status.HTTP_413_CONTENT_TOO_LARGE, _too_large_detail(limit))


class RequestSizeLimitMiddleware:
    """Cap the total size of a request body: 200 MiB for POST /activities/import, 1 MiB
    for everything else.

    A Content-Length header over the limit gets 413 Content Too Large at once, before the
    endpoint runs and without reading the body. A body sent without Content-Length (in
    chunks) is counted as the endpoint reads it, and reading stops with 413 as soon as the
    count passes the limit. The count also applies when Content-Length is present.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        limit = _limit_for(scope)
        content_length = _content_length(scope)
        if content_length is not None and content_length > limit:
            await JSONResponse({"detail": _too_large_detail(limit)}, 413)(scope, receive, send)
            return

        received = 0
        response_started = False

        async def counting_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise RequestTooLarge(limit)
            return message

        async def watching_send(message: Message) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, counting_receive, watching_send)
        except RequestTooLarge as exc:
            # FastAPI normally turns the exception into the 413 answer before it gets
            # here. This answers for any part of the application that lets it through.
            if response_started:
                raise
            await JSONResponse({"detail": exc.detail}, 413)(scope, receive, send)


def _limit_for(scope: Scope) -> int:
    path = scope["path"]
    # Behind a path prefix (uvicorn --root-path), the path still starts with the prefix.
    root_path = scope.get("root_path", "")
    if root_path and path.startswith(root_path):
        path = path[len(root_path) :]
    if scope["method"] == "POST" and path == IMPORT_PATH:
        return MAX_IMPORT_REQUEST_BYTES
    return MAX_REQUEST_BYTES


def _content_length(scope: Scope) -> int | None:
    """The Content-Length header as a number, or None when it is missing or not a number
    (uvicorn refuses such a request before the application sees it)."""
    try:
        return int(Headers(scope=scope)["content-length"])
    except (KeyError, ValueError):
        return None


def _too_large_detail(limit: int) -> str:
    return f"The request is too large. The limit is {limit / MIB:g} MiB."
