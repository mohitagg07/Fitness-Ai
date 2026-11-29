"""Server-authoritative, idempotent VYRN athlete rewards.

Points are a habit-feedback layer, not a measure of health or fitness.
Only existing backend events may call award_points(): a completed workout,
a first recovery check-in for a local date, a recorded daily nutrition target,
or a newly persisted personal record. No points are awarded for excessive
training, calorie restriction, missed-day penalties, or client-side claims.
"""
from __future__ import annotations

import logging
from datetime import date
from typing import Any

from db.supabase_client import get_supabase

logger = logging.getLogger(__name__)

LEVELS = [
    {"level": 1, "title": "Starter", "min_points": 0},
    {"level": 2, "title": "Builder", "min_points": 500},
    {"level": 3, "title": "Consistent", "min_points": 1500},
    {"level": 4, "title": "Athlete", "min_points": 3000},
    {"level": 5, "title": "Elite", "min_points": 5000},
    {"level": 6, "title": "VYRN Legend", "min_points": 10000},
]

REWARD_RULES = [
    {
        "event_type": "training_day",
        "title": "Complete a planned workout",
        "detail": "First completed, saved-plan workout of the day. Extra sessions do not add more workout points.",
        "points": 40,
    },
    {
        "event_type": "recovery_checkin",
        "title": "Complete a recovery check-in",
        "detail": "Once per local calendar day. Rest days remain part of a healthy plan.",
        "points": 10,
    },
    {
        "event_type": "protein_target",
        "title": "Reach your protein target",
        "detail": "Awarded once after recorded food logs reach the day's calculated target.",
        "points": 15,
    },
    {
        "event_type": "hydration_target",
        "title": "Reach your water target",
        "detail": "Awarded once after recorded water logs reach the day's calculated target.",
        "points": 10,
    },
]

ACHIEVEMENTS = [
    {
        "id": "first_training_day",
        "title": "First Session",
        "description": "Complete your first recorded training day.",
        "event_type": "training_day",
        "target": 1,
        "icon": "barbell-outline",
    },
    {
        "id": "five_training_days",
        "title": "Finding Your Rhythm",
        "description": "Complete five separate training days.",
        "event_type": "training_day",
        "target": 5,
        "icon": "calendar-outline",
    },
    {
        "id": "twenty_training_days",
        "title": "Built by Consistency",
        "description": "Complete twenty separate training days.",
        "event_type": "training_day",
        "target": 20,
        "icon": "trending-up-outline",
    },
    {
        "id": "first_personal_record",
        "title": "Personal Best",
        "description": "Save your first new personal record.",
        "event_type": "personal_record",
        "target": 1,
        "icon": "trophy-outline",
    },
    {
        "id": "five_protein_days",
        "title": "Protein Practice",
        "description": "Reach your recorded protein target on five days.",
        "event_type": "protein_target",
        "target": 5,
        "icon": "nutrition-outline",
    },
    {
        "id": "seven_recovery_checkins",
        "title": "Recovery Ritual",
        "description": "Complete seven daily recovery check-ins.",
        "event_type": "recovery_checkin",
        "target": 7,
        "icon": "heart-outline",
    },
    {
        "id": "five_hydration_days",
        "title": "Hydration Habit",
        "description": "Reach your recorded water target on five days.",
        "event_type": "hydration_target",
        "target": 5,
        "icon": "water-outline",
    },
]


def level_progress(total_points: int) -> dict[str, Any]:
    """Return a deterministic level and progress segment for a point total."""
    points = max(0, int(total_points or 0))
    current = LEVELS[0]
    next_level = None
    for index, level in enumerate(LEVELS):
        if points >= level["min_points"]:
            current = level
            next_level = LEVELS[index + 1] if index + 1 < len(LEVELS) else None
        else:
            break

    if next_level is None:
        return {
            "level": current["level"],
            "level_title": current["title"],
            "current_level_min": current["min_points"],
            "next_level_min": None,
            "next_level_title": None,
            "points_into_level": points - current["min_points"],
            "points_to_next_level": 0,
            "level_progress_pct": 100,
        }

    span = next_level["min_points"] - current["min_points"]
    into = points - current["min_points"]
    remaining = max(0, next_level["min_points"] - points)
    return {
        "level": current["level"],
        "level_title": current["title"],
        "current_level_min": current["min_points"],
        "next_level_min": next_level["min_points"],
        "next_level_title": next_level["title"],
        "points_into_level": into,
        "points_to_next_level": remaining,
        "level_progress_pct": max(0, min(100, round(into / span * 100))),
    }


def award_points(
    user_id: str,
    event_key: str,
    event_type: str,
    points: int,
    metadata: dict[str, Any] | None = None,
    reward_date: date | None = None,
) -> dict[str, Any]:
    """Atomically award points once for a unique, verified event."""
    result = get_supabase().rpc(
        "award_athlete_points",
        {
            "p_user_id": user_id,
            "p_event_key": event_key,
            "p_event_type": event_type,
            "p_points": points,
            "p_metadata": metadata or {},
            "p_reward_date": str(reward_date or date.today()),
        },
    ).execute()
    row = result.data[0] if isinstance(result.data, list) and result.data else result.data
    if not isinstance(row, dict):
        raise RuntimeError("Reward RPC did not return an award result")
    return {
        "awarded": bool(row.get("awarded")),
        "total_points": int(row.get("total_points") or 0),
        "points": points if row.get("awarded") else 0,
        "cap_reached": bool(row.get("cap_reached")),
    }


