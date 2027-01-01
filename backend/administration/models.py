from django.conf import settings
from django.db import models


class AuditLog(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=90, db_index=True)
    details = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class SystemSettings(models.Model):
    registration_open = models.BooleanField(default=True)
    default_currency = models.CharField(max_length=3, default="ILS")
    email_enabled = models.BooleanField(default=True)

    @classmethod
    def current(cls):
        return cls.objects.get_or_create(pk=1)[0]


class WorkerRun(models.Model):
    """Task metadata only. Never retain call arguments, return values or tracebacks."""

    task_id = models.CharField(max_length=64, unique=True)
    task_name = models.CharField(max_length=120)
    status = models.CharField(max_length=20)
    finished_at = models.DateTimeField(db_index=True)
