from django.conf import settings
from django.db import models

from config.money import CURRENCIES


class Report(models.Model):
    class Kind(models.TextChoices):
        MONTHLY = "monthly", "Monthly"
        ANNUAL = "annual", "Annual"
        INCOME = "income", "Income"
        EXPENSES = "expenses", "Expenses"
        SAVINGS = "savings", "Savings"
        BUDGET = "budget", "Budget"
        GOALS = "goals", "Goal progress"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    currency = models.CharField(max_length=3)
    start = models.DateField()
    end = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["user", "-created_at"])]
        constraints = [
            models.CheckConstraint(condition=models.Q(currency__in=CURRENCIES), name="valid_reports_currency"),
            models.CheckConstraint(condition=models.Q(start__lte=models.F("end")), name="ordered_report_dates")
        ]
