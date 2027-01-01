import pyotp
from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as PasswordError
from django.db import IntegrityError, transaction
from django.middleware.csrf import get_token
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from google.auth.exceptions import GoogleAuthError
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.id_token import verify_oauth2_token
from rest_framework import serializers
from rest_framework.authentication import SessionAuthentication as CsrfProtection
from rest_framework.exceptions import (
    AuthenticationFailed,
    NotFound,
    PermissionDenied,
    ValidationError,
)
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from administration.models import SystemSettings
from administration.services import audit

from .models import LoginSession, User, UserProfile
from .serializers import (
    AuthResponse,
    ConfigResponse,
    ConfirmIdentity,
    EmailRequest,
    GoogleLogin,
    Login,
    Otp,
    ProfileSerializer,
    RefreshRequest,
    Registration,
    ResetPassword,
    SessionInfo,
    Verification,
)
from .services import (
    REFRESH_COOKIE,
    clear_cookie,
    confirm_otp,
    confirm_password,
    email_link,
    issue_session,
    require_active,
    rotate_session,
    totp_cipher,
    verification_token,
)


class SignInLimit(AnonRateThrottle):
    scope = "sign_in"
    rate = "20/min"


class SecurityLimit(UserRateThrottle):
    scope = "security"
    rate = "10/min"


