from django import forms
from django.conf import settings
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.core.cache import cache
from django.db import transaction
from rest_framework.exceptions import ValidationError

from administration.services import audit
from notifications.services import notify

from .models import UserProfile
from .services import confirm_otp


class InternalSignIn(AdminAuthenticationForm):
    otp = forms.RegexField(
        label="Authenticator code (if enabled)",
        required=False,
        regex=r"^[0-9]{6}$",
        widget=forms.TextInput(attrs={"autocomplete": "one-time-code", "inputmode": "numeric"}),
    )

    def clean(self):
        key = "sv-admin-login:" + self.request.META.get("REMOTE_ADDR", "")
        cache.add(key, 0, 60)
        if cache.incr(key) > 15:
            raise forms.ValidationError("Too many attempts. Please try again in a minute.")
        return super().clean()

    @transaction.atomic
    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if user.is_demo and not settings.DEMO_ENABLED:
            raise self.get_invalid_login_error()
        profile = UserProfile.objects.select_for_update().get(user=user)
        if profile.totp_enabled:
            try:
                confirm_otp(profile, self.cleaned_data.get("otp"))
            except ValidationError:
                raise forms.ValidationError("Enter a new authenticator code.") from None
        audit(user, "auth.internal_login")
        notify(
            user,
            "login",
            "כניסה חדשה למערכת הניהול"
            if profile.language == "he"
            else "New sign-in to internal administration.",
        )


admin.site.login_form = InternalSignIn
admin.site.login_template = "accounts/internal_sign_in.html"
admin.site.site_header = "SaveVault administration"
