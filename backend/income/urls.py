from django.urls import path

from expenses.urls import Categories

from .models import IncomeCategory


class Sources(Categories):
    model=IncomeCategory
    defaults=["Salary","Freelance","Business","Gifts","Other"]

urlpatterns=[path("income/categories/",Sources.as_view())]
