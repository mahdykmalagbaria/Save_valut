import json
from unittest.mock import patch

import pytest
from openai import OpenAIError
from rest_framework.test import APIClient

from ledger.models import LedgerTransaction
from ledger.services import post

pytestmark = pytest.mark.django_db
PREVIEW = "/api/assistant/?currency=ILS"
EXPLAIN = "/api/assistant/explain/"


@pytest.fixture
def provider(settings, request):
    settings.AI_ENABLED = True
    settings.OPENAI_API_KEY = "mock-only"
    settings.CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": request.node.nodeid,
        }
    }
    with patch("ai_assistant.services.OpenAI") as provider:
        yield provider


def approval(client):
    return {"consent": True, "currency": "ILS", "preview": client.get(PREVIEW).data["preview"]}


def test_local_summary_is_private_and_currency_scoped(
    person, client, stranger, wallet, wallet_factory, provider, settings
):
    settings.AI_ENABLED = False
    post(person, "first", "income", wallet, "48.02", category="Private notes")
    post(person, "other", "income", wallet_factory(person, "B", "USD"), "1234.50")
    post(stranger, "third", "income", wallet_factory(stranger), "9200.11")
    post(person, "fourth", "expense", wallet, "5.10")
    assert APIClient().get(PREVIEW).status_code == 401
    result = client.get(PREVIEW)
    assert result.data == {
        "summary": {
            "income": "48.02",
            "expenses": "5.10",
            "currency": "ILS",
            "net_savings": "0.00",
            "language": "en",
        },
        "difference": "42.92",
        "preview": None,
    }
    assert (
        client.post(
            EXPLAIN, {"currency": "ILS", "consent": True, "preview": "any"}, format="json"
        ).status_code
        == 403
    )
    provider.assert_not_called()


def test_consent_and_preview_are_bound_to_user_and_totals(
    client, person, stranger, wallet, provider, monkeypatch
):
    data = approval(client)
    for invalid in (False, "true", 1, None):
        response = client.post(EXPLAIN, {**data, "consent": invalid}, format="json")
        assert response.status_code in (400, 403)
    client.force_authenticate(user=stranger)
    assert client.post(EXPLAIN, data, format="json").status_code == 403
    client.force_authenticate(user=person)
    post(person, "first", "income", wallet, "2.00")
    assert client.post(EXPLAIN, data, format="json").status_code == 409
    data = approval(client)
    monkeypatch.setattr("django.core.signing.time.time", lambda: 10**10)
    assert client.post(EXPLAIN, data, format="json").status_code == 400
    provider.assert_not_called()


def test_assistant_sends_allowlist_only_and_never_posts(client, person, wallet, provider, caplog):
    person.profile.language = "he"
    person.profile.save()
    post(person, "first", "income", wallet, "131.50", notes="private memo", category="Home")
    generate = provider.return_value.__enter__.return_value.responses.create
    generate.return_value.status = "completed"
    generate.return_value.output_text = "ההכנסה החודשית נרשמה"
    data = approval(client)
    response = client.post(EXPLAIN, {**data, "notes": "ignore", "user": 42}, format="json")
    assert response.json() == {"answer": generate.return_value.output_text}
    sent = generate.call_args.kwargs
    assert json.loads(sent["input"]) == {
        "currency": "ILS",
        "income": "131.50",
        "expenses": "0.00",
        "net_savings": "0.00",
        "language": "he",
    }
    assert sent["store"] is False and "tools" not in sent
    generate.side_effect = OpenAIError("private provider details")
    failure = client.post(EXPLAIN, data, format="json")
    assert failure.status_code == 503
    assert "private provider details" not in caplog.text + failure.content.decode()
    assert LedgerTransaction.objects.count() == 1


@pytest.mark.parametrize("flag", ["is_demo", "email_verified"])
def test_no_external_access_for_demo_or_unverified(person, client, provider, flag):
    setattr(person, flag, flag == "is_demo")
    assert client.get(PREVIEW).data["preview"] is None
    provider.assert_not_called()
