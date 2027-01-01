from celery.signals import task_postrun
from django.apps import AppConfig
from django.utils import timezone


def record_run(sender, task_id, state, **kwargs):
    from .models import WorkerRun

    if sender.name == "recurring.tasks.process_due_rules":
        WorkerRun.objects.update_or_create(
            task_id=task_id,
            defaults={"task_name": sender.name, "status": state, "finished_at": timezone.now()},
        )


class AdministrationConfig(AppConfig):
    name = "administration"

    def ready(self):
        task_postrun.connect(record_run, dispatch_uid="savevault.record_run")
