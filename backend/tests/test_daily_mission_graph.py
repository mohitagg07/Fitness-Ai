from datetime import date, datetime, timezone
from types import SimpleNamespace

import pytest

from agents import daily_mission_graph as mission_graph


@pytest.mark.asyncio
async def test_daily_mission_graph_orchestrates_existing_agents_on_one_local_date(monkeypatch):
    target_day = date(2026, 12, 1)
    local_datetime = datetime(2026, 12, 1, 6, 30, tzinfo=__import__("zoneinfo").ZoneInfo("Asia/Kolkata"))
    profile = {
        "full_name": "Athlete One",
        "goal": "maintain",
        "weight_kg": 72,
        "height_cm": 175,
        "age": 24,
        "gender": "male",
        "food_preference": "veg",
        "workout_time_preference": "evening",
        "coach_style": "friendly",
    }
    quality = {
        "nutrition_target_source": "profile",
        "nutrition_target_confidence": "personalized",
        "missing_measurements": [],
        "measurement_sources": {
            "weight_kg": "profile",
            "height_cm": "profile",
            "age": "profile",
            "gender": "profile",
        },
    }
    context = SimpleNamespace(
        timezone_name="Asia/Kolkata",
        local_datetime=local_datetime,
        local_date=target_day,
        profile=profile,
        agent_state={"workout_streak": 3},
        profile_measurement_quality=quality,
    )
    calls = {}
    monkeypatch.setattr(mission_graph, "build_athlete_context", lambda *_args: context)
    monkeypatch.setattr(
        mission_graph,
        "persist_decision_run",
        lambda _state: {
            "id": "run-123",
            "idempotency_key": "daily_mission:2026-12-01:test",
            "graph_version": "1.0",
            "status": "proposed",
            "persisted": True,
        },
    )
    monkeypatch.setattr(mission_graph, "is_training_day_for_user", lambda *_args, **_kwargs: True)
    monkeypatch.setattr(
        mission_graph,
        "get_today_consumed",
        lambda _user_id, day: {"calories": 500, "protein_g": 35.0, "water_ml": 400},
    )
    monkeypatch.setattr(
        mission_graph,
        "get_typical_schedule",
        lambda *_args, **_kwargs: {"has_pattern": False, "days": {}},
    )
    monkeypatch.setattr(
        mission_graph,
        "build_training_window",
        lambda _profile, _schedule, _local_time: {
            "period": "evening", "label": "Evening", "display_label": "5:00–9:00 PM"
        },
    )
    monkeypatch.setattr(
        mission_graph,
        "calculate_macros",
        lambda *_args, **_kwargs: {
            "calories": 2400, "protein_g": 140, "water_ml": 2500, "carbs_g": 280, "fat_g": 80
        },
    )
    def fake_nutrition(**kwargs):
        calls["nutrition"] = kwargs
        return SimpleNamespace(message="nutrition", suggested_meal=None)

    def fake_workout(*args, **kwargs):
        calls["workout"] = {"args": args, **kwargs}
        return SimpleNamespace(recommended_type="push", rescheduled=False, message="train")

    def fake_progress(*args, **kwargs):
        calls["progress"] = {"args": args, **kwargs}
        return SimpleNamespace(stalled=False, suggested_calorie_adjustment=0, message="steady")

    def fake_recovery(*args, **kwargs):
        calls["recovery"] = {"args": args, **kwargs}
        return SimpleNamespace(
            action="pain_review", message="Pause the painful movement", recovery_score=4
        )

    def fake_patterns(*args, **kwargs):
        calls["patterns"] = {"args": args, **kwargs}
        return []

    def fake_consistency(*args, **kwargs):
        calls["consistency"] = {"args": args, **kwargs}
        return SimpleNamespace(
            status="scored", score=80, headline="Good", mood_summary=None, pillars=[]
        )

    monkeypatch.setattr(mission_graph, "run_nutrition_agent", fake_nutrition)
    monkeypatch.setattr(mission_graph, "run_workout_agent", fake_workout)
    monkeypatch.setattr(mission_graph, "run_progress_agent", fake_progress)
    monkeypatch.setattr(mission_graph, "run_recovery_agent", fake_recovery)
    monkeypatch.setattr(mission_graph, "run_pattern_engine", fake_patterns)
    monkeypatch.setattr(mission_graph, "get_daily_motivation", lambda *_args: "Keep going")
    monkeypatch.setattr(
        mission_graph,
        "generate_proactive_brief",
        lambda **_kwargs: {"coach_message": "Train hard", "suggested_top_set": {"weight": 80}},
    )
    monkeypatch.setattr(mission_graph, "run_consistency_agent", fake_consistency)

    result = await mission_graph.run_daily_mission_graph("athlete-1", "Asia/Kolkata")

    assert result["target_date"] == target_day
    assert result["timezone_name"] == "Asia/Kolkata"
    assert result["consumed"]["protein_g"] == 35.0
    assert result["targets"]["protein_g"] == 140
    assert calls["progress"]["target_date"] == target_day
    assert calls["recovery"]["target_date"] == target_day
    assert calls["recovery"]["timezone_name"] == "Asia/Kolkata"
    assert calls["patterns"]["target_date"] == target_day
    assert calls["patterns"]["timezone_name"] == "Asia/Kolkata"
    assert calls["consistency"]["target_date"] == target_day
    assert calls["consistency"]["timezone_name"] == "Asia/Kolkata"
    assert calls["consistency"]["recovery_decision"].action == "pain_review"
    assert calls["consistency"]["protein_target_g"] == 140
    assert result["proactive_brief"]["coach_message"] == "Pause the painful movement"
    assert result["proactive_brief"]["suggested_top_set"] is None
    assert result["decision_run"]["id"] == "run-123"

