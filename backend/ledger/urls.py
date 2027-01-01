from decimal import Decimal

from django.db.models import OuterRef, Q, Subquery
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, serializers, viewsets
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.routers import SimpleRouter

from config.money import CURRENCIES, MoneyField
from savings.services import visible_goals
from wallets.models import Wallet

from .models import ExchangeRate, LedgerTransaction
from .services import post, reverse


class RateSerializer(serializers.ModelSerializer):
    source=serializers.ChoiceField(choices=CURRENCIES)
    target=serializers.ChoiceField(choices=CURRENCIES)
    rate=MoneyField(decimal_places=8,min_value=Decimal("0.00000001"))
    class Meta:
        model=ExchangeRate
        fields=["id","source","target","rate","date"]

    def validate(self,data):
        if data["source"]==data["target"]:
            raise serializers.ValidationError("Choose different currencies.")
        if data.get("date",timezone.localdate())>timezone.localdate():
            raise serializers.ValidationError("Future rates are unavailable.")
        return data

class RateViewSet(mixins.ListModelMixin,mixins.CreateModelMixin,viewsets.GenericViewSet):
    serializer_class=RateSerializer
    def get_queryset(self):
        return ExchangeRate.objects.filter(user_id=self.request.user.pk)
    def perform_create(self,serializer):
        serializer.save(user=self.request.user)

class TransactionSerializer(serializers.ModelSerializer):
    amount=MoneyField(min_value=Decimal("0.01"))
    kind=serializers.ChoiceField(choices=LedgerTransaction.KINDS[:-1])
    tags=serializers.ListField(child=serializers.CharField(max_length=40),max_length=12,required=False)
    wallet_name=serializers.CharField(source="wallet.name",read_only=True)
    destination_name=serializers.CharField(source="destination.name",read_only=True,allow_null=True)
    destination_currency=serializers.CharField(source="destination.currency",read_only=True,allow_null=True)
    goal_name = serializers.CharField(read_only=True, allow_null=True)
    reversed=serializers.SerializerMethodField()
    receipt=serializers.SerializerMethodField()

    class Meta:
        model=LedgerTransaction
        fields=["id","kind","wallet","wallet_name","destination","destination_name","destination_currency","goal","goal_name","currency","amount","date","notes","category","tags","recurring","rate","rate_date","converted_amount","reversed","reversal_of","receipt","created_at"]
        read_only_fields=["currency","rate","rate_date","converted_amount","reversal_of"]

    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs)
        request=self.context.get("request")
        if request and request.user.is_authenticated:
            for field in ["wallet","destination"]:
                self.fields[field].queryset=Wallet.objects.filter(user=request.user)
            self.fields["goal"].queryset = visible_goals(request.user)

    def get_reversed(self,obj)->bool:
        return hasattr(obj,"reversed_by")
    def get_receipt(self,obj)->bool:
        return hasattr(obj,"receipt")

class Filters(serializers.Serializer):
    search=serializers.CharField(required=False,allow_blank=True,max_length=100)
    category=serializers.CharField(required=False,max_length=100)
    kind=serializers.ChoiceField(choices=LedgerTransaction.KINDS,required=False)
    wallet=serializers.IntegerField(required=False)
    start=serializers.DateField(required=False)
    end=serializers.DateField(required=False)

def filtered(request):
    params=Filters(data=request.query_params)
    params.is_valid(raise_exception=True)
    rows=LedgerTransaction.objects.filter(user=request.user)
    for key,value in params.validated_data.items():
        if key=="wallet":
            rows=rows.filter(Q(wallet_id=value)|Q(destination_id=value))
        elif key=="search":
            rows=rows.filter(Q(category__icontains=value)|Q(notes__icontains=value)|Q(tags__icontains=value)|Q(wallet__name__icontains=value))
        else:
            field={"start":"date__gte","end":"date__lte","category":"category__iexact"}.get(key,key)
            rows=rows.filter(**{field:value})
    return rows

def api_key(request):
    key=request.headers.get("Idempotency-Key","").strip()
    if not key or len(key)>128:
        raise serializers.ValidationError("Idempotency-Key must contain 1–128 characters.")
    return "api:"+key

class Pages(PageNumberPagination):
    page_size=20

key_param=OpenApiParameter("Idempotency-Key",str,OpenApiParameter.HEADER,required=True)
class Transactions(mixins.ListModelMixin,mixins.CreateModelMixin,mixins.RetrieveModelMixin,viewsets.GenericViewSet):
    pagination_class=Pages
    serializer_class=TransactionSerializer

    def with_details(self, rows):
        # A former member keeps their postings but loses access to the live goal.
        goals = visible_goals(self.request.user).filter(pk=OuterRef("goal_id")).order_by()
        return (
            rows.annotate(goal_name=Subquery(goals.values("name")[:1]))
            .select_related("wallet", "destination", "reversed_by", "receipt")
            .defer("receipt__content")
        )

    def posted(self, tx):
        rows = LedgerTransaction.objects.filter(user=self.request.user)
        result = self.with_details(rows).get(pk=tx.pk)
        return Response(self.get_serializer(result).data, status=201)

    def get_queryset(self):
        if getattr(self,"swagger_fake_view",False):
            return LedgerTransaction.objects.none()
        return self.with_details(filtered(self.request))

    @extend_schema(parameters=[Filters])
    def list(self,*args,**kwargs):
        return super().list(*args,**kwargs)

    @extend_schema(parameters=[key_param])
    def create(self,request):
        serializer=self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        tx=post(request.user,api_key(request),**serializer.validated_data)
        return self.posted(tx)

    @extend_schema(parameters=[key_param],request=None)
    @action(detail=True,methods=["post"])
    def reverse(self,request,pk=None):
        tx=reverse(request.user,api_key(request),self.get_object())
        return self.posted(tx)

router=SimpleRouter()
router.register("transactions",Transactions,basename="transaction")
router.register("rates",RateViewSet,basename="rate")
urlpatterns=router.urls
