from django.conf import settings
from django.utils import timezone
from drf_spectacular.extensions import OpenApiAuthenticationExtension
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.authentication import JWTAuthentication

from .models import LoginSession


class SessionAuthentication(JWTAuthentication):
    """Every access token belongs to a server-side, independently revocable session."""

    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if user.is_demo and not settings.DEMO_ENABLED:
            raise AuthenticationFailed("Session expired.")
        if not LoginSession.objects.filter(
            user=user,
            pk=validated_token.get("sid"),
            revoked_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).exists():
            raise AuthenticationFailed("Session expired.")
        return user


class SessionScheme(OpenApiAuthenticationExtension):
    target_class = SessionAuthentication
    name = "bearerAuth"

    def get_security_definition(self, auto_schema):
        return {"type": "http", "scheme": "bearer", "bearerFormat": "JWT"}
