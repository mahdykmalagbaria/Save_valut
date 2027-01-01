import pytest

from accounts.models import User
from ledger.services import post

pytestmark=pytest.mark.django_db

def test_shared(person,client,stranger,wallet_factory):
    outsider=User.objects.create_user("outsider@example.org")
    wallet=wallet_factory(stranger)
    post(stranger,"initial","deposit",wallet,"200")
    goal=client.post("/api/goals/",{"name":"Together","currency":"ILS","target_amount":"200","shared":True},format="json")
    path=f"/api/goals/{goal.data['id']}/"
    invite=client.post(path+"members/",{"email":stranger.email,"role":"viewer"},format="json")
    assert invite.status_code==201,invite.data
    invitation=f"/api/memberships/{invite.data['id']}/"
    client.force_authenticate(user=outsider)
    assert client.post(invitation,{"action":"accept"},format="json").status_code==404
    client.force_authenticate(user=stranger)
    assert client.get(path).status_code==404
    assert client.get("/api/dashboard/").data["active_goals"] == 0
    assert client.post(invitation,{"action":"accept"},format="json").status_code==204
    assert client.get("/api/dashboard/").data["active_goals"] == 1
    assert client.get(path+"members/").status_code==404
    assert client.patch(path,{"target_amount":"10"},format="json").status_code==403
    def change(kind):
        return client.post("/api/transactions/",{"wallet":wallet.pk,"goal":goal.data["id"],"kind":kind,"amount":"50.01"},format="json",HTTP_IDEMPOTENCY_KEY=kind)
    assert change("contribution").status_code==400
    client.force_authenticate(user=person)
    assert client.post(invitation,{"action":"contributor"},format="json").status_code==204
    client.force_authenticate(user=stranger)
    assert change("contribution").status_code==201
    assert client.get("/api/dashboard/").data["total_balance"]=="200.00"
    assert client.post(invitation,{"action":"leave"},format="json").status_code==400
    client.force_authenticate(user=person)
    assert client.get("/api/dashboard/").data["total_balance"]=="0.00"
    assert client.get(path).data["current_amount"]=="50.01"
    assert "wallet" not in client.get(path+"history/").data[0]
    client.force_authenticate(user=stranger)
    assert change("release").status_code==201
    assert client.post(invitation,{"action":"leave"},format="json").status_code==204
    assert client.get(path).status_code==404

def test_challenge(client):
    result=client.post("/api/challenges/",{"kind":"custom","name":"Save","task":"Review","steps":1},format="json")
    assert result.status_code==201
    url=f"/api/challenges/{result.data['id']}/checkin/"
    assert client.post(url).data["completed_at"]
    assert client.post(url).data["count"]==1
