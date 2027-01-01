import logging

import pytest
from rest_framework.test import APIClient

from config.privacy import RequestLogFilter

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize(
    "url",
    [
        "/api/dashboard/",
        "/api/auth/config/",
        "/api/expenses/export/",
        "/api/auth/export/",
        "/api/admin/overview/",
        "/api/reports/?invalid",
        "/api/transactions/7777/receipt/",
        "/api/assistant/?currency=ILS",
        "/internal/login/",
    ],
)
def test_private_responses_include_errors_and_exports(client, url):
    response = client.get(url)
    assert {"private", "no-store"} <= set(response["Cache-Control"].split(", "))
    assert response["Referrer-Policy"] == "no-referrer"
    assert "no-store" in APIClient().get(url)["Cache-Control"]


def test_access_logs_omit_private_paths_and_search_terms():
    line = "GET /api/transactions/?search=confidential HTTP/1.1"
    record = logging.LogRecord(
        "django.server", logging.WARNING, "", 1, "%s %s %s", (line, "400", 42), None
    )
    record.status_code = 400
    assert RequestLogFilter().filter(record)
    assert record.getMessage() == "GET 400"
