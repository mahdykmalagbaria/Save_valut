import hashlib
import json
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from administration.services import audit
from expenses.models import ExpenseCategory
from income.models import IncomeCategory
from savings.models import SavingsGoal
from savings.services import contribution_account, record_contribution
from wallets.models import Wallet

from .models import ExchangeRate, LedgerAccount, LedgerEntry, LedgerTransaction

CENT=Decimal("0.01")

def lock_user(user):
    get_user_model().objects.select_for_update().get(pk=user.pk)

def replay(user,key,payload):
    if not key or len(key)>180:
        raise ValidationError("Supply an idempotency key.")
    digest=hashlib.sha256(json.dumps(payload,default=str,sort_keys=True).encode()).hexdigest()
    existing=LedgerTransaction.objects.filter(user=user,key=key).first()
    if existing and existing.fingerprint!=digest:
        raise ValidationError("This key was already used with different details.")
    return existing,digest

def _offset(user,currency,kind):
    return LedgerAccount.objects.get_or_create(user=user,currency=currency,kind=kind)[0].pk

def _apply(tx,deltas):
    accounts=list(LedgerAccount.objects.select_for_update().filter(user=tx.user,pk__in=deltas).order_by("pk"))
    if len(accounts)!=len(deltas) or len(accounts)<2:
        raise ValidationError("Invalid posting accounts.")
    totals=defaultdict(Decimal)
    entries=[]
    for account in accounts:
        delta=deltas[account.id]
        totals[account.currency]+=delta
        account.balance+=delta
        if abs(account.balance)>=10**18:
            raise ValidationError("Account limit exceeded.")
        if account.balance<0 and (account.kind=="goal" or (account.kind=="wallet" and not account.wallet.allow_negative)):
            raise ValidationError("Insufficient balance.")
        entries.append(LedgerEntry(transaction=tx,account=account,amount=delta))
    if any(totals.values()):
        raise ValidationError("Unbalanced transaction.")
    LedgerEntry.objects.bulk_create(entries)
    LedgerAccount.objects.bulk_update(accounts,["balance"])
    audit(tx.user,"ledger."+tx.kind,transaction_id=tx.id)

def _wallet(user, wallet_id):
    result = Wallet.objects.select_for_update().filter(user=user, pk=wallet_id, status="active").first()
    if not result:
        raise ValidationError("Wallet unavailable.")
    return result

@transaction.atomic
def post(user,key,kind,wallet,amount,destination=None,goal=None,category="",date=None,notes="",tags=None,recurring=False):
    if isinstance(amount,float):
        raise ValidationError("Use a decimal amount.")
    amount=Decimal(amount)
    if not amount.is_finite() or not 0<amount<10**16 or amount!=amount.quantize(CENT):
        raise ValidationError("Invalid amount.")
    amount=amount.quantize(CENT)
    lock_user(user)
    previous,digest=replay(user,key,[kind,wallet.pk,amount,getattr(destination,"pk",None),getattr(goal,"pk",None),category,date,notes,tags or [],recurring])
    if previous:
        return previous
    date=date or timezone.localdate()
    if date>timezone.localdate():
        raise ValidationError("Use a recurring rule for future records.")
    if (kind=="transfer") != bool(destination) or (kind in ("contribution","release")) != bool(goal):
        raise ValidationError("Check the destination or savings goal.")
    wallet = _wallet(user, wallet.pk)
    currency=wallet.currency
    fx={}
    if kind=="transfer":
        destination = _wallet(user, destination.pk)
        if wallet==destination:
            raise ValidationError("Choose a different destination.")
        deltas={wallet.account_id:-amount,destination.account_id:amount}
        if destination.currency!=currency:
            rate=ExchangeRate.objects.filter(user=user,source=currency,target=destination.currency,date__lte=date).first()
            if not rate:
                raise ValidationError("Add an exchange rate for this pair and date first.")
            converted=(amount*rate.rate).quantize(CENT,rounding=ROUND_HALF_UP)
            if not 0<converted<10**16:
                raise ValidationError("Converted amount out of range.")
            deltas[destination.account_id]=converted
            deltas[_offset(user,currency,"fx")]=amount
            deltas[_offset(user,destination.currency,"fx")]=-converted
            fx={"rate":rate.rate,"rate_date":rate.date,"converted_amount":converted}
    elif goal:
        goal=SavingsGoal.objects.select_for_update().get(pk=goal.pk)
        account=contribution_account(goal,user,kind=="contribution")
        if goal.currency!=currency or date<goal.start_date:
            raise ValidationError("Check the goal currency and start date.")
        change=amount if kind=="contribution" else -amount
        deltas={wallet.account_id:-change,account:change}
    elif kind in ("income","deposit","withdrawal","expense"):
        change=amount if kind in ("income","deposit") else -amount
        deltas={wallet.account_id:change,_offset(user,currency,"external"):-change}
        if kind in ("income","expense"):
            model=IncomeCategory if kind=="income" else ExpenseCategory
            category=category or "Other"
            model.objects.get_or_create(user=user,name=category)
    else:
        raise ValidationError("Unknown transaction type.")
    tx=LedgerTransaction.objects.create(user=user,key=key,fingerprint=digest,kind=kind,wallet=wallet,
        destination=destination,goal=goal,amount=amount,currency=currency,date=date,notes=notes,category=category,tags=tags or [],recurring=recurring,**fx)
    _apply(tx,deltas)
    if goal:
        record_contribution(goal,tx,change)
    if kind in ("income","expense"):
        from budgets import services as budgets
        from recurring import services as recurring_services
        budgets.on_posted(tx)
        recurring_services.on_posted(tx)
    return tx

@transaction.atomic
def reverse(user,key,original):
    lock_user(user)
    previous,digest=replay(user,key,["reverse",original.pk])
    if previous:
        return previous
    original=LedgerTransaction.objects.select_for_update().filter(pk=original.pk,user=user).first()
    if not original or original.reversal_of_id or hasattr(original,"reversed_by"):
        raise ValidationError("This record cannot be reversed.")
    wallet = _wallet(user, original.wallet_id)
    destination = _wallet(user, original.destination_id) if original.destination_id else None
    goal=None
    deltas={entry.account_id:-entry.amount for entry in original.entries.all()}
    if original.goal_id:
        goal=SavingsGoal.objects.select_for_update().filter(pk=original.goal_id).first()
        if not goal or contribution_account(goal,user,False) not in deltas:
            raise ValidationError("Goal unavailable.")
    tx=LedgerTransaction.objects.create(user=user,key=key,fingerprint=digest,kind="reversal",reversal_of=original,
        wallet=wallet,destination=destination,goal=goal,amount=original.amount,currency=original.currency,
        rate=original.rate,rate_date=original.rate_date,converted_amount=original.converted_amount,category=original.category)
    _apply(tx,deltas)
    if goal:
        record_contribution(goal,tx,-original.goalcontribution.amount)
    return tx
