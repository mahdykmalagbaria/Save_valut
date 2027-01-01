import json
from urllib.parse import parse_qs, urlsplit

import pyotp
import pytest
from rest_framework.test import APIClient

from notifications.models import Notification

from .models import User

pytestmark = pytest.mark.django_db
PASSWORD = "Example123!Local"
CREDS = {"email": "member@example.test", "password": PASSWORD}


@pytest.fixture()
def client(settings, request):
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": request.node.nodeid,
        }
    }
    client = APIClient(enforce_csrf_checks=True)
    config = client.get("/api/auth/config/")
    assert config.status_code == 200
    client.credentials(HTTP_X_CSRFTOKEN=config.json()["csrf"])
    return client


def sign_in(client):
    result = client.post("/api/auth/login/", CREDS, format="json")
    assert result.status_code == 200, result.content
    bearer = "Bearer " + result.json()["access"]
    client.credentials(
        HTTP_AUTHORIZATION=bearer, HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value
    )


def test_register_csrf_rotation_and_logout(client):
    assert APIClient(enforce_csrf_checks=True).post("/api/auth/register/", CREDS).status_code == 403
    result = client.post(
        "/api/auth/register/", {**CREDS, "first_name": "Eli", "language": "he"}, format="json"
    )
    assert result.status_code == 201, result.content
    user = User.objects.get()
    assert user.password.startswith("argon2$")
    assert result.json()["user"]["first_name"] == "Eli"
    assert result.json()["user"]["language"] == "he"
    original = result.cookies["sv_refresh"]
    assert original["httponly"]
    assert "refresh" not in result.json()
    rotated = client.post("/api/auth/refresh/")
    assert rotated.status_code == 200
    client.cookies["sv_refresh"] = original.value
    assert client.post("/api/auth/refresh/").status_code == 401
    client.credentials(HTTP_AUTHORIZATION="Bearer " + rotated.json()["access"])
    assert client.get("/api/auth/me/").status_code == 200
    assert client.post("/api/auth/logout/").status_code == 204
    assert client.get("/api/auth/me/").status_code == 401


def test_profile_notifications_and_data_export(client):
    user = User.objects.create_user(**CREDS)
    other = User.objects.create_user("private@example.test")
    hidden = Notification.objects.create(user=other, kind="secret", message="Private message")
    sign_in(client)
    assert client.patch("/api/auth/me/", {"monthly_income": 42}, format="json").status_code == 400
    response = client.patch(
        "/api/auth/me/",
        {"first_name": "A", "currency": "EUR", "monthly_income": "20.00", "is_staff": True},
        format="json",
    )
    profile = response.json()
    assert (
        response.status_code == 200
        and profile["currency"] == "EUR"
        and profile["first_name"] == "A"
    )
    assert not profile["is_staff"] and profile["monthly_income"] == "20.00"
    client.post("/api/notifications/", {"id": hidden.pk}, format="json")
    hidden.refresh_from_db()
    assert not hidden.read and len(client.get("/api/notifications/").json()) == 1
    client.post("/api/notifications/", {}, format="json")
    assert user.notifications.get().read
    data = b"".join(client.get("/api/auth/export/").streaming_content)
    assert json.loads(data)["profile"]["id"] == user.pk
    assert b"Private message" not in data
    assert b"password" not in data and b"totp_key" not in data and b"refresh_jti" not in data


def test_revoke_only_own_sessions(client):
    User.objects.create_user(**CREDS)
    other = APIClient()
    other.get("/api/auth/config/")
    sign_in(other)
    sign_in(client)
    sessions = client.get("/api/auth/sessions/").json()
    assert len(sessions) == 2
    session = next(item["id"] for item in sessions if not item["current"])
    path = f"/api/auth/sessions/{session}/"
    unrelated = APIClient()
    unrelated.force_authenticate(user=User.objects.create_user("another@example.test"))
    assert unrelated.delete(path).status_code == 404
    assert client.delete(path).status_code == 204
    assert other.get("/api/auth/me/").status_code == 401


