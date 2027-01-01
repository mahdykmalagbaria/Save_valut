import datetime as dt
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

import pytest
from django.db import connections
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from budgets.models import Budget, BudgetAlert
from budgets.services import metrics
from ledger.models import LedgerAccount, LedgerTransaction
from ledger.services import post
from notifications.models import Notification
from recurring.models import RecurringExecution, RecurringRule
from recurring.services import run_due
from recurring.tasks import process_due_rules
from savings.models import SavingsGoal
from wallets.models import Wallet

pytestmark = pytest.mark.django_db


@pytest.fixture
def owner():
    return User.objects.create_user(email="owner@example.test", email_verified=True)


@pytest.fixture
def client(owner):
    client = APIClient()
    client.force_authenticate(owner)
    return client


def make_wallet(user, currency="ILS", kind="main"):
    account = LedgerAccount.objects.create(user=user, currency=currency, kind="wallet")
    return Wallet.objects.create(
        user=user, account=account, currency=currency, name=f"{currency} {kind}", kind=kind
    )


@pytest.fixture
def wallet(owner):
    return make_wallet(owner)


@pytest.fixture
def goal(owner):
    account = LedgerAccount.objects.create(user=owner, currency="ILS", kind="goal")
    return SavingsGoal.objects.create(
        user=owner, account=account, name="Trip", currency="ILS", target_amount=Decimal("2000.00")
    )


def test_budget_filters_and_alerts(owner, wallet, client):
    body = {"name": "Food", "category": "food", "currency": "ILS", "limit": "100.00",
            "period": "weekly", "wallet": wallet.pk, "thresholds": [80, 50, 100, 50]}
    result = client.post("/api/budgets/", body, format="json")
    assert result.status_code == 201, result.data
    assert result.data["thresholds"] == [50, 80, 100]
    post(owner, "deposit", "deposit", wallet, Decimal("200.00"))
    post(owner, "ignored", "expense", wallet, Decimal("15.00"), category="Travel")
    post(owner, "e1", "expense", wallet, Decimal("81.00"), category="Food")
    post(owner, "e2", "expense", wallet, Decimal("19.50"), category="Food")
    assert BudgetAlert.objects.count() == 3
    assert Notification.objects.filter(user=owner, kind="budget").count() == 3
    report = metrics(Budget.objects.get())
    assert report["percentage"] == "100.50"
    assert report["remaining"] == "-0.50"
    assert report["spent"] == "100.50"
    assert Decimal(report["forecast"]) >= Decimal(report["spent"])


def test_plans_cannot_reference_other_members_wallet(owner, wallet, goal, client):
    stranger = User.objects.create_user(email="other@example.test")
    private = make_wallet(stranger)
    payload = {"name": "Private", "currency": "ILS", "wallet": private.pk, "limit": "100.00"}
    assert client.post("/api/budgets/", payload, format="json").status_code == 400
    payload.update(goal=goal.pk, kind="percentage", amount="10.00")
    assert client.post("/api/rules/", payload, format="json").status_code == 400
    payload.update(wallet=wallet.pk, amount="100.01")
    assert client.post("/api/rules/", payload, format="json").status_code == 400
    payload.update(amount=50)
    assert client.post("/api/rules/", payload, format="json").status_code == 400
    assert not RecurringRule.objects.exists()


def test_scheduled_failures_and_reminders_are_once_only(owner, wallet, goal, client):
    today = timezone.localdate()
    body = {"name": "Trip", "wallet": wallet.pk, "goal": goal.pk, "amount": "5.00",
            "kind": "savings", "frequency": "daily", "next_run": today.isoformat()}
    result = client.post("/api/rules/", body, format="json")
    assert result.status_code == 201, result.data
    rule = RecurringRule.objects.get()
    process_due_rules()
    process_due_rules()
    assert not LedgerTransaction.objects.exists()
    assert rule.executions.get().status == "failed"
    assert Notification.objects.filter(kind="rule_failed").count() == 1
    assert Notification.objects.filter(kind="savings_due").count() == 1
    rule.refresh_from_db()
    assert rule.next_run == today + dt.timedelta(days=1)
    assert client.get(f"/api/rules/{rule.pk}/history/").data["count"] == 1
    assert client.get("/api/rules/").data[0]["executions"][0]["status"] == "failed"
    assert client.patch(f"/api/rules/{rule.pk}/", {"active": False}, format="json").status_code == 200
    run_due(owner.pk, rule.pk, rule.next_run)
    assert rule.executions.count() == 1


