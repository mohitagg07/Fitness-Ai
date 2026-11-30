"""Server-owned notification preferences, quiet-hours and push delivery."""
from __future__ import annotations

from datetime import datetime, time, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

DEFAULT_PREFERENCES: dict[str, Any] = {
    "push_enabled": True,
    "workout_reminders": True,
    "recovery_alerts": True,
    "nutrition_reminders": False,
    "challenge_updates": True,
    "weekly_review": True,
    "quiet_hours_enabled": True,
    "quiet_hours_start": "22:00:00",
    "quiet_hours_end": "07:00:00",
    "timezone_name": "UTC",
}

CATEGORY_BY_TYPE = {
    "missed_workout": "workout_reminders",
    "pr_opportunity": "workout_reminders",
    "motivation": "workout_reminders",
    "recovery_high": "recovery_alerts",
    "cns_very_high": "recovery_alerts",
    "recovery_decline": "recovery_alerts",
    "protein_gap": "nutrition_reminders",
    "hydration_gap": "nutrition_reminders",
    "weekly_review": "weekly_review",
}


def _normalise_clock(value: Any, fallback: str) -> time:
    try:
        if isinstance(value, time):
            return value.replace(tzinfo=None)
        raw = str(value or fallback).strip()
        if len(raw) == 5:
            raw += ":00"
        return time.fromisoformat(raw)
    except (TypeError, ValueError):
        return time.fromisoformat(fallback)


def is_quiet_hours(
    preferences: dict[str, Any],
    now: datetime | None = None,
) -> bool:
    if not preferences.get("quiet_hours_enabled", True):
        return False
    timezone_name = str(preferences.get("timezone_name") or "UTC")
    try:
        zone = ZoneInfo(timezone_name)
    except ZoneInfoNotFoundError:
        zone = ZoneInfo("UTC")
    current = now or datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    local_clock = current.astimezone(zone).time().replace(tzinfo=None)
    start = _normalise_clock(preferences.get("quiet_hours_start"), "22:00:00")
    end = _normalise_clock(preferences.get("quiet_hours_end"), "07:00:00")
    if start == end:
        return True
    if start < end:
        return start <= local_clock < end
    return local_clock >= start or local_clock < end


def get_notification_preferences(user_id: str, create_defaults: bool = True) -> dict[str, Any]:
    from db.supabase_client import get_supabase

    sb = get_supabase()
    result = (
        sb.table("athlete_notification_preferences")
        .select("*")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    rows = result.data or []
    if rows:
        return {**DEFAULT_PREFERENCES, **rows[0]}
    if create_defaults:
        row = {"user_id": user_id, **DEFAULT_PREFERENCES}
        saved = (
            sb.table("athlete_notification_preferences")
            .upsert(row, on_conflict="user_id")
            .execute()
        )
        if saved.data:
            return {**DEFAULT_PREFERENCES, **saved.data[0]}
    return dict(DEFAULT_PREFERENCES)


def update_notification_preferences(user_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    from db.supabase_client import get_supabase

    allowed = set(DEFAULT_PREFERENCES)
    payload = {key: value for key, value in changes.items() if key in allowed}
    if "timezone_name" in payload:
        try:
            ZoneInfo(str(payload["timezone_name"]))
        except ZoneInfoNotFoundError as exc:
            raise ValueError("Use a valid IANA timezone name.") from exc
    for key in ("quiet_hours_start", "quiet_hours_end"):
        if key in payload:
            payload[key] = _normalise_clock(payload[key], DEFAULT_PREFERENCES[key]).strftime("%H:%M:%S")

    current = get_notification_preferences(user_id, create_defaults=False)
    merged = {**DEFAULT_PREFERENCES, **current, **payload}
    merged["updated_at"] = datetime.now(timezone.utc).isoformat()
    merged["user_id"] = user_id
    result = (
        get_supabase()
        .table("athlete_notification_preferences")
        .upsert(merged, on_conflict="user_id")
        .execute()
    )
    return {**merged, **(result.data[0] if result.data else {})}


def notification_category_enabled(preferences: dict[str, Any], item: dict[str, Any]) -> bool:
    category = CATEGORY_BY_TYPE.get(str(item.get("type") or ""))
    # Unknown notification types fail closed for push delivery. They remain
    # available in the in-app centre for inspection.
    return bool(category and preferences.get(category, DEFAULT_PREFERENCES[category]))


def deliver_preference_aware_push(
    user_id: str,
    notifications: list[dict[str, Any]],
    now: datetime | None = None,
) -> int:
    """Deliver eligible new notifications and persist the push hand-off time."""
    if not notifications:
        return 0
    from db.supabase_client import get_supabase
    from services.push import send_push_for_notifications

    preferences = get_notification_preferences(user_id)
    if not preferences.get("push_enabled", True) or is_quiet_hours(preferences, now):
        return 0
    eligible = [item for item in notifications if notification_category_enabled(preferences, item)]
    if not eligible:
        return 0
    sent = send_push_for_notifications(user_id, eligible)
    if sent > 0:
        ids = [item.get("id") for item in eligible if item.get("id")]
        if ids:
            try:
                get_supabase().table("notifications").update({
                    "push_sent_at": (now or datetime.now(timezone.utc)).isoformat(),
                }).eq("user_id", user_id).in_("id", ids).is_("push_sent_at", "null").execute()
            except Exception:
                # Sending a push must not fail because the delivery timestamp
                # could not be recorded. The idempotent delivery pass retries.
                pass
    return sent


def deliver_pending_pushes_for_user(
    user_id: str,
    now: datetime | None = None,
    max_age_days: int = 7,
) -> int:
    """Retry unsent in-app notification rows after quiet hours or reconnection."""
    from db.supabase_client import get_supabase

    current = now or datetime.now(timezone.utc)
    preferences = get_notification_preferences(user_id)
    if not preferences.get("push_enabled", True) or is_quiet_hours(preferences, current):
        return 0

    cutoff = (current - timedelta(days=max_age_days)).isoformat()
    try:
        response = (
            get_supabase()
            .table("notifications")
            .select("id, type, title, body, priority, cta, data, created_at")
            .eq("user_id", user_id)
            .is_("push_sent_at", "null")
            .gte("created_at", cutoff)
            .order("created_at")
            .limit(20)
            .execute()
        )
    except Exception:
        return 0
    eligible = [
        item for item in (response.data or [])
        if notification_category_enabled(preferences, item)
    ]
    return deliver_preference_aware_push(user_id, eligible, current)
