from .models import AuditLog


def audit(user, action, **details):
    return AuditLog.objects.create(user=user, action=action, details=details)
