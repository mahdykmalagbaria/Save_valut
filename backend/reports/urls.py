from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .export import download
from .models import Report
from .serializers import ReportSerializer
from .services import build_report


class ReportQuery(ReportSerializer):
    export = serializers.ChoiceField(choices=["csv", "pdf"], required=False)
    language = serializers.ChoiceField(choices=["en", "he"], required=False)

    class Meta(ReportSerializer.Meta):
        fields = ["kind", "currency", "start", "end", "export", "language"]


@extend_schema(
    parameters=[ReportQuery],
    responses={200: dict, (200, "application/pdf"): bytes, (200, "text/csv"): bytes},
)
@api_view(["GET"])
def preview(request):
    """Filter by inclusive dates in one currency. Append export=pdf or export=csv to download."""
    query = ReportQuery(data=request.query_params)
    query.is_valid(raise_exception=True)
    params = dict(query.validated_data)
    extension = params.pop("export", None)
    language = params.pop("language", None)
    data = build_report(request.user, **params)
    if not extension:
        return Response(data)
    if extension == "pdf" and not language:
        language = request.user.profile.language
    return download(data, extension, language)


class ReportHistory(generics.ListCreateAPIView):
    """Save report filters for reuse. Reopening a report uses the current corrected ledger."""

    serializer_class = ReportSerializer

    def get_queryset(self):
        return Report.objects.filter(user=self.request.user).order_by("-id")[:30]

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


urlpatterns = [path("reports/", preview), path("reports/history/", ReportHistory.as_view())]
