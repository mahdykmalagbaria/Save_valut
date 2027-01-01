from decimal import Decimal

import pytest
from bidi.algorithm import get_display
from django.utils import timezone
from reportlab.pdfgen.canvas import Canvas
from rest_framework.test import APIClient

from accounts.models import User
from budgets.models import Budget

from .models import Report

pytestmark = pytest.mark.django_db


@pytest.fixture
def client():
    user = User.objects.create_user("reports@example.test")
    user.profile.language = "he"
    user.profile.save(update_fields=["language"])
    Budget.objects.create(user=user, name="מזון", currency="ILS", limit=Decimal("89.50"))
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def filters():
    today = timezone.localdate().isoformat()
    return {"kind": "budget", "currency": "ILS", "start": today, "end": today}


def test_pdf_uses_profile_language_and_orders_columns_right_to_left(client, filters, monkeypatch):
    positions = {}
    original = Canvas.drawRightString

    def trace(canvas, x, y, text, *args, **kwargs):
        positions[text] = x
        original(canvas, x, y, text, *args, **kwargs)

    monkeypatch.setattr(Canvas, "drawRightString", trace)
    pdf = client.get("/api/reports/", {**filters, "export": "pdf"})
    assert pdf.content.startswith(b"%PDF-")
    assert "no-store" in pdf["Cache-Control"]
    assert positions[get_display("תקציב")] > positions[get_display("יתרה")]
    assert positions[get_display("מזון")] == positions[get_display("תקציב")]
    assert positions["89.50"] == positions[get_display("יתרה")]

    positions.clear()
    english = client.get("/api/reports/", {**filters, "export": "pdf", "language": "en"})
    assert english.content.startswith(b"%PDF-")
    assert "Page 1" in positions
    assert get_display("תקציב") not in positions


@pytest.mark.parametrize("kind", Report.Kind.values)
def test_all_hebrew_pdf_headers_and_stable_csv(client, filters, kind):
    query = {**filters, "kind": kind, "language": "he"}
    pdf = client.get("/api/reports/", {**query, "export": "pdf"})
    assert pdf.content.startswith(b"%PDF-")
    csv = client.get("/api/reports/", {**query, "export": "csv"})
    headers = client.get("/api/reports/", query).json()["columns"]
    assert csv.content.decode("utf-8-sig").splitlines()[0].split(",") == ["currency", *headers]


def test_saved_filters_are_private_and_cannot_be_reassigned(client, filters):
    other = User.objects.create_user("other-reports@example.test")
    Report.objects.create(user=other, **filters)
    assert client.get("/api/reports/history/").json() == []
    saved = client.post("/api/reports/history/", {**filters, "user": other.pk}, format="json")
    assert saved.status_code == 201
    assert client.get("/api/reports/history/").json() == [saved.json()]
    assert Report.objects.filter(user=other).count() == 1
