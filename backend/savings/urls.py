from decimal import Decimal

from django.db import transaction
from django.urls import path
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import GenericAPIView
from rest_framework.response import Response
from rest_framework.routers import SimpleRouter

from administration.services import audit
from config.money import CURRENCIES, MoneyField
from ledger.models import LedgerAccount
from ledger.services import lock_user

from .calculator import CalculatorInput, plan
from .models import SavingsGoal, SharedGoal
from .services import total_saved, visible_goals
from .sharing import urlpatterns as shared_urls


class Calculator(GenericAPIView):
    serializer_class=CalculatorInput
    @extend_schema(responses=dict)
    def post(self,request):
        values=self.get_serializer(data=request.data)
        values.is_valid(raise_exception=True)
        return Response(plan(**values.validated_data))

class GoalSerializer(serializers.ModelSerializer):
    target_amount=MoneyField(min_value=Decimal("0.01"))
    currency=serializers.ChoiceField(choices=CURRENCIES)
    monthly_contribution=MoneyField(min_value=Decimal("0"),required=False)
    weekly_contribution=MoneyField(min_value=Decimal("0"),required=False)
    color=serializers.RegexField("^#[a-fA-F0-9]{6}$",required=False)
    shared=serializers.BooleanField(required=False)
    show_history=serializers.BooleanField(required=False)
    class Meta:
        model=SavingsGoal
        fields=["id","name","description","currency","target_amount","monthly_contribution","weekly_contribution","start_date","target_date","priority","icon","color","cover_image","status","shared","show_history"]

    def validate(self,attrs):
        def field(name,default=None):
            return attrs.get(name,getattr(self.instance,name,default))
        if field("target_date") and field("target_date")<field("start_date",timezone.localdate()):
            raise serializers.ValidationError("Target date precedes the start date.")
        if field("cover_image") and not field("cover_image").startswith("https://"):
            raise serializers.ValidationError("Use an HTTPS cover URL.")
        if self.instance and (field("currency")!=self.instance.currency or field("start_date")!=self.instance.start_date):
            raise serializers.ValidationError("Currency and start date are fixed.")
        saved=total_saved(self.instance) if self.instance else Decimal(0)
        if saved>=field("target_amount"):
            if field("status")!="archived":
                attrs["status"]="completed"
        elif attrs.get("status")=="completed":
            raise serializers.ValidationError("Reach the target before completing this goal.")
        elif field("status")=="completed":
            attrs["status"]="active"
        return attrs

    @staticmethod
    def share_settings(data):
        return data.pop("shared",False),data.pop("show_history",None)

    def create(self,validated_data):
        shared,history=self.share_settings(validated_data)
        user=self.context["request"].user
        account=LedgerAccount.objects.create(user=user,kind="goal",currency=validated_data["currency"])
        goal=SavingsGoal.objects.create(user=user,account=account,**validated_data)
        if shared:
            SharedGoal.objects.create(goal=goal,show_history=bool(history))
        audit(user,"goal.create",goal_id=goal.pk)
        return goal

    def update(self,instance,validated_data):
        shared,history=self.share_settings(validated_data)
        if shared or hasattr(instance,"sharing"):
            sharing,_=SharedGoal.objects.get_or_create(goal=instance)
            if history is not None:
                sharing.show_history=history
                sharing.save()
        audit(instance.user,"goal.update",goal_id=instance.pk)
        return super().update(instance,validated_data)

    def to_representation(self,goal):
        result=super().to_representation(goal)
        shared=getattr(goal,"sharing",None)
        user=self.context["request"].user
        member=shared.members.select_related("account").get(user=user) if user.pk!=goal.user_id else None
        current=total_saved(goal)
        progress=current*100/goal.target_amount
        result.update(current_amount=f"{current:.2f}",progress=f"{min(100,progress):.2f}",
          milestones=[i for i in (25,50,75,90,100) if progress>=i],shared=bool(shared),show_history=bool(shared and shared.show_history),
          role=member.role if member else "owner",personal_amount=f"{(member or goal).account.balance:.2f}",
          **plan(goal.target_amount,current,goal.monthly_contribution,goal.weekly_contribution,goal.target_date,False))
        return result

class Goals(mixins.ListModelMixin,mixins.RetrieveModelMixin,mixins.CreateModelMixin,mixins.UpdateModelMixin,viewsets.GenericViewSet):
    serializer_class=GoalSerializer
    http_method_names=["get","post","patch","options","head"]

    def get_queryset(self):
        if getattr(self,"swagger_fake_view",False):
            return SavingsGoal.objects.none()
        user=self.request.user
        return visible_goals(user).select_related("account", "sharing")

    @transaction.atomic
    def create(self,request,*args,**kwargs):
        lock_user(request.user)
        return super().create(request,*args,**kwargs)

    @transaction.atomic
    def update(self,request,*args,**kwargs):
        lock_user(request.user)
        if not SavingsGoal.objects.select_for_update().filter(pk=self.kwargs["pk"],user=request.user).first():
            raise PermissionDenied()
        return super().update(request,*args,**kwargs)

    @extend_schema(responses=dict)
    @action(detail=True,methods=["get"])
    def history(self,request,pk=None):
        goal=self.get_object()
        rows=goal.contributions.select_related("user","transaction")
        if request.user.pk!=goal.user_id and not goal.sharing.show_history:
            rows=rows.filter(user=request.user)
        return Response([{"id":row.pk,"date":row.transaction.date,"amount":f"{row.amount:.2f}","member":row.user.first_name or "Member","mine":row.user_id==request.user.pk} for row in rows])

router=SimpleRouter()
router.register("goals",Goals,basename="goal")
urlpatterns=router.urls+[path("calculator/",Calculator.as_view())]

urlpatterns+=shared_urls
