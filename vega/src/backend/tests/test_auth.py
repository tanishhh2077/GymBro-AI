"""Sign-in: register, sign in, sign out, and the session that identifies the athlete."""

from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update

from app.config import settings
from app.main import app
from app.models import User, UserSession

PASSWORD = "correct horse battery"
COOKIE = "vega_session"


def _register(client, email="sam@example.com", password=PASSWORD, **extra):
    return client.post("/auth/register", json={"email": email, "password": password, **extra})


def _login(client, email="sam@example.com", password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def _cookie_attributes(response) -> dict[str, str]:
    """The session cookie's attributes, lowercased, e.g. {"httponly": "", "samesite": "lax"}."""
    header = next(h for h in response.headers.get_list("set-cookie") if h.startswith(COOKIE))
    attributes = {}
    for part in header.split(";")[1:]:
        name, _, value = part.strip().partition("=")
        attributes[name.lower()] = value.lower()
    return attributes


# --- register ----------------------------------------------------------------


def test_registering_signs_the_new_athlete_in(client):
    res = _register(client, display_name="Sam Rivera")

    assert res.status_code == 201
    me = client.get("/auth/me").json()
    assert me["email"] == "sam@example.com"
    assert me["display_name"] == "Sam Rivera"


def test_the_password_is_stored_only_as_an_argon2_hash(client, db):
    _register(client)

    stored = db.scalar(select(User.password_hash))
    assert PASSWORD not in stored
    assert stored.startswith("$argon2id$")


def test_the_email_is_trimmed_and_lowercased(client):
    _register(client, email="  Sam@Example.COM ")
    client.cookies.clear()

    res = _login(client, email="sam@example.com")

    assert res.status_code == 200
    assert res.json()["email"] == "sam@example.com"


def test_an_email_can_have_only_one_account(client):
    _register(client, email="sam@example.com")

    assert _register(client, email="SAM@example.com").status_code == 409


@pytest.mark.parametrize(("password", "status"), [("1234567", 422), ("12345678", 201)])
def test_a_password_needs_at_least_8_characters(client, password, status):
    assert _register(client, password=password).status_code == status


@pytest.mark.parametrize(
    "email", ["not-an-email", "sam@example", "@example.com", "sam@", "sam rivera@example.com"]
)
def test_a_malformed_email_is_rejected(client, email):
    assert _register(client, email=email).status_code == 422


# --- sign in -----------------------------------------------------------------


def test_signing_in_with_the_right_password_starts_a_session(client):
    _register(client)
    client.cookies.clear()

    assert _login(client).status_code == 200
    assert client.get("/auth/me").json()["email"] == "sam@example.com"


def test_a_wrong_password_is_rejected_without_a_session(client):
    _register(client)
    client.cookies.clear()

    res = _login(client, password="wrong password")

    assert res.status_code == 401
    assert COOKIE not in res.cookies
    assert client.get("/auth/me").status_code == 401


def test_an_unknown_email_gets_the_same_answer_as_a_wrong_password(client):
    _register(client)
    client.cookies.clear()

    wrong_password = _login(client, password="wrong password")
    unknown_email = _login(client, email="nobody@example.com")

    assert unknown_email.status_code == wrong_password.status_code
    assert unknown_email.json() == wrong_password.json()


def test_an_account_without_a_password_cannot_sign_in(client, db):
    db.add(User(email="seeded@example.com"))
    db.commit()

    assert _login(client, email="seeded@example.com", password="anything at all").status_code == 401


# --- the session -------------------------------------------------------------


def test_me_needs_a_session(client):
    assert client.get("/auth/me").status_code == 401


def test_a_made_up_session_token_is_rejected(client):
    client.cookies.set(COOKIE, "made-up-token")

    assert client.get("/auth/me").status_code == 401


def test_an_expired_session_is_rejected(client, db):
    _register(client)
    db.execute(update(UserSession).values(expires_at=datetime.now(UTC) - timedelta(minutes=1)))
    db.commit()

    assert client.get("/auth/me").status_code == 401


def test_each_session_identifies_its_own_athlete(client):
    other = TestClient(app)
    _register(client, email="sam@example.com")
    _register(other, email="alex@example.com")

    assert client.get("/auth/me").json()["email"] == "sam@example.com"
    assert other.get("/auth/me").json()["email"] == "alex@example.com"


def test_the_database_keeps_only_a_hash_of_the_session_token(client, db):
    token = _register(client).cookies[COOKIE]

    stored = db.scalar(select(UserSession.token_hash))
    assert stored is not None
    assert token not in stored


def test_the_session_cookie_is_hidden_from_scripts_and_other_sites(client):
    attributes = _cookie_attributes(_register(client))

    assert "httponly" in attributes
    assert attributes["samesite"] == "lax"
    assert "secure" not in attributes  # local development runs over plain http


def test_the_session_cookie_is_https_only_when_configured(client, monkeypatch):
    monkeypatch.setattr(settings, "session_cookie_secure", True)

    assert "secure" in _cookie_attributes(_register(client))


# --- sign out ----------------------------------------------------------------


def test_signing_out_ends_the_session_on_the_server(client):
    token = _register(client).cookies[COOKIE]

    assert client.post("/auth/logout").status_code == 204

    # A copy of the cookie kept elsewhere (for example by an attacker) no longer works.
    client.cookies.clear()
    client.cookies.set(COOKIE, token)
    assert client.get("/auth/me").status_code == 401


def test_signing_out_removes_the_cookie(client):
    _register(client)

    client.post("/auth/logout")

    assert COOKIE not in client.cookies