class PublicView(GenericAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [SignInLimit]

    def get_authenticate_header(self, request):
        return "Bearer"

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        CsrfProtection().enforce_csrf(request)

    def validated(self):
        data = self.get_serializer(data=self.request.data)
        data.is_valid(raise_exception=True)
        return data.validated_data


class Config(PublicView):
    serializer_class = ConfigResponse
    throttle_classes = []

    def get(self, request):
        return Response(
            {
                "csrf": get_token(request),
                "google_client_id": settings.GOOGLE_CLIENT_ID,
                "demo": settings.DEMO_ENABLED
                and User.objects.filter(
                    is_demo=True,
                    is_active=True,
                    is_staff=False,
                    is_superuser=False,
                    email="demo@savevault.local",
                ).exists(),
                "registration_open": SystemSettings.current().registration_open,
            }
        )


class Demo(PublicView):
    serializer_class = AuthResponse

    @extend_schema(request=None, responses=AuthResponse)
    @transaction.atomic
    def post(self, request):
        if not settings.DEMO_ENABLED:
            raise NotFound()
        user = (
            User.objects.select_for_update()
            .filter(
                is_demo=True,
                is_active=True,
                is_staff=False,
                is_superuser=False,
                email="demo@savevault.local",
            )
            .first()
        )
        if not user:
            raise NotFound()
        return issue_session(user, request)


class Register(PublicView):
    serializer_class = Registration

    @extend_schema(responses={201: AuthResponse})
    @transaction.atomic
    def post(self, request):
        config = SystemSettings.current()
        if not config.registration_open:
            raise PermissionDenied("Registration is closed.")
        data = self.validated()
        try:
            with transaction.atomic():
                user = User.objects.create_user(
                    data["email"], data["password"], first_name=data.get("first_name", "")
                )
        except IntegrityError:
            raise ValidationError({"email": ["This address is already registered."]}) from None
        user.profile.currency = data.get("currency", config.default_currency)
        user.profile.language = data["language"]
        user.profile.theme = data["theme"]
        user.profile.save()
        audit(user, "auth.register")
        email_link(user, "verify")
        return issue_session(user, request, status=201)


class PasswordLogin(PublicView):
    serializer_class = Login

    @extend_schema(responses=AuthResponse)
    @transaction.atomic
    def post(self, request):
        data = self.validated()
        user = authenticate(request=request, email=data["email"], password=data["password"])
        require_active(user)
        locked = User.objects.select_for_update().filter(pk=user.pk, password=user.password).first()
        require_active(locked)
        return issue_session(locked, request, data.get("otp"))


class Google(PublicView):
    serializer_class = GoogleLogin

    @extend_schema(responses=AuthResponse)
    def post(self, request):
        if not settings.GOOGLE_CLIENT_ID:
            raise NotFound()
        data = self.validated()
        try:
            claims = verify_oauth2_token(
                data["credential"], GoogleRequest(), settings.GOOGLE_CLIENT_ID
            )
        except (GoogleAuthError, ValueError):
            raise AuthenticationFailed("Invalid Google credential.") from None
        if (
            not claims.get("sub")
            or not claims.get("email")
            or claims.get("email_verified") is not True
        ):
            raise AuthenticationFailed("Verified Google account required.")
        email = claims["email"].lower()
        with transaction.atomic():
            user = User.objects.select_for_update().filter(google_subject=claims["sub"]).first()
            if not user:
                config = SystemSettings.current()
                if not config.registration_open:
                    raise PermissionDenied("Registration is closed.")
                try:
                    with transaction.atomic():
                        user = User.objects.create_user(
                            email,
                            google_subject=claims["sub"],
                            first_name=claims.get("given_name", "")[:80],
                            email_verified=True,
                        )
                except IntegrityError:
                    raise ValidationError(
                        "Use the original sign-in method for this address."
                    ) from None
                user.profile.currency = config.default_currency
                user.profile.save(update_fields=["currency"])
                audit(user, "auth.register_google")
            if user.email != email:
                raise AuthenticationFailed("Google account email has changed.")
            require_active(user)
            return issue_session(user, request, data.get("otp"))


class Refresh(PublicView):
    serializer_class = RefreshRequest
    throttle_classes = [AnonRateThrottle]

    @extend_schema(responses=AuthResponse)
    @transaction.atomic
    def post(self, request):
        expected = self.validated().get("session_id")
        try:
            token = RefreshToken(request.COOKIES.get(REFRESH_COOKIE, ""))
        except TokenError:
            raise AuthenticationFailed("Session expired.") from None
        if expected is not None and str(expected) != token.get("sid"):
            raise AuthenticationFailed("Session expired.")
        # Password resets and account updates take these locks in the same order.
        user = User.objects.select_for_update().filter(pk=token.get("user_id")).first()
        require_active(user)
        session = (
            LoginSession.objects.select_for_update()
            .filter(
                pk=token.get("sid"),
                user=user,
                refresh_jti=token["jti"],
                revoked_at__isnull=True,
                expires_at__gt=timezone.now(),
            )
            .first()
        )
        if not session:
            raise AuthenticationFailed("Session expired.")
        session.user = user
        return rotate_session(session)


class Logout(APIView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        LoginSession.objects.filter(user=request.user, pk=request.auth["sid"]).update(
            revoked_at=timezone.now()
        )
        audit(request.user, "auth.logout")
        return clear_cookie(request)


class Sessions(APIView):
    @extend_schema(responses=SessionInfo(many=True))
    def get(self, request):
        sessions = request.user.login_sessions.filter(
            revoked_at__isnull=True, expires_at__gt=timezone.now()
        ).order_by("-last_seen")
        return Response(
            [
                {
                    "id": s.id,
                    "device": s.device,
                    "created_at": s.created_at,
                    "last_seen": s.last_seen,
                    "current": str(s.id) == request.auth["sid"],
                }
                for s in sessions
            ]
        )


class RevokeSession(APIView):
    @extend_schema(responses={204: None})
    def delete(self, request, pk):
        revoked = request.user.login_sessions.filter(pk=pk, revoked_at__isnull=True).update(
            revoked_at=timezone.now()
        )
        if not revoked:
            raise NotFound()
        audit(request.user, "auth.revoke_session")
        if str(pk) == request.auth["sid"]:
            return clear_cookie(request)
        return Response(status=204)


class Forgot(PublicView):
    serializer_class = EmailRequest

    @extend_schema(responses={204: None})
    def post(self, request):
        data = self.validated()
        user = User.objects.filter(email=data["email"], is_active=True).first()
        if user and not user.is_demo:
            email_link(user, "reset")
        return Response(status=204)


def user_from_link(data, generator):
    user = User.objects.select_for_update().filter(pk=data["uid"], is_active=True).first()
    if not user or not generator.check_token(user, data["token"]):
        raise ValidationError("This link is invalid or has expired.")
    return user


class Verify(PublicView):
    serializer_class = Verification

    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request):
        user = user_from_link(self.validated(), verification_token)
        user.email_verified = True
        user.save(update_fields=["email_verified"])
        audit(user, "auth.verify")
        return Response(status=204)


class Resend(APIView):
    throttle_classes = [SecurityLimit]

    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        if not request.user.email_verified:
            email_link(request.user, "verify")
        return Response(status=204)


class Reset(PublicView):
    serializer_class = ResetPassword

    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request):
        data = self.validated()
        user = user_from_link(data, default_token_generator)
        try:
            validate_password(data["password"], user)
        except PasswordError as error:
            raise ValidationError({"password": error.messages}) from None
        user.set_password(data["password"])
        user.save(update_fields=["password"])
        audit(user, "auth.reset_password")
        return Response(status=204)


