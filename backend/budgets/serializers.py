from decimal import Decimal

from rest_framework import serializers

from config.money import CURRENCIES, MoneyField
from wallets.models import Wallet

from .models import Budget


class BudgetSerializer(serializers.ModelSerializer):
    limit = MoneyField(min_value=Decimal("0.01"))
    currency = serializers.ChoiceField(choices=CURRENCIES)
    thresholds = serializers.ListField(
        child=serializers.IntegerField(min_value=1, max_value=100),
        required=False,
        max_length=10,
    )
    wallet = serializers.PrimaryKeyRelatedField(
        queryset=Wallet.objects.none(), required=False, allow_null=True
    )

    class Meta:
        model = Budget
        fields = ["id", "name", "currency", "period", "limit", "wallet", "category", "thresholds"]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            self.fields["wallet"].queryset = Wallet.objects.filter(user=request.user, status="active")

    def validate_thresholds(self, values):
        return sorted(set(values))

    def validate(self, attrs):
        currency = attrs.get("currency", getattr(self.instance, "currency", None))
        wallet = attrs.get("wallet", getattr(self.instance, "wallet", None))
        if wallet and wallet.currency != currency:
            raise serializers.ValidationError({"currency": "Use the wallet currency."})
        return attrs

    def to_representation(self, instance):
        from .services import metrics

        return {**super().to_representation(instance), **metrics(instance)}
