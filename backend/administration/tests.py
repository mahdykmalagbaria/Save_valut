from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import LoginSession, User
from notifications.models import Notification
from notifications.services import notify
from recurring.tasks import process_due_rules

from .models import AuditLog, SystemSettings, WorkerRun
from .services import audit

pytestmark = pytest.mark.django_db


@pytest.fixture
def member():
    return User.objects.create_user("member@example.test", email_verified=True)


@pytest.fixture
def staff():
    return User.objects.create_user("staff@example.test", is_staff=True, email_verified=True)


@pytest.fixture
def admin():
    return User.objects.create_superuser("superuser@example.test")


def client_for(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def test_admin_endpoints_require_staff(member, staff):
    for user, status in [(None, 401), (member, 403)]:
        client = client_for(user)
        assert client.get("/api/admin/overview/").status_code == status
        assert client.get("/api/admin/users/").status_code == status
        assert client.post("/api/admin/users/", {"email": member.email}).status_code == status

    for user in [member, staff]:
        client = client_for(user)
        assert (
            client.patch(
                f"/api/admin/users/{member.pk}/", {"is_staff": True}, format="json"
            ).status_code
            == 403
        )
        assert (
            client.patch(
                "/api/admin/settings/", {"registration_open": False}, format="json"
            ).status_code
            == 403
        )
    assert SystemSettings.current().registration_open
    member.refresh_from_db()
    assert not member.is_staff


def test_worker_results_and_overview_are_aggregate_only(member, staff):
    private = "private-value"
    Notification.objects.create(user=member, message=private, kind="login", read=True)
    audit(member, "profile.update", raw=private)
    audit(member, "ledger.deposit", transaction_id=12)
    process_due_rules.apply(task_id=private).get()
    assert WorkerRun.objects.get(task_id=private).status == "SUCCESS"
    response = client_for(staff).get("/api/admin/overview/")
    assert response.status_code == 200
    overview = response.json()
    assert overview["users"] == {"total": 2, "active": 2, "weekly": 0}
    assert overview["notifications"] == {"total": 1, "read": 1}
    assert overview["jobs"]["worker_runs"][0]["status"] == "SUCCESS"
    assert [item["action"] for item in overview["audit"]] == ["profile.update"]
    assert private.encode() not in response.content
    assert member.email.encode() not in response.content


def test_masked_paginated_accounts_and_exact_lookup(staff, member):
    client = client_for(staff)
    for i in range(20):
        User.objects.create_user(f"person-{i}@example.test")
    path = "/api/admin/users/"
    first = client.get(path)
    assert len(first.json()["results"]) == 20
    assert first.json()["count"] == 22
    assert len(client.get(path, {"page": 2}).json()["results"]) == 2
    assert client.get(path, {"page": 0}).status_code == 400
    assert client.get(path, {"q": "partial"}).status_code == 400
    assert client.post(path, {"email": "partial"}).status_code == 400
    assert client.post(path, {"email": "absent@example.test"}).json() == []
    result = client.post(path, {"email": member.email.upper()})
    assert result.status_code == 200
    assert result.json()[0]["id"] == member.id
    assert result.json()[0]["email"] == "m***@e***"
    assert all(key not in result.json()[0] for key in ("password", "profile", "monthly_income"))
    assert b"example.test" not in first.content + result.content


def test_role_update_revokes_only_target_sessions_and_records_actor(admin, member):
    client = client_for(admin)
    expires = timezone.now() + timedelta(days=1)
    for user in [admin, member]:
        LoginSession.objects.create(user=user, expires_at=expires, refresh_jti=str(user.pk))
    path = f"/api/admin/users/{member.pk}/"
    change = {"is_staff": True, "is_superuser": True, "email": "unwanted@example.test"}
    response = client.patch(path, change, format="json")
    assert response.status_code == 200
    assert member.email.encode() not in response.content
    member.refresh_from_db()
    assert member.is_staff and not member.is_superuser and member.email == "member@example.test"
    assert member.login_sessions.get().revoked_at
    assert not admin.login_sessions.get().revoked_at
    client.patch(path, change, format="json")
    event = AuditLog.objects.get(action="admin.update_user")
    assert event.user == admin and event.details["account"] == member.pk
    assert event.details["changes"] == {"is_staff": True}
    assert not event.details["previous"]["is_staff"]
    assert client.patch(path, {"is_active": False}, format="json").status_code == 200
    member.refresh_from_db()
    assert not member.is_active


def test_protected_users_and_unverified_staff_promotion(admin):
    client = client_for(admin)
    demo = User.objects.create_user("demo@example.test", is_demo=True)
    other = User.objects.create_superuser("second@example.test")
    for account in [admin, other, demo]:
        response = client.patch(
            f"/api/admin/users/{account.pk}/", {"is_active": False}, format="json"
        )
        assert response.status_code == 403
    unverified = User.objects.create_user("new@example.test")
    path = f"/api/admin/users/{unverified.pk}/"
    assert client.patch(path, {"is_staff": True}, format="json").status_code == 400
    assert not AuditLog.objects.filter(action="admin.update_user").exists()


def test_global_options_govern_registration_and_notifications(
    admin, member, mailoutbox, django_capture_on_commit_callbacks
):
    client = client_for(admin)
    path = "/api/admin/settings/"
    assert client.patch(path, {"default_currency": "XXX"}, format="json").status_code == 400
    options = {"registration_open": False, "email_enabled": False, "default_currency": "EUR"}
    assert client.patch(path, options, format="json").json() == options
    client.patch(path, options, format="json")
    event = AuditLog.objects.get(action="admin.settings")
    assert event.user == admin and event.details["changes"] == options
    assert event.details["previous"]["registration_open"]
    member.profile.email_notifications = True
    member.profile.save()
    with django_capture_on_commit_callbacks(execute=True):
        notify(member, "login", "Test notification")
    assert not mailoutbox and member.notifications.count() == 1
    guest = APIClient()
    registration = {"email": "new@example.test", "password": "Synthetic!102481"}
    assert guest.post("/api/auth/register/", registration).status_code == 403
    client.patch(path, {"registration_open": True}, format="json")
    response = guest.post("/api/auth/register/", registration)
    assert response.status_code == 201 and response.json()["user"]["currency"] == "EUR"


def test_internal_admin_never_renders_sensitive_audit_details(client, admin, member):
    client.force_login(admin)
    private = "unlisted-private-value"
    security = audit(member, "auth.login", payload=private)
    financial = audit(member, "ledger.deposit", transaction_id=123)
    job = WorkerRun.objects.create(
        task_id=private,
        task_name="recurring.tasks.process_due_rules",
        status="SUCCESS",
        finished_at=timezone.now(),
    )
    for model, pk in [("auditlog", security.pk), ("workerrun", job.pk)]:
        path = f"/internal/administration/{model}/{pk}/change/"
        response = client.get(path)
        assert response.status_code == 200
        assert private.encode() not in response.content
        assert member.email.encode() not in response.content
        assert client.post(path, {}).status_code == 403
    path = f"/internal/administration/auditlog/{financial.pk}/change/"
    assert client.get(path).status_code == 302
    assert b"ledger.deposit" not in client.get("/internal/administration/auditlog/").content
