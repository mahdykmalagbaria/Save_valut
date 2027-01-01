from django.conf import settings
from django.db import models
from django.utils import timezone


class SavingsChallenge(models.Model):
    user=models.ForeignKey(settings.AUTH_USER_MODEL,on_delete=models.CASCADE)
    kind=models.CharField(max_length=12,choices=[(k,k) for k in ("30_day","52_week","no_spend","emergency","custom")])
    name=models.CharField(max_length=90)
    task=models.CharField(max_length=180)
    start=models.DateField(default=timezone.localdate)
    steps=models.PositiveSmallIntegerField(default=30)
    paused=models.BooleanField(default=False)
    completed_at=models.DateField(null=True)
    class Meta:
        ordering=["-pk"]
        constraints=[models.CheckConstraint(condition=models.Q(steps__gte=1,steps__lte=365),name="valid_challenge_steps")]

class ChallengeProgress(models.Model):
    challenge=models.ForeignKey(SavingsChallenge,on_delete=models.CASCADE,related_name="checkins")
    date=models.DateField(default=timezone.localdate)
    period=models.PositiveIntegerField()
    class Meta:
        ordering=["-period"]
        constraints=[models.UniqueConstraint(fields=["challenge","period"],name="one_task_per_period")]
