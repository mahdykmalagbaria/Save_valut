from django.core.mail import send_mail
from django.db import transaction

from administration.models import SystemSettings

from .models import Notification


def notify(user, kind, message):
    if not user.is_active:
        return
    profile = user.profile
    notice = None
    if profile.in_app_notifications:
        notice = Notification.objects.create(user=user, kind=kind, message=message[:600])
    if (
        profile.email_notifications
        and user.email_verified
        and SystemSettings.current().email_enabled
    ):
        text = (
            "יש לך עדכון חדש. התחברו ל-SaveVault כדי לצפות בו."
            if profile.language == "he"
            else "A new update is waiting in SaveVault. Sign in to view it."
        )
        transaction.on_commit(
            lambda: send_mail("SaveVault", text, None, [user.email], fail_silently=True)
        )
    return notice