def test_training_window_does_not_double_shift_an_already_local_schedule():
    from datetime import datetime
    from zoneinfo import ZoneInfo

    from services.mission_inputs import build_training_window

    local_now = datetime(2026, 12, 1, 12, 0, tzinfo=ZoneInfo("Asia/Kolkata"))
    window = build_training_window(
        {"workout_time_preference": "morning"},
        {
            "time_basis": "athlete_local",
            "days": {"Tuesday": {"typical_hour": 21, "sessions": 4}},
        },
        local_now,
    )

    assert window["display_label"] == "9:00 PM"


def test_safety_policy_overrides_every_non_proceed_llm_brief():
    for action in ("pain_review", "check_in", "rest", "replace_with_light", "deload", "unknown"):
        recovery = SimpleNamespace(action=action, message=f"Policy guidance: {action}")
        brief = {
            "coach_message": "Train hard",
            "todays_focus": "Push day",
            "recommendation": "Bench 100 kg",
            "suggested_top_set": "Bench 100 kg x 3",
            "proactive_notices": [],
        }
        result = mission_graph._enforce_mission_safety_policy({
            "recovery_decision": recovery,
            "proactive_brief": brief,
        })["proactive_brief"]
        assert result["suggested_top_set"] is None
        assert result["coach_message"] == recovery.message
        assert result["todays_focus"] != "Push day"


def test_coach_reasoning_keeps_unknown_recovery_and_unpersonalized_targets_explicit():
    from agents.coach_brain import _build_reasoning_steps

    steps = _build_reasoning_steps(
        SimpleNamespace(action="check_in", score_pct=None, recovery_score=0, message="Check-in needed"),
        SimpleNamespace(recommended_type="push", rescheduled=False),
        SimpleNamespace(message="Nutrition"),
        SimpleNamespace(stalled=False, suggested_calorie_adjustment=0),
        {"protein_g": 120},
        {"protein_g": 160, "calories": 2200},
        {"weight_kg": None, "height_cm": None, "age": None, "gender": None},
    )
    recovery = next(step for step in steps if step.label == "Recovery Status")
    workout = next(step for step in steps if step.label == "Workout Plan")
    nutrition = next(step for step in steps if step.label == "Nutrition")
    assert "unavailable" in recovery.finding.lower()
    assert "0/10" not in recovery.finding
    assert "check-in" in workout.implication.lower()
    assert "personalized" in nutrition.finding.lower()
