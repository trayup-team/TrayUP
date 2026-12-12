# Business logic service for time utils.
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")


def utcnow():
    return datetime.now(timezone.utc)


def now_ist():
    return utcnow().astimezone(IST)


def today_ist():
    return now_ist().date()


def as_utc(value):
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)
