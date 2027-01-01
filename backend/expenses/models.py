from django.conf import settings
from django.db import models


class ExpenseCategory(models.Model):
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE)
    name=models.CharField(max_length=100)
    class Meta:
        ordering=["name"]
        constraints=[models.UniqueConstraint(fields=["user","name"],name="unique_expenses_category")]

class Attachment(models.Model):
    transaction=models.OneToOneField("ledger.LedgerTransaction",on_delete=models.CASCADE,related_name="receipt")
    content=models.BinaryField()
    created_at=models.DateTimeField(auto_now_add=True)
