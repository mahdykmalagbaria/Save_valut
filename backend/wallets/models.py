from django.conf import settings
from django.db import models

from config.money import CURRENCIES


class Wallet(models.Model):
    KINDS=("cash","main","bank","savings","emergency","custom")
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE,related_name="wallets")
    account=models.OneToOneField("ledger.LedgerAccount",on_delete=models.CASCADE)
    name=models.CharField(max_length=80)
    kind=models.CharField(max_length=12,choices=[(k,k) for k in KINDS],default="main")
    currency=models.CharField(max_length=3)
    color=models.CharField(max_length=7,default="#16976b")
    icon=models.CharField(max_length=40,default="Wallet")
    allow_negative=models.BooleanField(default=False)
    status=models.CharField(max_length=12,choices=[("active","active"),("archived","archived")],default="active")
    created_at=models.DateTimeField(auto_now_add=True)
    class Meta:
        ordering=["id"]
        constraints=[models.UniqueConstraint(fields=["user","name"],name="wallet_name"),
            models.CheckConstraint(condition=models.Q(currency__in=CURRENCIES),name="wallet_currency")]
