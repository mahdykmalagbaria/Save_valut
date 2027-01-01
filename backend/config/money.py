from rest_framework import serializers

CURRENCIES = ("ILS","USD","EUR","GBP")

class MoneyField(serializers.DecimalField):
    def __init__(self,**kwargs):
        kwargs.setdefault("max_digits",18)
        kwargs.setdefault("decimal_places",2)
        super().__init__(**kwargs)

    def to_internal_value(self,data):
        if not isinstance(data,str):
            raise serializers.ValidationError("Use a decimal string.")
        return super().to_internal_value(data)
