from datetime import timedelta
from decimal import Decimal

from django.db.models import Q, Sum
from django.db.models.functions import TruncMonth, TruncWeek

from analytics.services import cash_flow, monthly_activity
from budgets.models import Budget
from budgets.periods import limits
from savings.models import SavingsGoal


def budget_rows(user, currency, start, end):
    expenses = cash_flow(user, currency, start, end).filter(kind="expense")
    for budget in Budget.objects.filter(user=user, currency=currency).order_by("pk"):
        qs = expenses
        if budget.category:
            qs = qs.filter(category__iexact=budget.category)
        if budget.wallet_id:
            qs = qs.filter(wallet_id=budget.wallet_id)
        truncate = TruncWeek if budget.period == "weekly" else TruncMonth
        totals = dict(
            qs.annotate(period=truncate("date")).values("period")
            .annotate(total=Sum("amount")).values_list("period", "total")
        )
        first, last = limits(budget.period, start)
        while first <= end:
            spent = totals.get(first, Decimal(0))
            yield {
                "budget": budget.name,
                "from": str(max(start, first)),
                "to": str(min(end, last)),
                "limit": f"{budget.limit:.2f}",
                "spent": f"{spent:.2f}",
                "remaining": f"{budget.limit - spent:.2f}",
            }
            first, last = limits(budget.period, last + timedelta(days=1))


def goal_rows(user, currency, start, end):
    goals = SavingsGoal.objects.filter(user=user, currency=currency, start_date__lte=end)
    goals = goals.annotate(
        change=Sum(
            "account__entries__amount",
            filter=Q(account__entries__transaction__date__range=(start, end)), default=Decimal(0),
        ),
        total=Sum(
            "account__entries__amount",
            filter=Q(account__entries__transaction__date__lte=end), default=Decimal(0),
        ),
    )
    for goal in goals.order_by("pk"):
        yield {
            "goal": goal.name,
            "target": f"{goal.target_amount:.2f}",
            "change": f"{goal.change:.2f}",
            "saved": f"{goal.total:.2f}",
        }


def build_report(user, kind, currency, start, end):
    if kind == "budget":
        columns = ["budget", "from", "to", "limit", "spent", "remaining"]
        rows = list(budget_rows(user, currency, start, end))
    elif kind == "goals":
        columns = ["goal", "target", "change", "saved"]
        rows = list(goal_rows(user, currency, start, end))
    elif kind in ("income", "expenses"):
        tx_kind, label = ("income", "source") if kind == "income" else ("expense", "category")
        columns = ["month", label, kind]
        flows = (
            cash_flow(user, currency, start, end).filter(kind=tx_kind)
            .values("category", month=TruncMonth("date")).annotate(total=Sum("amount"))
            .order_by("month", "-total", "category")
        )
        rows = [
            {"month": row["month"].strftime("%Y-%m"), label: row["category"], kind: f"{row['total']:.2f}"}
            for row in flows
        ]
    else:
        columns = ["month", "savings", "balance"] if kind == "savings" else [
            "month", "income", "expenses", "savings", "balance"
        ]
        rows = [
            {field: row[field] for field in columns}
            for row in monthly_activity(user, currency, start, end)
        ]
    return {
        "kind": kind, "currency": currency, "start": str(start), "end": str(end),
        "columns": columns, "rows": rows,
    }
