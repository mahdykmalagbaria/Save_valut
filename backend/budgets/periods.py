from calendar import monthrange
from datetime import date, timedelta


def limits(period: str, day: date) -> tuple[date, date]:
    if period == "weekly":
        monday = day - timedelta(days=day.weekday())
        return monday, monday + timedelta(days=6)
    return day.replace(day=1), day.replace(day=monthrange(day.year, day.month)[1])
