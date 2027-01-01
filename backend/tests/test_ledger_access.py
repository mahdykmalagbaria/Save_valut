import pytest

from ledger.models import LedgerTransaction
from ledger.services import post, reverse

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize("archive_source", [True, False])
def test_reversal_checks_both_wallets(client, person, wallet, wallet_factory, archive_source):
    destination = wallet_factory(person, "Cash", allow_negative=True)
    post(person, "deposit", "deposit", wallet, "50.00")
    transfer = post(person, "transfer", "transfer", wallet, "50.00", destination=destination)
    if not archive_source:
        post(person, "withdraw", "withdrawal", destination, "50.00")
    archived = wallet if archive_source else destination
    url = f"/api/wallets/{archived.pk}/"
    assert client.patch(url, {"status": "archived"}, format="json").status_code == 200

    correction = client.post(
        f"/api/transactions/{transfer.pk}/reverse/", HTTP_IDEMPOTENCY_KEY="undo"
    )
    assert correction.status_code == 400
    assert not LedgerTransaction.objects.filter(reversal_of=transfer).exists()
    archived.account.refresh_from_db()
    assert archived.account.balance == 0


def test_reversal_replay_still_succeeds_after_archival(client, person, wallet):
    deposit = post(person, "initial", "deposit", wallet, "5.00")
    correction = reverse(person, "undo", deposit)
    response = client.patch(f"/api/wallets/{wallet.pk}/", {"status": "archived"}, format="json")
    assert response.status_code == 200
    assert reverse(person, "undo", deposit) == correction
    assert LedgerTransaction.objects.count() == 2


def test_former_member_keeps_postings_without_live_goal_name(
    client, person, stranger, wallet_factory, django_assert_num_queries
):
    wallet = wallet_factory(stranger)
    post(stranger, "initial", "deposit", wallet, "25.00")
    created = client.post(
        "/api/goals/",
        {"name": "Trip", "currency": "ILS", "target_amount": "100.00", "shared": True},
        format="json",
    )
    goal_id = created.data["id"]
    goal_url = f"/api/goals/{goal_id}/"
    invitation = {"email": stranger.email, "role": "contributor"}
    member = client.post(goal_url + "members/", invitation, format="json")
    membership = f"/api/memberships/{member.data['id']}/"
    client.force_authenticate(user=stranger)
    assert client.post(membership, {"action": "accept"}).status_code == 204

    contribution = client.post(
        "/api/transactions/",
        {"kind": "contribution", "wallet": wallet.pk, "amount": "25.00", "goal": goal_id},
        format="json",
        HTTP_IDEMPOTENCY_KEY="fund",
    )
    assert contribution.data["goal_name"] == "Trip"
    detail = f"/api/transactions/{contribution.data['id']}/"
    undo = client.post(detail + "reverse/", HTTP_IDEMPOTENCY_KEY="undo")
    assert undo.data["goal_name"] == "Trip"
    with django_assert_num_queries(2):
        rows = client.get("/api/transactions/").data["results"]
    assert [row["goal_name"] for row in rows] == ["Trip", "Trip", None]
    assert client.post(membership, {"action": "leave"}).status_code == 204

    client.force_authenticate(user=person)
    assert client.patch(goal_url, {"name": "Private"}, format="json").status_code == 200
    client.force_authenticate(user=stranger)
    history = client.get("/api/transactions/")
    assert history.data["count"] == 3
    assert b"Private" not in history.content
    assert client.get(detail).data["goal_name"] is None
    replay = client.post(detail + "reverse/", HTTP_IDEMPOTENCY_KEY="undo")
    assert replay.status_code == 201
    assert replay.data["goal_name"] is None

    client.force_authenticate(user=person)
    assert client.post(goal_url + "members/", invitation, format="json").status_code == 201
    client.force_authenticate(user=stranger)
    assert client.get(detail).data["goal_name"] is None


@pytest.mark.django_db(transaction=True)
def test_reciprocal_invitations_lock_users_before_creating_member_accounts(person, stranger):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from django.db import connections
    from rest_framework.test import APIClient

    from savings.models import SharedGoalMember

    def make_goal(owner):
        client = APIClient()
        client.force_authenticate(owner)
        response = client.post(
            "/api/goals/",
            {"name": "Together", "target_amount": "50", "currency": "ILS", "shared": True},
            format="json",
        )
        assert response.status_code == 201
        return response.data["id"]

    people = [person, stranger]
    goals = [make_goal(owner) for owner in people]
    barrier = Barrier(2)

    def invite(index):
        try:
            client = APIClient()
            client.force_authenticate(people[index])
            barrier.wait(timeout=5)
            return client.post(
                f"/api/goals/{goals[index]}/members/",
                {"email": people[1 - index].email, "role": "contributor"},
                format="json",
            ).status_code
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(invite, range(2))) == [201, 201]
    assert SharedGoalMember.objects.count() == 2
    for member in SharedGoalMember.objects.select_related("account"):
        assert member.user_id == member.account.user_id
        assert member.account.balance == 0
        assert not member.accepted
