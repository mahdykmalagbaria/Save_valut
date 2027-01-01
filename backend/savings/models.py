from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from config.money import CURRENCIES

USER=settings.AUTH_USER_MODEL
class SavingsGoal(models.Model):
    user=models.ForeignKey(USER,on_delete=models.CASCADE,related_name="goals")
    account=models.OneToOneField("ledger.LedgerAccount",on_delete=models.CASCADE)
    name=models.CharField(max_length=80)
    description=models.CharField(max_length=500,blank=True)
    currency=models.CharField(max_length=3)
    target_amount=models.DecimalField(max_digits=18,decimal_places=2)
    monthly_contribution=models.DecimalField(max_digits=18,decimal_places=2,default=0)
    weekly_contribution=models.DecimalField(max_digits=18,decimal_places=2,default=0)
    start_date=models.DateField(default=timezone.localdate)
    target_date=models.DateField(null=True,blank=True)
    priority=models.CharField(max_length=10,choices=[(p,p) for p in ("low","normal","high")],default="normal")
    icon=models.CharField(max_length=40,default="Target")
    color=models.CharField(max_length=7,default="#16a277")
    cover_image=models.URLField(blank=True,max_length=512)
    status=models.CharField(max_length=12,choices=[(s,s) for s in ("active","paused","archived","completed")],default="active")
    class Meta:
        ordering=["id"]
        indexes=[models.Index(fields=["user","status"])]
        constraints=[models.CheckConstraint(condition=Q(target_amount__gt=0,weekly_contribution__gte=0,monthly_contribution__gte=0,currency__in=CURRENCIES),name="valid_goal_amount"),
          models.CheckConstraint(condition=Q(target_date__isnull=True)|Q(target_date__gte=models.F("start_date")),name="valid_goal_dates")]

class GoalContribution(models.Model):
    goal=models.ForeignKey(SavingsGoal,on_delete=models.CASCADE,related_name="contributions")
    user=models.ForeignKey(USER,on_delete=models.CASCADE)
    transaction=models.OneToOneField("ledger.LedgerTransaction",on_delete=models.CASCADE)
    amount=models.DecimalField(max_digits=18,decimal_places=2)
    class Meta:
        ordering=["-id"]

class SharedGoal(models.Model):
    goal=models.OneToOneField(SavingsGoal,on_delete=models.CASCADE,related_name="sharing")
    show_history=models.BooleanField(default=False)

class SharedGoalMember(models.Model):
    shared=models.ForeignKey(SharedGoal,on_delete=models.CASCADE,related_name="members")
    user=models.ForeignKey(USER,on_delete=models.CASCADE,related_name="memberships")
    account=models.OneToOneField("ledger.LedgerAccount",on_delete=models.CASCADE)
    role=models.CharField(max_length=12,choices=[("contributor","contributor"),("viewer","viewer")])
    accepted=models.BooleanField(default=False)
    class Meta:
        constraints=[models.UniqueConstraint(fields=["shared","user"],name="single_membership")]
