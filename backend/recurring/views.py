from django.db import transaction
from django.db.models import Prefetch
from drf_spectacular.utils import extend_schema
from rest_framework.decorators import action
from rest_framework.mixins import (
    CreateModelMixin,
    ListModelMixin,
    RetrieveModelMixin,
    UpdateModelMixin,
)
from rest_framework.pagination import PageNumberPagination
from rest_framework.viewsets import GenericViewSet

from ledger.services import lock_user

from .models import RecurringExecution, RecurringRule
from .serializers import ExecutionSerializer, RuleSerializer


class RuleViewSet(
    CreateModelMixin, RetrieveModelMixin, ListModelMixin, UpdateModelMixin, GenericViewSet
):
    """Recurring internal records. Pause a rule to preserve its execution history."""

    serializer_class = RuleSerializer
    queryset = RecurringRule.objects.none()
    http_method_names = ["get", "patch", "post", "head", "options"]

    def get_queryset(self):
        queryset = RecurringRule.objects.filter(user=self.request.user).select_related("wallet", "goal")
        if self.action == "partial_update":
            queryset = queryset.select_for_update(of=("self",))
        if self.action == "history":
            return queryset
        return queryset.order_by("-id").prefetch_related(
            Prefetch("executions", queryset=RecurringExecution.objects.order_by("-id")[:5], to_attr="latest")
        )

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        lock_user(request.user)
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @transaction.atomic
    def partial_update(self, request, *args, **kwargs):
        lock_user(request.user)
        return super().partial_update(request, *args, **kwargs)

    @extend_schema(responses=ExecutionSerializer(many=True))
    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        executions = self.get_object().executions.order_by("-id")
        pagination = PageNumberPagination()
        pagination.page_size = 25
        page = pagination.paginate_queryset(executions, request)
        return pagination.get_paginated_response(ExecutionSerializer(page, many=True).data)
