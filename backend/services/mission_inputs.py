"""Read-only input helpers shared by the Daily Mission workflow.

These functions only project existing Supabase records into the current
mission response. They do not mutate workout plans or user state.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from db.supabase_client import get_supabase


_TRAINING_WINDOWS = {
    "morning": {
        "period": "morning",
        "label": "Morning",
        "display_label": "6:00–10:00 AM",
    },
    "afternoon": {
        "period": "afternoon",
        "label": "Afternoon",
        "display_label": "12:00–4:00 PM",
    },
    "evening": {
        "period": "evening",
        "label": "Evening",
        "display_label": "5:00–9:00 PM",
    },
}


def get_today_consumed(user_id: str, target_date: date) -> dict[str, int | float]:
    """Read today's intake using the already-resolved athlete-local date."""
    result = (
        get_supabase().table("nutrition_logs")
        .select("calories, protein_g, water_ml")
        .eq("user_id", user_id)
        .eq("log_date", str(target_date))
        .execute()
    )
    rows = result.data or []
    return {
        "calories": sum(row.get("calories") or 0 for row in rows),
        "protein_g": round(sum(row.get("protein_g") or 0 for row in rows), 1),
        "water_ml": sum(row.get("water_ml") or 0 for row in rows),
        "entries_count": len(rows),
    }


def build_training_window(
    profile: dict[str, Any],
    typical_schedule: dict | None = None,
    local_datetime: datetime | None = None,
) -> dict:
    """Prefer the learned local start time; otherwise use the profile window.

    Historical UTC timestamps are converted to the athlete's local hour by
    the calendar-intelligence service before arriving here. A learned time is
    labelled as a usual start time, not as a booked appointment.
    """
    current_local = local_datetime or datetime.now().astimezone()
    today_name = current_local.strftime("%A")
    schedule_data = typical_schedule or {}
    schedule = schedule_data.get("days") or {}
    learned = schedule.get(today_name)

    if learned and isinstance(learned.get("typical_hour"), int):
        learned_hour = int(learned["typical_hour"]) % 24
        local_minute = 0
        if schedule_data.get("time_basis") == "athlete_local":
            local_hour = learned_hour
        else:
            # Backward compatibility: older schedule inputs store UTC hours.
            offset = current_local.utcoffset()
            offset_minutes = int(offset.total_seconds() // 60) if offset else 0
            local_minutes = (learned_hour * 60 + offset_minutes) % (24 * 60)
            local_hour, local_minute = divmod(local_minutes, 60)
        clock = f"{(local_hour % 12) or 12}:{local_minute:02d} {'AM' if local_hour < 12 else 'PM'}"
        period = "morning" if local_hour < 12 else "afternoon" if local_hour < 17 else "evening"
        return {
            "period": period,
            "label": "Usual start time",
            "display_label": clock,
            "source": "training_history",
            "is_exact": False,
            "typical_sessions": int(learned.get("sessions") or 0),
            "note": (
                f"Estimated from {int(learned.get('sessions') or 0)} completed sessions "
                f"on {today_name}; actual start time can vary."
            ),
        }

    preference = str(profile.get("workout_time_preference") or "").strip().lower()
    window = _TRAINING_WINDOWS.get(preference)
    if not window:
        return {
            "period": None,
            "label": "No preferred time set",
            "display_label": None,
            "source": "unset",
            "is_exact": False,
            "note": "Choose a preferred training window in your profile.",
        }
    return {
        **window,
        "source": "profile_preference",
        "is_exact": False,
        "note": "Suggested window from your profile preference, not a booked gym appointment.",
    }
