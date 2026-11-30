"""VYRN community catalogue and evidence-backed progress helpers.

Challenge progress is derived from completed workout_sessions records. The
client can join an item, but it cannot submit progress or mark an item done.
Events are scheduled as self-guided app events; no external live host or
attendee count is implied.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Any

CHALLENGES: tuple[dict[str, Any], ...] = (
    {
        "key": "30-day-consistency",
        "title": "30-Day Consistency",
        "eyebrow": "FEATURED CHALLENGE",
        "description": "Build a repeatable training rhythm with twelve completed sessions.",
        "duration_days": 30,
        "target_workouts": 12,
        "difficulty": "FOUNDATION",
        "reward_label": "Consistency milestone",
        "icon": "calendar",
    },
    {
        "key": "14-day-strength",
        "title": "Strength Foundation",
        "eyebrow": "STRENGTH",
        "description": "Complete six planned sessions across two weeks and keep your baseline consistent.",
        "duration_days": 14,
        "target_workouts": 6,
        "difficulty": "INTERMEDIATE",
        "reward_label": "Strength milestone",
        "icon": "barbell",
    },
    {
        "key": "7-day-momentum",
        "title": "7-Day Momentum",
        "eyebrow": "QUICK START",
        "description": "Complete three workouts this week. Rest days remain part of the plan.",
        "duration_days": 7,
        "target_workouts": 3,
        "difficulty": "FOUNDATION",
        "reward_label": "Momentum milestone",
        "icon": "flame",
    },
)

EVENTS: tuple[dict[str, Any], ...] = (
    {
        "key": "weekly-strength-benchmark",
        "title": "Weekend Strength Benchmark",
        "description": "Review one main lift, compare it with your recorded history, and set a sensible next target.",
        "weekday": 5,  # Saturday
        "time": "Any time",
        "duration_minutes": 20,
        "format": "SELF-GUIDED",
        "icon": "trophy",
    },
    {
        "key": "weekly-recovery-reset",
        "title": "Weekly Recovery Reset",
        "description": "Complete a recovery check-in, review your training load, and prepare the next week.",
        "weekday": 6,  # Sunday
        "time": "Any time",
        "duration_minutes": 10,
        "format": "SELF-GUIDED",
        "icon": "moon",
    },
)


def next_occurrence(reference: date, weekday: int) -> date:
    """Return the next requested weekday, including today when it matches."""
    return reference + timedelta(days=(weekday - reference.weekday()) % 7)


def _joined_date(value: str | None) -> date | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).date()
    except (TypeError, ValueError):
        return None


def _membership_map(rows: list[dict[str, Any]]) -> dict[tuple[str, str], dict[str, Any]]:
    return {
        (str(row.get("item_type")), str(row.get("item_key"))): row
        for row in rows
        if row.get("item_type") and row.get("item_key")
    }


def _workout_count(
    supabase: Any,
    user_id: str,
    start_date: date,
    end_date: date,
) -> int:
    response = (
        supabase.table("workout_sessions")
        .select("id")
        .eq("user_id", user_id)
        .eq("completed", True)
        .gte("session_date", start_date.isoformat())
        .lte("session_date", end_date.isoformat())
        .execute()
    )
    return len(response.data or [])


def build_community_feed(
    supabase: Any,
    user_id: str,
    now: datetime | None = None,
) -> dict[str, Any]:
    """Build a catalogue and the current user's persisted participation state."""
    now = now or datetime.now(timezone.utc)
    today = now.date()
    response = (
        supabase.table("athlete_community_memberships")
        .select("item_type, item_key, status, joined_at")
        .eq("user_id", user_id)
        .execute()
    )
    memberships = _membership_map(response.data or [])

    challenge_rows: list[dict[str, Any]] = []
    for item in CHALLENGES:
        membership = memberships.get(("challenge", item["key"]))
        joined_at = membership.get("joined_at") if membership else None
        start_date = _joined_date(joined_at)
        end_date = start_date + timedelta(days=item["duration_days"] - 1) if start_date else None
        active_membership = bool(membership and membership.get("status") == "active")
        count = 0
        if active_membership and start_date and end_date:
            count = _workout_count(supabase, user_id, start_date, min(today, end_date))
        completed = bool(active_membership and count >= item["target_workouts"])
        expired = bool(active_membership and end_date and today > end_date and not completed)
        status = (
            "completed" if completed else
            "ended" if expired else
            "active" if active_membership else
            "not_joined"
        )
        progress = min(100, round((count / item["target_workouts"]) * 100)) if active_membership else 0
        challenge_rows.append({
            **item,
            "joined": active_membership,
            "joined_at": joined_at,
            "ends_on": end_date.isoformat() if end_date else None,
            "completed_workouts": count,
            "progress_pct": progress,
            "status": status,
        })

    event_rows: list[dict[str, Any]] = []
    for item in EVENTS:
        event_date = next_occurrence(today, int(item["weekday"]))
        if event_date == today and now.hour >= 21:
            event_date = event_date + timedelta(days=7)
        membership = memberships.get(("event", item["key"]))
        event_rows.append({
            "key": item["key"],
            "title": item["title"],
            "description": item["description"],
            "starts_on": event_date.isoformat(),
            "time_label": item["time"],
            "duration_minutes": item["duration_minutes"],
            "format": item["format"],
            "icon": item["icon"],
            "rsvped": bool(membership and membership.get("status") == "active"),
            "rsvp_status": membership.get("status") if membership else "not_joined",
        })

    return {
        "challenges": challenge_rows,
        "events": sorted(event_rows, key=lambda row: row["starts_on"]),
        "updated_at": now.isoformat(),
    }
