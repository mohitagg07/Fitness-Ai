"""Athlete-local clock helpers shared by date-based domain services."""
from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def safe_zoneinfo(timezone_name: str | None):
    name = str(timezone_name or "UTC").strip()
    if not name or len(name) > 64:
        return timezone.utc
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, TypeError):
        return timezone.utc


def resolve_timezone_name(timezone_name: str | None) -> str:
    zone = safe_zoneinfo(timezone_name)
    return getattr(zone, "key", "UTC")


def local_now(timezone_name: str | None, instant: datetime | None = None) -> datetime:
    current = instant or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    return current.astimezone(safe_zoneinfo(timezone_name))


def local_today(timezone_name: str | None, instant: datetime | None = None) -> date:
    return local_now(timezone_name, instant).date()
