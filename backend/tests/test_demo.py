import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from accounts.models import User
from ledger.models import LedgerTransaction
from wallets.models import Wallet


@pytest.mark.django_db(transaction=True)
def test_demo_can_be_seeded_once_and_never_in_production(settings):
    settings.DEMO_ENABLED = True
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("seed_demo")
    settings.DEBUG = True
    call_command("seed_demo")
    count = LedgerTransaction.objects.count()
    assert count > 60
    assert Wallet.objects.filter(account__balance__gt=0).count() == 3
    call_command("seed_demo")
    assert User.objects.filter(is_demo=True).count() == 2
    assert LedgerTransaction.objects.count() == count
