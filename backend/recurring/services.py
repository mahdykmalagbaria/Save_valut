from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework.exceptions import ValidationError

from notifications.services import notify

from .models import RecurringExecution, RecurringRule
from .schedule import advance, triggered_amount


def execute(rule, occurrence, day, amount):
    # Both callers lock the user and the rule, in that order, inside a transaction.
    job, created = RecurringExecution.objects.get_or_create(
        rule=rule, occurrence=occurrence, defaults={"status": "skipped"}
    )
    if not created:
        return job
    if not amount:
        job.reason = "nothing_to_save"
        job.save(update_fields=["reason"])
        return job

    from ledger.services import post

    try:
        with transaction.atomic():
            job.transaction = post(
                user=rule.user,
                key=f"rule:{rule.pk}:{occurrence}",
                kind="contribution" if rule.goal_id else rule.kind,
                wallet=rule.wallet,
                goal=rule.goal,
                amount=amount,
                category=rule.category,
                notes=rule.name,
                date=day,
                recurring=True,
            )
    except ValidationError:
        job.status = "failed"
        job.reason = "posting_rejected"
        message = (
            f"{rule.name} לא נרשם. יש לבדוק את היתרה ואת הגדרות הכלל."
            if rule.user.profile.language == "he"
            else f"{rule.name} wasn't recorded. Check the balance and rule settings."
        )
    else:
        job.status = "success"
        message = (
            f"{rule.name} נרשם בהצלחה."
            if rule.user.profile.language == "he"
            else f"{rule.name} was recorded."
        )
    job.save(update_fields=["transaction", "status", "reason"])
    notify(rule.user, f"rule_{job.status}", message)
    return job


def on_posted(tx):
    kind = {"income": "percentage", "expense": "round_up"}.get(tx.kind)
    if not kind:
        return
    rules = RecurringRule.objects.select_for_update().filter(
        user_id=tx.user_id, wallet_id=tx.wallet_id, active=True, kind=kind, next_run__lte=tx.date
    ).order_by("pk")
    for rule in rules:
        execute(rule, f"event:{tx.pk}", tx.date, triggered_amount(rule, tx.amount))


@transaction.atomic
def run_due(user_id, rule_id, today):
    user = get_user_model().objects.select_for_update().filter(pk=user_id, is_active=True).first()
    if not user:
        return
    rule = RecurringRule.objects.select_for_update().filter(
        pk=rule_id, user=user, active=True, kind__in=["income", "expense", "savings"]
    ).first()
    if not rule:
        return
    if rule.next_run <= today:
        execute(rule, rule.next_run.isoformat(), rule.next_run, rule.amount)
        advance(rule)
        rule.save(update_fields=["anchor_day", "next_run"])
    if rule.kind == "income" or rule.next_run != today + timedelta(days=1):
        return
    if rule.reminded_for != rule.next_run:
        kind = "bill_due" if rule.kind == "expense" else "savings_due"
        message = (
            f"{rule.name} מתוכנן למחר."
            if user.profile.language == "he"
            else f"{rule.name} is scheduled for tomorrow."
        )
        notify(user, kind, message)
        rule.reminded_for = rule.next_run
        rule.save(update_fields=["reminded_for"])
