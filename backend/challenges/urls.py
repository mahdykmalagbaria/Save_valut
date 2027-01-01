from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.routers import SimpleRouter

from .models import SavingsChallenge


def period(challenge):
    return (timezone.localdate()-challenge.start).days//(7 if challenge.kind=="52_week" else 1)

class ChallengeSerializer(serializers.ModelSerializer):
    steps=serializers.IntegerField(min_value=1,max_value=365,required=False)

    class Meta:
        model=SavingsChallenge
        fields=["id","kind","name","task","steps","paused","start","completed_at"]
        read_only_fields=["start","completed_at"]

    def validate(self,data):
        if self.instance and set(data)-{"paused"}:
            raise serializers.ValidationError("Only the pause setting can change.")
        if data.get("kind") in ("30_day","52_week"):
            data["steps"]=30 if data["kind"]=="30_day" else 52
        return data

    def to_representation(self,instance):
        data=super().to_representation(instance)
        rows=list(instance.checkins.all())
        periods={p.period for p in rows}
        current=period(instance)
        last=current if current in periods else current-1
        streak=0
        while last-streak in periods:
            streak+=1
        badges=[]
        if rows:
            badges.append("started")
        if len(rows)*2>=instance.steps:
            badges.append("halfway")
        if instance.completed_at:
            badges.append("finished")
        data.update(history=[p.date for p in rows],streak=streak,badges=badges,done=current in periods,count=len(rows))
        return data

class Challenges(mixins.CreateModelMixin,mixins.ListModelMixin,mixins.UpdateModelMixin,viewsets.GenericViewSet):
    serializer_class=ChallengeSerializer
    http_method_names=["get","post","patch","options","head"]
    def get_queryset(self):
        return SavingsChallenge.objects.filter(user_id=self.request.user.pk).prefetch_related("checkins")

    def perform_create(self,serializer):
        serializer.save(user=self.request.user)

    @extend_schema(request=None)
    @action(detail=True,methods=["post"])
    @transaction.atomic
    def checkin(self,request,pk=None):
        row=get_object_or_404(SavingsChallenge.objects.select_for_update(),pk=pk,user=request.user)
        if row.paused:
            raise serializers.ValidationError("Resume this challenge to check in.")
        if not row.completed_at:
            row.checkins.get_or_create(period=period(row))
            if row.checkins.count()>=row.steps:
                row.completed_at=timezone.localdate()
                row.save(update_fields=["completed_at"])
        return Response(self.get_serializer(row).data)

router=SimpleRouter()
router.register("challenges",Challenges,basename="challenge")
urlpatterns=router.urls
