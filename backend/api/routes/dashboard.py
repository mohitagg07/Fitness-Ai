"""
Dashboard route — assembles the "Today's Mission" agentic summary.
All endpoints wrapped in try/except with logger.exception for full tracebacks.
"""
import asyncio
import logging
from datetime import date
from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from core.security import get_current_user
from db.supabase_client import get_supabase
from schemas.models import Goal
from services.nutrition import calculate_macros, is_training_day_for_user
from services.athlete_context import build_athlete_context
from agents.nutrition_agent import run_nutrition_agent
from agents.workout_agent import run_workout_agent
from agents.progress_agent import run_progress_agent
from agents.recovery_agent import run_recovery_agent
from agents.motivation_agent import get_daily_motivation

logger = logging.getLogger(__name__)
router = APIRouter()


def _today_nutrition_consumed(user_id: str, target_date: date | None = None) -> dict:
    sb = get_supabase()
    today = str(target_date or date.today())
    res = (
        sb.table("nutrition_logs")
        .select("calories, protein_g, water_ml")
        .eq("user_id", user_id)
        .eq("log_date", today)
        .execute()
    )
    logs = res.data or []
    return {
        "calories": sum(l.get("calories") or 0 for l in logs),
        "protein_g": sum(l.get("protein_g") or 0 for l in logs),
        "water_ml": sum(l.get("water_ml") or 0 for l in logs),
    }


@router.get("/summary")
async def get_dashboard_summary(
    current_user: dict = Depends(get_current_user),
    local_hour: int | None = None,
    timezone_name: str = Query(default="UTC", min_length=1, max_length=64),
):
    try:
        user_id = current_user["user_id"]
        athlete_context = await asyncio.to_thread(
            build_athlete_context, user_id, timezone_name
        )
        local_datetime = athlete_context.local_datetime
        target_day = athlete_context.local_date
        resolved_timezone = athlete_context.timezone_name
        effective_local_hour = local_datetime.hour if local_hour is None else local_hour
        profile = athlete_context.profile
        agent_state = athlete_context.agent_state

        full_name = profile.get("full_name") or "there"
        goal_str = profile.get("goal") or "maintain"
        goal = Goal(goal_str) if goal_str in Goal._value2member_map_ else Goal.maintain

        weight_kg = profile.get("weight_kg") or 75
        height_cm = profile.get("height_cm") or 175
        age = profile.get("age") or 28
        gender = profile.get("gender") or "male"
        food_pref = profile.get("food_preference") or "non-veg"
        coach_style = profile.get("coach_style") or "friendly"

        training_day = is_training_day_for_user(user_id, target_date=target_day)

        (
            nutrition_decision,
            consumed,
            workout_decision,
            progress_decision,
        ) = await asyncio.gather(
            asyncio.to_thread(
                run_nutrition_agent,
                user_id=user_id,
                weight_kg=weight_kg,
                height_cm=height_cm,
                age=age,
                gender=gender,
                goal=goal,
                food_preference=food_pref,
                is_training_day=training_day,
                local_hour=effective_local_hour,
                target_date=target_day,
            ),
            asyncio.to_thread(_today_nutrition_consumed, user_id, target_day),
            asyncio.to_thread(run_workout_agent, user_id, preferred_time=profile.get("workout_time_preference"), target_date=target_day),
            asyncio.to_thread(run_progress_agent, user_id, goal, target_date=target_day),
        )
        targets = calculate_macros(weight_kg, height_cm, age, gender, goal, is_training_day=training_day)
        nutrition_quality = athlete_context.profile_measurement_quality
        nutrition_inputs_complete = not nutrition_quality["missing_measurements"]

        recovery_decision = await asyncio.to_thread(
            run_recovery_agent,
            user_id,
            sleep_hours=None,
            planned_workout_type=workout_decision.recommended_type,
            protein_target_g=targets["protein_g"] if nutrition_inputs_complete else None,
            calorie_target=targets["calories"] if nutrition_inputs_complete else None,
            target_date=target_day,
            timezone_name=resolved_timezone,
        )

        motivation_message = await asyncio.to_thread(get_daily_motivation, user_id, coach_style)

        calories_remaining = max(0, targets["calories"] - int(consumed["calories"]))
        protein_remaining = max(0.0, targets["protein_g"] - consumed["protein_g"])
        water_remaining_ml = max(0, targets["water_ml"] - int(consumed["water_ml"]))

        if recovery_decision.action in {"rest", "pain_review", "check_in"}:
            next_task = recovery_decision.message
        elif workout_decision.rescheduled:
            next_task = workout_decision.message
        elif progress_decision.stalled:
            next_task = progress_decision.message
        elif protein_remaining > 5:
            next_task = nutrition_decision.message
        elif water_remaining_ml > 500:
            next_task = f"Drink {water_remaining_ml}ml water to hit today's hydration target."
        else:
            next_task = workout_decision.message

        return {
            "date": str(target_day),
            "timezone_name": resolved_timezone,
            **nutrition_quality,
            "greeting": f"Ready to train, {full_name}?",
            "mission_text": next_task,
            "calories_remaining": calories_remaining,
            "protein_remaining_g": round(protein_remaining, 1),
            "water_remaining_ml": water_remaining_ml,
            "calories_target": targets["calories"],
            "protein_target_g": targets["protein_g"],
            "water_target_ml": targets["water_ml"],
            "calories_pct": round(100 * (1 - calories_remaining / max(1, targets["calories"]))),
            "protein_pct": round(100 * (1 - protein_remaining / max(1, targets["protein_g"]))),
            "water_pct": round(100 * (1 - water_remaining_ml / max(1, targets["water_ml"]))),
            "next_task": next_task,
            "workout_today": {
                "type": workout_decision.recommended_type,
                "rescheduled": workout_decision.rescheduled,
                "message": workout_decision.message,
            },
            "recovery": {
                "score": recovery_decision.recovery_score,
                "action": recovery_decision.action,
                "message": recovery_decision.message,
            },
            "progress": {
                "stalled": progress_decision.stalled,
                "calorie_adjustment": progress_decision.suggested_calorie_adjustment,
                "message": progress_decision.message,
            },
            "cns_fatigue": agent_state.get("cns_fatigue_score", 0),
            "workout_streak": agent_state.get("workout_streak", 0),
            "protein_streak": agent_state.get("protein_streak", 0),
            "motivation_message": motivation_message,
            "sleep_goal": profile.get("sleep_time"),
        }
    except Exception as e:
        logger.exception(f"get_dashboard_summary failed for {current_user.get('user_id')}: {e}")
        return JSONResponse(
            status_code=500,
            content={"detail": "Dashboard couldn't load right now. Please try again."},
        )


@router.get("/decision")
async def get_decision_center(
    current_user: dict = Depends(get_current_user),
    timezone_name: str = Query(default="UTC", min_length=1, max_length=64),
):
    """AI Decision Center — Today's Decision card."""
    try:
        from agents.decision_engine import build_decision_center
        user_id = current_user["user_id"]
        athlete_context = await asyncio.to_thread(
            build_athlete_context, user_id, timezone_name
        )
        decision = await asyncio.to_thread(
            build_decision_center,
            user_id,
            athlete_context.profile,
            athlete_context.local_date,
            athlete_context.timezone_name,
        )
        return decision.model_dump()
    except Exception as e:
        logger.exception(f"get_decision_center failed: {e}")
        return JSONResponse(
            status_code=500,
            content={"detail": "Decision center couldn't load. Please try again."},
        )