import pytest
from rest_framework.test import APIClient

from accounts.models import User
from ledger.models import LedgerAccount
from wallets.models import Wallet


@pytest.fixture
def person():
    return User.objects.create_user("me@example.org",email_verified=True)

@pytest.fixture
def stranger():
    return User.objects.create_user("other@example.org",email_verified=True)

@pytest.fixture
def client(person):
    client=APIClient()
    client.force_authenticate(user=person)
    return client

@pytest.fixture
def wallet_factory():
    def create(user,name="Main",currency="ILS",**kwargs):
        account=LedgerAccount.objects.create(user=user,currency=currency,kind="wallet")
        return Wallet.objects.create(user=user,account=account,currency=currency,name=name,**kwargs)
    return create

@pytest.fixture
def wallet(wallet_factory,person):
    return wallet_factory(person)
