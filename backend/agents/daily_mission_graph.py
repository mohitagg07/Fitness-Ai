"""Canonical Daily Mission orchestration graph.

This graph coordinates the existing deterministic domain agents and existing
Coach Brain explanation step. It does not create a second LLM agent, mutate
an approved plan, or replace any specialist calculation.

The Home route remains responsible for projecting the graph result into its
backward-compatible response payload.
"""
from __future__ import annotations

import asyncio
from datetime import date, datetime
from typing import Any, TypedDict

from langgraph.graph import END, StateGraph

from agents.coach_brain import generate_proactive_brief
from agents.consistency_agent import run_consistency_agent
from agents.motivation_agent import get_daily_motivation
from agents.nutrition_agent import run_nutrition_agent
from agents.pattern_engine import run_pattern_engine
from agents.progress_agent import run_progress_agent
from agents.recovery_agent import run_recovery_agent
from agents.workout_agent import run_workout_agent
from schemas.models import Goal
from services.athlete_context import AthleteContextSnapshot, build_athlete_context
from services.decision_run_store import persist_decision_run
from services.calendar_intelligence import get_typical_schedule
from services.mission_inputs import build_training_window, get_today_consumed
from services.nutrition import calculate_macros, is_training_day_for_user


DAILY_MISSION_GRAPH_VERSION = "1.0"


class DailyMissionState(TypedDict, total=False):
    """Typed shared state passed between Daily Mission graph nodes."""

    user_id: str
    timezone_name: str
    local_hour_override: int | None
    effective_local_hour: int
    athlete_context: AthleteContextSnapshot
    local_datetime: datetime
    target_date: date
    profile: dict[str, Any]
    agent_state: dict[str, Any]
    full_name: str
    goal: Goal
    measured_weight_kg: float | None
    measured_height_cm: float | None
    measured_age: int | None
    measured_gender: str | None
    weight_kg: float
    height_cm: float
    age: int
    gender: str
    nutrition_quality: dict[str, Any]
    missing_measurements: list[str]
    nutrition_inputs_complete: bool
    measurement_sources: dict[str, str]
    food_preference: str
    coach_style: str
    training_day: bool
    training_time: dict[str, Any]
    targets: dict[str, Any]
    consumed: dict[str, Any]
    nutrition_decision: Any
    workout_decision: Any
    progress_decision: Any
    recovery_decision: Any
    patterns: list[Any]
    motivation: str
    proactive_brief: dict[str, Any] | None
    consistency: Any
    decision_run: dict[str, Any]


async def _resolve_athlete_context(state: DailyMissionState) -> dict[str, Any]:
    context = await asyncio.to_thread(
        build_athlete_context,
        state["user_id"],
        state.get("timezone_name", "UTC"),
    )
    return {
        "athlete_context": context,
        "timezone_name": context.timezone_name,
        "local_datetime": context.local_datetime,
        "target_date": context.local_date,
        "profile": context.profile,
        "agent_state": context.agent_state,
    }


