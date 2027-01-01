from decimal import Decimal

from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from config.money import CURRENCIES, MoneyField

from .models import User, UserProfile


class ProfileSerializer(serializers.ModelSerializer):
    first_name = serializers.CharField(required=False, max_length=80, allow_blank=True)
    currency = serializers.ChoiceField(choices=CURRENCIES, required=False)
    monthly_income = MoneyField(min_value=Decimal("0"), required=False)
    email = serializers.EmailField(source="user.email", read_only=True)
    id = serializers.IntegerField(source="user.id", read_only=True)
    is_staff = serializers.BooleanField(source="user.is_staff", read_only=True)
    is_superuser = serializers.BooleanField(source="user.is_superuser", read_only=True)
    is_demo = serializers.BooleanField(source="user.is_demo", read_only=True)
    email_verified = serializers.BooleanField(source="user.email_verified", read_only=True)

    class Meta:
        model = UserProfile
        fields = [
            "id",
            "email",
            "first_name",
            "currency",
            "monthly_income",
            "language",
            "theme",
            "email_notifications",
            "in_app_notifications",
            "totp_enabled",
            "is_staff",
            "is_superuser",
            "is_demo",
            "email_verified",
        ]
        read_only_fields = ["totp_enabled"]

    def to_representation(self, instance):
        return {**super().to_representation(instance), "first_name": instance.user.first_name}

    def update(self, instance, validated_data):
        if "first_name" in validated_data:
            instance.user.first_name = validated_data.pop("first_name")
            instance.user.save(update_fields=["first_name"])
        return super().update(instance, validated_data)


class AuthResponse(serializers.Serializer):
    user = ProfileSerializer()
    access = serializers.CharField()
    session_id = serializers.UUIDField()


class RefreshRequest(serializers.Serializer):
    # A tab may share its cookie with a newer sign-in in a different tab.
    session_id = serializers.UUIDField(required=False)


class ConfigResponse(serializers.Serializer):
    csrf = serializers.CharField()
    google_client_id = serializers.CharField()
    demo = serializers.BooleanField()
    registration_open = serializers.BooleanField()


class EmailRequest(serializers.Serializer):
    email = serializers.EmailField(max_length=254)

    def validate_email(self, value):
        return value.lower()


class Registration(EmailRequest):
    first_name = serializers.CharField(max_length=80, required=False, allow_blank=True)
    password = serializers.CharField(trim_whitespace=False, max_length=256, write_only=True)
    language = serializers.ChoiceField(choices=["en", "he"], default="en")
    theme = serializers.ChoiceField(choices=["system", "light", "dark"], default="system")
    currency = serializers.ChoiceField(choices=CURRENCIES, required=False)

    def validate(self, attrs):
        validate_password(
            attrs["password"], User(email=attrs["email"], first_name=attrs.get("first_name", ""))
        )
        return attrs


class Login(EmailRequest):
    password = serializers.CharField(trim_whitespace=False, max_length=256, write_only=True)
    otp = serializers.CharField(required=False, allow_blank=True, max_length=6)


class GoogleLogin(serializers.Serializer):
    credential = serializers.CharField(max_length=8192, write_only=True)
    otp = serializers.CharField(required=False, allow_blank=True, max_length=6)


class Verification(serializers.Serializer):
    uid = serializers.IntegerField(min_value=1, max_value=2**63 - 1)
    token = serializers.CharField(max_length=128, write_only=True)


class ResetPassword(Verification):
    password = serializers.CharField(trim_whitespace=False, max_length=256, write_only=True)


class ConfirmIdentity(serializers.Serializer):
    password = serializers.CharField(trim_whitespace=False, max_length=256, write_only=True)
    otp = serializers.CharField(required=False, allow_blank=True, max_length=6)


class Otp(serializers.Serializer):
    otp = serializers.RegexField(r"^[0-9]{6}$")


class SessionInfo(serializers.Serializer):
    id = serializers.UUIDField()
    device = serializers.CharField()
    created_at = serializers.DateTimeField()
    last_seen = serializers.DateTimeField()
    current = serializers.BooleanField()
