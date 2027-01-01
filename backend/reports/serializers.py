from datetime import date

from rest_framework import serializers

from config.money import CURRENCIES

from .models import Report


class ReportSerializer(serializers.ModelSerializer):
    currency = serializers.ChoiceField(choices=CURRENCIES)

    class Meta:
        model = Report
        fields = ["id", "kind", "currency", "start", "end", "created_at"]

    def validate(self, attrs):
        start, end = attrs["start"], attrs["end"]
        if not date(1900, 1, 1) <= start <= end <= date(9998, 12, 31):
            raise serializers.ValidationError({"end": "Choose valid dates in chronological order."})
        if (end - start).days > 3660:
            raise serializers.ValidationError({"end": "Choose up to ten years at once."})
        return attrs
