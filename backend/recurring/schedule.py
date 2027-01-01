from datetime import timedelta
from decimal import ROUND_HALF_UP, Decimal

from dateutil.relativedelta import relativedelta


def advance(rule):
    day = rule.next_run
    if rule.frequency in ("monthly", "payday"):
        # Preserve a payment day of 29–31 across short months.
        rule.anchor_day = rule.anchor_day or day.day
        rule.next_run = day + relativedelta(months=1, day=rule.anchor_day)
    else:
        days = {"daily": 1, "weekly": 7, "custom": rule.interval_days}
        rule.next_run += timedelta(days=days[rule.frequency])


def triggered_amount(rule, original: Decimal) -> Decimal:
    if rule.kind == "percentage":
        return (original * rule.amount / 100).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return (rule.amount - original % rule.amount) % rule.amount
