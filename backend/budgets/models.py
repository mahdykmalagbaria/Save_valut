from django.conf import settings
from django.db import models

from config.money import CURRENCIES


def default_thresholds():
    return [50, 80, 100]


class Budget(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    name = models.CharField(max_length=90)
    currency = models.CharField(max_length=3)
    period = models.CharField(
        max_length=7, choices=[("monthly", "Monthly"), ("weekly", "Weekly")], default="monthly"
    )
    limit = models.DecimalField(max_digits=18, decimal_places=2)
    wallet = models.ForeignKey("wallets.Wallet", null=True, blank=True, on_delete=models.CASCADE)
    category = models.CharField(max_length=80, blank=True)
    thresholds = models.JSONField(default=default_thresholds)

    class Meta:
        indexes = [models.Index(fields=["user", "currency", "period"])]
        constraints = [
            models.CheckConstraint(condition=models.Q(currency__in=CURRENCIES), name="valid_budgets_currency"),
            models.CheckConstraint(condition=models.Q(limit__gt=0), name="budget_positive_limit"),
            models.CheckConstraint(
                condition=models.Q(period__in=["weekly", "monthly"]), name="budget_valid_period"
            ),
        ]


class BudgetAlert(models.Model):
    budget = models.ForeignKey(Budget, on_delete=models.CASCADE)
    period_start = models.DateField()
    threshold = models.PositiveSmallIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["budget", "period_start", "threshold"], name="one_alert_per_threshold"
            ),
        ]