def test_round_up_and_percentage_do_not_recurse(owner, wallet, goal):
    for kind, value in [("round_up", "1.00"), ("percentage", "10.00")]:
        RecurringRule.objects.create(user=owner, wallet=wallet, goal=goal, name=kind, kind=kind,
                                     amount=Decimal(value))
    post(owner, "work", "income", wallet, Decimal("100.00"), category="Salary")
    for _ in range(2):
        post(owner, "food", "expense", wallet, Decimal("10.25"), category="Food")
    post(owner, "rent", "expense", wallet, Decimal("15.00"), category="Rent")
    goal.account.refresh_from_db()
    assert goal.account.balance == Decimal("10.75")
    assert RecurringExecution.objects.filter(status="success").count() == 2
    assert RecurringExecution.objects.filter(status="skipped").count() == 1


@pytest.mark.django_db(transaction=True)
def test_parallel_workers_process_one_occurrence(owner, wallet, goal):
    post(owner, "deposit", "deposit", wallet, Decimal("100.00"))
    rule = RecurringRule.objects.create(
        user=owner, wallet=wallet, goal=goal, name="Save", kind="savings", amount=Decimal("10.00")
    )

    def run():
        try:
            run_due(owner.pk, rule.pk, timezone.localdate())
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as workers:
        for job in [workers.submit(run), workers.submit(run)]:
            job.result()
    assert rule.executions.count() == 1
    assert rule.executions.get().status == "success"
    goal.account.refresh_from_db()
    assert goal.account.balance == Decimal("10.00")


def test_dashboard_uses_one_currency_without_duplicate_savings(owner, wallet, goal, client):
    from ledger.services import reverse

    usd = make_wallet(owner, currency="USD")
    emergency = make_wallet(owner, kind="emergency")
    post(owner, "salary", "income", wallet, Decimal("1000.00"), category="Salary")
    post(owner, "other", "income", usd, Decimal("150.00"), category="Freelance")
    post(owner, "fund", "transfer", wallet, Decimal("300.00"), destination=emergency)
    post(owner, "trip", "contribution", emergency, Decimal("50.00"), goal=goal)
    post(owner, "lunch", "expense", wallet, Decimal("10.50"), category="Food")
    reversed_tx = post(owner, "oops", "expense", wallet, Decimal("30.00"), category="Games")
    reverse(owner, "reverse", reversed_tx)
    data = client.get("/api/dashboard/").data
    assert data["total_balance"] == "989.50"
    assert data["available_balance"] == "689.50"
    assert data["total_savings"] == data["monthly_savings"] == "300.00"
    assert data["monthly"][-1]["balance"] == "300.00"
    assert data["monthly_income"] == "1000.00"
    assert data["savings_rate"] == "30.00"
    assert data["categories"] == [{"name": "Food", "amount": "10.50"}]
    assert client.get("/api/dashboard/?currency=USD").data["total_balance"] == "150.00"
    assert client.get("/api/dashboard/?currency=OTHER").status_code == 400


@pytest.mark.parametrize("kind", ["monthly", "annual", "income", "expenses", "savings", "budget", "goals"])
def test_report_formats_and_isolation(owner, wallet, goal, client, kind):
    Budget.objects.create(user=owner, currency="ILS", name="מזון", period="weekly", limit=Decimal("40.00"))
    stranger = User.objects.create_user(email="stranger@example.test")
    private = make_wallet(stranger)
    post(stranger, "private", "income", private, Decimal("333.33"), category="Private")
    post(owner, "salary", "income", wallet, Decimal("200.00"), category="Salary")
    post(owner, "save", "contribution", wallet, Decimal("50.00"), goal=goal)
    post(owner, "food", "expense", wallet, Decimal("5.00"), category="=1+1")
    day = str(timezone.localdate())
    params = {"kind": kind, "currency": "ILS", "start": day, "end": day}
    data = client.get("/api/reports/", params).data
    assert data["rows"]
    csv = client.get("/api/reports/", {**params, "export": "csv"})
    assert csv.status_code == 200 and csv["Content-Type"].startswith("text/csv")
    assert b"333.33" not in csv.content and b"Private" not in csv.content
    if kind == "expenses":
        assert b"'=1+1" in csv.content
    if kind == "budget":
        assert data["rows"][0]["spent"] == "5.00"
    if kind == "goals":
        assert data["rows"][0]["saved"] == "50.00"
    pdf = client.get("/api/reports/", {**params, "export": "pdf"})
    assert pdf.content.startswith(b"%PDF-")
    assert client.post("/api/reports/history/", params, format="json").status_code == 201
    assert len(client.get("/api/reports/history/").data) == 1
    assert client.get("/api/reports/", {**params, "end": "1800-01-01"}).status_code == 400
