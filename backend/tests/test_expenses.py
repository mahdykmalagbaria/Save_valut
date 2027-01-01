import io

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from PIL import Image

from ledger.models import LedgerTransaction
from ledger.services import post

pytestmark=pytest.mark.django_db

def test_import_export(client,wallet,person):
    post(person,"1","deposit",wallet,"125")
    def submit(confirm,amount="10"):
        row=f"{timezone.localdate()},{amount},Food,=SUM(A1)\n"
        upload=SimpleUploadedFile("rows.csv",("date,amount,category,notes\n"+row*2).encode())
        return client.post("/api/expenses/import/",{"wallet":wallet.pk,"file":upload,"confirm":confirm},format="multipart")
    assert submit(True,"invalid").status_code==400
    assert submit(False).data["imported"]==0
    assert submit(True).data["imported"]==1
    assert submit(True).data["duplicates"]==2
    assert LedgerTransaction.objects.count()==2
    assert b"10.00,Food,'=SUM(A1)" in client.get("/api/expenses/export/").content

def test_receipt(client,wallet,person,stranger):
    post(person,"1","deposit",wallet,"50")
    expense=post(person,"2","expense",wallet,"5")
    url=f"/api/transactions/{expense.pk}/receipt/"
    def submit(data):
        return client.post(url,{"file":SimpleUploadedFile("image.png",data)},format="multipart")
    assert submit(b"not an image").status_code==400
    data=io.BytesIO()
    Image.new("RGB",(4,4)).save(data,"PNG")
    assert submit(data.getvalue()).status_code==201
    assert client.get(url).content.startswith(b"\xff\xd8")
    client.force_authenticate(user=stranger)
    assert client.get(url).status_code==404
