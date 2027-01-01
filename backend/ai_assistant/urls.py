from decimal import Decimal

from django.core import signing
from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from config.money import CURRENCIES

from .services import available, explain, snapshot

SALT = "savevault.assistant.preview"


class PreviewRequest(serializers.Serializer):
    currency = serializers.ChoiceField(choices=CURRENCIES)


class ExplanationRequest(PreviewRequest):
    preview = serializers.CharField(max_length=1024)
    consent = serializers.BooleanField()


class AssistantLimit(UserRateThrottle):
    scope = "assistant"


class Preview(GenericAPIView):
    serializer_class = PreviewRequest

    @extend_schema(parameters=[PreviewRequest], responses=dict)
    def get(self, request):
        form = self.get_serializer(data=request.query_params)
        form.is_valid(raise_exception=True)
        data = snapshot(request.user, form.validated_data["currency"])
        difference = Decimal(data["income"]) - Decimal(data["expenses"])
        preview = None
        if available(request.user):
            preview = signing.dumps([request.user.pk, data], salt=SALT)
        return Response({"summary": data, "difference": f"{difference:.2f}", "preview": preview})


class Explanation(GenericAPIView):
    serializer_class = ExplanationRequest
    throttle_classes = [AssistantLimit]
    parser_classes = [JSONParser]

    @extend_schema(responses={200: dict, 409: dict, 503: dict})
    def post(self, request):
        form = self.get_serializer(data=request.data)
        form.is_valid(raise_exception=True)
        if request.data.get("consent") is not True or not available(request.user):
            raise PermissionDenied("AI explanation unavailable or consent missing.")
        try:
            owner, approved = signing.loads(form.validated_data["preview"], salt=SALT, max_age=300)
        except signing.BadSignature:
            raise ValidationError("Refresh the preview and confirm again.") from None
        if owner != request.user.pk:
            raise PermissionDenied()
        data = snapshot(request.user, form.validated_data["currency"])
        if data != approved:
            return Response({"detail": "Totals changed. Review the new preview."}, status=409)
        answer = explain(data)
        if not answer:
            return Response({"detail": "AI explanation unavailable."}, status=503)
        return Response({"answer": answer})


urlpatterns = [
    path("assistant/", Preview.as_view()),
    path("assistant/explain/", Explanation.as_view()),
]
