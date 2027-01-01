from decimal import Decimal

from dateutil.relativedelta import relativedelta
from django.db.models import Count, F, Q, Sum
from django.db.models.functions import TruncMonth
from django.utils import timezone

from budgets.models import Budget
from budgets.serializers import BudgetSerializer
from ledger.models import LedgerAccount, LedgerEntry, LedgerTransaction
from recurring.models import RecurringRule
from savings.services import visible_goals

SAVINGS_WALLETS = ("savings", "emergency")


def cash_flow(user, currency, start, end):
    return LedgerTransaction.objects.filter(
        user=user, currency=currency, date__range=(start, end),
        kind__in=("income", "expense"), reversed_by__isnull=True,
    ).order_by()


def categories(user, currency, start, end, kind):
    groups = (
        cash_flow(user, currency, start, end)
        .filter(kind=kind)
        .values(name=F("category"))
        .annotate(total=Sum("amount"))
        .order_by("-total", "name")
    )
    return [{"name": row["name"], "amount": f"{row['total']:.2f}"} for row in groups]


def monthly_activity(user, currency, start, end):
    flows = {
        (row["month"], row["kind"]): row["total"]
        for row in cash_flow(user, currency, start, end)
        .values("kind", month=TruncMonth("date")).annotate(total=Sum("amount"))
    }
    # Signed entries keep transfers within savings neutral and include the user's
    # own share of a joint goal, even if another member owns that goal.
    savings = LedgerEntry.objects.filter(
        Q(account__kind="goal") | Q(account__wallet__kind__in=SAVINGS_WALLETS),
        account__user=user, account__currency=currency,
    )
    balance = savings.filter(transaction__date__lt=start).aggregate(
        total=Sum("amount", default=Decimal(0))
    )["total"]
    net = {
        row["month"]: row["total"]
        for row in savings.filter(transaction__date__range=(start, end))
        .values(month=TruncMonth("transaction__date")).annotate(total=Sum("amount"))
    }
    month = start.replace(day=1)
    rows = []
    while month <= end:
        balance += net.get(month, 0)
        rows.append({
            "month": month.strftime("%Y-%m"),
            "income": f"{flows.get((month, 'income'), 0):.2f}",
            "expenses": f"{flows.get((month, 'expense'), 0):.2f}",
            "savings": f"{net.get(month, 0):.2f}",
            "balance": f"{balance:.2f}",
        })
        month += relativedelta(months=1)
    return rows


def dashboard(user, currency):
    today = timezone.localdate()
    first = today.replace(day=1)
    rows = monthly_activity(user, currency, first - relativedelta(months=5), today)
    month = rows[-1]
    income, saved = Decimal(month["income"]), Decimal(month["savings"])
    balances = LedgerAccount.objects.filter(
        user=user, currency=currency, kind__in=("wallet", "goal")
    ).aggregate(
        assets=Sum("balance", default=Decimal(0)),
        savings=Sum("balance", default=Decimal(0), filter=Q(kind="goal") | Q(wallet__kind__in=SAVINGS_WALLETS)),
    )
    counts = visible_goals(user).filter(currency=currency).aggregate(
        active=Count("id", filter=Q(status="active")),
        completed=Count("id", filter=Q(status="completed")),
    )
    upcoming = RecurringRule.objects.filter(
        user=user, wallet__currency=currency, active=True, kind="expense", next_run__gte=today
    ).order_by("next_run", "id")[:10]
    budgets = Budget.objects.filter(user=user, currency=currency, period="monthly").order_by("pk")
    return {
        "currency": currency,
        "total_balance": f"{balances['assets']:.2f}",
        "total_savings": f"{balances['savings']:.2f}",
        "available_balance": f"{balances['assets'] - balances['savings']:.2f}",
        "monthly_income": month["income"],
        "monthly_expenses": month["expenses"],
        "monthly_savings": month["savings"],
        "savings_rate": f"{saved * 100 / income:.2f}" if income else "0.00",
        "active_goals": counts["active"],
        "completed_goals": counts["completed"],
        "monthly": rows,
        "categories": categories(user, currency, first, today, "expense"),
        "budgets": BudgetSerializer(budgets, many=True).data,
        "upcoming_bills": [
            {"name": rule.name, "amount": f"{rule.amount:.2f}", "date": rule.next_run}
            for rule in upcoming
        ],
    }
