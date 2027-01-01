from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.decorators import api_view
from rest_framework.response import Response

from config.money import CURRENCIES

from .services import dashboard


class DashboardQuery(serializers.Serializer):
    currency = serializers.ChoiceField(choices=CURRENCIES, required=False)


@extend_schema(parameters=[DashboardQuery], responses={200: dict})
@api_view(["GET"])
def summary(request):
    """Balances and six calendar months of activity in one currency."""
    query = DashboardQuery(data=request.query_params)
    query.is_valid(raise_exception=True)
    currency = query.validated_data.get("currency", request.user.profile.currency)
    return Response(dashboard(request.user, currency))


urlpatterns = [path("dashboard/", summary)]
