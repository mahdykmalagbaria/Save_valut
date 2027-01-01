from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from redis import Redis, RedisError
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import GenericAPIView
from rest_framework.permissions import IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import LoginSession, User
from ledger.models import LedgerTransaction
from notifications.models import Notification
from recurring.models import RecurringExecution, RecurringRule
from reports.models import Report
from savings.models import SavingsGoal

from .models import AuditLog, SystemSettings, WorkerRun
from .serializers import AccountPage, AccountSearch, SystemOptions, UserStatus
from .services import audit


def broker_health():
    if not settings.CACHES["default"]["BACKEND"].endswith("RedisCache"):
        return "unconfigured"
    try:
        with Redis.from_url(
            settings.CELERY_BROKER_URL,
            socket_connect_timeout=1,
            socket_timeout=1,
            retry_on_timeout=False,
        ) as client:
            return "ok" if client.ping() else "unavailable"
    except (RedisError, ValueError):
        return "unavailable"


class Overview(APIView):
    permission_classes = [IsAdminUser]

    @extend_schema(responses=dict)
    def get(self, request):
        now = timezone.now()
        day = now - timedelta(days=1)
        counts = User.objects.aggregate(
            total=Count("pk"),
            active=Count("pk", filter=Q(is_active=True)),
            weekly=Count("pk", filter=Q(is_active=True, last_login__gte=now - timedelta(days=7))),
        )
        jobs = RecurringExecution.objects.filter(executed_at__gte=day).aggregate(
            total=Count("pk"),
            failed=Count("pk", filter=Q(status="failed")),
            skipped=Count("pk", filter=Q(status="skipped")),
        )
        jobs["active_rules"] = RecurringRule.objects.filter(
            active=True, user__is_active=True
        ).count()
        jobs["worker_runs"] = list(
            WorkerRun.objects.order_by("-finished_at").values("finished_at", "task_name", "status")[
                :10
            ]
        )
        jobs["failed_tasks"] = WorkerRun.objects.filter(
            finished_at__gte=day, status="FAILURE"
        ).count()
        events = AuditLog.objects.filter(action__regex=r"^(auth|admin|profile)\.").values(
            "id",
            "user_id",
            "action",
            "created_at",
        )[:40]
        return Response(
            {
                "users": counts,
                "sessions": LoginSession.objects.filter(
                    expires_at__gt=now,
                    revoked_at__isnull=True,
                    user__is_active=True,
                ).count(),
                "goals": SavingsGoal.objects.count(),
                "transactions": LedgerTransaction.objects.count(),
                "reports": Report.objects.count(),
                "jobs": jobs,
                "notifications": Notification.objects.filter(created_at__gte=day).aggregate(
                    total=Count("pk"),
                    read=Count("pk", filter=Q(read=True)),
                ),
                "settings": SystemOptions(SystemSettings.current()).data,
                "audit": list(events),
                "health": {"database": "ok", "broker": broker_health(), "checked_at": now},
            }
        )


class Users(GenericAPIView):
    permission_classes = [IsAdminUser]
    serializer_class = UserStatus

    @extend_schema(parameters=[AccountPage], responses=dict)
    def get(self, request):
        options = AccountPage(data=request.query_params)
        options.is_valid(raise_exception=True)
        offset = (options.validated_data["page"] - 1) * 20
        users = User.objects.order_by("-id")
        return Response(
            {
                "count": users.count(),
                "results": self.get_serializer(users[offset : offset + 20], many=True).data,
            }
        )

    @extend_schema(request=AccountSearch, responses=UserStatus(many=True))
    def post(self, request):
        # Never put a private address in a URL or expose partial-match results.
        options = AccountSearch(data=request.data)
        options.is_valid(raise_exception=True)
        users = User.objects.filter(email=options.validated_data["email"].lower())
        return Response(self.get_serializer(users, many=True).data)


class SuperuserOnly(IsAdminUser):
    def has_permission(self, request, view):
        return super().has_permission(request, view) and request.user.is_superuser


class UpdateUser(GenericAPIView):
    permission_classes = [SuperuserOnly]
    serializer_class = UserStatus

    @transaction.atomic
    def patch(self, request, pk):
        user = get_object_or_404(User.objects.select_for_update(), pk=pk)
        if user == request.user or user.is_superuser or user.is_demo:
            raise PermissionDenied("This account is protected.")
        serializer = self.get_serializer(user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        previous = {"is_staff": user.is_staff, "is_active": user.is_active}
        if any(previous[field] != value for field, value in serializer.validated_data.items()):
            serializer.save()
            user.login_sessions.filter(revoked_at__isnull=True).update(revoked_at=timezone.now())
            audit(
                request.user,
                "admin.update_user",
                account=user.pk,
                previous=previous,
                changes=serializer.validated_data,
            )
        return Response(serializer.data)


class UpdateSettings(GenericAPIView):
    permission_classes = [SuperuserOnly]
    serializer_class = SystemOptions

    @transaction.atomic
    def patch(self, request):
        config = SystemSettings.objects.select_for_update().get_or_create(pk=1)[0]
        serializer = self.get_serializer(config, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        changes = {
            field: value
            for field, value in serializer.validated_data.items()
            if value != getattr(config, field)
        }
        if changes:
            previous = {field: getattr(config, field) for field in changes}
            serializer.save()
            audit(request.user, "admin.settings", previous=previous, changes=changes)
        return Response(serializer.data)
