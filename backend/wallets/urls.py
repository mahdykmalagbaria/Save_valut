from django.db import transaction
from rest_framework import mixins, serializers, viewsets
from rest_framework.routers import SimpleRouter

from administration.services import audit
from config.money import CURRENCIES
from ledger.models import LedgerAccount
from ledger.services import lock_user

from .models import Wallet


class WalletSerializer(serializers.ModelSerializer):
    balance=serializers.DecimalField(source="account.balance",max_digits=20,decimal_places=2,read_only=True)
    currency=serializers.ChoiceField(choices=CURRENCIES)
    color=serializers.RegexField("^#[a-fA-F0-9]{6}$",required=False)
    class Meta:
        model=Wallet
        fields=["id","name","kind","currency","balance","icon","color","status","created_at","allow_negative"]

    def validate(self,attrs):
        user=self.context["request"].user
        same=Wallet.objects.filter(user=user,name=attrs.get("name"))
        if self.instance:
            same=same.exclude(pk=self.instance.pk)
            if attrs.get("currency",self.instance.currency)!=self.instance.currency:
                raise serializers.ValidationError("Create another wallet for a different currency.")
            if attrs.get("allow_negative") is False and self.instance.account.balance<0:
                raise serializers.ValidationError("Settle the balance first.")
            if attrs.get("status")=="archived" and self.instance.account.balance:
                raise serializers.ValidationError("Empty the wallet before archiving.")
        if same.exists():
            raise serializers.ValidationError({"name":"Choose another wallet name."})
        return attrs

class WalletViewSet(mixins.CreateModelMixin,mixins.ListModelMixin,mixins.RetrieveModelMixin,mixins.UpdateModelMixin,viewsets.GenericViewSet):
    serializer_class=WalletSerializer
    http_method_names=["get","post","patch","options","head"]

    def get_queryset(self):
        if getattr(self,"swagger_fake_view",False):
            return Wallet.objects.none()
        return Wallet.objects.filter(user=self.request.user).select_related("account")

    @transaction.atomic
    def create(self,request,*args,**kwargs):
        lock_user(request.user)
        return super().create(request,*args,**kwargs)

    def perform_create(self,serializer):
        account=LedgerAccount.objects.create(user=self.request.user,currency=serializer.validated_data["currency"],kind="wallet")
        wallet=serializer.save(user=self.request.user,account=account)
        audit(self.request.user,"wallet.create",wallet_id=wallet.id)

    @transaction.atomic
    def update(self,request,*args,**kwargs):
        lock_user(request.user)
        result=super().update(request,*args,**kwargs)
        audit(request.user,"wallet.update",wallet_id=result.data["id"])
        return result

router=SimpleRouter()
router.register("wallets",WalletViewSet,basename="wallet")
urlpatterns=router.urls
