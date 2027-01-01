from decimal import ROUND_HALF_UP, Decimal

from django.db.models import Q, Sum
from django.utils import timezone

from ledger.models import LedgerTransaction
from notifications.services import notify

from .models import Budget, BudgetAlert
from .periods import limits


def spending(budget, start, end):
    expenses = LedgerTransaction.objects.filter(
        user_id=budget.user_id,
        currency=budget.currency,
        kind="expense",
        reversed_by__isnull=True,
        date__range=(start, end),
    )
    if budget.wallet_id:
        expenses = expenses.filter(wallet_id=budget.wallet_id)
    if budget.category:
        expenses = expenses.filter(category__iexact=budget.category)
    return expenses.aggregate(total=Sum("amount", default=Decimal(0)))["total"]


def metrics(budget, day=None):
    day = day or timezone.localdate()
    start, end = limits(budget.period, day)
    spent = spending(budget, start, day)
    elapsed, length = (day - start).days + 1, (end - start).days + 1
    forecast = spent * length / elapsed
    return {
        "start": start,
        "end": end,
        "spent": f"{spent:.2f}",
        "remaining": f"{budget.limit - spent:.2f}",
        "percentage": f"{spent * 100 / budget.limit:.2f}",
        "forecast": str(forecast.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)),
    }


def on_posted(tx):
    if tx.kind != "expense":
        return
    budgets = (
        Budget.objects.select_for_update()
        .filter(user_id=tx.user_id, currency=tx.currency)
        .filter(Q(wallet_id=tx.wallet_id) | Q(wallet_id=None))
        .filter(Q(category__iexact=tx.category) | Q(category=""))
        .order_by("pk")
    )
    for budget in budgets:
        start, end = limits(budget.period, tx.date)
        spent = spending(budget, start, end)
        for threshold in budget.thresholds:
            if spent * 100 < budget.limit * threshold:
                continue
            _, created = BudgetAlert.objects.get_or_create(
                budget=budget, period_start=start, threshold=threshold
            )
            if created:
                message = (
                    f"ההוצאות בתקציב {budget.name} הגיעו ל־{threshold}% מהסכום שהוגדר."
                    if tx.user.profile.language == "he"
                    else f"Spending reached {threshold}% of your {budget.name} budget."
                )
                notify(tx.user, "budget", message)