async def _prepare_daily_inputs(state: DailyMissionState) -> dict[str, Any]:
    user_id = state["user_id"]
    timezone_name = state["timezone_name"]
    target_day = state["target_date"]
    local_datetime = state["local_datetime"]
    profile = state["profile"]
    local_hour_override = state.get("local_hour_override")
    effective_local_hour = (
        local_datetime.hour if local_hour_override is None
        else max(0, min(23, int(local_hour_override)))
    )

    goal_value = profile.get("goal") or "maintain"
    goal = Goal(goal_value) if goal_value in Goal._value2member_map_ else Goal.maintain

    measured_weight_kg = profile.get("weight_kg")
    measured_height_cm = profile.get("height_cm")
    measured_age = profile.get("age")
    measured_gender = profile.get("gender")
    weight_kg = measured_weight_kg if measured_weight_kg is not None else 75
    height_cm = measured_height_cm if measured_height_cm is not None else 175
    age = measured_age if measured_age is not None else 28
    gender = measured_gender or "male"

    quality = state["athlete_context"].profile_measurement_quality
    missing_measurements = quality["missing_measurements"]
    training_day, consumed, typical_schedule = await asyncio.gather(
        asyncio.to_thread(is_training_day_for_user, user_id, target_date=target_day),
        asyncio.to_thread(get_today_consumed, user_id, target_day),
        asyncio.to_thread(
            get_typical_schedule,
            user_id,
            target_date=target_day,
            timezone_name=timezone_name,
        ),
    )
    targets = calculate_macros(
        weight_kg,
        height_cm,
        age,
        gender,
        goal,
        is_training_day=training_day,
    )
    # calendar_intelligence already returns local hour/day values. Mark the
    # time basis explicitly so the compatibility helper does not apply the
    # historical UTC-to-local offset a second time.
    schedule_for_training_window = {
        **typical_schedule,
        "time_basis": "athlete_local",
    }
    training_time = build_training_window(
        profile, schedule_for_training_window, local_datetime
    )

    return {
        "full_name": (profile.get("full_name") or "there").split()[0],
        "goal": goal,
        "measured_weight_kg": measured_weight_kg,
        "measured_height_cm": measured_height_cm,
        "measured_age": measured_age,
        "measured_gender": measured_gender,
        "weight_kg": weight_kg,
        "height_cm": height_cm,
        "age": age,
        "gender": gender,
        "nutrition_quality": quality,
        "missing_measurements": missing_measurements,
        "nutrition_inputs_complete": not missing_measurements,
        "measurement_sources": quality["measurement_sources"],
        "food_preference": profile.get("food_preference") or "non-veg",
        "coach_style": profile.get("coach_style") or "friendly",
        "training_day": training_day,
        "effective_local_hour": effective_local_hour,
        "training_time": training_time,
        "targets": targets,
        "consumed": consumed,
    }


async def _run_primary_agents(state: DailyMissionState) -> dict[str, Any]:
    user_id = state["user_id"]
    target_day = state["target_date"]
    profile = state["profile"]
    results = await asyncio.gather(
        asyncio.to_thread(
            run_nutrition_agent,
            user_id=user_id,
            weight_kg=state["weight_kg"],
            height_cm=state["height_cm"],
            age=state["age"],
            gender=state["gender"],
            goal=state["goal"],
            food_preference=state["food_preference"],
            is_training_day=state["training_day"],
            local_hour=state["effective_local_hour"],
            target_date=target_day,
        ),
        asyncio.to_thread(
            run_workout_agent,
            user_id,
            preferred_time=profile.get("workout_time_preference"),
            target_date=target_day,
        ),
        asyncio.to_thread(
            run_progress_agent,
            user_id,
            state["goal"],
            target_date=target_day,
        ),
    )
    nutrition_decision, workout_decision, progress_decision = results
    return {
        "nutrition_decision": nutrition_decision,
        "workout_decision": workout_decision,
        "progress_decision": progress_decision,
    }


async def _run_recovery_agent(state: DailyMissionState) -> dict[str, Any]:
    targets = state["targets"]
    decision = await asyncio.to_thread(
        run_recovery_agent,
        state["user_id"],
        sleep_hours=None,
        planned_workout_type=state["workout_decision"].recommended_type,
        target_date=state["target_date"],
        timezone_name=state["timezone_name"],
        protein_target_g=targets["protein_g"] if state["nutrition_inputs_complete"] else None,
        calorie_target=targets["calories"] if state["nutrition_inputs_complete"] else None,
    )
    return {"recovery_decision": decision}


async def _run_supporting_agents(state: DailyMissionState) -> dict[str, Any]:
    user_id = state["user_id"]
    targets = state["targets"]
    results = await asyncio.gather(
        asyncio.to_thread(
            run_pattern_engine,
            user_id,
            protein_target_g=(
                targets.get("protein_g")
                if state["nutrition_inputs_complete"] else None
            ),
            target_date=state["target_date"],
            timezone_name=state["timezone_name"],
            recovery_decision=state["recovery_decision"],
        ),
        asyncio.to_thread(get_daily_motivation, user_id, state["coach_style"]),
        asyncio.to_thread(
            generate_proactive_brief,
            user_id=user_id,
            profile=state["profile"],
            workout_decision=state["workout_decision"],
            recovery_decision=state["recovery_decision"],
            nutrition_decision=state["nutrition_decision"],
            progress_decision=state["progress_decision"],
            consumed=state["consumed"],
            targets=targets,
            training_window=state["training_time"],
        ),
        asyncio.to_thread(
            run_consistency_agent,
            user_id,
            protein_target_g=(
                targets.get("protein_g")
                if state["nutrition_inputs_complete"] else None
            ),
            target_date=state["target_date"],
            timezone_name=state["timezone_name"],
            recovery_decision=state["recovery_decision"],
        ),
    )
    patterns, motivation, proactive_brief, consistency = results
    return {
        "patterns": patterns,
        "motivation": motivation,
        "proactive_brief": proactive_brief,
        "consistency": consistency,
    }


