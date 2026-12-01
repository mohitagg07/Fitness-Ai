"""Account-synchronised daily wellness reminder preferences."""
from __future__ import annotations

from datetime import datetime, time, timezone
from typing import Any

DEFAULT_WELLNESS_PREFERENCES: dict[str, Any] = {
    "hydration_enabled": False,
    "protein_enabled": False,
    "sleep_enabled": False,
    "bedtime_local": "22:00",
    "gym_time_local": None,
}

ALLOWED_FIELDS = set(DEFAULT_WELLNESS_PREFERENCES)


def _normalise_clock(value: Any, field: str) -> str | None:
    if field == "gym_time_local" and value in (None, ""):
        return None
    if value is None:
        raise ValueError("Preferred bedtime is required.")
    raw = str(value).strip()
    if len(raw) != 5:
        raise ValueError("Use 24-hour HH:MM format.")
    try:
        parsed = time.fromisoformat(raw)
    except ValueError as exc:
        raise ValueError("Use 24-hour HH:MM format.") from exc
    return parsed.strftime("%H:%M")


def get_wellness_preferences(user_id: str) -> dict[str, Any]:
    """Read account settings; local device schedules remain client-managed."""
    from db.supabase_client import get_supabase

    result = (
        get_supabase()
        .table("athlete_wellness_reminder_preferences")
        .select("hydration_enabled, protein_enabled, sleep_enabled, bedtime_local, gym_time_local")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    rows = result.data or []
    if not rows:
        return {**DEFAULT_WELLNESS_PREFERENCES, "configured": False}
    row = {**DEFAULT_WELLNESS_PREFERENCES, **rows[0]}
    row["bedtime_local"] = str(row.get("bedtime_local") or "22:00")[:5]
    row["gym_time_local"] = (
        str(row["gym_time_local"])[:5] if row.get("gym_time_local") else None
    )
    return {**row, "configured": True}


def update_wellness_preferences(
    user_id: str,
    changes: dict[str, Any],
) -> dict[str, Any]:
    """Validate and upsert a partial account-level preference update."""
    from db.supabase_client import get_supabase

    payload = {key: value for key, value in changes.items() if key in ALLOWED_FIELDS}
    for key in ("hydration_enabled", "protein_enabled", "sleep_enabled"):
        if key in payload and not isinstance(payload[key], bool):
            raise ValueError(f"{key} must be a boolean.")
    for key in ("bedtime_local", "gym_time_local"):
        if key in payload:
            payload[key] = _normalise_clock(payload[key], key)

    current = get_wellness_preferences(user_id)
    merged = {
        key: payload.get(key, current.get(key, value))
        for key, value in DEFAULT_WELLNESS_PREFERENCES.items()
    }
    row = {
        **merged,
        "user_id": user_id,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    result = (
        get_supabase()
        .table("athlete_wellness_reminder_preferences")
        .upsert(row, on_conflict="user_id")
        .execute()
    )
    saved = {**row, **(result.data[0] if result.data else {})}
    saved["bedtime_local"] = str(saved.get("bedtime_local") or "22:00")[:5]
    saved["gym_time_local"] = (
        str(saved["gym_time_local"])[:5] if saved.get("gym_time_local") else None
    )
    return {**{key: saved.get(key, value) for key, value in DEFAULT_WELLNESS_PREFERENCES.items()}, "configured": True}
