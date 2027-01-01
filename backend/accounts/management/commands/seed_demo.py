from datetime import timedelta
from decimal import Decimal

from dateutil.relativedelta import relativedelta
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from budgets.models import Budget
from challenges.models import ChallengeProgress, SavingsChallenge
from ledger.models import LedgerAccount
from ledger.services import post
from recurring.models import RecurringRule
from reports.models import Report
from savings.models import SavingsGoal
from wallets.models import Wallet


class Command(BaseCommand):
    help="Create synthetic development records once, preserving any existing data."

    @transaction.atomic
    def handle(self,**options):
        if not settings.DEMO_ENABLED or not settings.DEBUG:
            raise CommandError("Demo data is disabled.")
        if User.objects.filter(email__in=["demo@savevault.local","admin@savevault.local"]).exists():
            self.stdout.write("Existing account found. No changes made.")
            return
        user=User.objects.create_user("demo@savevault.local","SaveVault!Demo2026",first_name="Alex",last_name="Morgan",is_demo=True,email_verified=True)
        User.objects.create_superuser("admin@savevault.local","SaveVault!Demo2026",first_name="Demo",last_name="Admin",is_demo=True)
        user.profile.monthly_income=14500
        user.profile.save()
        today=timezone.localdate()
        month=today.replace(day=1)
        first=month-relativedelta(months=5)
        def account(kind):
            return LedgerAccount.objects.create(user=user,kind=kind,currency="ILS")
        def wallet(name,kind,icon,color):
            return Wallet.objects.create(user=user,name=name,kind=kind,account=account("wallet"),currency="ILS",icon=icon,color=color)
        main=wallet("Main wallet","main","Wallet","#078863")
        cash=wallet("Cash","cash","Banknote","#d07918")
        bank=wallet("Bank account","bank","Landmark","#5167df")
        def goal(name,target,monthly,icon,color,months):
            return SavingsGoal.objects.create(user=user,name=name,account=account("goal"),currency="ILS",icon=icon,color=color,
                target_amount=Decimal(target),monthly_contribution=Decimal(monthly),start_date=first,target_date=today+relativedelta(months=months))
        motorcycle=goal("Motorcycle",60000,3000,"Bike","#16a277",16)
        trip=goal("European vacation",10000,700,"Plane","#5c77f5",6)
        emergency=goal("Emergency fund",12000,600,"Shield","#f49a3a",6)
        counter=0
        def record(kind,amount,day,**kwargs):
            nonlocal counter
            counter+=1
            post(user,f"demo:{counter}",kind,main,Decimal(amount),date=min(day,today),**kwargs)
        record("deposit","20000.00",first,notes="Opening balance")
        for i,salary in enumerate([11300,12900,11750,14200,13350,14500]):
            start=first+relativedelta(months=i)
            record("income",salary,start,category="Salary",notes="Monthly salary",recurring=True)
            if i in [0,2,5]:
                record("income",[900,0,1100,0,0,1850][i],start+timedelta(days=1),category="Freelance",notes="Design project")
            record("expense",3900,start+timedelta(days=2),category="Rent",notes="Apartment rent",recurring=True)
            record("expense",[540,620,490,690,510,540][i],start+timedelta(days=3),category="Bills",notes="Electricity & water")
            record("contribution",[1200,1000,2200,1800,2800,3000][i],start+timedelta(days=4),goal=motorcycle)
            record("contribution",[900,750,1600,1300,1000,700][i],start+timedelta(days=4),goal=trip)
            record("contribution",[1800,1300,1200,2250,1750,600][i],start+timedelta(days=4),goal=emergency)
            record("expense",[1330,1720,1410,1950,1360,1020][i],start+timedelta(days=5),category="Food",notes="Groceries")
            record("expense",[860,1650,510,1850,1150,420][i],start+timedelta(days=6),category="Shopping",notes="Home supplies")
            record("expense",[390,810,410,1140,610,240][i],start+timedelta(days=7),category="Entertainment",notes="Concert tickets")
            record("expense",[320,780,240,850,450,185][i],start+timedelta(days=8),category="Transportation",notes="Transport pass")
            record("expense","84.50",start+timedelta(days=9),category="Food",notes="Lunch with friends")
        record("transfer",1250,today,destination=cash)
        record("transfer",17500,today,destination=bank)
        record("income",450,today,category="Gifts",notes="Birthday gift")
        record("expense","28.50",today,category="Food",notes="Coffee shop")
        for name,category,limit in [("Groceries & dining","Food",1700),("Travel","Transportation",600),("Shopping","Shopping",950),("Leisure","Entertainment",400)]:
            Budget.objects.create(user=user,currency="ILS",name=name,category=category,limit=limit)
        for name,amount,days in [("Internet",99,2),("Phone bill",79,5),("Electricity",320,8)]:
            RecurringRule.objects.create(user=user,wallet=main,kind="expense",category="Bills",name=name,amount=amount,next_run=today+timedelta(days=days))
        challenge=SavingsChallenge.objects.create(user=user,kind="30_day",name="30 days of saving",task="Set aside a little today",start=today-timedelta(days=7))
        for i in range(7):
            ChallengeProgress.objects.create(challenge=challenge,period=i,date=challenge.start+timedelta(days=i))
        Report.objects.create(user=user,kind="monthly",currency="ILS",start=month-relativedelta(months=1),end=month-timedelta(days=1))
        self.stdout.write(self.style.SUCCESS("Created two demo accounts with synthetic records. No real funds."))
