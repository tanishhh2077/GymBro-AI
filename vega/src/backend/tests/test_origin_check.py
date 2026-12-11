"""The Origin check against cross-site request forgery (app/middleware.py).

Cross-site request forgery (CSRF) is when another website makes the athlete's browser
send a request to Vega, and the browser attaches the athlete's session cookie. Browsers
name the site that started a request in the Origin header, so Vega refuses a request
that changes data when the header names a site other than Vega's own.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select

from app.config import settings
from app.main import create_app
from app.models import Activity, User
from tests.parser_samples import gpx_point, make_gpx

PASSWORD = "correct horse battery"
OTHER_SITE = "https://evil.example"
REFUSED = {"detail": "Request from another site refused"}


def _vega() -> str:
    """Vega's own address, as the browser writes it in the Origin header."""
    return settings.cors_origin_list[0]


def _register(client, **headers):
    return client.post(
        "/auth/register",
        json={"email": "sam@example.com", "password": PASSWORD},
        headers=headers,
    )


def _user_count(db) -> int:
    return db.scalar(select(func.count()).select_from(User))


def test_a_post_from_vegas_own_site_is_allowed(client):
    assert _register(client, Origin=_vega()).status_code == 201


def test_a_post_without_an_origin_header_is_allowed(client):
    # curl, scripts and the test client send no Origin; browsers always send one
    # on a cross-site POST.
    assert _register(client).status_code == 201


def test_a_post_from_another_site_is_refused_before_it_runs(client, db):
    res = _register(client, Origin=OTHER_SITE)

    assert res.status_code == 403
    assert res.json() == REFUSED
    assert _user_count(db) == 0


def test_the_origin_null_is_refused(client, db):
    # Browsers send "null" from sandboxed frames and local files, a common CSRF trick.
    assert _register(client, Origin="null").status_code == 403
    assert _user_count(db) == 0


def test_an_origin_that_only_starts_like_vegas_is_refused(client):
    assert _register(client, Origin=_vega() + ".evil.example").status_code == 403


@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_every_method_that_changes_data_is_checked(client, method):
    res = client.request(method, "/auth/logout", headers={"Origin": OTHER_SITE})

    assert res.status_code == 403
    assert res.json() == REFUSED


@pytest.mark.parametrize("method", ["GET", "HEAD", "OPTIONS"])
def test_reading_is_never_refused(client, method):
    res = client.request(method, "/health", headers={"Origin": OTHER_SITE})

    assert res.status_code != 403


def test_a_get_from_another_site_still_works(client):
    res = client.get("/health", headers={"Origin": OTHER_SITE})

    assert res.status_code == 200


def test_the_cors_preflight_from_vegas_own_site_still_works(client):
    res = client.options(
        "/auth/login",
        headers={"Origin": _vega(), "Access-Control-Request-Method": "POST"},
    )

    assert res.status_code == 200
    assert res.headers["access-control-allow-origin"] == _vega()


def test_a_request_the_browser_marks_cross_site_is_refused(client, db):
    # Sec-Fetch-Site is set by the browser itself; a page cannot change it.
    assert _register(client, **{"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert _register(client, Origin=_vega(), **{"Sec-Fetch-Site": "cross-site"}).status_code == 403
    assert _user_count(db) == 0


def test_a_request_the_browser_marks_same_origin_is_allowed(client):
    res = _register(client, Origin=_vega(), **{"Sec-Fetch-Site": "same-origin"})

    assert res.status_code == 201


def test_an_import_from_another_site_is_refused_and_nothing_is_stored(client, db):
    assert _register(client).status_code == 201
    run = make_gpx(gpx_point("2026-11-29T08:00:00Z") + gpx_point("2026-11-29T08:01:00Z"))

    res = client.post(
        "/activities/import",
        files=[("files", ("run.gpx", run, "application/octet-stream"))],
        headers={"Origin": OTHER_SITE},
    )

    assert res.status_code == 403
    assert db.scalar(select(func.count()).select_from(Activity)) == 0


def test_the_allowed_sites_come_from_the_cors_origins_setting(monkeypatch):
    monkeypatch.setattr(settings, "cors_origins", "https://vega.example.edu, http://localhost:5173")
    client = TestClient(create_app())

    # POST /auth/logout without a session cookie needs no database.
    for allowed in ["https://vega.example.edu", "http://localhost:5173"]:
        assert client.post("/auth/logout", headers={"Origin": allowed}).status_code == 204
    assert client.post("/auth/logout", headers={"Origin": OTHER_SITE}).status_code == 403
