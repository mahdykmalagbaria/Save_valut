from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers

from config.money import MoneyField
from savings.models import SavingsGoal
from wallets.models import Wallet

from .models import RecurringExecution, RecurringRule


class ExecutionSerializer(serializers.ModelSerializer):
    class Meta:
        model = RecurringExecution
        fields = ["id", "occurrence", "status", "executed_at", "reason", "transaction"]


class RuleSerializer(serializers.ModelSerializer):
    amount = MoneyField(min_value=Decimal("0.01"))
    currency = serializers.CharField(source="wallet.currency", read_only=True)
    interval_days = serializers.IntegerField(min_value=1, max_value=3650, required=False)
    wallet = serializers.PrimaryKeyRelatedField(queryset=Wallet.objects.none())
    goal = serializers.PrimaryKeyRelatedField(
        queryset=SavingsGoal.objects.none(), required=False, allow_null=True
    )
    executions = ExecutionSerializer(many=True, read_only=True, source="latest", default=list)

    class Meta:
        model = RecurringRule
        fields = [
            "id", "name", "wallet", "kind", "amount", "currency", "category", "goal",
            "frequency", "interval_days", "next_run", "active", "executions"
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            self.fields["wallet"].queryset = Wallet.objects.filter(user=request.user, status="active")
            self.fields["goal"].queryset = SavingsGoal.objects.filter(user=request.user, status="active")

    def validate_next_run(self, day):
        today = timezone.localdate()
        if day < today or day > today + timedelta(days=36500):
            raise serializers.ValidationError("Choose a date in the next 100 years, starting today.")
        return day

    def validate(self, attrs):
        def field(name):
            return attrs.get(name, getattr(self.instance, name, None))

        kind, wallet, goal = field("kind"), field("wallet"), field("goal")
        if kind == "percentage" and field("amount") > 100:
            raise serializers.ValidationError({"amount": "Enter a percentage up to 100."})
        saving = kind in ("percentage", "round_up", "savings")
        if bool(goal) != saving or (goal and goal.currency != wallet.currency):
            raise serializers.ValidationError({"goal": "Savings rules need a goal in the wallet currency."})
        if "next_run" in attrs:
            attrs.update(anchor_day=None, reminded_for=None)
        elif self.instance and not self.instance.active and attrs.get("active"):
            if self.instance.next_run < timezone.localdate():
                attrs.update(next_run=timezone.localdate(), anchor_day=None, reminded_for=None)
        return attrs
