import pytest

pytestmark=pytest.mark.django_db

def test_api(client,wallet,wallet_factory,stranger):
    other=wallet_factory(stranger)
    url="/api/wallets/"
    assert client.get(url).data[0]["balance"]=="0.00"
    assert client.get(url+str(other.id)+"/").status_code==404
    assert client.patch(url+str(other.id)+"/",{"name":"abc"},format="json").status_code==404
    data={"name":"Savings","currency":"USD","kind":"savings"}
    assert client.post(url,data,format="json").status_code==201
    assert client.post(url,data,format="json").status_code==400
    url="/api/transactions/"
    data={"wallet":wallet.id,"kind":"deposit","amount":"42.01"}
    def send(**fields):
        return client.post(url,{**data,**fields},format="json",HTTP_IDEMPOTENCY_KEY="test")
    assert send(wallet=other.pk).status_code==400
    assert send(amount=42.01).status_code==400
    assert client.post(url,data,format="json").status_code==400
    first=send()
    assert first.status_code==201
    assert send().data==first.data
    assert client.get(url).data["count"]==1
    assert client.post(url+str(first.data["id"])+"/reverse/",HTTP_IDEMPOTENCY_KEY="r").status_code==201
    assert client.get(url).data["results"][1]["reversed"]
