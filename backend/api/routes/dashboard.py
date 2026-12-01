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
from agents.daily_mission_graph import run_daily_mission_graph
from services.athlete_context import build_athlete_context
from services.decision_run_store import get_latest_decision_run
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
    """Backward-compatible Dashboard projection over the canonical Mission graph."""
    try:
        user_id = current_user["user_id"]
        mission_state = await run_daily_mission_graph(
            user_id,
            timezone_name,
            local_hour_override=local_hour,
        )

        target_day = mission_state["target_date"]
        resolved_timezone = mission_state["timezone_name"]
        profile = mission_state["profile"]
        agent_state = mission_state["agent_state"]
        targets = mission_state["targets"]
        consumed = mission_state["consumed"]
        recovery_decision = mission_state["recovery_decision"]
        workout_decision = mission_state["workout_decision"]
        progress_decision = mission_state["progress_decision"]
        nutrition_decision = mission_state["nutrition_decision"]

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

        run_reference = mission_state.get("decision_run") or {}
        return {
            "date": str(target_day),
            "timezone_name": resolved_timezone,
            **mission_state["nutrition_quality"],
            "nutrition_inputs_complete": mission_state["nutrition_inputs_complete"],
            "is_training_day": mission_state["training_day"],
            "greeting": f"Ready to train, {mission_state['full_name']}?",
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
                "score_pct": getattr(recovery_decision, "score_pct", None),
                "data_completeness_pct": getattr(recovery_decision, "data_completeness_pct", None),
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
            "motivation_message": mission_state["motivation"],
            "sleep_goal": profile.get("sleep_time"),
            "decision_run_id": run_reference.get("id"),
            "decision_run": run_reference,
        }
    except Exception as e:
        logger.exception("get_dashboard_summary failed for %s: %s", current_user.get("user_id"), e)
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
        latest_run = get_latest_decision_run(user_id, athlete_context.local_date)
        response = decision.model_dump()
        response["decision_run_id"] = latest_run.get("id") if latest_run else None
        response["decision_run_status"] = latest_run.get("status") if latest_run else None
        return response
    except Exception as e:
        logger.exception(f"get_decision_center failed: {e}")
        return JSONResponse(
            status_code=500,
            content={"detail": "Decision center couldn't load. Please try again."},
        )