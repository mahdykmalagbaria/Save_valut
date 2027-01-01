from django.contrib import admin
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView


def health(request):
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    return JsonResponse({"status":"ok"})

urlpatterns=[
    path("internal/",admin.site.urls),
    path("api/health/",health),
    path("api/schema/",SpectacularAPIView.as_view(),name="schema"),
    path("api/docs/",SpectacularSwaggerView.as_view(url_name="schema")),
]
urlpatterns += [path("api/",include(app+".urls")) for app in ["accounts","notifications","administration","budgets","recurring","wallets","ledger","analytics","savings","reports","expenses","income","challenges","ai_assistant"]]