def test_verify_and_reset_one_time_links(client, mailoutbox, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        client.post("/api/auth/register/", CREDS, format="json")
    sign_in(client)

    def latest_link():
        fragment = urlsplit(mailoutbox[-1].body.splitlines()[-1]).fragment
        return {key: values[0] for key, values in parse_qs(fragment).items()}

    verify = latest_link()
    assert client.post("/api/auth/verify/", verify).status_code == 204
    assert client.post("/api/auth/verify/", verify).status_code == 400
    assert User.objects.get().email_verified
    with django_capture_on_commit_callbacks(execute=True):
        client.post("/api/auth/forgot/", {"email": CREDS["email"]})
    reset = {**latest_link(), "password": "Updated827!Example"}
    assert client.post("/api/auth/reset/", reset).status_code == 204
    assert client.post("/api/auth/reset/", reset).status_code == 400
    assert client.get("/api/auth/me/").status_code == 401
    assert User.objects.get().check_password(reset["password"])


def test_totp_protected_and_single_use(client, monkeypatch):
    from datetime import timedelta

    from django.utils import timezone

    user = User.objects.create_user(**CREDS)
    sign_in(client)
    secret = client.post("/api/auth/totp/setup/", CREDS).json()["secret"]
    assert secret.encode() not in bytes(user.profile.totp_key)
    now = timezone.now()
    monkeypatch.setattr(timezone, "now", lambda: now)
    otp = pyotp.TOTP(secret)
    current = otp.at(now)
    assert client.post("/api/auth/totp/enable/", {"otp": current}).status_code == 204
    assert client.post("/api/auth/login/", CREDS).status_code == 400
    assert client.post("/api/auth/login/", {**CREDS, "otp": current}).status_code == 400
    now += timedelta(seconds=30)
    assert client.post("/api/auth/login/", {**CREDS, "otp": otp.at(now)}).status_code == 200


def test_google_requires_verified_email_without_implicit_link(client, monkeypatch, settings):
    settings.GOOGLE_CLIENT_ID = "example"
    claims = {"email": CREDS["email"], "sub": "example", "email_verified": False}
    monkeypatch.setattr("accounts.views.verify_oauth2_token", lambda *args: claims)
    data = {"credential": "example"}
    assert client.post("/api/auth/google/", data).status_code == 401
    claims["email_verified"] = True
    member = User.objects.create_user(**CREDS)
    assert client.post("/api/auth/google/", data).status_code == 400
    assert member.google_subject is None
    claims["email"] = "another@example.test"
    assert client.post("/api/auth/google/", data).status_code == 200
    assert User.objects.get(google_subject="example").email_verified


def test_demo_endpoint_requires_enabled_regular_seed(client, settings):
    settings.DEMO_ENABLED = True
    User.objects.create_user("other@example.test", is_demo=True)
    assert client.post("/api/auth/demo/").status_code == 404
    user = User.objects.create_user("demo@savevault.local", is_demo=True)
    assert client.get("/api/auth/config/").json()["demo"]
    response = client.post("/api/auth/demo/")
    assert response.json()["user"]["id"] == user.pk
    settings.DEMO_ENABLED = False
    assert client.post("/api/auth/demo/").status_code == 404
    assert client.post("/api/auth/refresh/").status_code == 401


@pytest.mark.django_db(transaction=True)
def test_delete_account_respects_shared_savings_and_preserves_other_records(client):
    from ledger.models import LedgerAccount, LedgerTransaction
    from ledger.services import post
    from savings.models import SavingsGoal, SharedGoal, SharedGoalMember
    from wallets.models import Wallet

    user = User.objects.create_user(**CREDS)
    sign_in(client)
    own = LedgerAccount.objects.create(user=user, kind="goal", currency="ILS")
    goal = SavingsGoal.objects.create(
        user=user, account=own, name="Trip", currency="ILS", target_amount="1000"
    )
    shared = SharedGoal.objects.create(goal=goal)
    member = User.objects.create_user("another@example.test")
    account = LedgerAccount.objects.create(user=member, kind="goal", currency="ILS")
    SharedGoalMember.objects.create(
        user=member, shared=shared, account=account, role="contributor", accepted=True
    )
    wallet = Wallet.objects.create(
        name="Wallet",
        currency="ILS",
        user=member,
        account=LedgerAccount.objects.create(user=member, kind="wallet", currency="ILS"),
    )
    post(member, "a", "deposit", wallet, "20")
    post(member, "b", "contribution", wallet, "10", goal=goal)
    assert client.post("/api/auth/delete/", {"password": "bad"}).status_code == 400
    assert client.post("/api/auth/delete/", CREDS).status_code == 400
    assert user.goals.exists() and shared.members.exists()
    post(member, "c", "release", wallet, "10", goal=goal)
    assert client.post("/api/auth/delete/", CREDS).status_code == 204
    assert not User.objects.filter(pk=user.pk).exists()
    assert LedgerTransaction.objects.filter(user=member).count() == 3
    assert client.get("/api/auth/me/").status_code == 401


@pytest.mark.parametrize("action", ["logout", "revoke", "delete"])
def test_refresh_and_sign_out_respect_second_tab_session(client, action):
    User.objects.create_user(**CREDS)
    other = {"email": "other@example.test", "password": PASSWORD}
    User.objects.create_user(**other)
    first = client.post("/api/auth/login/", CREDS, format="json").json()
    second = client.post("/api/auth/login/", other, format="json").json()
    assert first["session_id"] != second["session_id"]

    def refresh(session):
        return client.post(
            "/api/auth/refresh/", {"session_id": session["session_id"]}, format="json"
        )

    stale = refresh(first)
    assert stale.status_code == 401 and "sv_refresh" not in stale.cookies
    client.credentials(
        HTTP_AUTHORIZATION="Bearer " + first["access"],
        HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
    )
    if action == "logout":
        ended = client.post("/api/auth/logout/")
    elif action == "revoke":
        ended = client.delete(f"/api/auth/sessions/{first['session_id']}/")
    else:
        ended = client.post("/api/auth/delete/", CREDS, format="json")
    assert ended.status_code == 204 and "sv_refresh" not in ended.cookies
    assert client.get("/api/auth/me/").status_code == 401

    restored = refresh(second)
    assert restored.status_code == 200
    assert restored.json()["session_id"] == second["session_id"]
    assert restored.json()["user"]["email"] == other["email"]
    client.credentials(HTTP_AUTHORIZATION="Bearer " + restored.json()["access"])
    assert client.post("/api/auth/logout/").cookies["sv_refresh"]["max-age"] == 0


def test_distinct_sign_ins_for_same_account_do_not_rotate_each_other(client):
    User.objects.create_user(**CREDS)
    first = client.post("/api/auth/login/", CREDS, format="json").json()
    latest = client.post("/api/auth/login/", CREDS, format="json").json()
    path = "/api/auth/refresh/"
    assert client.post(path, {"session_id": first["session_id"]}).status_code == 401
    assert client.post(path, {"session_id": latest["session_id"]}).status_code == 200


def test_internal_password_change_revokes_app_sessions(client):
    from django.test import Client

    admin = User.objects.create_superuser(**CREDS)
    sign_in(client)
    browser = Client()
    browser.force_login(admin)
    admin.refresh_from_db()
    admin.first_name = "New name"
    admin.save()
    assert client.get("/api/auth/me/").status_code == 200

    replacement = "Internal!Password824"
    result = browser.post(
        "/internal/password_change/",
        {"old_password": PASSWORD, "new_password1": replacement, "new_password2": replacement},
    )
    assert result.status_code == 302
    assert admin.login_sessions.get().revoked_at
    assert client.get("/api/auth/me/").status_code == 401
    assert client.post("/api/auth/refresh/").status_code == 401
    assert (
        client.post(
            "/api/auth/login/", {**CREDS, "password": replacement}, format="json"
        ).status_code
        == 200
    )
