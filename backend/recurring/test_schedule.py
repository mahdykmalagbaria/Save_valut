from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import pytest

from budgets.periods import limits

from .schedule import advance, triggered_amount


def test_month_end_anchor_survives_february():
    rule = SimpleNamespace(next_run=date(2024, 1, 31), frequency="payday", anchor_day=None)
    advance(rule)
    assert rule.next_run == date(2024, 2, 29)
    advance(rule)
    assert rule.next_run == date(2024, 3, 31)


def test_budget_weeks_start_on_monday():
    assert limits("weekly", date(2025, 1, 1)) == (date(2024, 12, 30), date(2025, 1, 5))
    assert limits("monthly", date(2024, 2, 29)) == (date(2024, 2, 1), date(2024, 2, 29))


@pytest.mark.parametrize("kind,step,value,expected", [
    ("percentage", "10.00", "12.35", "1.24"),
    ("round_up", "1.00", "12.00", "0.00"),
    ("round_up", "1.00", "12.34", "0.66"),
    ("round_up", "5.00", "9007199254740991.99", "3.01"),
])
def test_trigger_precision(kind, step, value, expected):
    rule = SimpleNamespace(kind=kind, amount=Decimal(step))
    assert triggered_amount(rule, Decimal(value)) == Decimal(expected)
