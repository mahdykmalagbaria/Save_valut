from rest_framework import serializers

from accounts.models import User
from config.money import CURRENCIES

from .models import SystemSettings


class UserStatus(serializers.ModelSerializer):
    email = serializers.SerializerMethodField()

    def get_email(self, user) -> str:
        local, _, domain = user.email.partition("@")
        return f"{local[:1]}***@{domain[:1]}***"

    class Meta:
        model = User
        fields = [
            "id",
            "email",
            "date_joined",
            "last_login",
            "is_active",
            "is_staff",
            "is_superuser",
            "email_verified",
            "is_demo",
        ]
        read_only_fields = [
            "id",
            "email",
            "date_joined",
            "last_login",
            "is_superuser",
            "email_verified",
            "is_demo",
        ]

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError("Choose account status or staff role.")
        if attrs.get("is_staff") and not self.instance.email_verified:
            raise serializers.ValidationError("Verify the account before granting staff access.")
        return attrs


class AccountPage(serializers.Serializer):
    page = serializers.IntegerField(default=1, min_value=1, max_value=10**8)

    def validate(self, attrs):
        if "q" in self.initial_data:
            raise serializers.ValidationError("Use POST to search for an email address privately.")
        return attrs


class AccountSearch(serializers.Serializer):
    email = serializers.EmailField(max_length=254)


class SystemOptions(serializers.ModelSerializer):
    default_currency = serializers.ChoiceField(choices=CURRENCIES)

    class Meta:
        model = SystemSettings
        fields = ["registration_open", "default_currency", "email_enabled"]
