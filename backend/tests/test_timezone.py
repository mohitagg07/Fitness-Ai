from datetime import date, datetime, timezone
from services.timezone import local_now, local_today, resolve_timezone_name, safe_zoneinfo


def test_local_day_is_derived_in_the_athletes_timezone():
    instant = datetime(2026, 11, 30, 19, 0, tzinfo=timezone.utc)
    assert local_today("Asia/Kolkata", instant) == date(2026, 12, 1)
    assert local_today("America/Los_Angeles", instant) == date(2026, 11, 30)


def test_naive_instants_are_treated_as_utc():
    assert local_now("Asia/Kolkata", datetime(2026, 11, 30, 19, 0)).isoformat() == "2026-12-01T00:30:00+05:30"


def test_invalid_timezone_falls_back_to_utc():
    assert resolve_timezone_name("Not/A_Real_Zone") == "UTC"
    assert getattr(safe_zoneinfo(None), "key", "UTC") == "UTC"
