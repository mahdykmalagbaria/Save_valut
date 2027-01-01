from django.conf import settings
from django.db import models
from django.utils import timezone


class RecurringRule(models.Model):
    class Kind(models.TextChoices):
        EXPENSE = "expense", "Bill"
        INCOME = "income", "Income"
        SAVINGS = "savings", "Fixed savings"
        PERCENTAGE = "percentage", "Percentage of income"
        ROUND_UP = "round_up", "Round up spending"

    class Frequency(models.TextChoices):
        DAILY = "daily", "Daily"
        WEEKLY = "weekly", "Weekly"
        MONTHLY = "monthly", "Monthly"
        PAYDAY = "payday", "Payday"
        CUSTOM = "custom", "Every N days"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    wallet = models.ForeignKey("wallets.Wallet", on_delete=models.CASCADE)
    goal = models.ForeignKey("savings.SavingsGoal", null=True, blank=True, on_delete=models.CASCADE)
    name = models.CharField(max_length=90)
    kind = models.CharField(max_length=12, choices=Kind.choices)
    amount = models.DecimalField(max_digits=18, decimal_places=2)
    category = models.CharField(max_length=80, blank=True)
    frequency = models.CharField(max_length=7, choices=Frequency.choices, default=Frequency.MONTHLY)
    interval_days = models.PositiveSmallIntegerField(default=1)
    next_run = models.DateField(default=timezone.localdate)
    anchor_day = models.PositiveSmallIntegerField(null=True, editable=False)
    reminded_for = models.DateField(null=True, editable=False)
    active = models.BooleanField(default=True)

    class Meta:
        indexes = [
            models.Index(fields=["active", "next_run"]),
            models.Index(fields=["user", "wallet", "kind"]),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(amount__gt=0), name="rule_positive_amount"),
            models.CheckConstraint(
                condition=models.Q(interval_days__gt=0), name="rule_positive_interval"
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(kind__in=["expense", "income"], goal__isnull=True)
                    | models.Q(kind__in=["savings", "percentage", "round_up"], goal__isnull=False)
                ),
                name="rule_goal_for_savings_only",
            ),
            models.CheckConstraint(
                condition=~models.Q(kind="percentage") | models.Q(amount__lte=100),
                name="rule_valid_percentage",
            ),
        ]


class RecurringExecution(models.Model):
    rule = models.ForeignKey(RecurringRule, on_delete=models.CASCADE, related_name="executions")
    occurrence = models.CharField(max_length=64)
    executed_at = models.DateTimeField(auto_now_add=True, db_index=True)
    transaction = models.OneToOneField(
        "ledger.LedgerTransaction", null=True, on_delete=models.SET_NULL
    )
    status = models.CharField(
        max_length=7, choices=[("success", "Success"), ("failed", "Failed"), ("skipped", "Skipped")]
    )
    reason = models.CharField(max_length=40, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["rule", "occurrence"], name="unique_rule_occurrence")
        ]
