from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from config.money import CURRENCIES

USER = settings.AUTH_USER_MODEL

class LedgerAccount(models.Model):
    user=models.ForeignKey(USER,on_delete=models.CASCADE)
    kind=models.CharField(max_length=12,choices=[(k,k) for k in ("wallet","goal","external","fx")])
    currency=models.CharField(max_length=3)
    balance=models.DecimalField(max_digits=20,decimal_places=2,default=Decimal("0.00"),editable=False)

    class Meta:
        indexes=[models.Index(fields=["user","currency","kind"])]
        constraints=[
            models.UniqueConstraint(fields=["user","currency","kind"],condition=Q(kind__in=["external","fx"]),name="one_offset_per_currency"),
            models.CheckConstraint(condition=Q(currency__in=CURRENCIES),name="account_currency"),
            models.CheckConstraint(condition=~Q(kind="goal")|Q(balance__gte=0),name="funded_goals")
        ]

class ExchangeRate(models.Model):
    user=models.ForeignKey(USER,on_delete=models.CASCADE)
    source=models.CharField(max_length=3)
    target=models.CharField(max_length=3)
    rate=models.DecimalField(max_digits=18,decimal_places=8)
    date=models.DateField(default=timezone.localdate)
    class Meta:
        ordering=["-date","-pk"]
        constraints=[
            models.CheckConstraint(condition=Q(rate__gt=0)&~Q(source=models.F("target"))&Q(source__in=CURRENCIES,target__in=CURRENCIES),name="valid_rate_pair")
        ]
        indexes=[models.Index(fields=["user","source","target","date"])]

class Immutable(models.Model):
    class Meta:
        abstract=True

    def save(self,*args,**kwargs):
        if not self._state.adding:
            raise ValueError("Posted records are immutable. Use a reversal.")
        return super().save(*args,**kwargs)

    def delete(self,*args,**kwargs):
        raise ValueError("Posted records are immutable. Use a reversal.")

class LedgerTransaction(Immutable):
    KINDS=("deposit","withdrawal","transfer","income","expense","contribution","release","reversal")
    user=models.ForeignKey(USER,on_delete=models.CASCADE)
    key=models.CharField(max_length=180)
    fingerprint=models.CharField(max_length=64)
    kind=models.CharField(max_length=16,choices=[(k,k) for k in KINDS])
    wallet=models.ForeignKey("wallets.Wallet",on_delete=models.CASCADE,related_name="transactions")
    destination=models.ForeignKey("wallets.Wallet",on_delete=models.CASCADE,null=True,related_name="incoming")
    goal=models.ForeignKey("savings.SavingsGoal",on_delete=models.DO_NOTHING,null=True,db_constraint=False)
    amount=models.DecimalField(max_digits=18,decimal_places=2)
    currency=models.CharField(max_length=3)
    rate=models.DecimalField(max_digits=18,decimal_places=8,null=True)
    rate_date=models.DateField(null=True)
    converted_amount=models.DecimalField(max_digits=18,decimal_places=2,null=True)
    category=models.CharField(max_length=100,blank=True)
    notes=models.CharField(max_length=500,blank=True)
    tags=models.JSONField(default=list)
    recurring=models.BooleanField(default=False)
    date=models.DateField(default=timezone.localdate)
    created_at=models.DateTimeField(auto_now_add=True)
    reversal_of=models.OneToOneField("self",on_delete=models.CASCADE,related_name="reversed_by",null=True)

    class Meta:
        ordering=["-date","-pk"]
        indexes=[models.Index(fields=["user","kind","date"]),models.Index(fields=["user","date"])]
        constraints=[
            models.UniqueConstraint(fields=["user","key"],name="posting_key"),
            models.CheckConstraint(condition=Q(amount__gt=0,currency__in=CURRENCIES),name="valid_posting_amount"),
            models.CheckConstraint(condition=Q(kind="reversal",reversal_of__isnull=False)|(~Q(kind="reversal")&Q(reversal_of__isnull=True)),name="valid_reversal")
        ]

class LedgerEntry(Immutable):
    transaction=models.ForeignKey(LedgerTransaction, on_delete=models.CASCADE, related_name="entries")
    account=models.ForeignKey(LedgerAccount, on_delete=models.CASCADE,related_name="entries")
    amount=models.DecimalField(max_digits=18,decimal_places=2)

    class Meta:
        constraints=[
          models.UniqueConstraint(fields=["transaction","account"],name="one_entry_per_account"),
          models.CheckConstraint(condition=~Q(amount=0),name="nonzero_entry")
        ]
