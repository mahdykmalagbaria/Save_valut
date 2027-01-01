"""Explicit integration test for a dedicated disposable Redis broker and PostgreSQL."""

from datetime import timedelta
from time import monotonic, sleep

import pytest
from celery.beat import Scheduler
from celery.contrib.testing.worker import start_worker
from django.utils import timezone

from administration.models import WorkerRun
from config import celery_app
from recurring.models import RecurringExecution, RecurringRule


@pytest.mark.django_db(transaction=True)
def test_scheduled_task_runs_via_broker_once_per_due_date(person, wallet):
    rule = RecurringRule.objects.create(
        user=person,
        name="Test schedule",
        wallet=wallet,
        amount="100.25",
        next_run=timezone.localdate(),
        kind="income",
    )
    scheduler = Scheduler(app=celery_app)
    with start_worker(celery_app, pool="solo", perform_ping_check=False, loglevel="WARNING"):
        # Make the configured Beat entry due twice without sleeping for five minutes.
        for count in (1, 2):
            entry = scheduler.schedule["post-due-rules"]
            entry.last_run_at = celery_app.now() - timedelta(minutes=6)
            scheduler.populate_heap()
            scheduler.tick()
            deadline = monotonic() + 15
            while WorkerRun.objects.filter(status="SUCCESS").count() < count:
                assert monotonic() < deadline, "No successful task signal"
                sleep(0.1)
    assert RecurringExecution.objects.filter(rule=rule, status="success").count() == 1
    wallet.account.refresh_from_db()
    assert str(wallet.account.balance) == "100.25"
