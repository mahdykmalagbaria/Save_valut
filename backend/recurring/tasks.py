from datetime import timedelta

from celery import shared_task
from django.utils import timezone

from .models import RecurringRule
from .services import run_due


@shared_task
def process_due_rules():
    today = timezone.localdate()
    rules = RecurringRule.objects.filter(
        active=True,
        user__is_active=True,
        kind__in=["income", "expense", "savings"],
        next_run__lte=today + timedelta(days=1),
    ).values_list("user_id", "pk")
    for user_id, rule_id in rules.iterator():
        run_due(user_id, rule_id, today)
