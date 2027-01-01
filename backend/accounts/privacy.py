import base64

from django.apps import apps
from django.core.serializers.json import DjangoJSONEncoder
from django.db import transaction
from django.http import StreamingHttpResponse
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.views import APIView

from administration.services import audit
from savings.models import SavingsGoal
from savings.services import check_deletion

from .serializers import ProfileSerializer
from .services import clear_cookie
from .views import SecurityLimit, SensitiveAction

# Each export path must terminate at the requesting user. Do not follow invitations to other members.
SOURCES = {
    "wallets.Wallet": "user",
    "ledger.LedgerAccount": "user",
    "ledger.LedgerTransaction": "user",
    "ledger.LedgerEntry": "transaction__user",
    "ledger.ExchangeRate": "user",
    "savings.SavingsGoal": "user",
    "savings.GoalContribution": "user",
    "savings.SharedGoal": "goal__user",
    "savings.SharedGoalMember": "user",
    "income.IncomeCategory": "user",
    "expenses.ExpenseCategory": "user",
    "expenses.Attachment": "transaction__user",
    "budgets.Budget": "user",
    "budgets.BudgetAlert": "budget__user",
    "recurring.RecurringRule": "user",
    "recurring.RecurringExecution": "rule__user",
    "challenges.SavingsChallenge": "user",
    "challenges.ChallengeProgress": "challenge__user",
    "reports.Report": "user",
    "notifications.Notification": "user",
}


def stream_records(user):
    encoder = DjangoJSONEncoder()
    yield '{"profile":' + encoder.encode(ProfileSerializer(user.profile).data)
    for label, path in SOURCES.items():
        source = apps.get_model(label)
        yield f',"{label}":['
        rows = source.objects.filter(**{path: user}).values().iterator(chunk_size=16)
        for index, row in enumerate(rows):
            if label == "ledger.LedgerTransaction":
                row.pop("key", None)
                row.pop("fingerprint", None)
            if label == "expenses.Attachment":
                row["content_base64"] = base64.b64encode(row.pop("content")).decode()
            if index:
                yield ","
            yield encoder.encode(row)
        yield "]"
    yield "}"


class ExportAccount(APIView):
    throttle_classes = [SecurityLimit]

    @extend_schema(responses={(200, "application/json"): OpenApiTypes.OBJECT})
    def get(self, request):
        audit(request.user, "profile.export")
        response = StreamingHttpResponse(
            stream_records(request.user), content_type="application/json"
        )
        response["Content-Disposition"] = 'attachment; filename="savevault.json"'
        response["Cache-Control"] = "no-store"
        return response


class DeleteAccount(SensitiveAction):
    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request):
        profile = self.checked_identity()
        if profile.user.is_staff:
            raise PermissionDenied("Step down from administration before deleting your account.")
        # Posting locks each shared goal. Take the same locks before checking member balances.
        list(
            SavingsGoal.objects.select_for_update()
            .filter(user=profile.user)
            .order_by("pk")
            .values_list("pk", flat=True)
        )
        if profile.user.memberships.filter(account__balance__gt=0).exists():
            raise ValidationError(
                "Release your shared goal contributions before deleting your account."
            )
        check_deletion(profile.user)
        audit(profile.user, "profile.delete")
        profile.user.delete()
        return clear_cookie(request)
