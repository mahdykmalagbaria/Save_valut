from django.contrib import admin

from .models import AuditLog, WorkerRun


class ReadOnly(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(AuditLog)
class SecurityLog(ReadOnly):
    list_display = ("created_at", "action", "user_id")
    fields = list_display
    list_filter = ("action",)

    def get_queryset(self, request):
        events = super().get_queryset(request)
        return events.filter(action__regex=r"^(auth|profile|admin)\.")


@admin.register(WorkerRun)
class JobLog(ReadOnly):
    list_display = ("finished_at", "task_name", "status")
    fields = list_display
    list_filter = ("status",)
    ordering = ("-finished_at",)