def _enforce_mission_safety_policy(state: DailyMissionState) -> dict[str, Any]:
    """Apply deterministic recovery policy after explanatory LLM text.

    Only an explicit "proceed" action may retain an LLM-generated working set.
    Every other or unknown action must be reviewed using deterministic guidance.
    """
    recovery = state["recovery_decision"]
    brief = state.get("proactive_brief")
    action = getattr(recovery, "action", None)
    if action != "proceed" and isinstance(brief, dict):
        brief = dict(brief)
        guidance = str(getattr(recovery, "message", "") or "").strip()
        action_copy = {
            "pain_review": "Do not repeat or load the movement that caused the reported pain. Review the pain report before deciding how to train.",
            "check_in": "Recovery readiness is unknown. Complete today's recovery check-in before deciding on training intensity; keep the approved plan unchanged.",
            "rest": "Take a rest day and prioritize recovery. The approved training plan has not been changed.",
            "replace_with_light": "Review a lighter session or active-recovery option with Coach. The approved workout prescription has not been changed.",
            "deload": "Review the deload suggestion with Coach before changing your training plan. No plan changes have been applied.",
        }
        safe_focus = action_copy.get(
            action,
            "Review the recovery guidance with Coach before training. The approved plan is unchanged."
        )
        brief["coach_message"] = guidance or safe_focus
        brief["todays_focus"] = safe_focus
        brief["recommendation"] = guidance or safe_focus
        brief["why_summary"] = guidance or safe_focus
        brief["suggested_top_set"] = None
        notices = list(brief.get("proactive_notices") or [])
        if safe_focus not in notices:
            notices.insert(0, safe_focus)
        brief["proactive_notices"] = notices[:3]
    return {"proactive_brief": brief}


async def _persist_decision_run(state: DailyMissionState) -> dict[str, Any]:
    """Persist the post-policy decision snapshot without blocking Mission."""
    result = await asyncio.to_thread(persist_decision_run, dict(state))
    return {"decision_run": result}


def build_daily_mission_graph():
    """Build the single Daily Mission graph from existing domain services."""
    graph = StateGraph(DailyMissionState)
    graph.add_node("resolve_athlete_context", _resolve_athlete_context)
    graph.add_node("prepare_daily_inputs", _prepare_daily_inputs)
    graph.add_node("run_primary_agents", _run_primary_agents)
    graph.add_node("run_recovery_agent", _run_recovery_agent)
    graph.add_node("run_supporting_agents", _run_supporting_agents)
    graph.add_node("enforce_safety_policy", _enforce_mission_safety_policy)
    graph.add_node("persist_decision_run", _persist_decision_run)

    graph.set_entry_point("resolve_athlete_context")
    graph.add_edge("resolve_athlete_context", "prepare_daily_inputs")
    graph.add_edge("prepare_daily_inputs", "run_primary_agents")
    graph.add_edge("run_primary_agents", "run_recovery_agent")
    graph.add_edge("run_recovery_agent", "run_supporting_agents")
    graph.add_edge("run_supporting_agents", "enforce_safety_policy")
    graph.add_edge("enforce_safety_policy", "persist_decision_run")
    graph.add_edge("persist_decision_run", END)
    return graph.compile()


daily_mission_graph = build_daily_mission_graph()


async def run_daily_mission_graph(
    user_id: str,
    timezone_name: str = "UTC",
    local_hour_override: int | None = None,
) -> DailyMissionState:
    """Run one athlete-local mission through the canonical LangGraph workflow."""
    initial_state: DailyMissionState = {
        "user_id": user_id,
        "timezone_name": timezone_name,
    }
    if local_hour_override is not None:
        initial_state["local_hour_override"] = local_hour_override
    return await daily_mission_graph.ainvoke(initial_state)
