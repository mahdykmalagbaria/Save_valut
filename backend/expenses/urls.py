import csv
import hashlib
import io
import json
import warnings
from decimal import Decimal

from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.urls import path
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from PIL import Image, ImageOps
from rest_framework import serializers
from rest_framework.generics import GenericAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from config.money import MoneyField
from ledger.models import LedgerTransaction
from ledger.services import lock_user, post
from ledger.urls import filtered
from wallets.models import Wallet

from .models import Attachment, ExpenseCategory


class FileUpload(serializers.Serializer):
    file=serializers.FileField()
    def validate_file(self,upload):
        if upload.size>5*1024*1024:
            raise serializers.ValidationError("Maximum upload size is 5 MB.")
        return upload

class Receipt(GenericAPIView):
    serializer_class=FileUpload
    parser_classes=[MultiPartParser]
    def expense(self,pk):
        return get_object_or_404(LedgerTransaction,user=self.request.user,pk=pk,kind="expense")

    @extend_schema(responses={(200,"image/jpeg"):OpenApiTypes.BINARY})
    def get(self,request,pk):
        receipt=get_object_or_404(Attachment,transaction=self.expense(pk))
        return HttpResponse(bytes(receipt.content),content_type="image/jpeg",headers={"Cache-Control":"private, no-store","Content-Disposition":'attachment; filename="receipt.jpg"'})

    @extend_schema(responses={201:dict})
    def post(self,request,pk):
        expense=self.expense(pk)
        s=self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        out=io.BytesIO()
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error",Image.DecompressionBombWarning)
                with Image.open(s.validated_data["file"],formats=["JPEG","PNG","WEBP"]) as image:
                    if image.width*image.height>16000000:
                        raise serializers.ValidationError("Maximum image size is 16 megapixels.")
                    image=ImageOps.exif_transpose(image)
                    image.thumbnail((2400,2400))
                    image.convert("RGB").save(out,"JPEG",quality=88)
        except (OSError,ValueError,Image.DecompressionBombWarning,Image.DecompressionBombError):
            raise serializers.ValidationError("Upload a valid JPEG, PNG or WebP image.") from None
        Attachment.objects.update_or_create(transaction=expense,defaults={"content":out.getvalue()})
        return Response({"receipt":True},status=201)

class ImportForm(FileUpload):
    wallet=serializers.IntegerField()
    confirm=serializers.BooleanField(default=False)

class ExpenseRow(serializers.Serializer):
    date=serializers.DateField()
    amount=MoneyField(min_value=Decimal("0.01"))
    category=serializers.CharField(max_length=100)
    notes=serializers.CharField(max_length=500,allow_blank=True,default="")
    def validate_date(self,value):
        if value>timezone.localdate():
            raise serializers.ValidationError("Future expenses cannot be imported.")
        return value

def read_csv(upload):
    try:
        reader=csv.DictReader(io.StringIO(upload.read().decode("utf-8-sig")),strict=True)
        if reader.fieldnames not in (["date","amount","category","notes"],["date","amount","category"]):
            raise serializers.ValidationError("Expected columns: date,amount,category,notes")
        rows=[]
        for i,row in enumerate(reader,2):
            if i>501 or None in row:
                raise serializers.ValidationError("Check the column count and the 500 row limit.")
            record=ExpenseRow(data=row)
            if not record.is_valid():
                raise serializers.ValidationError({f"Row {i}":record.errors})
            rows.append(record.validated_data)
        if not rows:
            raise serializers.ValidationError("No expense rows.")
        return rows
    except (UnicodeDecodeError,csv.Error):
        raise serializers.ValidationError("Invalid UTF-8 CSV file.") from None

class ImportCSV(GenericAPIView):
    serializer_class=ImportForm
    parser_classes=[MultiPartParser]
    @extend_schema(responses=dict)
    @transaction.atomic
    def post(self,request):
        s=self.get_serializer(data=request.data)
        s.is_valid(raise_exception=True)
        data=s.validated_data
        rows=read_csv(data["file"])
        lock_user(request.user)
        wallet=get_object_or_404(Wallet,user=request.user,status="active",pk=data["wallet"])
        seen=set()
        imported=duplicates=0
        preview=[]
        for row in rows:
            signature=json.dumps([wallet.pk,row],sort_keys=True,default=str)
            key="csv:"+hashlib.sha256(signature.encode()).hexdigest()
            matches=LedgerTransaction.objects.filter(user=request.user,wallet=wallet,kind="expense",**row)
            duplicate=key in seen or matches.exists()
            seen.add(key)
            if duplicate:
                duplicates+=1
            elif data["confirm"]:
                post(request.user,key,"expense",wallet,**row)
                imported+=1
            preview.append({**ExpenseRow(row).data,"duplicate":duplicate})
        return Response({"rows":preview,"imported":imported,"duplicates":duplicates})

def safe_cell(value):
    if value.lstrip().startswith(("=","+","-","@")) or value.startswith(("\t","\r","\n")):
        return "'"+value
    return value

class ExportCSV(APIView):
    @extend_schema(responses={(200,"text/csv"):OpenApiTypes.BINARY})
    def get(self,request):
        response=HttpResponse(content_type="text/csv; charset=utf-8",headers={"Content-Disposition":'attachment; filename="expenses.csv"'})
        response.write("\ufeff")
        writer=csv.writer(response)
        writer.writerow(["date","amount","category","notes"])
        for tx in filtered(request).filter(kind="expense",reversed_by__isnull=True).iterator():
            writer.writerow([tx.date,tx.amount,safe_cell(tx.category),safe_cell(tx.notes)])
        return response

class Categories(APIView):
    model=ExpenseCategory
    defaults=["Food","Transportation","Shopping","Rent","Bills","Entertainment","Health","Education"]
    @extend_schema(responses={200:{"type":"array","items":{"type":"string"}}})
    def get(self,request):
        names=self.model.objects.filter(user=request.user).values_list("name",flat=True)
        return Response(list(dict.fromkeys([*self.defaults,*names])))

urlpatterns=[
path("expenses/categories/",Categories.as_view()),
path("expenses/import/",ImportCSV.as_view()),
path("expenses/export/",ExportCSV.as_view()),
path("transactions/<int:pk>/receipt/",Receipt.as_view()),
]
