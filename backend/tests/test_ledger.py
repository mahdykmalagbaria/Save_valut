from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Barrier

import pytest
from django.db import DatabaseError, connection, connections, transaction
from django.db.models import Sum
from rest_framework.exceptions import ValidationError

from ledger.models import ExchangeRate, LedgerTransaction
from ledger.services import post, reverse

pytestmark=pytest.mark.django_db(transaction=True)

def balance(wallet):
    wallet.account.refresh_from_db()
    return wallet.account.balance

def test_post_transfer_reverse(person,wallet_factory,wallet):
    assert connection.vendor=="postgresql"
    other=wallet_factory(person,"Cash")
    deposit=post(person,"1","deposit",wallet,"200.01")
    assert post(person,"1","deposit",wallet,"200.01")==deposit
    with pytest.raises(ValidationError):
        post(person,"1","deposit",wallet,"200.02")
    tx=post(person,"2","transfer",wallet,"100",destination=other)
    assert balance(wallet)==Decimal("100.01")
    assert balance(other)==100
    assert tx.entries.aggregate(total=Sum("amount"))["total"]==0
    correction=reverse(person,"3",tx)
    assert reverse(person,"3",tx)==correction
    assert balance(other)==0 and balance(wallet)==Decimal("200.01")
    with pytest.raises(ValidationError):
        reverse(person,"4",tx)
    with pytest.raises(ValidationError):
        post(person,"5","withdrawal",wallet,"201")
    assert LedgerTransaction.objects.count()==3
    with pytest.raises(ValueError):
        tx.save()
    with pytest.raises(DatabaseError),transaction.atomic():
        LedgerTransaction.objects.filter(pk=tx.pk).update(amount=0)
    with pytest.raises(DatabaseError),transaction.atomic():
        tx.entries.all().delete()

def test_isolation_and_opt_in(person,stranger,wallet,wallet_factory):
    other=wallet_factory(stranger,allow_negative=True)
    with pytest.raises(ValidationError):
        post(person,"x","deposit",other,"5")
    with pytest.raises(ValidationError):
        post(person,"x","transfer",wallet,"5",destination=other)
    post(stranger,"x","withdrawal",other,"5")
    assert balance(other)==-5

def test_fx(person,wallet,wallet_factory):
    other=wallet_factory(person,"Travel","USD")
    post(person,"1","deposit",wallet,"100")
    with pytest.raises(ValidationError):
        post(person,"x","transfer",wallet,"10",destination=other)
    rate=ExchangeRate.objects.create(user=person,source="ILS",target="USD",rate="0.2515")
    tx=post(person,"x","transfer",wallet,"10",destination=other)
    assert balance(other)==Decimal("2.52") and balance(wallet)==90
    assert tx.rate_date==rate.date
    assert tx.entries.count()==4
    assert all(row["total"]==0 for row in tx.entries.values("account__currency").annotate(total=Sum("amount")))
    reverse(person,"z",tx)
    assert balance(other)==0 and balance(wallet)==100

@pytest.mark.parametrize("same_key",[False,True])
def test_concurrent_debits(person,wallet,same_key):
    post(person,"a","deposit",wallet,"100")
    barrier=Barrier(2)
    def debit(key):
        try:
            barrier.wait(timeout=5)
            return post(person,key,"withdrawal",wallet,"80").pk
        except ValidationError:
            return None
        finally:
            connections.close_all()
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(debit,["b","b" if same_key else "c"]))
    assert results.count(None)==(0 if same_key else 1)
    assert LedgerTransaction.objects.count()==2
    assert balance(wallet)==20
