from datetime import timedelta

import pytest
from django.utils import timezone

from ledger.services import post

pytestmark=pytest.mark.django_db

def test_goal_lifecycle(person,client,wallet):
    post(person,"initial","deposit",wallet,"100")
    created=client.post("/api/goals/",{"name":"Bike","target_amount":"50.01","currency":"ILS"},format="json")
    assert created.status_code==201,created.data
    goal=created.data["id"]
    path=f"/api/goals/{goal}/"
    def change(kind,key):
        return client.post("/api/transactions/",{"wallet":wallet.pk,"goal":goal,"kind":kind,"amount":"50.01"},format="json",HTTP_IDEMPOTENCY_KEY=key)
    assert change("contribution","fund").status_code==201
    assert client.get(path).data["status"]=="completed"
    metrics=client.get("/api/dashboard/").data
    assert (metrics["total_balance"],metrics["available_balance"],metrics["total_savings"])==("100.00","49.99","50.01")
    assert change("release","release").status_code==201
    assert client.get(path).data["status"]=="active"
    assert len(client.get(path+"history/").data)==2
    assert client.patch(path,{"status":"paused"},format="json").status_code==200
    assert change("contribution","fund2").status_code==400

def test_calculator(client):
    def calc(**kwargs):
        return client.post("/api/calculator/",{"target_amount":"60000","current_amount":"12000","monthly_contribution":"3000","weekly_contribution":"0",**kwargs}, format="json")
    assert calc().data["months"]==16
    assert calc(current_amount="60000").data["months"]==0
    assert calc(monthly_contribution="0").data["estimated_date"] is None
    assert calc(target_date="2020-02-31").status_code==400
    assert calc(target_date=str(timezone.localdate()+timedelta(days=35)),weekly_contribution="10").data["required_monthly"]=="47950.00"
