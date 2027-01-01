from django.conf import settings
from django.db import models


class IncomeCategory(models.Model):
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE)
    name=models.CharField(max_length=100)
    class Meta:
        ordering=["name"]
        constraints=[models.UniqueConstraint(fields=["user","name"],name="unique_income_category")]
