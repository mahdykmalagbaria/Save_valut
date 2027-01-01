from decimal import Decimal

from django.db.models import Q, Sum
from rest_framework.exceptions import ValidationError

from notifications.services import notify

from .models import GoalContribution, SavingsGoal, SharedGoalMember


def visible_goals(user):
    return SavingsGoal.objects.filter(
        Q(user=user) | Q(sharing__members__user=user, sharing__members__accepted=True)
    ).distinct()


def check_deletion(user):
    if SharedGoalMember.objects.filter(shared__goal__user=user,account__balance__gt=0).exists():
        raise ValidationError("Other members still have savings. Ask them to release their funds first.")

def total_saved(goal):
    shared = SharedGoalMember.objects.filter(shared__goal=goal).aggregate(amount=Sum("account__balance"))["amount"]
    return goal.account.balance + (shared or Decimal("0.00"))

def contribution_account(goal, user, saving):
    if saving and goal.status!="active":
        raise ValidationError("Only active goals can receive contributions.")
    if goal.user_id==user.id:
        return goal.account_id
    member=SharedGoalMember.objects.filter(shared__goal=goal,user=user,accepted=True,role="contributor").first()
    if not member:
        raise ValidationError("Goal unavailable.")
    return member.account_id

def record_contribution(goal, tx, amount):
    GoalContribution.objects.create(user=tx.user,transaction=tx,goal=goal,amount=amount)
    saved=total_saved(goal)
    status=goal.status
    if saved>=goal.target_amount:
        status="completed"
        if goal.status!="completed":
            notify(goal.user,"goal_completed","היעד הושג" if goal.user.profile.language=="he" else "You reached a savings goal.")
    elif status=="completed":
        status="active"
    elif saved-amount < goal.target_amount*Decimal("0.9") <= saved:
        notify(goal.user,"goal_near","הגעתם ל־90% מהיעד" if goal.user.profile.language=="he" else "You reached 90% of a savings goal.")
    if goal.status!=status:
        goal.status=status
        goal.save(update_fields=["status"])
