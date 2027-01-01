from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import GenericAPIView
from rest_framework.response import Response

from administration.services import audit
from ledger.models import LedgerAccount
from ledger.services import lock_user
from notifications.services import notify

from .models import SavingsGoal, SharedGoal, SharedGoalMember


class Invitation(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=["contributor", "viewer"])


class Members(GenericAPIView):
    serializer_class = Invitation

    @extend_schema(responses=dict)
    def get(self, request, pk):
        shared = get_object_or_404(SharedGoal, goal_id=pk, goal__user=request.user)
        return Response(
            [
                {
                    "id": m.pk,
                    "name": m.user.first_name or "Member",
                    "role": m.role,
                    "accepted": m.accepted,
                    "amount": f"{m.account.balance:.2f}",
                }
                for m in shared.members.select_related("user", "account").order_by("pk")
            ]
        )

    @extend_schema(responses={201: dict})
    @transaction.atomic
    def post(self, request, pk):
        fields = self.get_serializer(data=request.data)
        fields.is_valid(raise_exception=True)
        # Reciprocal invitations must lock both users in the same order before
        # locking the goal and creating a ledger account for the invitee.
        participants = list(
            get_user_model()
            .objects.select_for_update()
            .filter(Q(pk=request.user.pk) | Q(email__iexact=fields.validated_data["email"]))
            .filter(email_verified=True, is_active=True)
            .order_by("pk")
        )
        shared = get_object_or_404(
            SharedGoal.objects.select_for_update().select_related("goal"),
            goal_id=pk,
            goal__user=request.user,
        )
        member = next((user for user in participants if user.pk != request.user.pk), None)
        if len(participants) != 2 or not member or shared.members.filter(user=member).exists():
            raise ValidationError(
                "Both accounts must be verified and the member must be new to this goal."
            )
        account = LedgerAccount.objects.create(
            user=member, kind="goal", currency=shared.goal.currency
        )
        row = shared.members.create(
            user=member, account=account, role=fields.validated_data["role"]
        )
        notify(
            member,
            "invitation",
            "הזמנה ליעד משותף"
            if member.profile.language == "he"
            else "You have a shared goal invitation.",
        )
        audit(request.user, "sharing.invite", membership=row.pk)
        return Response({"id": row.pk}, status=201)


class MembershipChange(serializers.Serializer):
    action = serializers.ChoiceField(choices=["accept", "leave", "remove", "contributor", "viewer"])


class Membership(GenericAPIView):
    serializer_class = MembershipChange

    @extend_schema(responses={204: None})
    @transaction.atomic
    def post(self, request, pk):
        fields = self.get_serializer(data=request.data)
        fields.is_valid(raise_exception=True)
        operation = fields.validated_data["action"]
        condition = (
            {"user": request.user}
            if operation in ("accept", "leave")
            else {"shared__goal__user": request.user}
        )
        lock_user(request.user)
        goals = SavingsGoal.objects.select_for_update(of=("self",)).filter(sharing__members__pk=pk)
        if "user" in condition:
            goals = goals.filter(sharing__members__pk=pk, sharing__members__user=request.user)
        else:
            goals = goals.filter(user=request.user)
        get_object_or_404(goals)
        member = get_object_or_404(SharedGoalMember.objects.select_for_update(), pk=pk, **condition)
        if operation == "accept":
            member.accepted = True
            member.save(update_fields=["accepted"])
        elif member.account.balance:
            raise ValidationError("Release the member’s own savings before changing membership.")
        elif operation in ("leave", "remove"):
            member.delete()
        else:
            member.role = operation
            member.save(update_fields=["role"])
        audit(request.user, "sharing." + operation, membership=pk)
        return Response(status=204)


class Invitations(GenericAPIView):
    @extend_schema(responses=dict)
    def get(self, request):
        rows = SharedGoalMember.objects.filter(user=request.user).select_related(
            "shared__goal__user"
        )
        return Response(
            [
                {
                    "id": m.pk,
                    "goal": m.shared.goal_id,
                    "name": m.shared.goal.name,
                    "owner": m.shared.goal.user.first_name or "Member",
                    "role": m.role,
                    "accepted": m.accepted,
                }
                for m in rows
            ]
        )


urlpatterns = [
    path("goals/<int:pk>/members/", Members.as_view()),
    path("memberships/", Invitations.as_view()),
    path("memberships/<int:pk>/", Membership.as_view()),
]
