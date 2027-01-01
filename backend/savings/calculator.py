from datetime import timedelta
from decimal import ROUND_CEILING, Decimal

from dateutil.relativedelta import relativedelta
from django.utils import timezone
from rest_framework import serializers

from config.money import MoneyField


class CalculatorInput(serializers.Serializer):
    target_amount=MoneyField(min_value=Decimal(".01"))
    current_amount=MoneyField(min_value=Decimal(0))
    monthly_contribution=MoneyField(min_value=Decimal(0))
    weekly_contribution=MoneyField(min_value=Decimal(0))
    target_date=serializers.DateField(required=False,allow_null=True)

    def validate_target_date(self,day):
        if day and day<=timezone.localdate():
            raise serializers.ValidationError("Choose a future date.")
        return day

def full_months(start,end):
    count=(end.year-start.year)*12+end.month-start.month
    return count-int(start+relativedelta(months=count)>end)

def plan(target_amount,current_amount,monthly_contribution,weekly_contribution,target_date=None,scenarios=True):
    today=timezone.localdate()
    remaining=max(target_amount-current_amount,Decimal(0))
    monthly,weekly=monthly_contribution,weekly_contribution
    def projected(days):
        return monthly*full_months(today,today+timedelta(days=days))+weekly*(days//7)

    # The first weekly or monthly payment that reaches the target, capped at 100 years.
    low,high=0,36525
    estimate=months=None
    if projected(high)>=remaining:
        while low<high:
            middle=(low+high)//2
            if projected(middle)>=remaining:
                high=middle
            else:
                low=middle+1
        estimate=today+timedelta(days=low)
        months=full_months(today,estimate)
        if today+relativedelta(months=months)<estimate:
            months+=1
    required=None
    if target_date and target_date>today:
        payments=full_months(today,target_date)
        gap=max(remaining-weekly*((target_date-today).days//7),Decimal(0))
        if payments or not gap:
            required=(gap/(payments or 1)).quantize(Decimal("0.01"),rounding=ROUND_CEILING)
    result={"remaining":f"{remaining:.2f}","months":months,"estimated_date":estimate,
        "required_monthly":None if required is None else f"{required:.2f}"}
    if scenarios:
        result["scenarios"]=[]
        for factor in (Decimal("0.75"),Decimal("1"),Decimal("1.25")):
            adjusted=(monthly*factor).quantize(Decimal(".01"))
            per_week=(weekly*factor).quantize(Decimal(".01"))
            result["scenarios"].append({"monthly":str(adjusted),"weekly":str(per_week),
                **plan(target_amount,current_amount,adjusted,per_week,scenarios=False)})
        horizon=months if months is not None else 12
        points=sorted({horizon*i//12 for i in range(13)})
        result["chart"]=[{"month":n,"amount":f"{min(target_amount,current_amount+projected((today+relativedelta(months=n)-today).days)):.2f}"} for n in points]
    return result
