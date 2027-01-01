import base64
from datetime import datetime
from datetime import timezone as dt_timezone

import pyotp
from cryptography.fernet import Fernet
from django.conf import settings
from django.contrib.auth.tokens import PasswordResetTokenGenerator, default_token_generator
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.exceptions import AuthenticationFailed, ValidationError
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from administration.services import audit
from notifications.services import notify

from .models import LoginSession, UserProfile
from .serializers import ProfileSerializer

REFRESH_COOKIE = "sv_refresh"
REFRESH_PATH = "/api/auth/"


class EmailVerificationToken(PasswordResetTokenGenerator):
    key_salt = "savevault.account.email.verification"

    def _make_hash_value(self, user, timestamp):
        return f"{user.pk}:{user.email}:{user.email_verified}:{timestamp}:{user.password}"


verification_token = EmailVerificationToken()


def email_link(user, purpose):
    generator = verification_token if purpose == "verify" else default_token_generator
    token = generator.make_token(user)
    url = f"{settings.FRONTEND_URL.rstrip('/')}/{purpose}#uid={user.pk}&token={token}"
    hebrew = user.profile.language == "he"
    if purpose == "verify":
        action = "אימות כתובת הדוא״ל" if hebrew else "Verify your email"
    else:
        action = "איפוס הסיסמה" if hebrew else "Reset your password"
    transaction.on_commit(
        lambda: send_mail(
            f"SaveVault • {action}", f"{action}\n\n{url}", None, [user.email], fail_silently=True
        )
    )


def totp_cipher():
    key = salted_hmac("savevault.totp", "profile", algorithm="sha256").digest()
    return Fernet(base64.urlsafe_b64encode(key))


def confirm_otp(profile, otp):
    """Use a locked profile to ensure a code cannot authenticate twice."""
    if not profile.totp_key:
        raise ValidationError("Start authenticator setup first.")
    secret = totp_cipher().decrypt(bytes(profile.totp_key)).decode()
    totp = pyotp.TOTP(secret)
    now = timezone.now()
    step = totp.timecode(now)
    if not otp or step <= profile.last_totp_step or not totp.verify(otp, for_time=now):
        raise ValidationError({"otp": ["Enter a new six-digit authenticator code."]})
    profile.last_totp_step = step
    profile.save(update_fields=["last_totp_step"])


def confirm_password(user, data):
    if not user.check_password(data["password"]):
        raise ValidationError({"password": ["Incorrect password."]})


def issue_session(user, request, otp=None, *, status=200):
    profile = UserProfile.objects.select_for_update().get(user=user)
    if profile.totp_enabled:
        confirm_otp(profile, otp)
    user.last_login = timezone.now()
    user.save(update_fields=["last_login"])
    session = LoginSession(user=user, device=request.headers.get("User-Agent", "")[:160])
    audit(user, "auth.login")
    notify(
        user,
        "login",
        "כניסה חדשה לחשבון שלך" if profile.language == "he" else "New sign-in to your account.",
    )
    return rotate_session(session, status=status)


def rotate_session(session, *, status=200):
    token = RefreshToken.for_user(session.user)
    token["sid"] = str(session.pk)
    session.refresh_jti = token["jti"]
    session.expires_at = datetime.fromtimestamp(token["exp"], dt_timezone.utc)
    session.last_seen = timezone.now()
    session.save()
    response = Response(
        {
            "access": str(token.access_token),
            "user": ProfileSerializer(session.user.profile).data,
            "session_id": str(session.pk),
        },
        status=status,
    )
    response.set_cookie(
        REFRESH_COOKIE,
        str(token),
        max_age=int(token.lifetime.total_seconds()),
        httponly=True,
        secure=settings.SESSION_COOKIE_SECURE,
        samesite="Strict",
        path=REFRESH_PATH,
    )
    return response


def clear_cookie(request):
    """Keep another tab's refresh cookie when ending an older session."""
    response = Response(status=204)
    try:
        token = RefreshToken(request.COOKIES.get(REFRESH_COOKIE, ""))
    except TokenError:
        return response
    if token.get("sid") == request.auth["sid"]:
        response.delete_cookie(REFRESH_COOKIE, path=REFRESH_PATH, samesite="Strict")
    return response


def require_active(user):
    if not user or not user.is_active or (user.is_demo and not settings.DEMO_ENABLED):
        raise AuthenticationFailed("Email or password is incorrect.")