def award_points_best_effort(
    user_id: str,
    event_key: str,
    event_type: str,
    points: int,
    metadata: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Rewards never turn a successful workout/log/check-in into a failed request."""
    try:
        return award_points(user_id, event_key, event_type, points, metadata)
    except Exception:
        logger.exception("Could not award VYRN points for %s", event_key)
        return {"awarded": False, "total_points": None, "points": 0}


def award_daily_nutrition_targets(user_id: str, target_date: date) -> list[dict[str, Any]]:
    """Award protein/water milestones only after stored logs meet real targets.

    Backfilled dates are intentionally not rewarded. The log remains saved,
    but points are for current-day habits and cannot be accumulated by importing
    a large historical food diary.
    """
    if target_date != date.today():
        return []

    from schemas.models import Goal
    from services.nutrition import calculate_macros, is_training_day_for_user
    from db.supabase_client import get_full_user_context

    profile, _ = get_full_user_context(user_id)
    goal_value = profile.get("goal") or "maintain"
    goal = Goal(goal_value) if goal_value in Goal._value2member_map_ else Goal.maintain
    targets = calculate_macros(
        weight_kg=profile.get("weight_kg") or 75,
        height_cm=profile.get("height_cm") or 175,
        age=profile.get("age") or 28,
        gender=profile.get("gender") or "male",
        goal=goal,
        is_training_day=is_training_day_for_user(user_id, target_date=target_date),
    )

    rows = (
        get_supabase().table("nutrition_logs")
        .select("protein_g, water_ml")
        .eq("user_id", user_id)
        .eq("log_date", str(target_date))
        .execute()
    ).data or []
    protein_total = sum(float(row.get("protein_g") or 0) for row in rows)
    water_total = sum(int(row.get("water_ml") or 0) for row in rows)
    awards: list[dict[str, Any]] = []

    protein_target = int(targets.get("protein_g") or 0)
    if protein_target > 0 and protein_total >= protein_target:
        awards.append(award_points_best_effort(
            user_id,
            f"protein-target:{target_date.isoformat()}",
            "protein_target",
            15,
            {"date": str(target_date), "protein_g": round(protein_total, 1), "target_g": protein_target},
        ))

    water_target = int(targets.get("water_ml") or 0)
    if water_target > 0 and water_total >= water_target:
        awards.append(award_points_best_effort(
            user_id,
            f"hydration-target:{target_date.isoformat()}",
            "hydration_target",
            10,
            {"date": str(target_date), "water_ml": water_total, "target_ml": water_target},
        ))
    return awards


def get_rewards_summary(user_id: str) -> dict[str, Any]:
    """Return current balance, factual milestones and a small ledger window."""
    sb = get_supabase()
    balance_result = (
        sb.table("athlete_reward_balances")
        .select("total_points")
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    total_points = int((balance_result.data or [{}])[0].get("total_points") or 0)
    level_data = level_progress(total_points)

    recent_result = (
        sb.table("athlete_points_ledger")
        .select("id, event_type, points, metadata, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(30)
        .execute()
    )
    recent_rows = recent_result.data or []

    event_labels = {
        "training_day": ("Training day completed", "Verified completed workout"),
        "recovery_checkin": ("Recovery check-in", "Daily recovery details saved"),
        "protein_target": ("Protein target reached", "Recorded food logs met the daily target"),
        "hydration_target": ("Water target reached", "Recorded water logs met the daily target"),
    }
    recent_activity = []
    for row in recent_rows:
        title, detail = event_labels.get(row.get("event_type"), ("Reward earned", "Verified activity"))
        recent_activity.append({
            "id": row.get("id"),
            "event_type": row.get("event_type"),
            "title": title,
            "detail": detail,
            "points": int(row.get("points") or 0),
            "created_at": row.get("created_at"),
            "metadata": row.get("metadata") if isinstance(row.get("metadata"), dict) else {},
        })

    achievements = []
    for definition in ACHIEVEMENTS:
        if definition["event_type"] == "personal_record":
            count_result = (
                sb.table("personal_records")
                .select("exercise_name", count="exact", head=True)
                .eq("user_id", user_id)
                .execute()
            )
        else:
            count_result = (
                sb.table("athlete_points_ledger")
                .select("id", count="exact", head=True)
                .eq("user_id", user_id)
                .eq("event_type", definition["event_type"])
                .execute()
            )
        current = int(count_result.count or 0)
        target = int(definition["target"])
        achievements.append({
            **definition,
            "current": min(current, target),
            "unlocked": current >= target,
            "progress_pct": max(0, min(100, round(current / target * 100))),
        })

    return {
        "total_points": total_points,
        **level_data,
        "recent_activity": recent_activity,
        "achievements": achievements,
        "earning_rules": REWARD_RULES,
        "daily_reward_cap_points": 75,
        "disclaimer": "Points recognize verified habits. They are not a health score, and missed days never remove points.",
    }
