from datetime import datetime, timezone

from services.notification_preferences import (
    DEFAULT_PREFERENCES,
    is_quiet_hours,
    notification_category_enabled,
)


def test_quiet_hours_support_cross_midnight_and_user_timezone():
    preferences = {
        **DEFAULT_PREFERENCES,
        "timezone_name": "Asia/Kolkata",
        "quiet_hours_enabled": True,
        "quiet_hours_start": "22:00:00",
        "quiet_hours_end": "07:00:00",
    }
    assert is_quiet_hours(preferences, datetime(2026, 11, 30, 18, 0, tzinfo=timezone.utc))
    assert is_quiet_hours(preferences, datetime(2026, 11, 30, 0, 0, tzinfo=timezone.utc))
    assert is_quiet_hours(preferences, datetime(2026, 11, 30, 2, 0, tzinfo=timezone.utc)) is False


def test_equal_quiet_hour_boundaries_mean_all_day_suppression():
    preferences = {
        **DEFAULT_PREFERENCES,
        "quiet_hours_start": "22:00:00",
        "quiet_hours_end": "22:00:00",
    }
    assert is_quiet_hours(preferences, datetime(2026, 11, 30, 12, 0, tzinfo=timezone.utc))


def test_categories_are_individually_controllable_and_unknown_types_fail_closed():
    preferences = {
        **DEFAULT_PREFERENCES,
        "nutrition_reminders": False,
        "recovery_alerts": True,
    }
    assert notification_category_enabled(preferences, {"type": "recovery_high"})
    assert not notification_category_enabled(preferences, {"type": "protein_gap"})
    assert not notification_category_enabled(preferences, {"type": "unregistered_type"})


def test_quiet_hours_can_be_disabled():
    preferences = {**DEFAULT_PREFERENCES, "quiet_hours_enabled": False}
    assert not is_quiet_hours(preferences, datetime(2026, 11, 30, 18, 0, tzinfo=timezone.utc))
