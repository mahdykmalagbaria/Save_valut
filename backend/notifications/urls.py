from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "kind", "message", "read", "created_at"]


class MarkReadSerializer(serializers.Serializer):
    id = serializers.IntegerField(required=False, min_value=1)


class Inbox(APIView):
    @extend_schema(responses=NotificationSerializer(many=True))
    def get(self, request):
        return Response(
            NotificationSerializer(request.user.notifications.all()[:100], many=True).data
        )

    @extend_schema(request=MarkReadSerializer, responses={204: None})
    def post(self, request):
        data = MarkReadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        unread = request.user.notifications.filter(read=False)
        if "id" in data.validated_data:
            unread = unread.filter(pk=data.validated_data["id"])
        unread.update(read=True)
        return Response(status=204)


urlpatterns = [path("notifications/", Inbox.as_view())]
