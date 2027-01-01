from django.db import transaction
from rest_framework.viewsets import ModelViewSet

from ledger.services import lock_user

from .models import Budget
from .serializers import BudgetSerializer


class BudgetViewSet(ModelViewSet):
    """Current spending, remaining limit and a linear forecast for each calendar period."""

    serializer_class = BudgetSerializer
    queryset = Budget.objects.none()

    def get_queryset(self):
        budgets = Budget.objects.filter(user=self.request.user).order_by("-id")
        if self.action in ("update", "partial_update", "destroy"):
            budgets = budgets.select_for_update()
        return budgets

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        lock_user(request.user)
        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        lock_user(request.user)
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        lock_user(request.user)
        return super().destroy(request, *args, **kwargs)