class Me(APIView):
    @extend_schema(responses=ProfileSerializer)
    def get(self, request):
        return Response(ProfileSerializer(request.user.profile).data)

    @extend_schema(request=ProfileSerializer, responses=ProfileSerializer)
    @transaction.atomic
    def patch(self, request):
        user = User.objects.select_for_update().get(pk=request.user.pk)
        profile = UserProfile.objects.select_for_update().get(user=user)
        serializer = ProfileSerializer(profile, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        audit(user, "profile.update")
        return Response(serializer.data)


class SensitiveAction(GenericAPIView):
    throttle_classes = [SecurityLimit]
    serializer_class = ConfirmIdentity

    def checked_identity(self):
        data = self.get_serializer(data=self.request.data)
        data.is_valid(raise_exception=True)
        user = User.objects.select_for_update().get(pk=self.request.user.pk)
        if user.is_demo:
            raise PermissionDenied("This action is unavailable for demo accounts.")
        confirm_password(user, data.validated_data)
        profile = UserProfile.objects.select_for_update().get(user=user)
        if profile.totp_enabled:
            confirm_otp(profile, data.validated_data.get("otp"))
        return profile

    def revoke_others(self, user):
        user.login_sessions.filter(revoked_at__isnull=True).exclude(
            pk=self.request.auth["sid"]
        ).update(revoked_at=timezone.now())


class SetupTotp(SensitiveAction):
    @extend_schema(
        responses=inline_serializer("TotpSetup", fields={"secret": serializers.CharField()})
    )
    @transaction.atomic
    def post(self, request):
        profile = self.checked_identity()
        if profile.totp_enabled:
            raise ValidationError("Authenticator already configured.")
        secret = pyotp.random_base32()
        profile.totp_key = totp_cipher().encrypt(secret.encode())
        profile.save(update_fields=["totp_key"])
        return Response({"secret": secret})


class EnableTotp(SensitiveAction):
    serializer_class = Otp

    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile = UserProfile.objects.select_for_update().get(user=request.user)
        if profile.totp_enabled:
            raise ValidationError("Authenticator already configured.")
        confirm_otp(profile, data.validated_data["otp"])
        profile.totp_enabled = True
        profile.save(update_fields=["totp_enabled"])
        self.revoke_others(request.user)
        audit(request.user, "auth.totp_enabled")
        return Response(status=204)


class DisableTotp(SensitiveAction):
    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request):
        profile = self.checked_identity()
        profile.totp_enabled = False
        profile.totp_key = b""
        profile.last_totp_step = 0
        profile.save(update_fields=["totp_enabled", "totp_key", "last_totp_step"])
        self.revoke_others(request.user)
        audit(request.user, "auth.totp_disabled")
        return Response(status=204)
